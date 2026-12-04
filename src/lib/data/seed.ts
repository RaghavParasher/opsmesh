import type { IncidentRecord, RunbookDoc, StageState } from "@/lib/types";

export function createDefaultStages(): StageState[] {
  return [
    {
      id: "forensics",
      label: "Log Forensics",
      role: "Forensics Agent",
      status: "pending",
      attempts: 0,
      tokensUsed: 0,
      estimatedCostUsd: 0
    },
    {
      id: "root_cause_rag",
      label: "Root-Cause RAG",
      role: "Diagnostics Agent",
      status: "pending",
      attempts: 0,
      tokensUsed: 0,
      estimatedCostUsd: 0
    },
    {
      id: "patch_synthesizer",
      label: "Patch Synthesizer",
      role: "Remediation Agent",
      status: "pending",
      attempts: 0,
      tokensUsed: 0,
      estimatedCostUsd: 0
    },
    {
      id: "verification_runner",
      label: "Verification Runner",
      role: "QA & Sandbox Agent",
      status: "pending",
      attempts: 0,
      tokensUsed: 0,
      estimatedCostUsd: 0
    },
    {
      id: "policy_gate",
      label: "Blast-Radius Gate",
      role: "Governance Policy",
      status: "pending",
      attempts: 0,
      tokensUsed: 0,
      estimatedCostUsd: 0
    },
    {
      id: "pr_publisher",
      label: "PR Publisher",
      role: "Release Agent",
      status: "pending",
      attempts: 0,
      tokensUsed: 0,
      estimatedCostUsd: 0
    }
  ];
}

export const RUNBOOKS: RunbookDoc[] = [
  {
    id: "RB-104",
    title: "Webhook HMAC Verification Failures After Body Middleware Changes",
    category: "auth_validation",
    tags: ["stripe", "webhook", "hmac", "raw-body", "signature", "400", "500"],
    symptoms:
      "Webhook signature verification throws WebhookSignatureVerificationError after JSON body parser re-serializes payload.",
    remediation:
      "Read raw request bytes via req.text() or req.arrayBuffer() before JSON.parse, and verify HMAC against the exact raw UTF-8 buffer.",
    content:
      "When Express/Next.js middleware parses JSON before signature verification, whitespace or key ordering changes break Stripe-Signature HMAC validation. Always pass the unparsed raw string/Buffer directly to constructEvent(rawBody, sig, secret) and return 400 on malformed signatures instead of throwing an unhandled 500."
  },
  {
    id: "RB-209",
    title: "PostgreSQL Connection Pool Exhaustion Under Webhook & Cron Bursts",
    category: "resource_exhaustion",
    tags: ["postgres", "pg", "pool", "timeout", "acquire", "econnreset", "prisma"],
    symptoms:
      "TimeoutError: Knex/pg pool is full; connection acquire exceeded 5000ms during traffic spikes.",
    remediation:
      "Enforce bounded pool max, set idleTimeoutMillis and statement_timeout, ensure client.release() runs in finally blocks, and coalesce concurrent bursts.",
    content:
      "A common leak occurs when an early return or thrown validation error skips client.release(), or when serverless functions instantiate new Pool instances per invocation without singleton caching on globalThis. Wrap query acquisition in try/finally and reuse a module-level singleton pool with max <= 20 and connectionTimeoutMillis <= 5000."
  },
  {
    id: "RB-317",
    title: "Redis Cache Stampede & Thundering Herd on Hot Key Expiry",
    category: "cache_stampede",
    tags: ["redis", "cache", "ttl", "stampede", "jwt", "skew", "latency"],
    symptoms:
      "P99 latency spikes 12x right at TTL boundary; upstream DB CPU hits 98% as hundreds of workers recompute the same key simultaneously.",
    remediation:
      "Add probabilistic early expiration or single-flight in-process promise coalescing plus jittered TTL and stale-while-revalidate fallback.",
    content:
      "When a hot Redis key expires simultaneously for 200+ concurrent requests, every caller misses cache and hits the primary database. Deduplicate inflight refreshes with a keyed Promise map (single-flight) and add +/- 15% random jitter to TTL values."
  },
  {
    id: "RB-412",
    title: "JWT Clock Skew & Key Rotation Grace Window",
    category: "auth_validation",
    tags: ["jwt", "auth", "clock", "nbf", "iat", "jwks", "401"],
    symptoms:
      "Intermittent 401 TokenExpiredError / NotBeforeError across multi-region containers with minor NTP drift.",
    remediation:
      "Configure clockTolerance: 30 seconds in JWT verification and keep previous JWKS kid cached for 10 minutes during rotation.",
    content:
      "Container nodes with 2-5 second NTP drift reject freshly minted tokens from auth services. Always specify clockTolerance >= 30s and wrap verification errors with structured 401 responses."
  },
  {
    id: "RB-508",
    title: "Rate-Limit Storm & Retry Amplification Against Downstream APIs",
    category: "dependency_regression",
    tags: ["429", "rate-limit", "backoff", "jitter", "circuit-breaker", "retry"],
    symptoms:
      "Downstream API returns HTTP 429 Too Many Requests; naive immediate retries amplify load and exhaust worker threads.",
    remediation:
      "Use capped exponential backoff with full jitter, respect Retry-After headers, and open a circuit breaker after consecutive failures.",
    content:
      "Immediate synchronous retries turn transient 429 responses into cascading outages. Implement exponential backoff (base * 2^attempt + random jitter) and respect Retry-After headers before failing gracefully."
  }
];

export const SEED_INCIDENTS: IncidentRecord[] = [
  {
    id: "inc-stripe-hmac",
    key: "INC-4821",
    title: "Billing Webhook 500 Spike: Stripe Signature Verification Failing",
    service: "billing-webhooks",
    severity: "sev1",
    status: "open",
    environment: "production-us-east",
    source: "pagerduty",
    createdAt: "2026-12-04T06:58:00.000Z",
    updatedAt: "2026-12-04T07:05:00.000Z",
    errorRate: "18.4% (5xx)",
    p99Latency: "1,420 ms",
    logs: [
      "[07:01:12Z] ERROR billing-webhooks POST /api/webhooks/stripe 500 1384ms trace=tr_991a",
      "[07:01:12Z] WebhookSignatureVerificationError: No signatures found matching the expected signature for payload. Are you passing the raw request body?",
      "[07:01:14Z] WARN  billing-webhooks JSON.stringify(req.body) normalized payload bytes (len=1842 != raw=1856)",
      "[07:01:19Z] ERROR billing-webhooks Retry queue depth increased to 412 pending invoice.paid events"
    ],
    stackTrace: `WebhookSignatureVerificationError: No signatures found matching the expected signature for payload
    at StripeWebhookVerifier.constructEvent (src/billing/webhookHandler.ts:34:15)
    at handleStripeWebhook (src/billing/webhookHandler.ts:18:24)
    at process.processTicksAndRejections (node:internal/process/task_queues:95:5)`,
    repoContext: [
      {
        path: "src/billing/webhookHandler.ts",
        language: "typescript",
        content: `import { verifyStripeHmac } from "./crypto";
import { enqueueInvoiceSync } from "./queue";

export async function handleStripeWebhook(req: Request): Promise<Response> {
  const sig = req.headers.get("stripe-signature") ?? "";
  // BUG: Parsing JSON and re-stringifying alters key whitespace/escaping, breaking HMAC
  const parsed = await req.json();
  const payloadForVerify = JSON.stringify(parsed);

  const event = verifyStripeHmac(payloadForVerify, sig, process.env.STRIPE_WEBHOOK_SECRET!);
  await enqueueInvoiceSync(event);
  return Response.json({ received: true }, { status: 200 });
}`
      }
    ],
    stages: createDefaultStages(),
    toolTraces: [],
    citations: [],
    totalTokens: 0,
    totalCostUsd: 0
  },
  {
    id: "inc-pg-pool",
    key: "INC-4822",
    title: "Checkout API Pool Exhaustion: Timeout Acquiring Postgres Client",
    service: "checkout-api",
    severity: "sev1",
    status: "open",
    environment: "production-eu-west",
    source: "sentry",
    createdAt: "2026-12-04T07:10:00.000Z",
    updatedAt: "2026-12-04T07:14:00.000Z",
    errorRate: "11.2% (504)",
    p99Latency: "5,180 ms",
    logs: [
      "[07:11:03Z] ERROR checkout-api POST /api/checkout/reserve 504 5012ms",
      "[07:11:03Z] TimeoutError: pool.connect() timed out after 5000ms (active=20, idle=0, waiting=64)",
      "[07:11:08Z] WARN  checkout-api Early return on invalid coupon left connection unreleased",
      "[07:11:15Z] ERROR db-monitor Active connections pinned at 20/20 max pool limit"
    ],
    stackTrace: `TimeoutError: Exceeded 5000ms waiting for Postgres pool client
    at Pool.connect (node_modules/pg-pool/index.js:198:11)
    at reserveInventory (src/checkout/inventoryRepo.ts:14:22)`,
    repoContext: [
      {
        path: "src/checkout/inventoryRepo.ts",
        language: "typescript",
        content: `import { dbPool } from "../db/pool";

export async function reserveInventory(orderId: string, sku: string, coupon?: string) {
  const client = await dbPool.connect();
  const stock = await client.query("SELECT qty FROM inventory WHERE sku = $1 FOR UPDATE", [sku]);
  if (coupon && coupon.startsWith("EXPIRED_")) {
    // BUG: Early return leaks client without calling client.release()
    return { ok: false, reason: "expired_coupon" };
  }
  await client.query("UPDATE inventory SET qty = qty - 1 WHERE sku = $1", [sku]);
  client.release();
  return { ok: true, remaining: stock.rows[0]?.qty - 1 };
}`
      }
    ],
    stages: createDefaultStages(),
    toolTraces: [],
    citations: [],
    totalTokens: 0,
    totalCostUsd: 0
  },
  {
    id: "inc-redis-stampede",
    key: "INC-4823",
    title: "Catalog Gateway Latency Spike: Redis Hot-Key Cache Stampede",
    service: "catalog-gateway",
    severity: "sev2",
    status: "open",
    environment: "production-global",
    source: "github_actions",
    createdAt: "2026-12-04T07:18:00.000Z",
    updatedAt: "2026-12-04T07:20:00.000Z",
    errorRate: "3.7% (503)",
    p99Latency: "2,890 ms",
    logs: [
      "[07:18:40Z] WARN  catalog-gateway Cache miss burst on key catalog:featured:v4 (187 concurrent callers)",
      "[07:18:41Z] ERROR catalog-gateway Primary DB CPU 97% executing identical SELECT * FROM featured_items",
      "[07:18:45Z] INFO  catalog-gateway Fixed TTL=60s caused synchronized global expiry"
    ],
    stackTrace: `ServiceUnavailableError: Upstream catalog query queue saturated (187 concurrent misses)
    at getFeaturedCatalog (src/catalog/cacheLoader.ts:11:19)`,
    repoContext: [
      {
        path: "src/catalog/cacheLoader.ts",
        language: "typescript",
        content: `import { redis } from "../cache/redis";
import { queryFeaturedFromDb } from "./db";

export async function getFeaturedCatalog() {
  const cached = await redis.get("catalog:featured:v4");
  if (cached) return JSON.parse(cached);

  // BUG: No single-flight coalescing & fixed TTL causes thundering herd
  const fresh = await queryFeaturedFromDb();
  await redis.set("catalog:featured:v4", JSON.stringify(fresh), { EX: 60 });
  return fresh;
}`
      }
    ],
    stages: createDefaultStages(),
    toolTraces: [],
    citations: [],
    totalTokens: 0,
    totalCostUsd: 0
  }
];
