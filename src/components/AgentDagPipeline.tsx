"use client";

import React from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronRight,
  Clock,
  GitPullRequest,
  Loader2,
  RefreshCw,
  ShieldAlert
} from "lucide-react";
import { AgentStageId, StageState } from "@/lib/types";

interface AgentDagPipelineProps {
  stages: StageState[];
  selectedStage: AgentStageId | null;
  onSelectStage: (id: AgentStageId) => void;
}

export function AgentDagPipeline({
  stages,
  selectedStage,
  onSelectStage
}: AgentDagPipelineProps) {
  return (
    <div className="rounded-xl border border-slate-800/90 bg-surface-1 p-3.5">
      <div className="mb-2.5 flex items-center justify-between">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
          <span className="h-2 w-2 rounded-full bg-cyan-400" />
          Multi-Agent Orchestration DAG
        </div>
        <span className="text-[11px] text-slate-500">
          Click any node to inspect structured agent output
        </span>
      </div>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-6">
        {stages.map((stage, idx) => {
          const isSelected = selectedStage === stage.id;
          let borderClass = "border-slate-800 bg-surface-2/60 hover:border-slate-700";
          let badge = <Clock className="h-3.5 w-3.5 text-slate-500" />;
          let statusLabel = "Pending";
          let statusColor = "text-slate-500";

          if (stage.status === "running") {
            borderClass = "border-cyan-500/60 bg-cyan-500/5 shadow-[0_0_15px_rgba(34,211,238,0.08)]";
            badge = <Loader2 className="h-3.5 w-3.5 animate-spin text-cyan-400" />;
            statusLabel = "Running";
            statusColor = "text-cyan-400";
          } else if (stage.status === "retrying") {
            borderClass = "border-amber-500/60 bg-amber-500/10";
            badge = <RefreshCw className="h-3.5 w-3.5 animate-spin text-amber-400" />;
            statusLabel = "429 Backoff";
            statusColor = "text-amber-300";
          } else if (stage.status === "awaiting_approval") {
            borderClass = "border-amber-400/70 bg-amber-500/10";
            badge = <ShieldAlert className="h-3.5 w-3.5 text-amber-300" />;
            statusLabel = "HITL Gate";
            statusColor = "text-amber-300";
          } else if (stage.status === "completed") {
            borderClass = "border-emerald-500/40 bg-emerald-500/5 hover:border-emerald-400/60";
            badge =
              stage.id === "pr_publisher" ? (
                <GitPullRequest className="h-3.5 w-3.5 text-emerald-400" />
              ) : (
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
              );
            statusLabel = stage.durationMs ? `${stage.durationMs}ms` : "Done";
            statusColor = "text-emerald-400";
          } else if (stage.status === "failed") {
            borderClass = "border-rose-500/60 bg-rose-500/10";
            badge = <AlertTriangle className="h-3.5 w-3.5 text-rose-400" />;
            statusLabel = "Failed";
            statusColor = "text-rose-400";
          } else if (stage.status === "skipped") {
            borderClass = "border-slate-700 bg-slate-800/40";
            statusLabel = "Skipped";
            statusColor = "text-slate-400";
          }

          return (
            <div key={stage.id} className="relative flex items-center">
              <button
                type="button"
                onClick={() => onSelectStage(stage.id)}
                className={`w-full text-left rounded-lg border p-2.5 transition-all ${borderClass} ${
                  isSelected ? "ring-1 ring-cyan-400/80" : ""
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[10px] font-mono uppercase text-slate-500">
                    0{idx + 1}
                  </span>
                  {badge}
                </div>
                <div className="mt-1 text-xs font-semibold text-slate-100 truncate">
                  {stage.label}
                </div>
                <div className="text-[11px] text-slate-400 truncate">{stage.role}</div>
                <div className="mt-2 flex items-center justify-between text-[10px] font-mono">
                  <span className={statusColor}>{statusLabel}</span>
                  {stage.attempts > 1 ? (
                    <span className="rounded bg-amber-500/20 px-1 py-0.5 text-amber-300">
                      {stage.attempts}x retry
                    </span>
                  ) : stage.tokensUsed > 0 ? (
                    <span className="text-slate-500">{stage.tokensUsed} tok</span>
                  ) : null}
                </div>
              </button>
              {idx < stages.length - 1 && (
                <ChevronRight className="hidden lg:block h-3.5 w-3.5 shrink-0 -mx-0.5 text-slate-700" />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
