import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getOwnerSession, verifyCsrfOrigin } from "@/lib/auth";
import { getBotManager } from "@/lib/bot-manager";

export const dynamic = "force-dynamic";

const controlSchema = z.object({
  action: z.enum(["start", "stop", "restart"]),
});

export async function POST(req: NextRequest) {
  if (!verifyCsrfOrigin(req)) {
    return NextResponse.json({ error: "CSRF validation failed" }, { status: 403 });
  }
  const owner = await getOwnerSession(req);
  if (!owner) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Payload tidak valid." }, { status: 400 });
  }

  const parsed = controlSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Aksi tidak valid." }, { status: 400 });
  }

  const manager = getBotManager();
  try {
    if (parsed.data.action === "start") {
      await manager.startBot(owner.ownerId);
    } else if (parsed.data.action === "stop") {
      await manager.stopBot(owner.ownerId, true);
    } else if (parsed.data.action === "restart") {
      await manager.restartBot(owner.ownerId);
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal mengontrol bot." },
      { status: 400 }
    );
  }
}
