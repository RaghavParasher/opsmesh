import { NextResponse } from "next/server";
import { z } from "zod";
import {
  createIncident,
  getStoreSnapshot,
  resetAllDemoData
} from "@/lib/store/incidentStore";

const CreateIncidentSchema = z.object({
  title: z.string().min(5).max(160),
  service: z.string().min(2).max(80),
  severity: z.enum(["sev1", "sev2", "sev3"]),
  environment: z.string().optional(),
  logs: z.array(z.string()).optional(),
  stackTrace: z.string().optional(),
  filePath: z.string().optional(),
  fileContent: z.string().optional()
});

export async function GET() {
  const snapshot = getStoreSnapshot();
  return NextResponse.json(snapshot);
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = CreateIncidentSchema.parse(body);
    const created = createIncident({
      title: parsed.title,
      service: parsed.service,
      severity: parsed.severity,
      environment: parsed.environment,
      source: "manual",
      logs: parsed.logs ?? [],
      stackTrace: parsed.stackTrace ?? "",
      filePath: parsed.filePath,
      fileContent: parsed.fileContent
    });
    return NextResponse.json({ incident: created }, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Invalid incident payload";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

export async function DELETE() {
  const fresh = resetAllDemoData();
  return NextResponse.json(fresh);
}
