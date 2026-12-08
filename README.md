<div align="center">

# OpsMesh

**Autonomous Multi-Agent Incident Forensics, BM25 Runbook RAG & Verified PR Remediation Control Plane**

Built for the **Zyrelyx Global AI Hackathon** — *"Architect, deploy, and scale next generation AI agents and autonomous SaaS."*

[![Live Deployment](https://img.shields.io/badge/Live%20Demo-meshops.netlify.app-00C7B7?style=for-the-badge&logo=netlify&logoColor=white)](https://meshops.netlify.app/)
[![GitHub Repo](https://img.shields.io/badge/GitHub-RaghavParasher%2Fopsmesh-181717?style=for-the-badge&logo=github&logoColor=white)](https://github.com/RaghavParasher/opsmesh)
[![Next.js 15](https://img.shields.io/badge/Next.js-15-black?style=for-the-badge&logo=next.js)](https://nextjs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-Strict-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)

[**Launch Live App**](https://meshops.netlify.app/) · [**2:30 Demo Script**](./DEMO_SCRIPT.md) · [**API Reference**](#api-reference) · [**Run Locally**](#quick-start)

</div>

---

## Why OpsMesh?

When production incidents strike, on-call engineers lose critical minutes correlating fragmented logs, hunting down stale runbooks, diagnosing root causes, drafting patches, and validating blast radius under pressure.

**OpsMesh** replaces manual alert-to-PR firefighting with an **inspectable 6-agent orchestration pipeline** streamed live over Server-Sent Events (SSE). Every diagnosis is grounded in **BM25 runbook citations**, every agent response is **Zod schema-validated**, every patch passes **static sandbox verification**, and high-impact changes pause at a **Blast-Radius Human-in-the-Loop (HITL) Gate** before opening a Pull Request.

---

## Live Deployment & Zero-Key Judging Mode

- **Live Web App:** **[https://meshops.netlify.app/](https://meshops.netlify.app/)**
- **Instant Judge Testing (Zero API Keys Required):** Defaults to **Replay Engine** mode—executing the full 6-stage DAG, BM25 retrieval, unified diff synthesis, **429 Chaos** backoff simulation, and HITL approval flow out of the box.
- **Live LLM Mode:** Switch the top-bar model selector to **Gemini Live API** or **OpenAI Live API** and supply an API key (or set `.env.local`) to run live structured-JSON reasoning.

---

## System Architecture

```mermaid
flowchart LR
  A["Alert Ingestion<br/>(UI / PagerDuty Webhook)"] --> B["1. Forensics Agent<br/>query_telemetry_logs"]
  B --> C["2. Root-Cause RAG Agent<br/>search_runbooks_bm25"]
  C --> D["3. Patch Synthesizer Agent<br/>inspect_repository_file"]
  D --> E["4. Verification Runner<br/>run_sandbox_verification"]
  E --> F["5. Blast-Radius Policy Gate<br/>Risk Score (0-100)"]
  F -->|"SEV-1 or Risk >= 35"| G["HITL Approval Gate<br/>Approve / Revise / Reject"]
  F -->|"Low Risk + Auto-Approve"| H["6. PR Publisher Agent<br/>create_pull_request"]
  G -->|"Approve"| H
  G -->|"Request Revision"| D
```

### Multi-Agent Pipeline & Tooling

| Stage | Agent / Gate | Tool Executed | Structured Output (`zod`) |
| --- | --- | --- | --- |
| **01** | **Log Forensics Agent** | `query_telemetry_logs` | `ForensicsOutputSchema` (signature, anomalies, suspected files) |
| **02** | **Root-Cause RAG Agent** | `search_runbooks_bm25` | `RootCauseOutputSchema` (category, evidence chain, blast radius) |
| **03** | **Patch Synthesizer Agent** | `inspect_repository_file` | `PatchSynthesizerOutputSchema` (unified diff, rollback plan) |
| **04** | **Verification Runner** | `run_sandbox_verification` | `VerificationOutputSchema` (delimiter/AST check, regression suite) |
| **05** | **Blast-Radius Policy Gate** | Deterministic Scoring Engine | `PolicyEvaluation` (`0–100` risk score & HITL routing) |
| **06** | **PR Publisher Agent** | `create_pull_request` | Pull Request metadata, MTTR telemetry & audit ledger entry |

---

## Alignment With Hackathon Evaluation Rubric

| Criterion (Weight) | How OpsMesh Delivers | Key Implementation Files |
| --- | --- | --- |
| **Technical Architecture & Engineering Depth (35%)** | Modular 6-stage DAG streamed via SSE, strict `zod` validation with automated schema-error self-repair on retry, per-provider `CircuitBreaker`, `429` exponential backoff with jitter, and serverless-safe store (`globalThis` + `/tmp` fallback). | [`orchestrator.ts`](./src/lib/agents/orchestrator.ts), [`provider.ts`](./src/lib/llm/provider.ts), [`types.ts`](./src/lib/types.ts), [`incidentStore.ts`](./src/lib/store/incidentStore.ts) |
| **Innovation & Originality (25%)** | Goes beyond chat wrappers: interactive **429 Chaos** fault-injection toggle, pure-TypeScript BM25 runbook scoring, deterministic blast-radius governance, and a HITL **Request Revision** feedback loop that re-prompts Patch Synthesis. | [`retriever.ts`](./src/lib/rag/retriever.ts), [`policy.ts`](./src/lib/agents/policy.ts), [`diffCheck.ts`](./src/lib/tools/diffCheck.ts) |
| **Real-World Utility & Scalability (25%)** | Preloaded production scenarios (`INC-4821` Stripe HMAC drift, `INC-4822` Postgres pool leak, `INC-4823` Redis cache stampede), custom incident ingestion, live runbook indexing (`/api/runbooks`), webhook ingestion, and Markdown postmortem export. | [`seed.ts`](./src/lib/data/seed.ts), [`NewIncidentModal.tsx`](./src/components/NewIncidentModal.tsx), [`OpsMeshWorkbench.tsx`](./src/components/OpsMeshWorkbench.tsx) |
| **Execution & Demo Clarity (15%)** | Live Netlify deployment at [meshops.netlify.app](https://meshops.netlify.app/), clean dark engineering control-plane UI with built-in Architecture Drawer, `9/9` passing tests, and a paced 2:30 demo guide. | [`DEMO_SCRIPT.md`](./DEMO_SCRIPT.md), [`opsmesh.test.ts`](./tests/opsmesh.test.ts), [`ArchitectureDrawer.tsx`](./src/components/ArchitectureDrawer.tsx) |

---

## Key Features

- **Real-Time SSE Orchestration:** Watch every agent node transition (`pending` → `running` → `retrying` → `awaiting_approval` → `completed`), inspect structured JSON payloads per node, and track token/cost telemetry live.
- **429 Rate-Limit Chaos Toggle & Circuit Breaker:** Enable **429 Chaos: ON** in the toolbar to inject a simulated HTTP `429 Too Many Requests` fault during Stage 1 and observe exponential backoff with jitter recover seamlessly. Circuit-breaker states are exposed at `GET /api/health`.
- **BM25 Runbook & Postmortem Retrieval:** Pure-TypeScript BM25 ranking over indexed runbooks (`RB-104`, `RB-209`, `RB-317`, `RB-412`, `RB-508`, plus custom runbooks added via `/api/runbooks`) with transparent relevance scores.
- **Unified Diff Viewer & Blast-Radius Governance:** Highlights added/removed hunks, flags critical-path edits, displays rollback plans, and enforces HITL sign-off when `riskScore >= 35` or severity is `SEV-1`.
- **One-Click Postmortem Export:** Generates a complete Markdown incident report containing forensics anomalies, BM25 citations, unified diff, and rollback instructions.

---

## Quick Start

### Prerequisites
- Node.js `>= 22` (verified on Node.js `26.14.0`)

### Install & Run Locally

```bash
git clone https://github.com/RaghavParasher/opsmesh.git
cd opsmesh
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

*(Optional)* Copy `.env.example` to `.env.local` if you want server-side default keys for live LLM calls:

```bash
cp .env.example .env.local
# Set GEMINI_API_KEY=... or OPENAI_API_KEY=...
```

### Verification Commands

```bash
npm run typecheck   # Strict TypeScript verification (tsc --noEmit)
npm test            # Runs 9 unit & integration tests via Node test runner
npm run build       # Production Next.js build
```

---

## API Reference

| Endpoint | Method | Description |
| --- | --- | --- |
| `/api/health` | `GET` | Service readiness, store counts, provider config, and circuit-breaker states |
| `/api/incidents` | `GET` | Retrieve incidents, indexed runbooks, and immutable audit ledger |
| `/api/incidents` | `POST` | Ingest a custom incident (`title`, `service`, `severity`, `logs`, `stackTrace`, code) |
| `/api/incidents` | `DELETE` | Reset workspace to the initial seeded production scenarios |
| `/api/incidents/[id]/run` | `POST` | Execute the 6-stage multi-agent DAG (streams `text/event-stream` SSE events) |
| `/api/incidents/[id]/approve` | `POST` | Submit HITL governance decision (`approve`, `reject`, or `reset`) |
| `/api/runbooks` | `GET` / `POST` | List or index new runbooks into the live BM25 retriever |
| `/api/webhooks/pagerduty` | `POST` | External webhook endpoint for automated incident ingestion |

### Example Webhook Trigger

```bash
curl -X POST https://meshops.netlify.app/api/webhooks/pagerduty \
  -H "Content-Type: application/json" \
  -d '{"title":"Redis OOM on session-cache","service":"session-cache","severity":"sev1"}'
```

---

## Project Structure

```text
opsmesh/
├── src/
│   ├── app/
│   │   ├── api/
│   │   │   ├── health/route.ts
│   │   │   ├── incidents/route.ts
│   │   │   ├── incidents/[id]/run/route.ts
│   │   │   ├── incidents/[id]/approve/route.ts
│   │   │   ├── runbooks/route.ts
│   │   │   └── webhooks/pagerduty/route.ts
│   │   ├── globals.css
│   │   ├── layout.tsx
│   │   └── page.tsx
│   ├── components/
│   │   ├── AgentDagPipeline.tsx
│   │   ├── ArchitectureDrawer.tsx
│   │   ├── DiffViewer.tsx
│   │   ├── NewIncidentModal.tsx
│   │   └── OpsMeshWorkbench.tsx
│   └── lib/
│       ├── agents/          # Orchestrator DAG & blast-radius policy engine
│       ├── data/            # Seeded production incidents & engineering runbooks
│       ├── llm/             # Hybrid Gemini/OpenAI/Replay provider, circuit breaker & backoff
│       ├── rag/             # Pure-TypeScript BM25 runbook retriever
│       ├── store/           # Serverless-safe globalThis + /tmp store & audit ledger
│       ├── tools/           # Typed agent tools & diff delimiter/AST safety checker
│       └── types.ts         # Zod schemas & shared TypeScript interfaces
├── tests/
│   └── opsmesh.test.ts      # 9 unit & integration tests
├── DEMO_SCRIPT.md           # 2:30 hackathon walkthrough video script
└── .env.example
```

---

<div align="center">

Built with precision for the **Zyrelyx Global AI Hackathon** · [Live Demo](https://meshops.netlify.app/) · [Source Code](https://github.com/RaghavParasher/opsmesh)

</div>
