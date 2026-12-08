# OpsMesh — Autonomous Multi-Agent Incident & PR Triage Control Plane

Built for the **Zyrelyx Global AI Hackathon** (*"Architect, deploy, and scale next generation AI agents and autonomous SaaS"*).

OpsMesh is an inspectable, full-stack multi-agent SRE control plane that takes live production incidents from alert ingestion through **Log Forensics**, **BM25 Runbook RAG**, **Unified Diff Patch Synthesis**, **Sandbox Verification**, **Blast-Radius Policy Governance**, and **Human-in-the-Loop (HITL) PR Publication**.

---

## Architecture Overview

```mermaid
flowchart LR
  A[Alert / Webhook / Manual] --> B[1. Forensics Agent]
  B --> C[2. Root-Cause RAG Agent]
  C --> D[3. Patch Synthesizer Agent]
  D --> E[4. Verification Runner]
  E --> F[5. Blast-Radius Policy Gate]
  F -->|Risk >= 35 or SEV-1| G[HITL Approval Gate]
  F -->|Low Risk + Auto-Approve| H[6. PR Publisher Agent]
  G -->|Approve| H
  G -->|Request Revision| D
```

### Key Engineering Highlights
- **Real-Time SSE Multi-Agent Pipeline** (`POST /api/incidents/[id]/run`): Streams stage transitions, tool-call traces, token/cost accounting, and retry logs directly to the dashboard.
- **Strict Structured Output Guardrails & Self-Repair (`zod`)**: Every agent response (`ForensicsOutput`, `RootCauseOutput`, `PatchSynthesizerOutput`, `VerificationOutput`) is schema-validated before mutating system state, with automated schema-error repair hints on retries.
- **429 Rate-Limit Resilience & Circuit Breaker**: Built-in exponential backoff with jitter (`withRetryBackoff`) and per-provider `CircuitBreaker` (`closed` / `open` / `half_open` exposed on `/api/health`). Judges can toggle **429 Chaos: ON** in the UI to watch fault recovery live.
- **Pure-TypeScript BM25 Runbook Retriever** (`src/lib/rag/retriever.ts`): Ranks engineering runbooks (`RB-104`, `RB-209`, `RB-317`, `RB-412`, `RB-508`, plus custom runbooks via `/api/runbooks`) with IDF + length normalization and surfaces exact citation scores.
- **Blast-Radius Policy Engine** (`src/lib/agents/policy.ts`): Computes a deterministic 0–100 risk score from severity, lines changed, critical-path impact, verification status, and model confidence.
- **Hybrid Live + Replay Execution**:
  - **Replay Engine (Zero-Key)**: Deterministic high-fidelity execution out of the box so judges can test immediately without API keys.
  - **Gemini / OpenAI Live Mode**: Switch provider in the top bar or configure `.env.local` (`GEMINI_API_KEY` / `OPENAI_API_KEY`) for live LLM structured outputs.
- **Serverless-Ready Persistence** (`src/lib/store/incidentStore.ts`): Uses `globalThis` state + writable disk/tmpdir fallback so it runs both locally and on Vercel serverless deployments.

---

## Quick Start

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). See [DEMO_SCRIPT.md](./DEMO_SCRIPT.md) for the 2.5-minute walkthrough guide.

### Run Verification & Tests

```bash
npm run typecheck
npm test
npm run build
```

### Deploy to Vercel

1. Import `RaghavParasher/opsmesh` in Vercel (framework: Next.js, root directory: `.`).
2. Optionally set `GEMINI_API_KEY` or `OPENAI_API_KEY` in Environment Variables (works with zero keys in Replay mode too).
3. Click **Deploy**.

---

## API Reference

| Endpoint | Method | Purpose |
| --- | --- | --- |
| `/api/health` | `GET` | Service readiness, circuit-breaker states & provider check |
| `/api/incidents` | `GET` | Fetch incidents, indexed runbooks, and immutable audit ledger |
| `/api/incidents` | `POST` | Ingest a custom incident with logs, stack trace, and code snippet |
| `/api/incidents` | `DELETE` | Reset demo dataset to initial seed state |
| `/api/incidents/[id]/run` | `POST` | Execute the 6-stage multi-agent DAG (Server-Sent Events stream) |
| `/api/incidents/[id]/approve` | `POST` | HITL governance action (`approve`, `reject`, or `reset`) |
| `/api/runbooks` | `GET` / `POST` | List or index custom runbooks into the live BM25 engine |
| `/api/webhooks/pagerduty` | `POST` | Webhook endpoint for automated alert ingestion |
