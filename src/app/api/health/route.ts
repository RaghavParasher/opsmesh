import { NextResponse } from "next/server";
import { getCircuitStates } from "@/lib/llm/provider";
import { getStoreSnapshot } from "@/lib/store/incidentStore";

export async function GET() {
  const snapshot = getStoreSnapshot();
  return NextResponse.json({
    status: "ok",
    service: "opsmesh-control-plane",
    incidentsCount: snapshot.incidents.length,
    runbooksCount: snapshot.runbooks.length,
    auditEventsCount: snapshot.auditLog.length,
    circuitBreakers: getCircuitStates(),
    providers: {
      replay: true,
      geminiEnvConfigured: Boolean(process.env.GEMINI_API_KEY),
      openaiEnvConfigured: Boolean(process.env.OPENAI_API_KEY)
    },
    timestamp: new Date().toISOString()
  });
}
