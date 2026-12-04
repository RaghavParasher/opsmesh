import { z } from "zod";
import { runIncidentTriage } from "@/lib/agents/orchestrator";
import { getIncidentById } from "@/lib/store/incidentStore";
import { RunStreamEvent } from "@/lib/types";

const RunBodySchema = z.object({
  provider: z.enum(["replay", "gemini", "openai"]).default("replay"),
  apiKey: z.string().optional(),
  injectRateLimit: z.boolean().optional(),
  autoApproveLowRisk: z.boolean().optional(),
  revisionFeedback: z.string().optional()
});

export const dynamic = "force-dynamic";

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const incident = getIncidentById(id);
  if (!incident) {
    return Response.json({ error: `Incident ${id} not found` }, { status: 404 });
  }

  let body: z.infer<typeof RunBodySchema>;
  try {
    const raw = await req.json();
    body = RunBodySchema.parse(raw);
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : "Invalid run parameters" },
      { status: 400 }
    );
  }

  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: RunStreamEvent) => {
        const line = `data: ${JSON.stringify(event)}\n\n`;
        controller.enqueue(encoder.encode(line));
      };

      try {
        await runIncidentTriage(id, body, send);
      } catch (err) {
        const errorMsg = err instanceof Error ? err.message : String(err);
        send({
          type: "run_failed",
          incidentId: id,
          data: { error: errorMsg },
          timestamp: new Date().toISOString()
        });
      } finally {
        controller.close();
      }
    }
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive"
    }
  });
}
