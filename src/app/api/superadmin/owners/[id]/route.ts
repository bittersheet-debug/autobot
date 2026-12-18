import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { getClientIp, getSuperAdminSession, verifyCsrfOrigin } from "@/lib/auth";
import { getBotManager } from "@/lib/bot-manager";
import { recordAuditLog } from "@/lib/audit";
import { emitToSuperAdmin } from "@/lib/ws-hub";

export const dynamic = "force-dynamic";

const updateSchema = z.object({
  username: z
    .string()
    .trim()
    .min(3)
    .max(40)
    .regex(/^[a-zA-Z0-9_.-]+$/)
    .optional(),
  telegramId: z.string().trim().min(1).max(40).optional(),
  storeName: z.string().trim().min(1).max(80).optional(),
  notes: z.string().trim().max(300).optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  if (!verifyCsrfOrigin(req)) {
    return NextResponse.json({ error: "CSRF validation failed" }, { status: 403 });
  }
  const admin = await getSuperAdminSession(req);
  if (!admin) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  const ownerId = Number.parseInt(id, 10);
  if (!Number.isFinite(ownerId)) {
    return NextResponse.json({ error: "ID tidak valid." }, { status: 400 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Payload tidak valid." }, { status: 400 });
  }

  const parsed = updateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Data update tidak valid." }, { status: 400 });
  }
  const d = parsed.data;
  const db = await getDb();

  if (d.username) {
    const dup = await db.query<{ id: number }>(
      "SELECT id FROM owners WHERE LOWER(username) = LOWER($1) AND id <> $2",
      [d.username, ownerId]
    );
    if (dup.rows.length > 0) {
      return NextResponse.json({ error: "Username sudah dipakai Owner lain." }, { status: 409 });
    }
  }

  const res = await db.query<{ id: number }>(
    `UPDATE owners
     SET username = COALESCE($1, username),
         telegram_id = COALESCE($2, telegram_id),
         store_name = COALESCE($3, store_name),
         notes = COALESCE($4, notes),
         updated_at = NOW()
     WHERE id = $5 AND is_deleted = FALSE
     RETURNING id`,
    [
      d.username ? d.username.toLowerCase() : null,
      d.telegramId ?? null,
      d.storeName ?? null,
      d.notes ?? null,
      ownerId,
    ]
  );

  if (res.rows.length === 0) {
    return NextResponse.json({ error: "Owner tidak ditemukan." }, { status: 404 });
  }

  await recordAuditLog({
    actorType: "SUPERADMIN",
    actorId: admin.userId,
    ownerId,
    action: "OWNER_UPDATED",
    targetType: "owner",
    targetId: ownerId,
    metadata: d as Record<string, unknown>,
    ipAddress: getClientIp(req),
  });
  emitToSuperAdmin("owner:updated", { ownerId });

  return NextResponse.json({ ok: true });
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  if (!verifyCsrfOrigin(req)) {
    return NextResponse.json({ error: "CSRF validation failed" }, { status: 403 });
  }
  const admin = await getSuperAdminSession(req);
  if (!admin) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  const ownerId = Number.parseInt(id, 10);
  if (!Number.isFinite(ownerId)) {
    return NextResponse.json({ error: "ID tidak valid." }, { status: 400 });
  }

  // Stop any running bot for this Owner first
  await getBotManager().stopBot(ownerId, true).catch(() => {});

  const db = await getDb();
  await db.query(
    "UPDATE sessions SET revoked_at = NOW() WHERE actor_type = 'OWNER' AND actor_id = $1",
    [ownerId]
  );
  const del = await db.query<{ id: number; username: string }>(
    "DELETE FROM owners WHERE id = $1 RETURNING id, username",
    [ownerId]
  );

  if (del.rows.length === 0) {
    return NextResponse.json({ error: "Owner tidak ditemukan." }, { status: 404 });
  }

  await recordAuditLog({
    actorType: "SUPERADMIN",
    actorId: admin.userId,
    action: "OWNER_DELETED",
    targetType: "owner",
    targetId: ownerId,
    metadata: { username: del.rows[0].username },
    ipAddress: getClientIp(req),
  });
  emitToSuperAdmin("owner:deleted", { ownerId });

  return NextResponse.json({ ok: true });
}
