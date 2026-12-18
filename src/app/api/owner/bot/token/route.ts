import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { getOwnerSession, verifyCsrfOrigin } from "@/lib/auth";
import { getBotManager } from "@/lib/bot-manager";

export const dynamic = "force-dynamic";

const saveSchema = z.object({
  botName: z.string().trim().min(1, "Nama Bot wajib diisi.").max(80),
  botUsername: z.string().trim().max(80).optional().default(""),
  apiToken: z.string().trim().optional().default(""),
  runMode: z.enum(["POLLING", "WEBHOOK"]).optional().default("POLLING"),
  webhookUrl: z.string().trim().max(500).optional().default(""),
});

export async function GET(req: NextRequest) {
  const owner = await getOwnerSession(req);
  if (!owner) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const db = await getDb();
  const res = await db.query<{
    bot_name: string;
    bot_username: string;
    token_masked: string;
    token_encrypted: string;
    status: string;
    desired_state: string;
    run_mode: string;
    webhook_url: string;
    last_error: string;
    last_heartbeat_at: string | null;
    started_at: string | null;
    updated_at: string;
  }>("SELECT * FROM telegram_bots WHERE owner_id = $1", [owner.ownerId]);

  const publicUrl = (process.env.APP_PUBLIC_URL || "http://localhost:3000").replace(/\/+$/, "");
  const defaultWebhook = `${publicUrl}/api/webhooks/telegram/${owner.ownerId}`;
  const row = res.rows[0];

  return NextResponse.json({
    bot: row
      ? {
          botName: row.bot_name,
          botUsername: row.bot_username,
          tokenMasked: row.token_masked,
          hasToken: Boolean(row.token_encrypted),
          status: row.status,
          desiredState: row.desired_state,
          runMode: row.run_mode,
          webhookUrl: row.webhook_url || defaultWebhook,
          defaultWebhookUrl: defaultWebhook,
          lastError: row.last_error,
          lastHeartbeatAt: row.last_heartbeat_at,
          startedAt: row.started_at,
          updatedAt: row.updated_at,
        }
      : {
          botName: "",
          botUsername: "",
          tokenMasked: "",
          hasToken: false,
          status: "OFFLINE",
          desiredState: "STOPPED",
          runMode: "POLLING",
          webhookUrl: defaultWebhook,
          defaultWebhookUrl: defaultWebhook,
          lastError: "",
          lastHeartbeatAt: null,
          startedAt: null,
          updatedAt: null,
        },
  });
}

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

  const parsed = saveSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.errors[0]?.message || "Data bot tidak valid." },
      { status: 400 }
    );
  }

  try {
    await getBotManager().saveBotToken({
      ownerId: owner.ownerId,
      botName: parsed.data.botName,
      botUsername: parsed.data.botUsername,
      rawToken: parsed.data.apiToken,
      runMode: parsed.data.runMode,
      webhookUrl: parsed.data.webhookUrl,
    });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Token BotFather gagal diverifikasi oleh Telegram API.",
      },
      { status: 400 }
    );
  }
}
