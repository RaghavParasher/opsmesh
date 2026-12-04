import { evaluatePatchPolicy } from "@/lib/agents/policy";
import { createDefaultStages } from "@/lib/data/seed";
import { callStructuredAgent } from "@/lib/llm/provider";
import {
  buildReplayForensics,
  buildReplayPatch,
  buildReplayRootCause,
  buildReplayVerification
} from "@/lib/llm/replay";
import {
  appendAuditEvent,
  getIncidentById,
  getStoreSnapshot,
  updateIncident
} from "@/lib/store/incidentStore";
import {
  toolCreatePullRequest,
  toolInspectRepoFile,
  toolQueryTelemetryLogs,
  toolRunSandboxChecks,
  toolSearchRunbooks
} from "@/lib/tools/registry";
import {
  AgentStageId,
  ForensicsOutput,
  ForensicsOutputSchema,
  IncidentRecord,
  PatchSynthesizerOutput,
  PatchSynthesizerOutputSchema,
  RootCauseOutput,
  RootCauseOutputSchema,
  RunOptions,
  RunStreamEvent,
  StageState,
  ToolCallTrace,
  VerificationOutput,
  VerificationOutputSchema
} from "@/lib/types";

type EventEmitter = (event: RunStreamEvent) => void;

function emitEvent(
  emit: EventEmitter | undefined,
  incidentId: string,
  type: RunStreamEvent["type"],
  data: Record<string, unknown>,
  stage?: AgentStageId
) {
  if (!emit) return;
  emit({
    type,
    incidentId,
    stage,
    data,
    timestamp: new Date().toISOString()
  });
}

function patchStageState(
  stages: StageState[],
  stageId: AgentStageId,
  patch: Partial<StageState>
): StageState[] {
  return stages.map((st) => (st.id === stageId ? { ...st, ...patch } : st));
}

function sumTelemetry(stages: StageState[]) {
  return {
    totalTokens: stages.reduce((acc, s) => acc + s.tokensUsed, 0),
    totalCostUsd: Number(stages.reduce((acc, s) => acc + s.estimatedCostUsd, 0).toFixed(6))
  };
}

export async function runIncidentTriage(
  incidentId: string,
  options: RunOptions,
  emit?: EventEmitter
): Promise<IncidentRecord> {
  const initial = getIncidentById(incidentId);
  if (!initial) {
    throw new Error(`Incident ${incidentId} not found`);
  }

  const runStartedAt = Date.now();
  const { runbooks } = getStoreSnapshot();

  let current = updateIncident(incidentId, (inc) => ({
    ...inc,
    status: "triaging",
    stages: createDefaultStages(),
    toolTraces: [],
    citations: [],
    policy: undefined,
    prUrl: undefined,
    prNumber: undefined,
    revisionFeedback: options.revisionFeedback,
    totalTokens: 0,
    totalCostUsd: 0
  }))!;

  emitEvent(emit, incidentId, "run_started", {
    key: current.key,
    provider: options.provider,
    injectRateLimit: Boolean(options.injectRateLimit)
  });

  appendAuditEvent({
    incidentId: current.id,
    incidentKey: current.key,
    actor: `orchestrator (${options.provider})`,
    action: "triage.started",
    detail: options.revisionFeedback
      ? `Re-running remediation with engineer feedback: ${options.revisionFeedback}`
      : `Autonomous 6-stage triage pipeline triggered.`
  });

  const recordToolTrace = (trace: ToolCallTrace) => {
    current = updateIncident(incidentId, (inc) => ({
      ...inc,
      toolTraces: [...inc.toolTraces, trace]
    }))!;
    emitEvent(emit, incidentId, "tool_trace", { trace }, trace.stage);
  };

  const setStage = (stageId: AgentStageId, patch: Partial<StageState>) => {
    current = updateIncident(incidentId, (inc) => {
      const stages = patchStageState(inc.stages, stageId, patch);
      const totals = sumTelemetry(stages);
      return { ...inc, stages, ...totals };
    })!;
    const updatedStage = current.stages.find((s) => s.id === stageId);
    emitEvent(emit, incidentId, "stage_update", { stage: updatedStage }, stageId);
  };

  try {
    // ------------------------------------------------------------------
    // STAGE 1: LOG FORENSICS AGENT
    // ------------------------------------------------------------------
    const s1Start = Date.now();
    setStage("forensics", { status: "running", startedAt: new Date().toISOString() });
    emitEvent(emit, incidentId, "log_line", {
      line: `[Forensics Agent] Querying telemetry logs & stack frames for ${current.service}...`
    });

    const logTool = await toolQueryTelemetryLogs(current);
    recordToolTrace(logTool.trace);

    const forensicsRes = await callStructuredAgent<ForensicsOutput>({
      provider: options.provider,
      apiKey: options.apiKey,
      systemPrompt:
        "You are an SRE Log Forensics Agent. Return strict JSON matching: {summary, errorSignature, affectedService, suspectedFiles: string[], anomalies: [{metric, observed, baseline}], confidence: 0..1}.",
      userPrompt: `Incident: ${current.title}\nService: ${current.service}\nError Rate: ${
        current.errorRate
      }\nLogs:\n${logTool.output.logs.join("\n")}\nStack:\n${logTool.output.stackTrace}`,
      schema: ForensicsOutputSchema,
      replayBuilder: () => buildReplayForensics(current),
      injectRateLimitOnFirstAttempt: Boolean(options.injectRateLimit),
      onRetry: async (attempt, delayMs, err) => {
        setStage("forensics", { status: "retrying", attempts: attempt });
        emitEvent(
          emit,
          incidentId,
          "log_line",
          {
            line: `[Resilience] ${err.message}. Retrying attempt ${attempt + 1} after ${delayMs}ms exponential backoff...`
          },
          "forensics"
        );
        recordToolTrace({
          id: `tr-retry-${Date.now()}`,
          stage: "forensics",
          toolName: "llm_gateway_backoff",
          args: { attempt, delayMs },
          status: "retrying",
          attempt,
          latencyMs: delayMs,
          summary: `429 backoff sleep ${delayMs}ms before retry #${attempt + 1}`,
          error: err.message,
          timestamp: new Date().toISOString()
        });
      }
    });

    setStage("forensics", {
      status: "completed",
      completedAt: new Date().toISOString(),
      durationMs: Date.now() - s1Start,
      attempts: forensicsRes.attempts,
      tokensUsed: forensicsRes.tokensUsed,
      estimatedCostUsd: forensicsRes.estimatedCostUsd,
      modelUsed: forensicsRes.modelUsed,
      confidence: forensicsRes.data.confidence,
      summary: forensicsRes.data.summary,
      output: forensicsRes.data
    });

    // ------------------------------------------------------------------
    // STAGE 2: ROOT-CAUSE RAG AGENT
    // ------------------------------------------------------------------
    const s2Start = Date.now();
    setStage("root_cause_rag", { status: "running", startedAt: new Date().toISOString() });
    emitEvent(emit, incidentId, "log_line", {
      line: `[Diagnostics Agent] Running BM25 retrieval across ${runbooks.length} engineering runbooks...`
    });

    const ragQuery = `${current.title} ${forensicsRes.data.errorSignature} ${current.logs.join(" ")}`;
    const ragTool = await toolSearchRunbooks(ragQuery, runbooks);
    recordToolTrace(ragTool.trace);

    current = updateIncident(incidentId, (inc) => ({
      ...inc,
      citations: ragTool.output
    }))!;
    emitEvent(emit, incidentId, "rag_citations", { citations: ragTool.output }, "root_cause_rag");

    const rootCauseRes = await callStructuredAgent<RootCauseOutput>({
      provider: options.provider,
      apiKey: options.apiKey,
      systemPrompt:
        "You are a Root-Cause Diagnostics Agent. Return strict JSON matching: {rootCause, category: 'config_drift'|'resource_exhaustion'|'concurrency_race'|'auth_validation'|'cache_stampede'|'dependency_regression', evidenceChain: string[], matchedRunbookIds: string[], blastRadius: 'low'|'medium'|'high', confidence: 0..1}.",
      userPrompt: `Forensics: ${JSON.stringify(
        forensicsRes.data
      )}\nMatched Runbooks: ${JSON.stringify(ragTool.output)}\nRepo Files: ${JSON.stringify(
        current.repoContext
      )}`,
      schema: RootCauseOutputSchema,
      replayBuilder: () => buildReplayRootCause(current, ragTool.output)
    });

    setStage("root_cause_rag", {
      status: "completed",
      completedAt: new Date().toISOString(),
      durationMs: Date.now() - s2Start,
      attempts: rootCauseRes.attempts,
      tokensUsed: rootCauseRes.tokensUsed,
      estimatedCostUsd: rootCauseRes.estimatedCostUsd,
      modelUsed: rootCauseRes.modelUsed,
      confidence: rootCauseRes.data.confidence,
      summary: rootCauseRes.data.rootCause,
      output: rootCauseRes.data
    });

    // ------------------------------------------------------------------
    // STAGE 3: PATCH SYNTHESIZER AGENT
    // ------------------------------------------------------------------
    const s3Start = Date.now();
    setStage("patch_synthesizer", { status: "running", startedAt: new Date().toISOString() });
    const targetPath = forensicsRes.data.suspectedFiles[0] ?? current.repoContext[0]?.path ?? "src/handler.ts";

    emitEvent(emit, incidentId, "log_line", {
      line: `[Remediation Agent] Inspecting ${targetPath} and synthesizing minimal unified diff...`
    });

    const inspectTool = await toolInspectRepoFile(current, targetPath);
    recordToolTrace(inspectTool.trace);

    const patchRes = await callStructuredAgent<PatchSynthesizerOutput>({
      provider: options.provider,
      apiKey: options.apiKey,
      systemPrompt:
        "You are a Staff Remediation Engineer Agent. Return strict JSON matching: {title, strategy, targetFile, diff, linesChanged: number, touchesCriticalPath: boolean, rollbackPlan, confidence: 0..1}.",
      userPrompt: `Root Cause: ${JSON.stringify(rootCauseRes.data)}\nSource File (${
        inspectTool.output.path
      }):\n${inspectTool.output.content}\nEngineer Revision Feedback: ${
        options.revisionFeedback || "None"
      }`,
      schema: PatchSynthesizerOutputSchema,
      replayBuilder: () => buildReplayPatch(current, options.revisionFeedback)
    });

    setStage("patch_synthesizer", {
      status: "completed",
      completedAt: new Date().toISOString(),
      durationMs: Date.now() - s3Start,
      attempts: patchRes.attempts,
      tokensUsed: patchRes.tokensUsed,
      estimatedCostUsd: patchRes.estimatedCostUsd,
      modelUsed: patchRes.modelUsed,
      confidence: patchRes.data.confidence,
      summary: patchRes.data.title,
      output: patchRes.data
    });

    // ------------------------------------------------------------------
    // STAGE 4: VERIFICATION RUNNER AGENT
    // ------------------------------------------------------------------
    const s4Start = Date.now();
    setStage("verification_runner", { status: "running", startedAt: new Date().toISOString() });
    emitEvent(emit, incidentId, "log_line", {
      line: `[QA Sandbox Agent] Running typecheck & regression harness against ${patchRes.data.targetFile}...`
    });

    const sandboxTool = await toolRunSandboxChecks(
      patchRes.data.targetFile,
      patchRes.data.diff
    );
    recordToolTrace(sandboxTool.trace);

    const verificationRes = await callStructuredAgent<VerificationOutput>({
      provider: options.provider,
      apiKey: options.apiKey,
      systemPrompt:
        "You are a Verification Runner Agent. Return strict JSON matching: {passed: boolean, testsTotal: number, testsPassed: number, checks: [{name, status: 'pass'|'fail'|'warn', durationMs: number, detail}], regressionRisk: 'low'|'medium'|'high', summary}.",
      userPrompt: `Patch: ${JSON.stringify(patchRes.data)}\nSandbox Pre-check: ${JSON.stringify(
        sandboxTool.output
      )}`,
      schema: VerificationOutputSchema,
      replayBuilder: () => buildReplayVerification(current, patchRes.data)
    });

    setStage("verification_runner", {
      status: "completed",
      completedAt: new Date().toISOString(),
      durationMs: Date.now() - s4Start,
      attempts: verificationRes.attempts,
      tokensUsed: verificationRes.tokensUsed,
      estimatedCostUsd: verificationRes.estimatedCostUsd,
      modelUsed: verificationRes.modelUsed,
      confidence: verificationRes.data.passed ? 0.98 : 0.4,
      summary: verificationRes.data.summary,
      output: verificationRes.data
    });

    // ------------------------------------------------------------------
    // STAGE 5: BLAST-RADIUS GOVERNANCE POLICY GATE
    // ------------------------------------------------------------------
    const s5Start = Date.now();
    setStage("policy_gate", { status: "running", startedAt: new Date().toISOString() });

    const policy = evaluatePatchPolicy({
      severity: current.severity,
      rootCause: rootCauseRes.data,
      patch: patchRes.data,
      verification: verificationRes.data,
      autoApproveLowRisk: options.autoApproveLowRisk
    });

    current = updateIncident(incidentId, (inc) => ({
      ...inc,
      policy
    }))!;

    setStage("policy_gate", {
      status: "completed",
      completedAt: new Date().toISOString(),
      durationMs: Date.now() - s5Start,
      attempts: 1,
      tokensUsed: 0,
      estimatedCostUsd: 0,
      modelUsed: "deterministic-policy-v1",
      confidence: 1,
      summary: `Risk score ${policy.riskScore}/100 -> ${policy.recommendedAction}`,
      output: policy
    });

    emitEvent(emit, incidentId, "policy_evaluated", { policy }, "policy_gate");

    // ------------------------------------------------------------------
    // STAGE 6: HITL GATE OR AUTO PR PUBLICATION
    // ------------------------------------------------------------------
    if (policy.requiresHumanApproval) {
      setStage("pr_publisher", {
        status: "awaiting_approval",
        summary: "Paused at HITL gate awaiting engineer sign-off before opening PR."
      });
      current = updateIncident(incidentId, (inc) => ({
        ...inc,
        status: "awaiting_approval"
      }))!;

      appendAuditEvent({
        incidentId: current.id,
        incidentKey: current.key,
        actor: "policy_gate",
        action: "hitl.approval_requested",
        detail: `Risk ${policy.riskScore}/100 (${policy.reasons[0]}). Awaiting engineer approval.`
      });

      emitEvent(
        emit,
        incidentId,
        "awaiting_approval",
        { policy, incident: current },
        "pr_publisher"
      );
      return current;
    }

    return await executePrPublication(current.id, "auto_policy_approved", runStartedAt, emit);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    current = updateIncident(incidentId, (inc) => ({
      ...inc,
      status: "failed",
      stages: inc.stages.map((st) =>
        st.status === "running" || st.status === "retrying"
          ? { ...st, status: "failed", error: message, completedAt: new Date().toISOString() }
          : st
      )
    }))!;

    appendAuditEvent({
      incidentId: current.id,
      incidentKey: current.key,
      actor: "orchestrator",
      action: "triage.failed",
      detail: message
    });

    emitEvent(emit, incidentId, "run_failed", { error: message });
    return current;
  }
}

async function executePrPublication(
  incidentId: string,
  actor: string,
  runStartedAtMs?: number,
  emit?: EventEmitter
): Promise<IncidentRecord> {
  const inc = getIncidentById(incidentId);
  if (!inc) throw new Error(`Incident ${incidentId} not found`);

  const s6Start = Date.now();
  const patchStage = inc.stages.find((s) => s.id === "patch_synthesizer");
  const patchData = patchStage?.output as PatchSynthesizerOutput | undefined;
  const title = patchData?.title ?? `Fix ${inc.key}: ${inc.title}`;
  const targetFile = patchData?.targetFile ?? inc.repoContext[0]?.path ?? "src/handler.ts";

  const updatedStages = patchStageState(inc.stages, "pr_publisher", {
    status: "running",
    startedAt: new Date().toISOString()
  });
  updateIncident(incidentId, (curr) => ({ ...curr, stages: updatedStages }));

  const prTool = await toolCreatePullRequest(inc, title, targetFile);
  const completedAt = new Date().toISOString();
  const elapsedSeconds = runStartedAtMs
    ? Math.max(1, Math.round((Date.now() - runStartedAtMs) / 1000))
    : Math.max(
        2,
        Math.round(
          inc.stages.reduce((acc, s) => acc + (s.durationMs ?? 0), 0) / 1000
        )
      );

  const finalRecord = updateIncident(incidentId, (curr) => {
    const stages = patchStageState(curr.stages, "pr_publisher", {
      status: "completed",
      completedAt,
      durationMs: Date.now() - s6Start,
      attempts: 1,
      tokensUsed: 0,
      estimatedCostUsd: 0,
      modelUsed: "github-pr-tool",
      confidence: 1,
      summary: `Opened PR #${prTool.output.prNumber} targeting main`,
      output: prTool.output
    });
    return {
      ...curr,
      status: "resolved",
      prNumber: prTool.output.prNumber,
      prUrl: prTool.output.prUrl,
      mttrSeconds: elapsedSeconds,
      toolTraces: [...curr.toolTraces, prTool.trace],
      stages
    };
  })!;

  appendAuditEvent({
    incidentId: finalRecord.id,
    incidentKey: finalRecord.key,
    actor,
    action: "pr.published",
    detail: `PR #${prTool.output.prNumber} published (${prTool.output.prUrl}).`
  });

  emitEvent(emit, incidentId, "tool_trace", { trace: prTool.trace }, "pr_publisher");
  emitEvent(
    emit,
    incidentId,
    "run_completed",
    { incident: finalRecord, prUrl: prTool.output.prUrl, prNumber: prTool.output.prNumber },
    "pr_publisher"
  );
  return finalRecord;
}

export async function approveIncidentPatch(
  incidentId: string,
  actor = "oncall-engineer"
): Promise<IncidentRecord> {
  return executePrPublication(incidentId, actor);
}

export function rejectIncidentPatch(
  incidentId: string,
  reason: string,
  actor = "oncall-engineer"
): IncidentRecord {
  const updated = updateIncident(incidentId, (inc) => ({
    ...inc,
    status: "rejected",
    revisionFeedback: reason,
    stages: patchStageState(inc.stages, "pr_publisher", {
      status: "skipped",
      summary: `Rejected by ${actor}: ${reason}`
    })
  }));
  if (!updated) throw new Error(`Incident ${incidentId} not found`);

  appendAuditEvent({
    incidentId: updated.id,
    incidentKey: updated.key,
    actor,
    action: "patch.rejected",
    detail: reason
  });

  return updated;
}
