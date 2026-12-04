"use client";

import React, { useState } from "react";
import { Plus, X } from "lucide-react";
import { IncidentSeverity } from "@/lib/types";

interface NewIncidentModalProps {
  open: boolean;
  onClose: () => void;
  onCreated: () => void;
}

export function NewIncidentModal({ open, onClose, onCreated }: NewIncidentModalProps) {
  const [title, setTitle] = useState("Auth Gateway 401 Burst: JWT Clock Drift Across US-West");
  const [service, setService] = useState("auth-gateway");
  const [severity, setSeverity] = useState<IncidentSeverity>("sev2");
  const [logs, setLogs] = useState(
    `[07:42:11Z] ERROR auth-gateway GET /v1/session 401 TokenNotBeforeError\n[07:42:12Z] WARN  auth-gateway NTP skew detected on pod auth-7f9b (+4.2s ahead of issuer)`
  );
  const [stackTrace, setStackTrace] = useState(
    `JsonWebTokenError: jwt not active (nbf)\n    at verifyToken (src/auth/jwtVerifier.ts:22:12)`
  );
  const [filePath, setFilePath] = useState("src/auth/jwtVerifier.ts");
  const [fileContent, setFileContent] = useState(
    `import jwt from "jsonwebtoken";\n\nexport function verifyToken(token: string, publicKey: string) {\n  return jwt.verify(token, publicKey);\n}`
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch("/api/incidents", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          service,
          severity,
          logs: logs
            .split("\n")
            .map((l) => l.trim())
            .filter(Boolean),
          stackTrace,
          filePath,
          fileContent
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to create incident");
      onCreated();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to submit incident");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="w-full max-w-2xl rounded-2xl border border-slate-700/80 bg-surface-1 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-3.5">
          <div>
            <h2 className="text-sm font-semibold text-slate-100">
              Ingest Custom Production Incident
            </h2>
            <p className="text-xs text-slate-400">
              Submit logs, stack trace, and code snippet to trigger live multi-agent triage.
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

        <form onSubmit={handleSubmit} className="space-y-3.5 p-5 text-xs">
          {error && (
            <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-rose-300">
              {error}
            </div>
          )}

          <div>
            <label className="mb-1 block font-medium text-slate-300">Incident Title</label>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              required
              className="w-full rounded-lg border border-slate-700 bg-surface-0 px-3 py-2 text-slate-100 focus:border-cyan-500 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block font-medium text-slate-300">Service</label>
              <input
                value={service}
                onChange={(e) => setService(e.target.value)}
                required
                className="w-full rounded-lg border border-slate-700 bg-surface-0 px-3 py-2 text-slate-100 focus:border-cyan-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-slate-300">Severity</label>
              <select
                value={severity}
                onChange={(e) => setSeverity(e.target.value as IncidentSeverity)}
                className="w-full rounded-lg border border-slate-700 bg-surface-0 px-3 py-2 text-slate-100 focus:border-cyan-500 focus:outline-none"
              >
                <option value="sev1">SEV-1 (Critical)</option>
                <option value="sev2">SEV-2 (High)</option>
                <option value="sev3">SEV-3 (Moderate)</option>
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1 block font-medium text-slate-300">Telemetry Logs</label>
            <textarea
              rows={3}
              value={logs}
              onChange={(e) => setLogs(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-surface-0 p-2.5 font-mono text-[11px] text-slate-200 focus:border-cyan-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block font-medium text-slate-300">Stack Trace</label>
            <textarea
              rows={2}
              value={stackTrace}
              onChange={(e) => setStackTrace(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-surface-0 p-2.5 font-mono text-[11px] text-slate-200 focus:border-cyan-500 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block font-medium text-slate-300">Target File Path</label>
              <input
                value={filePath}
                onChange={(e) => setFilePath(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-surface-0 px-3 py-2 font-mono text-[11px] text-slate-100 focus:border-cyan-500 focus:outline-none"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block font-medium text-slate-300">Source Snippet</label>
              <textarea
                rows={3}
                value={fileContent}
                onChange={(e) => setFileContent(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-surface-0 p-2 font-mono text-[11px] text-slate-200 focus:border-cyan-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-700 px-3.5 py-2 text-slate-300 hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-500 px-4 py-2 font-semibold text-slate-950 hover:bg-cyan-400 disabled:opacity-50"
            >
              <Plus className="h-3.5 w-3.5" />
              {submitting ? "Ingesting..." : "Ingest Incident"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
