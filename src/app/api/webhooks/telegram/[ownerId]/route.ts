import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import type { Update } from "telegraf/types";
import { getDb } from "@/db";
import { getBotManager } from "@/lib/bot-manager";

export const dynamic = "force-dynamic";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ ownerId: string }> }
) {
  const { ownerId: ownerParam } = await context.params;
  const ownerId = Number.parseInt(ownerParam, 10);
  if (!Number.isFinite(ownerId)) {
    return NextResponse.json({ error: "Invalid owner" }, { status: 400 });
  }

  const db = await getDb();
  const res = await db.query<{ webhook_secret: string }>(
    "SELECT webhook_secret FROM telegram_bots WHERE owner_id = $1",
    [ownerId]
  );
  const expectedSecret = res.rows[0]?.webhook_secret || "";
  const providedSecret = req.headers.get("x-telegram-bot-api-secret-token") || "";

  if (!expectedSecret || !providedSecret) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const a = Buffer.from(expectedSecret);
  const b = Buffer.from(providedSecret);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return NextResponse.json({ error: "Invalid webhook secret" }, { status: 403 });
  }

  try {
    const update = (await req.json()) as Update;
    const bot = await getBotManager().getOrCreateWebhookBot(ownerId);
    if (!bot) {
      return NextResponse.json({ error: "Bot not configured" }, { status: 404 });
    }
    await bot.handleUpdate(update);
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error(`[Webhook Telegram owner=${ownerId}] Error:`, err);
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
