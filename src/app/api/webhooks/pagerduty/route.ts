import { NextResponse } from "next/server";
import { z } from "zod";
import { createIncident } from "@/lib/store/incidentStore";

const WebhookSchema = z.object({
  title: z.string().min(4),
  service: z.string().min(2),
  severity: z.enum(["sev1", "sev2", "sev3"]).default("sev2"),
  logs: z.array(z.string()).default([]),
  stackTrace: z.string().default("")
});

export async function POST(req: Request) {
  try {
    const raw = await req.json();
    const parsed = WebhookSchema.parse(raw);
    const incident = createIncident({
      ...parsed,
      source: "pagerduty"
    });
    return NextResponse.json(
      { ok: true, incidentId: incident.id, key: incident.key },
      { status: 201 }
    );
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Invalid webhook" },
      { status: 400 }
    );
  }
}
