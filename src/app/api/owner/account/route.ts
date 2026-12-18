import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { getClientIp, getOwnerSession, verifyCsrfOrigin } from "@/lib/auth";
import { recordAuditLog } from "@/lib/audit";

export const dynamic = "force-dynamic";

const updateAccountSchema = z.object({
  storeName: z.string().trim().min(2).max(80),
  telegramId: z.string().trim().max(40).optional().default(""),
});

export async function GET(req: NextRequest) {
  const owner = await getOwnerSession(req);
  if (!owner) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const db = await getDb();
  const [keyRes, logsRes] = await Promise.all([
    db.query<{ key_masked: string; last_used_at: string | null }>(
      "SELECT key_masked, last_used_at FROM access_keys WHERE owner_id = $1",
      [owner.ownerId]
    ),
    db.query<{
      id: number;
      actor_type: string;
      action: string;
      target_type: string;
      target_id: string;
      ip_address: string;
      created_at: string;
    }>(
      `SELECT id, actor_type, action, target_type, target_id, ip_address, created_at
       FROM audit_logs WHERE owner_id = $1
       ORDER BY created_at DESC LIMIT 30`,
      [owner.ownerId]
    ),
  ]);

  return NextResponse.json({
    account: {
      ...owner,
      keyMasked: keyRes.rows[0]?.key_masked || "AO-••••-••••",
      lastUsedAt: keyRes.rows[0]?.last_used_at || null,
    },
    logs: logsRes.rows,
  });
}

export async function PATCH(req: NextRequest) {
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

  const parsed = updateAccountSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Nama toko tidak valid." }, { status: 400 });
  }

  const db = await getDb();
  await db.query(
    `UPDATE owners SET store_name = $1, telegram_id = $2, updated_at = NOW() WHERE id = $3`,
    [parsed.data.storeName, parsed.data.telegramId, owner.ownerId]
  );

  await recordAuditLog({
    actorType: "OWNER",
    actorId: owner.ownerId,
    ownerId: owner.ownerId,
    action: "OWNER_PROFILE_UPDATED",
    targetType: "owner",
    targetId: owner.ownerId,
    metadata: { storeName: parsed.data.storeName },
    ipAddress: getClientIp(req),
  });

  return NextResponse.json({ ok: true });
}
