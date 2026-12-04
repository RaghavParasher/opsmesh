"use client";

import React from "react";
import { FileCode2, RotateCcw } from "lucide-react";
import { PatchSynthesizerOutput } from "@/lib/types";

interface DiffViewerProps {
  patch: PatchSynthesizerOutput;
}

export function DiffViewer({ patch }: DiffViewerProps) {
  const lines = patch.diff.split("\n");

  return (
    <div className="rounded-xl border border-slate-800/90 bg-surface-1 overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-surface-2 px-4 py-2.5">
        <div className="flex items-center gap-2 text-xs font-mono text-slate-200">
          <FileCode2 className="h-4 w-4 text-cyan-400" />
          <span>{patch.targetFile}</span>
          <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[11px] text-slate-300">
            {patch.linesChanged} lines
          </span>
          {patch.touchesCriticalPath && (
            <span className="rounded bg-amber-500/15 border border-amber-500/30 px-1.5 py-0.5 text-[11px] text-amber-300">
              critical path
            </span>
          )}
        </div>
        <div className="text-xs text-slate-400">
          Confidence:{" "}
          <span className="font-semibold text-emerald-400">
            {Math.round(patch.confidence * 100)}%
          </span>
        </div>
      </div>

      <div className="border-b border-slate-800/70 bg-surface-1/70 px-4 py-2.5 text-xs text-slate-300">
        <span className="font-semibold text-slate-100">Strategy: </span>
        {patch.strategy}
      </div>

      <div className="overflow-x-auto bg-[#090d14] p-3 font-mono text-xs leading-5">
        {lines.map((line, index) => {
          let rowClass = "text-slate-300";
          if (line.startsWith("+") && !line.startsWith("+++")) {
            rowClass = "bg-emerald-500/10 text-emerald-300";
          } else if (line.startsWith("-") && !line.startsWith("---")) {
            rowClass = "bg-rose-500/10 text-rose-300";
          } else if (line.startsWith("@@")) {
            rowClass = "bg-cyan-500/10 text-cyan-300";
          } else if (line.startsWith("---") || line.startsWith("+++")) {
            rowClass = "text-slate-500";
          }

          return (
            <div key={index} className={`flex px-2 py-0.5 rounded-sm ${rowClass}`}>
              <span className="w-8 select-none text-right pr-3 text-slate-600">
                {index + 1}
              </span>
              <span className="whitespace-pre">{line || " "}</span>
            </div>
          );
        })}
      </div>

      <div className="flex items-start gap-2 border-t border-slate-800 bg-surface-2/60 px-4 py-2.5 text-xs text-slate-400">
        <RotateCcw className="h-3.5 w-3.5 mt-0.5 shrink-0 text-slate-400" />
        <span>
          <strong className="text-slate-200">Rollback Plan:</strong> {patch.rollbackPlan}
        </span>
      </div>
    </div>
  );
}
