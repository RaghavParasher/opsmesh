# OpsMesh — 2:30 Technical Walkthrough Video Script

Use this pacing guide when recording the Zyrelyx Global AI Hackathon walkthrough video:

### 0:00 – 0:25 | Problem & Value Proposition
- Show the **OpsMesh** control plane with the 3 live production incidents (`INC-4821` Stripe Webhook 500 spike, `INC-4822` Postgres Pool Exhaustion, `INC-4823` Redis Cache Stampede).
- Explain: *"On-call engineers spend 30–60 minutes correlating logs, digging through runbooks, and writing hotfix PRs under pressure. OpsMesh turns alert-to-PR into an inspectable 6-agent pipeline with deterministic blast-radius guardrails."*

### 0:25 – 1:10 | Live Multi-Agent DAG + 429 Fault Resilience
- Toggle **429 Chaos: ON** in the top bar (and keep **Replay Engine** or switch to **Gemini Live API**).
- Select `INC-4821` (Stripe Webhook 500 Spike) and click **Run Autonomous Triage**.
- Point to the 6-node DAG (`Log Forensics` → `Root-Cause RAG` → `Patch Synthesizer` → `Verification Runner` → `Blast-Radius Gate` → `PR Publisher`):
  - Show Stage 1 catching the simulated HTTP `429` fault, displaying the `2x retry` badge, and recovering via exponential backoff with jitter.
  - Show Stage 2 querying the pure-TypeScript **BM25 retriever** and citing `RB-104` with its exact score.
  - Switch briefly to the **Tool Traces & Stream** tab to show the real-time SSE log and tool execution latencies.

### 1:10 – 1:55 | Unified Diff, Verification & HITL Governance Gate
- Return to **Triage & Remediation**:
  - Show the synthesized unified diff replacing `req.json()` + `JSON.stringify()` with `await req.text()` + structured `400` handling and a rollback plan.
  - Point out the **Blast-Radius Governance Gate** (SEV-1 + critical path = human review required).
  - Click **Request Revision**, enter a quick note (e.g., *"Also log missing signature header"*), or click **Approve & Publish PR** to complete Stage 6 and mark `INC-4821` **RESOLVED**.

### 1:55 – 2:30 | Custom Incident Ingestion, Architecture & Tests
- Click **+ New Incident** (or mention `POST /api/webhooks/pagerduty`) to show custom log/stack ingestion.
- Open **Architecture** drawer and run **Export Postmortem** to show the downloadable Markdown report.
- Finish with terminal/CI verification (`npm run typecheck`, `npm test` — 9/9 passing, `npm run build`).
