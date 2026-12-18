import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { getClientIp, getSuperAdminSession, verifyCsrfOrigin } from "@/lib/auth";
import { encryptSecret, generateAccessKey, hmacHash, maskSecret } from "@/lib/crypto";
import {
  calculateExpiryDate,
  extendExpiryDate,
  type AccessDurationType,
  type AccessStatus,
} from "@/lib/access-duration";
import { getBotManager } from "@/lib/bot-manager";
import { recordAuditLog } from "@/lib/audit";
import { emitToSuperAdmin } from "@/lib/ws-hub";

export const dynamic = "force-dynamic";

const accessActionSchema = z.object({
  action: z.enum(["EXTEND", "CHANGE_DURATION", "DISABLE", "ENABLE", "REGENERATE_KEY"]),
  durationType: z.enum(["PERBULAN", "PERTAHUN", "PERMANEN"]).optional(),
  customExpiresAt: z.string().nullable().optional(),
});

export async function POST(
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

  const parsed = accessActionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Aksi akses tidak valid." }, { status: 400 });
  }

  const db = await getDb();
  const akRes = await db.query<{
    duration_type: AccessDurationType;
    starts_at: string;
    expires_at: string | null;
    status: AccessStatus;
  }>("SELECT duration_type, starts_at, expires_at, status FROM access_keys WHERE owner_id = $1", [
    ownerId,
  ]);
  if (akRes.rows.length === 0) {
    return NextResponse.json({ error: "Akses Owner tidak ditemukan." }, { status: 404 });
  }
  const current = akRes.rows[0];
  const { action, durationType, customExpiresAt } = parsed.data;

  if (action === "DISABLE") {
    await db.query(
      `UPDATE access_keys SET status = 'DINONAKTIFKAN', updated_at = NOW() WHERE owner_id = $1`,
      [ownerId]
    );
    await db.query(
      "UPDATE sessions SET revoked_at = NOW() WHERE actor_type = 'OWNER' AND actor_id = $1",
      [ownerId]
    );
    await getBotManager().stopBot(ownerId, true).catch(() => {});
  } else if (action === "ENABLE") {
    let nextStatus: AccessStatus =
      current.duration_type === "PERMANEN" ? "PERMANEN" : "AKTIF";
    let nextExpires = current.expires_at ? new Date(current.expires_at) : null;
    // If expired, auto-extend from today by current durationType (or at least 1 month)
    if (
      current.duration_type !== "PERMANEN" &&
      (!nextExpires || nextExpires.getTime() <= Date.now())
    ) {
      nextExpires = calculateExpiryDate(new Date(), current.duration_type);
      nextStatus = "AKTIF";
    }
    await db.query(
      `UPDATE access_keys SET status = $2, expires_at = $3, updated_at = NOW() WHERE owner_id = $1`,
      [ownerId, nextStatus, nextExpires ? nextExpires.toISOString() : null]
    );
  } else if (action === "EXTEND") {
    const extType = durationType || current.duration_type;
    let nextExpires: Date | null = null;
    if (customExpiresAt) {
      nextExpires = new Date(customExpiresAt);
    } else if (extType === "PERMANEN") {
      nextExpires = null;
    } else {
      nextExpires = extendExpiryDate(
        current.expires_at ? new Date(current.expires_at) : null,
        extType
      );
    }
    const nextStatus: AccessStatus = extType === "PERMANEN" ? "PERMANEN" : "AKTIF";
    await db.query(
      `UPDATE access_keys
       SET duration_type = $2, expires_at = $3, status = $4, updated_at = NOW()
       WHERE owner_id = $1`,
      [ownerId, extType, nextExpires ? nextExpires.toISOString() : null, nextStatus]
    );
  } else if (action === "CHANGE_DURATION") {
    const newType = durationType || "PERBULAN";
    const base = new Date();
    const nextExpires =
      customExpiresAt && newType !== "PERMANEN"
        ? new Date(customExpiresAt)
        : calculateExpiryDate(base, newType);
    const nextStatus: AccessStatus = newType === "PERMANEN" ? "PERMANEN" : "AKTIF";
    await db.query(
      `UPDATE access_keys
       SET duration_type = $2, starts_at = NOW(), expires_at = $3, status = $4, updated_at = NOW()
       WHERE owner_id = $1`,
      [ownerId, newType, nextExpires ? nextExpires.toISOString() : null, nextStatus]
    );
  } else if (action === "REGENERATE_KEY") {
    const newKey = generateAccessKey();
    await db.query(
      `UPDATE access_keys
       SET key_hash = $2, key_encrypted = $3, key_masked = $4, updated_at = NOW()
       WHERE owner_id = $1`,
      [ownerId, hmacHash(newKey), encryptSecret(newKey), maskSecret(newKey, 7, 4)]
    );
    await db.query(
      "UPDATE sessions SET revoked_at = NOW() WHERE actor_type = 'OWNER' AND actor_id = $1",
      [ownerId]
    );
    await recordAuditLog({
      actorType: "SUPERADMIN",
      actorId: admin.userId,
      ownerId,
      action: "OWNER_ACCESS_KEY_REGENERATED",
      targetType: "access_key",
      targetId: ownerId,
      ipAddress: getClientIp(req),
    });
    emitToSuperAdmin("owner:updated", { ownerId });
    return NextResponse.json({ ok: true, newAccessKey: newKey });
  }

  await recordAuditLog({
    actorType: "SUPERADMIN",
    actorId: admin.userId,
    ownerId,
    action: `OWNER_ACCESS_${action}`,
    targetType: "access_key",
    targetId: ownerId,
    metadata: { durationType: durationType || current.duration_type },
    ipAddress: getClientIp(req),
  });
  emitToSuperAdmin("owner:updated", { ownerId });

  return NextResponse.json({ ok: true });
}
