import { z } from "zod";

export const AgentStageIdSchema = z.enum([
  "forensics",
  "root_cause_rag",
  "patch_synthesizer",
  "verification_runner",
  "policy_gate",
  "pr_publisher"
]);

export type AgentStageId = z.infer<typeof AgentStageIdSchema>;

export const StageStatusSchema = z.enum([
  "pending",
  "running",
  "retrying",
  "awaiting_approval",
  "completed",
  "failed",
  "skipped"
]);

export type StageStatus = z.infer<typeof StageStatusSchema>;

export const IncidentSeveritySchema = z.enum(["sev1", "sev2", "sev3"]);
export type IncidentSeverity = z.infer<typeof IncidentSeveritySchema>;

export const IncidentStatusSchema = z.enum([
  "open",
  "triaging",
  "awaiting_approval",
  "resolved",
  "rejected",
  "failed"
]);
export type IncidentStatus = z.infer<typeof IncidentStatusSchema>;

export const ProviderModeSchema = z.enum(["replay", "gemini", "openai"]);
export type ProviderMode = z.infer<typeof ProviderModeSchema>;

export const ForensicsOutputSchema = z.object({
  summary: z.string().min(10),
  errorSignature: z.string().min(3),
  affectedService: z.string().min(2),
  suspectedFiles: z.array(z.string()).min(1),
  anomalies: z.array(
    z.object({
      metric: z.string(),
      observed: z.string(),
      baseline: z.string()
    })
  ),
  confidence: z.number().min(0).max(1)
});

export type ForensicsOutput = z.infer<typeof ForensicsOutputSchema>;

export const RootCauseOutputSchema = z.object({
  rootCause: z.string().min(15),
  category: z.enum([
    "config_drift",
    "resource_exhaustion",
    "concurrency_race",
    "auth_validation",
    "cache_stampede",
    "dependency_regression"
  ]),
  evidenceChain: z.array(z.string()).min(2),
  matchedRunbookIds: z.array(z.string()),
  blastRadius: z.enum(["low", "medium", "high"]),
  confidence: z.number().min(0).max(1)
});

export type RootCauseOutput = z.infer<typeof RootCauseOutputSchema>;

export const PatchSynthesizerOutputSchema = z.object({
  title: z.string().min(5),
  strategy: z.string().min(10),
  targetFile: z.string().min(3),
  diff: z.string().min(10),
  linesChanged: z.number().int().nonnegative(),
  touchesCriticalPath: z.boolean(),
  rollbackPlan: z.string().min(8),
  confidence: z.number().min(0).max(1)
});

export type PatchSynthesizerOutput = z.infer<typeof PatchSynthesizerOutputSchema>;

export const VerificationOutputSchema = z.object({
  passed: z.boolean(),
  testsTotal: z.number().int().nonnegative(),
  testsPassed: z.number().int().nonnegative(),
  checks: z.array(
    z.object({
      name: z.string(),
      status: z.enum(["pass", "fail", "warn"]),
      durationMs: z.number().int().nonnegative(),
      detail: z.string()
    })
  ),
  regressionRisk: z.enum(["low", "medium", "high"]),
  summary: z.string()
});

export type VerificationOutput = z.infer<typeof VerificationOutputSchema>;

export interface PolicyEvaluation {
  riskScore: number; // 0..100
  requiresHumanApproval: boolean;
  reasons: string[];
  recommendedAction: "auto_merge_eligible" | "human_review_required" | "block_and_escalate";
}

export interface ToolCallTrace {
  id: string;
  stage: AgentStageId;
  toolName: string;
  args: Record<string, unknown>;
  status: "ok" | "error" | "retrying";
  attempt: number;
  latencyMs: number;
  summary: string;
  error?: string;
  timestamp: string;
}

export interface RagCitation {
  id: string;
  title: string;
  category: string;
  score: number;
  excerpt: string;
}

export interface StageState {
  id: AgentStageId;
  label: string;
  role: string;
  status: StageStatus;
  startedAt?: string;
  completedAt?: string;
  durationMs?: number;
  attempts: number;
  tokensUsed: number;
  estimatedCostUsd: number;
  modelUsed?: string;
  confidence?: number;
  summary?: string;
  output?: unknown;
  error?: string;
}

export interface RepoFileSnippet {
  path: string;
  language: string;
  content: string;
}

export interface IncidentRecord {
  id: string;
  key: string;
  title: string;
  service: string;
  severity: IncidentSeverity;
  status: IncidentStatus;
  environment: string;
  source: "pagerduty" | "sentry" | "github_actions" | "manual";
  createdAt: string;
  updatedAt: string;
  errorRate: string;
  p99Latency: string;
  logs: string[];
  stackTrace: string;
  repoContext: RepoFileSnippet[];
  stages: StageState[];
  toolTraces: ToolCallTrace[];
  citations: RagCitation[];
  policy?: PolicyEvaluation;
  prUrl?: string;
  prNumber?: number;
  revisionFeedback?: string;
  totalTokens: number;
  totalCostUsd: number;
  mttrSeconds?: number;
}

export interface RunbookDoc {
  id: string;
  title: string;
  category: string;
  tags: string[];
  symptoms: string;
  remediation: string;
  content: string;
}

export interface AuditEvent {
  id: string;
  incidentId: string;
  incidentKey: string;
  actor: string;
  action: string;
  detail: string;
  timestamp: string;
}

export interface RunStreamEvent {
  type:
    | "run_started"
    | "stage_update"
    | "tool_trace"
    | "rag_citations"
    | "policy_evaluated"
    | "log_line"
    | "awaiting_approval"
    | "run_completed"
    | "run_failed";
  incidentId: string;
  stage?: AgentStageId;
  data: Record<string, unknown>;
  timestamp: string;
}

export interface RunOptions {
  provider: ProviderMode;
  apiKey?: string;
  injectRateLimit?: boolean;
  autoApproveLowRisk?: boolean;
  revisionFeedback?: string;
}
