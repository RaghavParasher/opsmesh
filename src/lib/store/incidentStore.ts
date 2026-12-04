import fs from "node:fs";
import path from "node:path";
import { RUNBOOKS, SEED_INCIDENTS, createDefaultStages } from "@/lib/data/seed";
import { AuditEvent, IncidentRecord, IncidentSeverity, RunbookDoc } from "@/lib/types";

interface StoreData {
  incidents: IncidentRecord[];
  runbooks: RunbookDoc[];
  auditLog: AuditEvent[];
}

const DATA_DIR = path.join(process.cwd(), ".opsmesh-data");
const STORE_PATH = path.join(DATA_DIR, "store.json");

function cloneSeed(): StoreData {
  return {
    incidents: structuredClone(SEED_INCIDENTS),
    runbooks: structuredClone(RUNBOOKS),
    auditLog: [
      {
        id: "aud-init-1",
        incidentId: "inc-stripe-hmac",
        incidentKey: "INC-4821",
        actor: "pagerduty-webhook",
        action: "incident.ingested",
        detail: "Alert ingested for billing-webhooks (SEV-1: 18.4% 5xx spike).",
        timestamp: "2026-12-04T06:58:00.000Z"
      },
      {
        id: "aud-init-2",
        incidentId: "inc-pg-pool",
        incidentKey: "INC-4822",
        actor: "sentry-webhook",
        action: "incident.ingested",
        detail: "TimeoutError spike detected on checkout-api Postgres pool.",
        timestamp: "2026-12-04T07:10:00.000Z"
      }
    ]
  };
}

function ensureStoreFile(): StoreData {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (!fs.existsSync(STORE_PATH)) {
      const initial = cloneSeed();
      fs.writeFileSync(STORE_PATH, JSON.stringify(initial, null, 2), "utf8");
      return initial;
    }
    const raw = fs.readFileSync(STORE_PATH, "utf8");
    const parsed = JSON.parse(raw) as StoreData;
    if (!Array.isArray(parsed.incidents) || !Array.isArray(parsed.runbooks)) {
      throw new Error("Invalid store shape");
    }
    return parsed;
  } catch {
    const fallback = cloneSeed();
    try {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      fs.writeFileSync(STORE_PATH, JSON.stringify(fallback, null, 2), "utf8");
    } catch {
      // Ignore write error in read-only environments
    }
    return fallback;
  }
}

function saveStore(data: StoreData): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(STORE_PATH, JSON.stringify(data, null, 2), "utf8");
  } catch {
    // Non-fatal in ephemeral FS
  }
}

export function getStoreSnapshot(): StoreData {
  return ensureStoreFile();
}

export function getIncidentById(id: string): IncidentRecord | undefined {
  const data = ensureStoreFile();
  return data.incidents.find((inc) => inc.id === id);
}

export function updateIncident(
  id: string,
  updater: (current: IncidentRecord) => IncidentRecord
): IncidentRecord | undefined {
  const data = ensureStoreFile();
  const idx = data.incidents.findIndex((inc) => inc.id === id);
  if (idx === -1) return undefined;
  const updated = updater(data.incidents[idx]);
  updated.updatedAt = new Date().toISOString();
  data.incidents[idx] = updated;
  saveStore(data);
  return updated;
}

export function appendAuditEvent(event: Omit<AuditEvent, "id" | "timestamp">): AuditEvent {
  const data = ensureStoreFile();
  const fullEvent: AuditEvent = {
    ...event,
    id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    timestamp: new Date().toISOString()
  };
  data.auditLog.unshift(fullEvent);
  data.auditLog = data.auditLog.slice(0, 100);
  saveStore(data);
  return fullEvent;
}

export function createIncident(input: {
  title: string;
  service: string;
  severity: IncidentSeverity;
  environment?: string;
  source?: "pagerduty" | "sentry" | "github_actions" | "manual";
  logs: string[];
  stackTrace: string;
  filePath?: string;
  fileContent?: string;
}): IncidentRecord {
  const data = ensureStoreFile();
  const nextNum = 4821 + data.incidents.length;
  const now = new Date().toISOString();
  const filePath = input.filePath?.trim() || `src/${input.service.replace(/[^a-z0-9-_]/gi, "")}/handler.ts`;
  const fileContent =
    input.fileContent?.trim() ||
    `export async function handleRequest(ctx: Record<string, unknown>) {\n  // Auto-captured context for ${input.service}\n  return { ok: true, ctx };\n}`;

  const record: IncidentRecord = {
    id: `inc-${Date.now().toString(36)}`,
    key: `INC-${nextNum}`,
    title: input.title,
    service: input.service,
    severity: input.severity,
    status: "open",
    environment: input.environment || "production-us-east",
    source: input.source || "manual",
    createdAt: now,
    updatedAt: now,
    errorRate: input.severity === "sev1" ? "14.2% (5xx)" : "4.8% (5xx)",
    p99Latency: input.severity === "sev1" ? "3,120 ms" : "1,490 ms",
    logs: input.logs.length > 0 ? input.logs : [`[${now}] ERROR ${input.service} Unhandled runtime exception`],
    stackTrace: input.stackTrace || `Error: Unhandled failure in ${input.service}\n    at handleRequest (${filePath}:12:9)`,
    repoContext: [
      {
        path: filePath,
        language: "typescript",
        content: fileContent
      }
    ],
    stages: createDefaultStages(),
    toolTraces: [],
    citations: [],
    totalTokens: 0,
    totalCostUsd: 0
  };

  data.incidents.unshift(record);
  data.auditLog.unshift({
    id: `aud-${Date.now()}`,
    incidentId: record.id,
    incidentKey: record.key,
    actor: record.source,
    action: "incident.created",
    detail: `New ${record.severity.toUpperCase()} incident logged for ${record.service}: ${record.title}`,
    timestamp: now
  });
  saveStore(data);
  return record;
}

export function resetIncidentToOpen(id: string): IncidentRecord | undefined {
  return updateIncident(id, (inc) => ({
    ...inc,
    status: "open",
    stages: createDefaultStages(),
    toolTraces: [],
    citations: [],
    policy: undefined,
    prUrl: undefined,
    prNumber: undefined,
    revisionFeedback: undefined,
    totalTokens: 0,
    totalCostUsd: 0,
    mttrSeconds: undefined
  }));
}

export function resetAllDemoData(): StoreData {
  const fresh = cloneSeed();
  saveStore(fresh);
  return fresh;
}
