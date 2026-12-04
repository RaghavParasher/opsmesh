"use client";

import React from "react";
import { Cpu, Layers, ShieldCheck, Workflow, X } from "lucide-react";

interface ArchitectureDrawerProps {
  open: boolean;
  onClose: () => void;
}

export function ArchitectureDrawer({ open, onClose }: ArchitectureDrawerProps) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/70 backdrop-blur-sm">
      <div className="h-full w-full max-w-xl overflow-y-auto border-l border-slate-800 bg-surface-1 p-6 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 pb-4">
          <div>
            <h2 className="text-base font-semibold text-slate-100">
              OpsMesh System Architecture
            </h2>
            <p className="text-xs text-slate-400">
              Built for Zyrelyx Global AI Hackathon — Multi-Agent Orchestration & Autonomous SaaS
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-5 space-y-5 text-xs text-slate-300">
          <section className="rounded-xl border border-slate-800 bg-surface-2/60 p-4">
            <div className="flex items-center gap-2 font-semibold text-cyan-300">
              <Workflow className="h-4 w-4" />
              6-Stage Inspectable State Machine (SSE Streamed)
            </div>
            <p className="mt-2 leading-relaxed text-slate-400">
              Every incident flows through typed, schema-validated agents over a Server-Sent
              Events stream (<code className="text-slate-200">POST /api/incidents/[id]/run</code>):
            </p>
            <ol className="mt-2.5 space-y-1.5 list-decimal list-inside text-slate-300">
              <li>
                <strong>Forensics Agent</strong>: Calls{" "}
                <code className="text-cyan-300">query_telemetry_logs</code> and emits structured
                anomalies + suspected files.
              </li>
              <li>
                <strong>Root-Cause RAG Agent</strong>: Queries the pure-TypeScript{" "}
                <code className="text-cyan-300">BM25</code> runbook retriever (
                <code className="text-cyan-300">search_runbooks_bm25</code>) for grounded citations.
              </li>
              <li>
                <strong>Patch Synthesizer Agent</strong>: Inspects repo code (
                <code className="text-cyan-300">inspect_repository_file</code>) and generates a
                minimal unified diff + rollback plan.
              </li>
              <li>
                <strong>Verification Runner Agent</strong>: Runs{" "}
                <code className="text-cyan-300">run_sandbox_verification</code> to validate syntax,
                regression assertions, and lint.
              </li>
              <li>
                <strong>Blast-Radius Policy Gate</strong>: Computes deterministic risk score (0-100)
                from severity, lines changed, critical path flags, and confidence.
              </li>
              <li>
                <strong>PR Publisher Agent</strong>: Pauses at Human-in-the-Loop (HITL) approval for
                medium/high risk, then executes <code className="text-cyan-300">create_pull_request</code>.
              </li>
            </ol>
          </section>

          <section className="rounded-xl border border-slate-800 bg-surface-2/60 p-4">
            <div className="flex items-center gap-2 font-semibold text-emerald-300">
              <ShieldCheck className="h-4 w-4" />
              Fault Tolerance & Structured Output Guardrails
            </div>
            <ul className="mt-2 space-y-1.5 text-slate-400">
              <li>
                <strong className="text-slate-200">Zod Schema Enforcement:</strong> Every LLM
                response is parsed and validated against strict Zod schemas before entering state.
              </li>
              <li>
                <strong className="text-slate-200">429 Exponential Backoff + Jitter:</strong> Toggle{" "}
                <em>Inject 429 Rate Limit</em> in the top toolbar to observe live retry recovery
                without dropping the pipeline.
              </li>
              <li>
                <strong className="text-slate-200">Revision Feedback Loop:</strong> Engineers can
                send revision critiques from the HITL gate directly back into the Patch Synthesizer.
              </li>
            </ul>
          </section>

          <section className="rounded-xl border border-slate-800 bg-surface-2/60 p-4">
            <div className="flex items-center gap-2 font-semibold text-violet-300">
              <Cpu className="h-4 w-4" />
              Hybrid Provider Adapter
            </div>
            <p className="mt-2 leading-relaxed text-slate-400">
              Supports live structured JSON generation via <strong>Google Gemini</strong> and{" "}
              <strong>OpenAI</strong> APIs, plus a built-in deterministic{" "}
              <strong>Replay Engine</strong> so judges can run full end-to-end demonstrations with
              zero external API keys.
            </p>
          </section>

          <section className="rounded-xl border border-slate-800 bg-surface-2/60 p-4">
            <div className="flex items-center gap-2 font-semibold text-amber-300">
              <Layers className="h-4 w-4" />
              Webhook Ingestion Endpoint
            </div>
            <p className="mt-2 text-slate-400">
              External monitoring tools can push alerts directly to{" "}
              <code className="text-slate-200">POST /api/webhooks/pagerduty</code>:
            </p>
            <pre className="mt-2 overflow-x-auto rounded-lg bg-surface-0 p-2.5 font-mono text-[11px] text-slate-300">
{`curl -X POST http://localhost:3000/api/webhooks/pagerduty \\
  -H "Content-Type: application/json" \\
  -d '{"title":"Redis OOM","service":"session-cache","severity":"sev1"}'`}
            </pre>
          </section>
        </div>
      </div>
    </div>
  );
}
