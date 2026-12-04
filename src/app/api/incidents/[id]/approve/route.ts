import { NextResponse } from "next/server";
import { z } from "zod";
import {
  approveIncidentPatch,
  rejectIncidentPatch
} from "@/lib/agents/orchestrator";
import { resetIncidentToOpen } from "@/lib/store/incidentStore";

const ActionSchema = z.object({
  action: z.enum(["approve", "reject", "reset"]),
  reason: z.string().optional(),
  actor: z.string().optional()
});

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const raw = await req.json();
    const parsed = ActionSchema.parse(raw);

    if (parsed.action === "approve") {
      const updated = await approveIncidentPatch(id, parsed.actor || "oncall-engineer");
      return NextResponse.json({ incident: updated });
    }

    if (parsed.action === "reject") {
      const updated = rejectIncidentPatch(
        id,
        parsed.reason || "Engineer requested manual remediation",
        parsed.actor || "oncall-engineer"
      );
      return NextResponse.json({ incident: updated });
    }

    const reset = resetIncidentToOpen(id);
    if (!reset) {
      return NextResponse.json({ error: "Incident not found" }, { status: 404 });
    }
    return NextResponse.json({ incident: reset });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Action failed";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
