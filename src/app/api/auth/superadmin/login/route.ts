import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import {
  buildCookieOptions,
  checkRateLimit,
  clearRateLimit,
  createSession,
  getClientIp,
  getSuperAdminSession,
  revokeSessionByCookieValue,
  SUPERADMIN_COOKIE_NAME,
  verifyCsrfOrigin,
} from "@/lib/auth";
import { verifyPassword } from "@/lib/crypto";
import { recordAuditLog } from "@/lib/audit";

export const dynamic = "force-dynamic";

const schema = z.object({
  username: z.string().trim().min(2).max(64),
  password: z.string().min(4).max(128),
});

export async function POST(req: NextRequest) {
  if (!verifyCsrfOrigin(req)) {
    return NextResponse.json({ error: "CSRF validation failed" }, { status: 403 });
  }

  const ip = getClientIp(req);
  const ua = req.headers.get("user-agent") || "";
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Payload tidak valid." }, { status: 400 });
  }

  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Username dan password wajib diisi." }, { status: 400 });
  }

  const username = parsed.data.username.toLowerCase();
  const rateKey = `admin_login:${ip}:${username}`;
  const rl = checkRateLimit(rateKey, 8, 15 * 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `Terlalu banyak percobaan login. Tunggu ${rl.retryAfterSec} detik.` },
      { status: 429 }
    );
  }

  const db = await getDb();
  const res = await db.query<{
    id: number;
    username: string;
    password_hash: string;
    display_name: string;
    is_active: boolean;
  }>(
    "SELECT id, username, password_hash, display_name, is_active FROM users WHERE LOWER(username) = $1 AND role = 'SUPERADMIN'",
    [username]
  );

  const user = res.rows[0];
  if (!user || !user.is_active || !verifyPassword(parsed.data.password, user.password_hash)) {
    return NextResponse.json({ error: "Kredensial Super Admin salah." }, { status: 401 });
  }

  clearRateLimit(rateKey);
  const session = await createSession("SUPERADMIN", user.id, ip, ua);

  await recordAuditLog({
    actorType: "SUPERADMIN",
    actorId: user.id,
    action: "SUPERADMIN_LOGIN_SUCCESS",
    targetType: "user",
    targetId: user.id,
    ipAddress: ip,
  });

  const response = NextResponse.json({
    ok: true,
    admin: {
      userId: user.id,
      username: user.username,
      displayName: user.display_name,
    },
  });
  response.cookies.set(
    SUPERADMIN_COOKIE_NAME,
    session.cookieValue,
    buildCookieOptions(session.expiresAt)
  );
  return response;
}

export async function GET(req: NextRequest) {
  const admin = await getSuperAdminSession(req);
  if (!admin) {
    return NextResponse.json({ authenticated: false });
  }
  return NextResponse.json({ authenticated: true, admin });
}

export async function DELETE(req: NextRequest) {
  if (!verifyCsrfOrigin(req)) {
    return NextResponse.json({ error: "CSRF validation failed" }, { status: 403 });
  }
  const admin = await getSuperAdminSession(req);
  const cookieVal = req.cookies.get(SUPERADMIN_COOKIE_NAME)?.value;
  await revokeSessionByCookieValue(cookieVal);

  if (admin) {
    await recordAuditLog({
      actorType: "SUPERADMIN",
      actorId: admin.userId,
      action: "SUPERADMIN_LOGOUT",
      targetType: "user",
      targetId: admin.userId,
      ipAddress: getClientIp(req),
    });
  }

  const res = NextResponse.json({ ok: true });
  res.cookies.delete(SUPERADMIN_COOKIE_NAME);
  return res;
}
