import assert from "node:assert/strict";
import test from "node:test";
import { evaluatePatchPolicy } from "../src/lib/agents/policy.ts";
import { RUNBOOKS } from "../src/lib/data/seed.ts";
import { RateLimitError, withRetryBackoff } from "../src/lib/llm/provider.ts";
import { retrieveRunbooks } from "../src/lib/rag/retriever.ts";

test("BM25 retriever ranks Stripe HMAC runbook RB-104 highest for webhook signature error", () => {
  const results = retrieveRunbooks(
    "WebhookSignatureVerificationError stripe signature raw body payload",
    RUNBOOKS,
    3
  );
  assert.ok(results.length >= 1);
  assert.equal(results[0].id, "RB-104");
  assert.ok(results[0].score > 0);
});

test("BM25 retriever ranks Postgres pool runbook RB-209 highest for connection timeout", () => {
  const results = retrieveRunbooks(
    "TimeoutError pg pool connect client release exhausted",
    RUNBOOKS,
    3
  );
  assert.ok(results.length >= 1);
  assert.equal(results[0].id, "RB-209");
});

test("BM25 retriever ranks Redis stampede runbook RB-317 highest for cache miss storm", () => {
  const results = retrieveRunbooks(
    "redis cache stampede ttl expiry thundering herd",
    RUNBOOKS,
    3
  );
  assert.ok(results.length >= 1);
  assert.equal(results[0].id, "RB-317");
});

test("Blast-radius policy gate blocks failing verification and requires escalation", () => {
  const policy = evaluatePatchPolicy({
    severity: "sev1",
    rootCause: {
      rootCause: "Connection leak",
      category: "resource_exhaustion",
      evidenceChain: ["a", "b"],
      matchedRunbookIds: ["RB-209"],
      blastRadius: "high",
      confidence: 0.9
    },
    patch: {
      title: "Fix release",
      strategy: "Add try/finally block",
      targetFile: "src/repo.ts",
      diff: "+ finally { client.release(); }",
      linesChanged: 8,
      touchesCriticalPath: true,
      rollbackPlan: "git revert",
      confidence: 0.9
    },
    verification: {
      passed: false,
      testsTotal: 10,
      testsPassed: 8,
      checks: [],
      regressionRisk: "high",
      summary: "2 tests failed"
    }
  });

  assert.equal(policy.requiresHumanApproval, true);
  assert.equal(policy.recommendedAction, "block_and_escalate");
  assert.ok(policy.riskScore >= 85);
});

test("Blast-radius policy gate permits auto-merge for low-risk verified sev3 patch", () => {
  const policy = evaluatePatchPolicy({
    severity: "sev3",
    autoApproveLowRisk: true,
    rootCause: {
      rootCause: "Minor cache jitter tweak",
      category: "cache_stampede",
      evidenceChain: ["a", "b"],
      matchedRunbookIds: ["RB-317"],
      blastRadius: "low",
      confidence: 0.95
    },
    patch: {
      title: "Add TTL jitter",
      strategy: "Randomize TTL by 10%",
      targetFile: "src/cache.ts",
      diff: "+ const ttl = 60 + jitter;",
      linesChanged: 3,
      touchesCriticalPath: false,
      rollbackPlan: "git revert",
      confidence: 0.95
    },
    verification: {
      passed: true,
      testsTotal: 12,
      testsPassed: 12,
      checks: [],
      regressionRisk: "low",
      summary: "All passed"
    }
  });

  assert.equal(policy.requiresHumanApproval, false);
  assert.equal(policy.recommendedAction, "auto_merge_eligible");
  assert.ok(policy.riskScore < 35);
});

test("withRetryBackoff recovers from transient 429 RateLimitError", async () => {
  let calls = 0;
  const { result, attempts } = await withRetryBackoff(
    async () => {
      calls += 1;
      if (calls === 1) {
        throw new RateLimitError("Simulated 429", 20);
      }
      return "recovered";
    },
    { maxAttempts: 3, baseDelayMs: 10 }
  );

  assert.equal(result, "recovered");
  assert.equal(attempts, 2);
});
