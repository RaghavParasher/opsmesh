"use client";

import React, { useMemo, useState } from "react";
import {
  Activity,
  AlertOctagon,
  BookOpen,
  Check,
  CheckCircle2,
  Code2,
  Cpu,
  Download,
  ExternalLink,
  Flame,
  GitPullRequest,
  History,
  KeyRound,
  Layers,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  Wrench,
  XCircle
} from "lucide-react";
import { AgentDagPipeline } from "@/components/AgentDagPipeline";
import { ArchitectureDrawer } from "@/components/ArchitectureDrawer";
import { DiffViewer } from "@/components/DiffViewer";
import { NewIncidentModal } from "@/components/NewIncidentModal";
import {
  AgentStageId,
  AuditEvent,
  ForensicsOutput,
  IncidentRecord,
  PatchSynthesizerOutput,
  ProviderMode,
  RootCauseOutput,
  RunbookDoc,
  RunStreamEvent,
  VerificationOutput
} from "@/lib/types";

interface OpsMeshWorkbenchProps {
  initialIncidents: IncidentRecord[];
  initialRunbooks: RunbookDoc[];
  initialAuditLog: AuditEvent[];
}

type WorkspaceTab = "triage" | "traces" | "context" | "knowledge";

function statusPill(status: IncidentRecord["status"]) {
  switch (status) {
    case "open":
      return "border-slate-700 bg-slate-800/80 text-slate-300";
    case "triaging":
      return "border-cyan-500/40 bg-cyan-500/15 text-cyan-300";
    case "awaiting_approval":
      return "border-amber-500/50 bg-amber-500/15 text-amber-300";
    case "resolved":
      return "border-emerald-500/40 bg-emerald-500/15 text-emerald-300";
    case "rejected":
      return "border-rose-500/40 bg-rose-500/15 text-rose-300";
    case "failed":
      return "border-rose-500/60 bg-rose-500/20 text-rose-200";
  }
}

function severityBadge(severity: IncidentRecord["severity"]) {
  if (severity === "sev1") {
    return "border-rose-500/40 bg-rose-500/15 text-rose-300";
  }
  if (severity === "sev2") {
    return "border-amber-500/40 bg-amber-500/15 text-amber-300";
  }
  return "border-sky-500/40 bg-sky-500/15 text-sky-300";
}

export function OpsMeshWorkbench({
  initialIncidents,
  initialRunbooks,
  initialAuditLog
}: OpsMeshWorkbenchProps) {
  const [incidents, setIncidents] = useState<IncidentRecord[]>(initialIncidents);
  const [runbooks, setRunbooks] = useState<RunbookDoc[]>(initialRunbooks);
  const [auditLog, setAuditLog] = useState<AuditEvent[]>(initialAuditLog);
  const [selectedId, setSelectedId] = useState<string>(initialIncidents[0]?.id ?? "");
  const [selectedStage, setSelectedStage] = useState<AgentStageId | null>("patch_synthesizer");
  const [activeTab, setActiveTab] = useState<WorkspaceTab>("triage");

  // Execution settings
  const [provider, setProvider] = useState<ProviderMode>("replay");
  const [apiKey, setApiKey] = useState("");
  const [injectRateLimit, setInjectRateLimit] = useState(false);
  const [autoApproveLowRisk, setAutoApproveLowRisk] = useState(false);

  // Live streaming state
  const [runningIncidentId, setRunningIncidentId] = useState<string | null>(null);
  const [streamLogs, setStreamLogs] = useState<string[]>([]);
  const [revisionInput, setRevisionInput] = useState("");
  const [showRevisionBox, setShowRevisionBox] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);

  // Modals & search
  const [newModalOpen, setNewModalOpen] = useState(false);
  const [archOpen, setArchOpen] = useState(false);
  const [runbookFilter, setRunbookFilter] = useState("");

  const selectedIncident = useMemo(
    () => incidents.find((i) => i.id === selectedId) ?? incidents[0],
    [incidents, selectedId]
  );

  const metrics = useMemo(() => {
    const resolved = incidents.filter((i) => i.status === "resolved");
    const totalTokens = incidents.reduce((sum, i) => sum + i.totalTokens, 0);
    const avgMttr =
      resolved.length > 0
        ? Math.round(
            resolved.reduce((sum, i) => sum + (i.mttrSeconds ?? 4), 0) / resolved.length
          )
        : null;
    return {
      total: incidents.length,
      resolvedCount: resolved.length,
      awaitingCount: incidents.filter((i) => i.status === "awaiting_approval").length,
      totalTokens,
      avgMttr
    };
  }, [incidents]);

  async function refreshStore(selectNewest = false) {
    const res = await fetch("/api/incidents", { cache: "no-store" });
    if (!res.ok) return;
    const data = await res.json();
    setIncidents(data.incidents);
    setRunbooks(data.runbooks);
    setAuditLog(data.auditLog);
    if (selectNewest && data.incidents[0]?.id) {
      setSelectedId(data.incidents[0].id);
    }
  }

  async function handleResetDemo() {
    setActionBusy(true);
    try {
      const res = await fetch("/api/incidents", { method: "DELETE" });
      if (res.ok) {
        const data = await res.json();
        setIncidents(data.incidents);
        setRunbooks(data.runbooks);
        setAuditLog(data.auditLog);
        setSelectedId(data.incidents[0]?.id ?? "");
        setStreamLogs([]);
      }
    } finally {
      setActionBusy(false);
    }
  }

  async function triggerTriageRun(revisionFeedback?: string) {
    if (!selectedIncident || runningIncidentId) return;
    const targetId = selectedIncident.id;
    setRunningIncidentId(targetId);
    setShowRevisionBox(false);
    setActiveTab("triage");
    setStreamLogs([
      `[${new Date().toLocaleTimeString()}] Dispatching multi-agent DAG for ${selectedIncident.key} (${provider} mode)...`
    ]);

    try {
      const res = await fetch(`/api/incidents/${targetId}/run`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider,
          apiKey: apiKey.trim() || undefined,
          injectRateLimit,
          autoApproveLowRisk,
          revisionFeedback
        })
      });

      if (!res.ok || !res.body) {
        throw new Error(`Run failed with HTTP ${res.status}`);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const frames = buffer.split("\n\n");
        buffer = frames.pop() ?? "";

        for (const frame of frames) {
          const line = frame
            .split("\n")
            .find((l) => l.startsWith("data: "));
          if (!line) continue;
          const event = JSON.parse(line.slice(6)) as RunStreamEvent;
          applyStreamEvent(event);
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setStreamLogs((prev) => [...prev, `[ERROR] ${msg}`]);
    } finally {
      setRunningIncidentId(null);
      await refreshStore();
    }
  }

  function applyStreamEvent(event: RunStreamEvent) {
    const timeLabel = new Date(event.timestamp).toLocaleTimeString();

    if (event.type === "log_line" && typeof event.data.line === "string") {
      setStreamLogs((prev) => [...prev, `[${timeLabel}] ${event.data.line}`]);
    }

    if (event.type === "stage_update" && event.data.stage) {
      const updatedStage = event.data.stage as IncidentRecord["stages"][number];
      setSelectedStage(updatedStage.id);
      setIncidents((prev) =>
        prev.map((inc) => {
          if (inc.id !== event.incidentId) return inc;
          const stages = inc.stages.map((s) =>
            s.id === updatedStage.id ? updatedStage : s
          );
          return {
            ...inc,
            status: "triaging",
            stages,
            totalTokens: stages.reduce((a, s) => a + s.tokensUsed, 0),
            totalCostUsd: Number(
              stages.reduce((a, s) => a + s.estimatedCostUsd, 0).toFixed(6)
            )
          };
        })
      );
      if (updatedStage.status === "completed") {
        setStreamLogs((prev) => [
          ...prev,
          `[${timeLabel}] Stage [${updatedStage.label}] completed in ${updatedStage.durationMs ?? 0}ms (${updatedStage.tokensUsed} tokens).`
        ]);
      }
    }

    if (event.type === "tool_trace" && event.data.trace) {
      const trace = event.data.trace as IncidentRecord["toolTraces"][number];
      setIncidents((prev) =>
        prev.map((inc) =>
          inc.id === event.incidentId
            ? { ...inc, toolTraces: [...inc.toolTraces, trace] }
            : inc
        )
      );
      setStreamLogs((prev) => [
        ...prev,
        `[${timeLabel}] Tool ${trace.toolName} (${trace.latencyMs}ms): ${trace.summary}`
      ]);
    }

    if (event.type === "rag_citations" && Array.isArray(event.data.citations)) {
      const citations = event.data.citations as IncidentRecord["citations"];
      setIncidents((prev) =>
        prev.map((inc) =>
          inc.id === event.incidentId ? { ...inc, citations } : inc
        )
      );
    }

    if (event.type === "policy_evaluated" && event.data.policy) {
      const policy = event.data.policy as IncidentRecord["policy"];
      setIncidents((prev) =>
        prev.map((inc) =>
          inc.id === event.incidentId ? { ...inc, policy } : inc
        )
      );
      if (policy) {
        setStreamLogs((prev) => [
          ...prev,
          `[${timeLabel}] Policy Gate: Risk ${policy.riskScore}/100 -> ${policy.recommendedAction}`
        ]);
      }
    }

    if (event.type === "awaiting_approval") {
      setStreamLogs((prev) => [
        ...prev,
        `[${timeLabel}] Paused at HITL Approval Gate. Ready for engineer sign-off.`
      ]);
      setIncidents((prev) =>
        prev.map((inc) =>
          inc.id === event.incidentId ? { ...inc, status: "awaiting_approval" } : inc
        )
      );
    }

    if (event.type === "run_completed") {
      setStreamLogs((prev) => [
        ...prev,
        `[${timeLabel}] Pipeline resolved! PR #${String(event.data.prNumber)} published.`
      ]);
    }

    if (event.type === "run_failed") {
      setStreamLogs((prev) => [
        ...prev,
        `[${timeLabel}] Pipeline failed: ${String(event.data.error)}`
      ]);
    }
  }

  async function handleHitlAction(action: "approve" | "reject" | "reset", reason?: string) {
    if (!selectedIncident) return;
    setActionBusy(true);
    try {
      const res = await fetch(`/api/incidents/${selectedIncident.id}/approve`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, reason })
      });
      if (res.ok) {
        await refreshStore();
      }
    } finally {
      setActionBusy(false);
    }
  }

  function exportPostmortem() {
    if (!selectedIncident) return;
    const forensics = selectedIncident.stages.find((s) => s.id === "forensics")
      ?.output as ForensicsOutput | undefined;
    const rootCause = selectedIncident.stages.find((s) => s.id === "root_cause_rag")
      ?.output as RootCauseOutput | undefined;
    const patch = selectedIncident.stages.find((s) => s.id === "patch_synthesizer")
      ?.output as PatchSynthesizerOutput | undefined;

    const md = `# Postmortem & Remediation Report: ${selectedIncident.key}

- **Title**: ${selectedIncident.title}
- **Service**: ${selectedIncident.service} (${selectedIncident.environment})
- **Severity**: ${selectedIncident.severity.toUpperCase()}
- **Status**: ${selectedIncident.status}
- **PR**: ${selectedIncident.prUrl ?? "Pending approval"}
- **Tokens / Cost**: ${selectedIncident.totalTokens} tokens ($${selectedIncident.totalCostUsd.toFixed(5)})

## 1. Forensics Summary
${forensics?.summary ?? "Not yet analyzed."}

## 2. Root Cause Analysis
${rootCause?.rootCause ?? "Not yet diagnosed."}

### Cited Runbooks (BM25)
${
  selectedIncident.citations.length > 0
    ? selectedIncident.citations
        .map((c) => `- **${c.id}** (score ${c.score}): ${c.title}`)
        .join("\n")
    : "- None"
}

## 3. Synthesized Patch
\`\`\`diff
${patch?.diff ?? "// No diff generated"}
\`\`\`

## 4. Rollback Plan
${patch?.rollbackPlan ?? "N/A"}
`;

    const blob = new Blob([md], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${selectedIncident.key}-postmortem.md`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const forensicsOut = selectedIncident?.stages.find((s) => s.id === "forensics")
    ?.output as ForensicsOutput | undefined;
  const rootCauseOut = selectedIncident?.stages.find((s) => s.id === "root_cause_rag")
    ?.output as RootCauseOutput | undefined;
  const patchOut = selectedIncident?.stages.find((s) => s.id === "patch_synthesizer")
    ?.output as PatchSynthesizerOutput | undefined;
  const verifyOut = selectedIncident?.stages.find((s) => s.id === "verification_runner")
    ?.output as VerificationOutput | undefined;
  const inspectedStage = selectedIncident?.stages.find((s) => s.id === selectedStage);

  const filteredRunbooks = useMemo(() => {
    const q = runbookFilter.trim().toLowerCase();
    if (!q) return runbooks;
    return runbooks.filter(
      (rb) =>
        rb.title.toLowerCase().includes(q) ||
        rb.id.toLowerCase().includes(q) ||
        rb.tags.some((t) => t.toLowerCase().includes(q)) ||
        rb.content.toLowerCase().includes(q)
    );
  }, [runbooks, runbookFilter]);

  return (
    <div className="min-h-screen flex flex-col bg-surface-0 text-slate-100">
      {/* Top Control Plane Header */}
      <header className="sticky top-0 z-30 border-b border-slate-800/90 bg-surface-1/95 backdrop-blur">
        <div className="mx-auto flex max-w-[1520px] flex-wrap items-center justify-between gap-3 px-4 py-2.5">
          <div className="flex items-center gap-3">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-cyan-400 to-emerald-400 text-slate-950 font-bold shadow">
              <Cpu className="h-4 w-4" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-sm font-bold tracking-tight text-white">
                  OpsMesh
                </span>
                <span className="rounded-full border border-cyan-500/30 bg-cyan-500/10 px-2 py-0.5 text-[10px] font-medium text-cyan-300">
                  Autonomous SRE Control Plane
                </span>
              </div>
              <p className="text-[11px] text-slate-400">
                Multi-Agent Incident Forensics, BM25 Runbook RAG & Verified PR Synthesis
              </p>
            </div>
          </div>

          {/* Live Metrics Strip */}
          <div className="hidden xl:flex items-center gap-4 rounded-lg border border-slate-800 bg-surface-0/70 px-3.5 py-1.5 text-xs">
            <div>
              <span className="text-slate-500">Resolved: </span>
              <span className="font-mono font-semibold text-emerald-400">
                {metrics.resolvedCount}/{metrics.total}
              </span>
            </div>
            <div className="h-3 w-px bg-slate-800" />
            <div>
              <span className="text-slate-500">HITL Queue: </span>
              <span className="font-mono font-semibold text-amber-300">
                {metrics.awaitingCount}
              </span>
            </div>
            <div className="h-3 w-px bg-slate-800" />
            <div>
              <span className="text-slate-500">Avg MTTR: </span>
              <span className="font-mono font-semibold text-cyan-300">
                {metrics.avgMttr ? `${metrics.avgMttr}s` : "--"}
              </span>
            </div>
            <div className="h-3 w-px bg-slate-800" />
            <div>
              <span className="text-slate-500">Tokens: </span>
              <span className="font-mono font-semibold text-slate-200">
                {metrics.totalTokens.toLocaleString()}
              </span>
            </div>
          </div>

          {/* Controls */}
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <div className="flex items-center gap-1.5 rounded-lg border border-slate-800 bg-surface-0 px-2.5 py-1.5">
              <span className="text-slate-500">Model:</span>
              <select
                value={provider}
                onChange={(e) => setProvider(e.target.value as ProviderMode)}
                className="bg-transparent font-medium text-slate-200 focus:outline-none"
              >
                <option value="replay" className="bg-surface-1">
                  Replay Engine (No Key)
                </option>
                <option value="gemini" className="bg-surface-1">
                  Gemini Live API
                </option>
                <option value="openai" className="bg-surface-1">
                  OpenAI Live API
                </option>
              </select>
            </div>

            {provider !== "replay" && (
              <div className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-surface-0 px-2.5 py-1.5">
                <KeyRound className="h-3.5 w-3.5 text-amber-400" />
                <input
                  type="password"
                  placeholder={`${provider} API key (optional if .env set)`}
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  className="w-44 bg-transparent text-xs text-slate-200 placeholder:text-slate-600 focus:outline-none"
                />
              </div>
            )}

            <button
              type="button"
              onClick={() => setInjectRateLimit((v) => !v)}
              title="Simulate HTTP 429 rate-limit fault to observe exponential backoff recovery"
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 font-medium transition ${
                injectRateLimit
                  ? "border-amber-500/60 bg-amber-500/15 text-amber-300"
                  : "border-slate-800 bg-surface-0 text-slate-400 hover:text-slate-200"
              }`}
            >
              <Flame className="h-3.5 w-3.5" />
              429 Chaos: {injectRateLimit ? "ON" : "OFF"}
            </button>

            <button
              type="button"
              onClick={() => setNewModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-surface-2 px-2.5 py-1.5 font-medium text-slate-200 hover:border-slate-600"
            >
              <Plus className="h-3.5 w-3.5 text-cyan-400" />
              New Incident
            </button>

            <button
              type="button"
              onClick={() => setArchOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-surface-2 px-2.5 py-1.5 font-medium text-slate-200 hover:border-slate-600"
            >
              <Layers className="h-3.5 w-3.5 text-violet-400" />
              Architecture
            </button>

            <button
              type="button"
              onClick={handleResetDemo}
              disabled={actionBusy || Boolean(runningIncidentId)}
              title="Reset all demo incidents"
              className="inline-flex items-center gap-1 rounded-lg border border-slate-800 bg-surface-0 px-2.5 py-1.5 text-slate-400 hover:text-slate-200 disabled:opacity-50"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Split Workspace */}
      <div className="mx-auto grid w-full max-w-[1520px] flex-1 grid-cols-1 gap-4 p-4 lg:grid-cols-12">
        {/* Left Incident Queue */}
        <aside className="lg:col-span-3 space-y-3">
          <div className="rounded-xl border border-slate-800/90 bg-surface-1 p-3">
            <div className="mb-2.5 flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Production Queue ({incidents.length})
              </span>
              <span className="text-[11px] text-slate-500">Live Telemetry</span>
            </div>

            <div className="space-y-2">
              {incidents.map((inc) => {
                const active = inc.id === selectedIncident?.id;
                return (
                  <button
                    key={inc.id}
                    type="button"
                    onClick={() => setSelectedId(inc.id)}
                    className={`w-full rounded-lg border p-3 text-left transition ${
                      active
                        ? "border-cyan-500/60 bg-cyan-500/5"
                        : "border-slate-800/90 bg-surface-2/40 hover:border-slate-700"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono text-[11px] font-semibold text-slate-300">
                          {inc.key}
                        </span>
                        <span
                          className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold uppercase ${severityBadge(
                            inc.severity
                          )}`}
                        >
                          {inc.severity}
                        </span>
                      </div>
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-medium uppercase ${statusPill(
                          inc.status
                        )}`}
                      >
                        {inc.status.replace("_", " ")}
                      </span>
                    </div>

                    <div className="mt-1.5 text-xs font-medium text-slate-100 line-clamp-2">
                      {inc.title}
                    </div>

                    <div className="mt-2 flex items-center justify-between text-[11px] font-mono text-slate-400">
                      <span>{inc.service}</span>
                      <span className="text-rose-300">{inc.errorRate}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Governance Policy Toggle Card */}
          <div className="rounded-xl border border-slate-800/90 bg-surface-1 p-3.5 text-xs space-y-2.5">
            <div className="flex items-center gap-2 font-semibold text-slate-200">
              <ShieldCheck className="h-4 w-4 text-emerald-400" />
              Autonomous Policy Controls
            </div>
            <label className="flex items-center justify-between gap-2 text-slate-400 cursor-pointer">
              <span>Auto-merge low-risk patches (score &lt; 35)</span>
              <input
                type="checkbox"
                checked={autoApproveLowRisk}
                onChange={(e) => setAutoApproveLowRisk(e.target.checked)}
                className="h-4 w-4 accent-cyan-400"
              />
            </label>
            <p className="text-[11px] leading-relaxed text-slate-500">
              SEV-1 incidents or patches touching critical execution paths pause automatically at
              the HITL Gate for engineer approval.
            </p>
          </div>
        </aside>

        {/* Right Primary Investigation & Orchestration Canvas */}
        {selectedIncident && (
          <main className="lg:col-span-9 space-y-4">
            {/* Selected Incident Banner */}
            <div className="rounded-xl border border-slate-800/90 bg-surface-1 p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-bold text-cyan-300">
                      {selectedIncident.key}
                    </span>
                    <span
                      className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold uppercase ${severityBadge(
                        selectedIncident.severity
                      )}`}
                    >
                      {selectedIncident.severity}
                    </span>
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[10px] font-medium uppercase ${statusPill(
                        selectedIncident.status
                      )}`}
                    >
                      {selectedIncident.status.replace("_", " ")}
                    </span>
                    <span className="text-xs text-slate-400">
                      {selectedIncident.service} · {selectedIncident.environment}
                    </span>
                  </div>
                  <h1 className="text-base font-semibold text-white">
                    {selectedIncident.title}
                  </h1>
                  <div className="flex flex-wrap items-center gap-4 text-xs font-mono text-slate-400">
                    <span>
                      Error Rate:{" "}
                      <strong className="text-rose-300">{selectedIncident.errorRate}</strong>
                    </span>
                    <span>
                      P99 Latency:{" "}
                      <strong className="text-amber-300">{selectedIncident.p99Latency}</strong>
                    </span>
                    <span>
                      Tokens:{" "}
                      <strong className="text-slate-200">
                        {selectedIncident.totalTokens}
                      </strong>
                    </span>
                    <span>
                      Est. Cost:{" "}
                      <strong className="text-emerald-300">
                        ${selectedIncident.totalCostUsd.toFixed(5)}
                      </strong>
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {selectedIncident.status !== "open" && (
                    <button
                      type="button"
                      onClick={() => handleHitlAction("reset")}
                      disabled={actionBusy || Boolean(runningIncidentId)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-surface-2 px-3 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800 disabled:opacity-50"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Reset
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={exportPostmortem}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-surface-2 px-3 py-2 text-xs font-medium text-slate-200 hover:border-slate-600"
                  >
                    <Download className="h-3.5 w-3.5 text-slate-400" />
                    Export Postmortem
                  </button>

                  <button
                    type="button"
                    onClick={() => triggerTriageRun()}
                    disabled={Boolean(runningIncidentId)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-500 px-4 py-2 text-xs font-semibold text-slate-950 shadow-lg shadow-cyan-500/15 hover:bg-cyan-400 disabled:opacity-60"
                  >
                    {runningIncidentId === selectedIncident.id ? (
                      <>
                        <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                        Agents Running...
                      </>
                    ) : (
                      <>
                        <Play className="h-3.5 w-3.5 fill-current" />
                        {selectedIncident.status === "open"
                          ? "Run Autonomous Triage"
                          : "Re-run Triage"}
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>

            {/* 6-Stage DAG Visualization */}
            <AgentDagPipeline
              stages={selectedIncident.stages}
              selectedStage={selectedStage}
              onSelectStage={(id) => setSelectedStage(id)}
            />

            {/* HITL Approval Gate Banner */}
            {selectedIncident.status === "awaiting_approval" && selectedIncident.policy && (
              <div className="rounded-xl border border-amber-500/50 bg-amber-500/10 p-4">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2 text-sm font-semibold text-amber-200">
                      <ShieldAlert className="h-4 w-4 text-amber-400" />
                      Human-in-the-Loop Governance Gate (Blast-Radius Score:{" "}
                      {selectedIncident.policy.riskScore}/100)
                    </div>
                    <ul className="space-y-1 text-xs text-amber-100/80 list-disc list-inside">
                      {selectedIncident.policy.reasons.map((r, i) => (
                        <li key={i}>{r}</li>
                      ))}
                    </ul>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setShowRevisionBox((v) => !v)}
                      disabled={actionBusy}
                      className="rounded-lg border border-amber-400/40 bg-surface-1 px-3 py-2 text-xs font-medium text-amber-200 hover:bg-surface-2"
                    >
                      Request Revision
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        handleHitlAction("reject", "Rejected by on-call engineer during review")
                      }
                      disabled={actionBusy}
                      className="inline-flex items-center gap-1 rounded-lg border border-rose-500/40 bg-rose-500/15 px-3 py-2 text-xs font-medium text-rose-200 hover:bg-rose-500/25"
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      Reject
                    </button>
                    <button
                      type="button"
                      onClick={() => handleHitlAction("approve")}
                      disabled={actionBusy}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
                    >
                      <Check className="h-3.5 w-3.5" />
                      Approve & Publish PR
                    </button>
                  </div>
                </div>

                {showRevisionBox && (
                  <div className="mt-3 flex flex-wrap gap-2 border-t border-amber-500/30 pt-3">
                    <input
                      value={revisionInput}
                      onChange={(e) => setRevisionInput(e.target.value)}
                      placeholder="Give Patch Synthesizer specific feedback (e.g. add structured metric counter on catch block)..."
                      className="flex-1 rounded-lg border border-amber-500/40 bg-surface-0 px-3 py-2 text-xs text-slate-100 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        triggerTriageRun(
                          revisionInput.trim() || "Add structured error counter & unit guard"
                        )
                      }
                      className="rounded-lg bg-amber-400 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-amber-300"
                    >
                      Re-synthesize Patch
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Resolved PR Banner */}
            {selectedIncident.status === "resolved" && selectedIncident.prUrl && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-xs">
                <div className="flex items-center gap-2.5 text-emerald-200">
                  <GitPullRequest className="h-4 w-4 text-emerald-400" />
                  <span>
                    <strong>PR #{selectedIncident.prNumber} published</strong> —{" "}
                    {selectedIncident.mttrSeconds
                      ? `Autonomous triage completed in ${selectedIncident.mttrSeconds}s`
                      : "Verified and ready for merge"}
                  </span>
                </div>
                <span className="inline-flex items-center gap-1 font-mono text-emerald-300">
                  {selectedIncident.prUrl}
                  <ExternalLink className="h-3 w-3" />
                </span>
              </div>
            )}

            {/* Tab Bar */}
            <div className="flex flex-wrap items-center gap-1 border-b border-slate-800">
              {[
                { id: "triage", label: "Triage & Remediation", icon: Activity },
                { id: "traces", label: `Tool Traces & Stream (${selectedIncident.toolTraces.length})`, icon: Wrench },
                { id: "context", label: "Logs & Source Context", icon: Code2 },
                { id: "knowledge", label: "Runbooks & Audit Ledger", icon: BookOpen }
              ].map((tab) => {
                const Icon = tab.icon;
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id as WorkspaceTab)}
                    className={`inline-flex items-center gap-1.5 border-b-2 px-3.5 py-2.5 text-xs font-medium transition ${
                      active
                        ? "border-cyan-400 text-cyan-300"
                        : "border-transparent text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {/* TAB 1: TRIAGE & REMEDIATION */}
            {activeTab === "triage" && (
              <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
                <div className="xl:col-span-8 space-y-4">
                  {/* Empty state before first run */}
                  {!forensicsOut && runningIncidentId !== selectedIncident.id && (
                    <div className="rounded-xl border border-dashed border-slate-700 bg-surface-1/60 p-8 text-center">
                      <Cpu className="mx-auto h-8 w-8 text-cyan-400/80" />
                      <h3 className="mt-3 text-sm font-semibold text-slate-200">
                        Ready for Autonomous Multi-Agent Triage
                      </h3>
                      <p className="mx-auto mt-1 max-w-md text-xs text-slate-400">
                        Click <strong>Run Autonomous Triage</strong> above to stream Log Forensics,
                        BM25 Runbook RAG, Patch Synthesis, Sandbox Verification, and Blast-Radius
                        Policy evaluation in real time.
                      </p>
                    </div>
                  )}

                  {/* Patch Diff */}
                  {patchOut && <DiffViewer patch={patchOut} />}

                  {/* Verification Checks */}
                  {verifyOut && (
                    <div className="rounded-xl border border-slate-800/90 bg-surface-1 p-4">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2 text-xs font-semibold text-slate-200">
                          <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                          Sandbox Verification Suite ({verifyOut.testsPassed}/{verifyOut.testsTotal}{" "}
                          passed)
                        </div>
                        <span className="rounded bg-emerald-500/15 px-2 py-0.5 text-[11px] font-mono text-emerald-300">
                          regression risk: {verifyOut.regressionRisk}
                        </span>
                      </div>
                      <div className="mt-3 space-y-2">
                        {verifyOut.checks.map((chk, idx) => (
                          <div
                            key={idx}
                            className="flex items-center justify-between rounded-lg border border-slate-800 bg-surface-2/60 px-3 py-2 text-xs"
                          >
                            <div>
                              <span className="font-medium text-slate-200">{chk.name}</span>
                              <p className="text-[11px] text-slate-400">{chk.detail}</p>
                            </div>
                            <div className="flex items-center gap-2 font-mono text-[11px]">
                              <span className="text-slate-500">{chk.durationMs}ms</span>
                              <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-emerald-300 uppercase">
                                {chk.status}
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Selected Stage Inspector */}
                  {inspectedStage?.output !== undefined && (
                    <div className="rounded-xl border border-slate-800/90 bg-surface-1 p-4">
                      <div className="mb-2 flex items-center justify-between text-xs">
                        <span className="font-semibold text-slate-200">
                          Structured Agent Payload: {inspectedStage.label}
                        </span>
                        <span className="font-mono text-[11px] text-slate-400">
                          {inspectedStage.modelUsed}
                        </span>
                      </div>
                      <pre className="max-h-64 overflow-auto rounded-lg bg-surface-0 p-3 font-mono text-[11px] text-cyan-200/90">
                        {JSON.stringify(inspectedStage.output, null, 2)}
                      </pre>
                    </div>
                  )}
                </div>

                {/* Right Evidence & Citations Column */}
                <div className="xl:col-span-4 space-y-4">
                  {/* Forensics Anomalies */}
                  {forensicsOut && (
                    <div className="rounded-xl border border-slate-800/90 bg-surface-1 p-4">
                      <div className="flex items-center gap-2 text-xs font-semibold text-slate-200">
                        <AlertOctagon className="h-4 w-4 text-rose-400" />
                        Forensics Anomalies
                      </div>
                      <p className="mt-1.5 text-xs text-slate-400">{forensicsOut.summary}</p>
                      <div className="mt-3 space-y-2">
                        {forensicsOut.anomalies.map((anom, idx) => (
                          <div
                            key={idx}
                            className="rounded-lg border border-slate-800 bg-surface-2/50 p-2.5 text-xs"
                          >
                            <div className="text-[11px] text-slate-400">{anom.metric}</div>
                            <div className="mt-1 flex items-center justify-between font-mono">
                              <span className="text-rose-300">{anom.observed}</span>
                              <span className="text-[11px] text-slate-500">
                                base: {anom.baseline}
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Root Cause & BM25 Citations */}
                  {rootCauseOut && (
                    <div className="rounded-xl border border-slate-800/90 bg-surface-1 p-4 space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-slate-200">
                          Root Cause & Evidence
                        </span>
                        <span className="rounded bg-violet-500/15 px-2 py-0.5 font-mono text-[10px] text-violet-300">
                          {rootCauseOut.category}
                        </span>
                      </div>
                      <p className="text-xs leading-relaxed text-slate-300">
                        {rootCauseOut.rootCause}
                      </p>
                      <ul className="space-y-1.5 text-[11px] text-slate-400 list-disc list-inside">
                        {rootCauseOut.evidenceChain.map((item, i) => (
                          <li key={i}>{item}</li>
                        ))}
                      </ul>

                      {selectedIncident.citations.length > 0 && (
                        <div className="border-t border-slate-800 pt-3">
                          <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-cyan-300">
                            BM25 Grounded Runbooks
                          </div>
                          <div className="space-y-2">
                            {selectedIncident.citations.map((cit) => (
                              <div
                                key={cit.id}
                                className="rounded-lg border border-slate-800 bg-surface-2/60 p-2.5 text-[11px]"
                              >
                                <div className="flex items-center justify-between font-mono">
                                  <span className="font-semibold text-cyan-300">{cit.id}</span>
                                  <span className="text-emerald-400">score {cit.score}</span>
                                </div>
                                <div className="mt-0.5 font-medium text-slate-200">
                                  {cit.title}
                                </div>
                                <p className="mt-1 text-slate-400 line-clamp-2">{cit.excerpt}</p>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* TAB 2: TOOL TRACES & LIVE STREAM */}
            {activeTab === "traces" && (
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                <div className="rounded-xl border border-slate-800/90 bg-surface-1 p-4">
                  <div className="mb-3 flex items-center gap-2 text-xs font-semibold text-slate-200">
                    <Terminal className="h-4 w-4 text-cyan-400" />
                    Real-Time SSE Orchestrator Stream
                  </div>
                  <div className="h-80 overflow-y-auto rounded-lg border border-slate-800 bg-surface-0 p-3 font-mono text-[11px] space-y-1.5 text-slate-300">
                    {streamLogs.length === 0 ? (
                      <div className="text-slate-500">
                        Stream idle. Trigger a triage run to inspect live agent events.
                      </div>
                    ) : (
                      streamLogs.map((line, i) => (
                        <div
                          key={i}
                          className={
                            line.includes("429") || line.includes("Resilience")
                              ? "text-amber-300"
                              : line.includes("ERROR") || line.includes("failed")
                              ? "text-rose-300"
                              : line.includes("resolved") || line.includes("completed")
                              ? "text-emerald-300"
                              : "text-slate-300"
                          }
                        >
                          {line}
                        </div>
                      ))
                    )}
                  </div>
                </div>

                <div className="rounded-xl border border-slate-800/90 bg-surface-1 p-4">
                  <div className="mb-3 flex items-center gap-2 text-xs font-semibold text-slate-200">
                    <Wrench className="h-4 w-4 text-emerald-400" />
                    Tool Execution Ledger ({selectedIncident.toolTraces.length})
                  </div>
                  <div className="h-80 overflow-y-auto space-y-2">
                    {selectedIncident.toolTraces.length === 0 ? (
                      <div className="rounded-lg border border-slate-800 bg-surface-0 p-4 text-xs text-slate-500">
                        No tool calls recorded for this incident yet.
                      </div>
                    ) : (
                      selectedIncident.toolTraces.map((tr) => (
                        <div
                          key={tr.id}
                          className="rounded-lg border border-slate-800 bg-surface-2/60 p-3 text-xs"
                        >
                          <div className="flex items-center justify-between font-mono">
                            <span className="font-semibold text-cyan-300">{tr.toolName}</span>
                            <div className="flex items-center gap-2 text-[11px]">
                              <span className="text-slate-400">{tr.latencyMs}ms</span>
                              <span
                                className={`rounded px-1.5 py-0.5 uppercase ${
                                  tr.status === "retrying"
                                    ? "bg-amber-500/20 text-amber-300"
                                    : "bg-emerald-500/15 text-emerald-300"
                                }`}
                              >
                                {tr.status}
                              </span>
                            </div>
                          </div>
                          <p className="mt-1 text-[11px] text-slate-300">{tr.summary}</p>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* TAB 3: LOGS & SOURCE CONTEXT */}
            {activeTab === "context" && (
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                <div className="rounded-xl border border-slate-800/90 bg-surface-1 p-4 space-y-3">
                  <div className="text-xs font-semibold text-slate-200">
                    Production Logs & Stack Trace
                  </div>
                  <pre className="overflow-x-auto rounded-lg border border-slate-800 bg-surface-0 p-3 font-mono text-[11px] text-rose-200/90">
                    {selectedIncident.logs.join("\n")}
                  </pre>
                  <pre className="overflow-x-auto rounded-lg border border-slate-800 bg-surface-0 p-3 font-mono text-[11px] text-amber-200/90">
                    {selectedIncident.stackTrace}
                  </pre>
                </div>

                <div className="rounded-xl border border-slate-800/90 bg-surface-1 p-4 space-y-3">
                  <div className="text-xs font-semibold text-slate-200">
                    Repository Snapshot
                  </div>
                  {selectedIncident.repoContext.map((file) => (
                    <div
                      key={file.path}
                      className="overflow-hidden rounded-lg border border-slate-800 bg-surface-0"
                    >
                      <div className="border-b border-slate-800 bg-surface-2 px-3 py-1.5 font-mono text-[11px] text-cyan-300">
                        {file.path}
                      </div>
                      <pre className="overflow-x-auto p-3 font-mono text-[11px] text-slate-300">
                        {file.content}
                      </pre>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* TAB 4: RUNBOOKS & AUDIT LEDGER */}
            {activeTab === "knowledge" && (
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                <div className="rounded-xl border border-slate-800/90 bg-surface-1 p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-semibold text-slate-200">
                      <BookOpen className="h-4 w-4 text-cyan-400" />
                      Indexed Runbooks ({filteredRunbooks.length})
                    </div>
                    <input
                      value={runbookFilter}
                      onChange={(e) => setRunbookFilter(e.target.value)}
                      placeholder="Filter runbooks..."
                      className="rounded-lg border border-slate-700 bg-surface-0 px-2.5 py-1 text-xs text-slate-200 focus:outline-none"
                    />
                  </div>
                  <div className="max-h-96 overflow-y-auto space-y-2.5">
                    {filteredRunbooks.map((rb) => (
                      <div
                        key={rb.id}
                        className="rounded-lg border border-slate-800 bg-surface-2/50 p-3 text-xs"
                      >
                        <div className="flex items-center justify-between font-mono text-[11px]">
                          <span className="font-semibold text-cyan-300">{rb.id}</span>
                          <span className="text-slate-400">{rb.category}</span>
                        </div>
                        <div className="mt-1 font-medium text-slate-100">{rb.title}</div>
                        <p className="mt-1 text-[11px] text-slate-400">{rb.remediation}</p>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="rounded-xl border border-slate-800/90 bg-surface-1 p-4 space-y-3">
                  <div className="flex items-center gap-2 text-xs font-semibold text-slate-200">
                    <History className="h-4 w-4 text-emerald-400" />
                    Immutable SaaS Audit Ledger ({auditLog.length})
                  </div>
                  <div className="max-h-96 overflow-y-auto space-y-2">
                    {auditLog.map((ev) => (
                      <div
                        key={ev.id}
                        className="rounded-lg border border-slate-800 bg-surface-2/40 p-2.5 text-xs"
                      >
                        <div className="flex items-center justify-between font-mono text-[10px]">
                          <span className="text-cyan-300">
                            {ev.incidentKey} · {ev.action}
                          </span>
                          <span className="text-slate-500">
                            {new Date(ev.timestamp).toLocaleTimeString()}
                          </span>
                        </div>
                        <div className="mt-1 text-[11px] text-slate-300">{ev.detail}</div>
                        <div className="mt-0.5 text-[10px] text-slate-500">actor: {ev.actor}</div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </main>
        )}
      </div>

      <NewIncidentModal
        open={newModalOpen}
        onClose={() => setNewModalOpen(false)}
        onCreated={() => refreshStore(true)}
      />
      <ArchitectureDrawer open={archOpen} onClose={() => setArchOpen(false)} />
    </div>
  );
}
