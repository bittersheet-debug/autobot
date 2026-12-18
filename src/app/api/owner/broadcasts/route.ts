import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/db";
import { getClientIp, getOwnerSession, verifyCsrfOrigin } from "@/lib/auth";
import { saveUploadedImage } from "@/lib/upload";
import { getBotManager } from "@/lib/bot-manager";
import { recordAuditLog } from "@/lib/audit";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const owner = await getOwnerSession(req);
  if (!owner) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const db = await getDb();
  const [custCountRes, listRes] = await Promise.all([
    db.query<{ total: string | number; active: string | number }>(
      `SELECT COUNT(*) AS total,
              COUNT(*) FILTER (WHERE is_blocked = FALSE AND allow_broadcast = TRUE) AS active
       FROM telegram_customers WHERE owner_id = $1`,
      [owner.ownerId]
    ),
    db.query<{
      id: number;
      message_text: string;
      image_path: string;
      caption: string;
      total_recipients: number;
      sent_count: number;
      failed_count: number;
      status: string;
      error_summary: string;
      created_at: string;
      completed_at: string | null;
    }>(
      `SELECT * FROM broadcasts WHERE owner_id = $1 ORDER BY created_at DESC LIMIT 50`,
      [owner.ownerId]
    ),
  ]);

  return NextResponse.json({
    recipientsSummary: {
      total: Number(custCountRes.rows[0]?.total || 0),
      active: Number(custCountRes.rows[0]?.active || 0),
    },
    broadcasts: listRes.rows,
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

  let messageText = "";
  let caption = "";
  let imagePath = "";

  try {
    const contentType = req.headers.get("content-type") || "";
    if (contentType.includes("multipart/form-data")) {
      const form = await req.formData();
      messageText = String(form.get("messageText") || "").trim();
      caption = String(form.get("caption") || "").trim();
      const file = form.get("image");
      if (file && file instanceof File && file.size > 0) {
        const buf = Buffer.from(await file.arrayBuffer());
        const saved = saveUploadedImage("broadcast", owner.ownerId, buf);
        imagePath = saved.relativePath;
      }
    } else {
      const json = (await req.json()) as { messageText?: string; caption?: string };
      messageText = String(json.messageText || "").trim();
      caption = String(json.caption || "").trim();
    }
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal memproses broadcast." },
      { status: 400 }
    );
  }

  const finalBody = caption || messageText;
  if (!finalBody) {
    return NextResponse.json(
      { error: "Teks pesan atau caption broadcast wajib diisi." },
      { status: 400 }
    );
  }

  const db = await getDb();
  const countRes = await db.query<{ active: string | number }>(
    `SELECT COUNT(*) AS active FROM telegram_customers
     WHERE owner_id = $1 AND is_blocked = FALSE AND allow_broadcast = TRUE`,
    [owner.ownerId]
  );
  const totalRecipients = Number(countRes.rows[0]?.active || 0);

  const ins = await db.query<{ id: number }>(
    `INSERT INTO broadcasts (owner_id, message_text, image_path, caption, total_recipients, status)
     VALUES ($1, $2, $3, $4, $5, 'QUEUED') RETURNING id`,
    [owner.ownerId, messageText || finalBody, imagePath, caption || messageText, totalRecipients]
  );
  const broadcastId = ins.rows[0].id;

  await recordAuditLog({
    actorType: "OWNER",
    actorId: owner.ownerId,
    ownerId: owner.ownerId,
    action: "BROADCAST_QUEUED",
    targetType: "broadcast",
    targetId: broadcastId,
    metadata: { totalRecipients, hasImage: Boolean(imagePath) },
    ipAddress: getClientIp(req),
  });

  if (process.env.SEPARATE_BOT_WORKER !== "true") {
    void getBotManager().runBroadcastJob(broadcastId, owner.ownerId);
  }

  return NextResponse.json({ ok: true, broadcastId, totalRecipients }, { status: 201 });
}
