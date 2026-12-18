import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import {
  buildCookieOptions,
  checkRateLimit,
  clearRateLimit,
  createSession,
  getClientIp,
  OWNER_COOKIE_NAME,
  verifyCsrfOrigin,
} from "@/lib/auth";
import { hmacHash, safeCompareHex } from "@/lib/crypto";
import {
  evaluateAccessStatus,
  type AccessDurationType,
  type AccessStatus,
} from "@/lib/access-duration";
import { recordAuditLog } from "@/lib/audit";

export const dynamic = "force-dynamic";

const loginSchema = z.object({
  username: z.string().trim().min(2).max(64),
  accessKey: z.string().trim().min(4).max(128),
});

export async function POST(req: NextRequest) {
  if (!verifyCsrfOrigin(req)) {
    return NextResponse.json({ error: "Permintaan lintas situs ditolak (CSRF)." }, { status: 403 });
  }

  const ip = getClientIp(req);
  const ua = req.headers.get("user-agent") || "";

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Format request tidak valid." }, { status: 400 });
  }

  const parsed = loginSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Username dan ID Akses wajib diisi dengan benar." },
      { status: 400 }
    );
  }

  const username = parsed.data.username.toLowerCase();
  const accessKey = parsed.data.accessKey.toUpperCase();
  const rateKey = `owner_login:${ip}:${username}`;
  const rl = checkRateLimit(rateKey, 10, 15 * 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `Terlalu banyak percobaan login. Coba lagi dalam ${rl.retryAfterSec} detik.` },
      { status: 429 }
    );
  }

  const db = await getDb();

  // Check maintenance mode
  const settingsRes = await db.query<{ value: { maintenance_mode?: boolean } }>(
    "SELECT value FROM website_settings WHERE key = 'general'"
  );
  if (settingsRes.rows[0]?.value?.maintenance_mode) {
    return NextResponse.json(
      { error: "Website sedang dalam mode pemeliharaan oleh Super Admin." },
      { status: 503 }
    );
  }

  const res = await db.query<{
    owner_id: number;
    username: string;
    store_name: string;
    is_deleted: boolean;
    key_hash: string;
    duration_type: AccessDurationType;
    status: AccessStatus;
    starts_at: string;
    expires_at: string | null;
  }>(
    `SELECT o.id AS owner_id, o.username, o.store_name, o.is_deleted,
            ak.key_hash, ak.duration_type, ak.status, ak.starts_at, ak.expires_at
     FROM owners o
     JOIN access_keys ak ON ak.owner_id = o.id
     WHERE LOWER(o.username) = $1`,
    [username]
  );

  if (res.rows.length === 0 || res.rows[0].is_deleted) {
    return NextResponse.json(
      { error: "Username atau ID Akses tidak valid." },
      { status: 401 }
    );
  }

  const row = res.rows[0];
  const candidateHash = hmacHash(accessKey);
  if (!safeCompareHex(row.key_hash, candidateHash)) {
    await recordAuditLog({
      actorType: "OWNER",
      ownerId: row.owner_id,
      action: "OWNER_LOGIN_FAILED_KEY",
      targetType: "owner",
      targetId: row.owner_id,
      ipAddress: ip,
    });
    return NextResponse.json(
      { error: "Username atau ID Akses tidak valid." },
      { status: 401 }
    );
  }

  const evalRes = evaluateAccessStatus(row.status, row.duration_type, row.expires_at);
  if (!evalRes.isActive) {
    if (evalRes.isExpired && row.status !== "KEDALUWARSA") {
      await db.query(
        "UPDATE access_keys SET status = 'KEDALUWARSA', updated_at = NOW() WHERE owner_id = $1",
        [row.owner_id]
      );
    }
    await recordAuditLog({
      actorType: "OWNER",
      ownerId: row.owner_id,
      action: "OWNER_LOGIN_REJECTED_STATUS",
      targetType: "owner",
      targetId: row.owner_id,
      metadata: { effectiveStatus: evalRes.effectiveStatus },
      ipAddress: ip,
    });

    const msg =
      evalRes.effectiveStatus === "DINONAKTIFKAN"
        ? "Akses akun Anda telah dinonaktifkan oleh Super Admin SUPPORTDEHAN."
        : "Masa akses akun Anda telah kedaluwarsa. Hubungi Super Admin SUPPORTDEHAN untuk perpanjangan.";
    return NextResponse.json({ error: msg, code: evalRes.effectiveStatus }, { status: 403 });
  }

  clearRateLimit(rateKey);

  await db.query(
    "UPDATE access_keys SET last_used_at = NOW(), updated_at = NOW() WHERE owner_id = $1",
    [row.owner_id]
  );

  const session = await createSession("OWNER", row.owner_id, ip, ua);
  await recordAuditLog({
    actorType: "OWNER",
    actorId: row.owner_id,
    ownerId: row.owner_id,
    action: "OWNER_LOGIN_SUCCESS",
    targetType: "owner",
    targetId: row.owner_id,
    ipAddress: ip,
  });

  const response = NextResponse.json({
    ok: true,
    owner: {
      ownerId: row.owner_id,
      username: row.username,
      storeName: row.store_name,
      durationType: row.duration_type,
      accessStatus: evalRes.effectiveStatus,
      expiresAt: row.expires_at,
    },
  });

  response.cookies.set(
    OWNER_COOKIE_NAME,
    session.cookieValue,
    buildCookieOptions(session.expiresAt)
  );
  return response;
}
