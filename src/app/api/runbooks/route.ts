import { NextResponse } from "next/server";
import { z } from "zod";
import { addRunbook, getStoreSnapshot } from "@/lib/store/incidentStore";

const CreateRunbookSchema = z.object({
  title: z.string().min(5).max(140),
  category: z.string().min(2).max(60),
  tags: z.array(z.string()).min(1),
  symptoms: z.string().min(8),
  remediation: z.string().min(8),
  content: z.string().min(10)
});

export async function GET() {
  const { runbooks } = getStoreSnapshot();
  return NextResponse.json({ runbooks });
}

export async function POST(req: Request) {
  try {
    const raw = await req.json();
    const parsed = CreateRunbookSchema.parse(raw);
    const runbook = addRunbook(parsed);
    return NextResponse.json({ runbook }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Invalid runbook payload" },
      { status: 400 }
    );
  }
}
