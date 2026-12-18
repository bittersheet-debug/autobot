import type { NextRequest } from "next/server";
import { getDb } from "@/db";
import { generateRandomToken, hmacHash, safeCompareHex } from "./crypto";
import {
  evaluateAccessStatus,
  type AccessDurationType,
  type AccessStatus,
} from "./access-duration";
import { OWNER_COOKIE_NAME, SUPERADMIN_COOKIE_NAME } from "./constants";

export { OWNER_COOKIE_NAME, SUPERADMIN_COOKIE_NAME };

const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 days

export interface OwnerAuthContext {
  sessionId: string;
  ownerId: number;
  username: string;
  telegramId: string;
  storeName: string;
  durationType: AccessDurationType;
  accessStatus: AccessStatus;
  startsAt: string;
  expiresAt: string | null;
}

export interface SuperAdminAuthContext {
  sessionId: string;
  userId: number;
  username: string;
  displayName: string;
}

// In-memory brute-force rate limiter
const g = globalThis as unknown as {
  __aoRateLimits?: Map<string, { count: number; resetAt: number }>;
};

export function checkRateLimit(
  key: string,
  maxAttempts = 8,
  windowMs = 15 * 60 * 1000
): { allowed: boolean; retryAfterSec: number } {
  if (!g.__aoRateLimits) {
    g.__aoRateLimits = new Map();
  }
  const now = Date.now();
  const entry = g.__aoRateLimits.get(key);
  if (!entry || entry.resetAt <= now) {
    g.__aoRateLimits.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true, retryAfterSec: 0 };
  }
  if (entry.count >= maxAttempts) {
    return {
      allowed: false,
      retryAfterSec: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)),
    };
  }
  entry.count += 1;
  return { allowed: true, retryAfterSec: 0 };
}

export function clearRateLimit(key: string): void {
  g.__aoRateLimits?.delete(key);
}

export function getClientIp(req?: Request | NextRequest): string {
  if (req) {
    const fwd = req.headers.get("x-forwarded-for");
    if (fwd) return fwd.split(",")[0].trim();
    const real = req.headers.get("x-real-ip");
    if (real) return real.trim();
  }
  return "127.0.0.1";
}

export function verifyCsrfOrigin(req: Request): boolean {
  const method = req.method.toUpperCase();
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") return true;

  const origin = req.headers.get("origin");
  const host = req.headers.get("x-forwarded-host") || req.headers.get("host");
  if (!origin) {
    // Non-browser API clients without Origin can still be verified if sec-fetch-site isn't cross-site
    const fetchSite = req.headers.get("sec-fetch-site");
    if (fetchSite && fetchSite === "cross-site") return false;
    return true;
  }
  if (!host) return false;
  try {
    const originHost = new URL(origin).host;
    return originHost === host;
  } catch {
    return false;
  }
}

export async function createSession(
  actorType: "OWNER" | "SUPERADMIN",
  actorId: number,
  ipAddress: string,
  userAgent: string
): Promise<{ cookieValue: string; expiresAt: Date; sessionId: string }> {
  const db = await getDb();
  const sessionId = generateRandomToken(16);
  const rawToken = generateRandomToken(32);
  const tokenHash = hmacHash(rawToken);
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);

  await db.query(
    `INSERT INTO sessions (id, actor_type, actor_id, token_hash, ip_address, user_agent, expires_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [sessionId, actorType, actorId, tokenHash, ipAddress, userAgent.slice(0, 250), expiresAt.toISOString()]
  );

  return {
    cookieValue: `${sessionId}.${rawToken}`,
    expiresAt,
    sessionId,
  };
}

export async function revokeSessionByCookieValue(cookieValue: string | undefined): Promise<void> {
  if (!cookieValue) return;
  const [sessionId] = cookieValue.split(".");
  if (!sessionId) return;
  const db = await getDb();
  await db.query("UPDATE sessions SET revoked_at = NOW() WHERE id = $1", [sessionId]);
}

export function buildCookieOptions(expiresAt: Date) {
  const isProdHttps =
    process.env.NODE_ENV === "production" &&
    (process.env.APP_PUBLIC_URL || "").startsWith("https://");
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    path: "/",
    expires: expiresAt,
    secure: isProdHttps,
  };
}

export async function getOwnerSession(req?: NextRequest): Promise<OwnerAuthContext | null> {
  try {
    let cookieVal: string | undefined;
    if (req) {
      cookieVal = req.cookies.get(OWNER_COOKIE_NAME)?.value;
    } else {
      const { cookies } = await import("next/headers");
      const store = await cookies();
      cookieVal = store.get(OWNER_COOKIE_NAME)?.value;
    }
    if (!cookieVal) return null;

    const parts = cookieVal.split(".");
    if (parts.length !== 2) return null;
    const [sessionId, rawToken] = parts;
    if (!sessionId || !rawToken) return null;

    const db = await getDb();
    const res = await db.query<{
      session_id: string;
      token_hash: string;
      session_expires: string;
      revoked_at: string | null;
      owner_id: number;
      username: string;
      telegram_id: string;
      store_name: string;
      is_deleted: boolean;
      duration_type: AccessDurationType;
      access_status: AccessStatus;
      starts_at: string;
      expires_at: string | null;
    }>(
      `SELECT s.id AS session_id, s.token_hash, s.expires_at AS session_expires, s.revoked_at,
              o.id AS owner_id, o.username, o.telegram_id, o.store_name, o.is_deleted,
              ak.duration_type, ak.status AS access_status, ak.starts_at, ak.expires_at
       FROM sessions s
       JOIN owners o ON o.id = s.actor_id
       JOIN access_keys ak ON ak.owner_id = o.id
       WHERE s.id = $1 AND s.actor_type = 'OWNER'`,
      [sessionId]
    );

    if (res.rows.length === 0) return null;
    const row = res.rows[0];
    if (row.revoked_at || row.is_deleted) return null;
    if (new Date(row.session_expires).getTime() <= Date.now()) return null;
    if (!safeCompareHex(row.token_hash, hmacHash(rawToken))) return null;

    const evalRes = evaluateAccessStatus(
      row.access_status,
      row.duration_type,
      row.expires_at
    );

    if (!evalRes.isActive) {
      if (evalRes.isExpired && row.access_status !== "KEDALUWARSA") {
        await db.query(
          "UPDATE access_keys SET status = 'KEDALUWARSA', updated_at = NOW() WHERE owner_id = $1",
          [row.owner_id]
        );
      }
      return null;
    }

    return {
      sessionId: row.session_id,
      ownerId: row.owner_id,
      username: row.username,
      telegramId: row.telegram_id,
      storeName: row.store_name,
      durationType: row.duration_type,
      accessStatus: evalRes.effectiveStatus,
      startsAt: row.starts_at,
      expiresAt: row.expires_at,
    };
  } catch {
    return null;
  }
}

export async function getSuperAdminSession(
  req?: NextRequest
): Promise<SuperAdminAuthContext | null> {
  try {
    let cookieVal: string | undefined;
    if (req) {
      cookieVal = req.cookies.get(SUPERADMIN_COOKIE_NAME)?.value;
    } else {
      const { cookies } = await import("next/headers");
      const store = await cookies();
      cookieVal = store.get(SUPERADMIN_COOKIE_NAME)?.value;
    }
    if (!cookieVal) return null;

    const parts = cookieVal.split(".");
    if (parts.length !== 2) return null;
    const [sessionId, rawToken] = parts;
    if (!sessionId || !rawToken) return null;

    const db = await getDb();
    const res = await db.query<{
      session_id: string;
      token_hash: string;
      session_expires: string;
      revoked_at: string | null;
      user_id: number;
      username: string;
      display_name: string;
      is_active: boolean;
    }>(
      `SELECT s.id AS session_id, s.token_hash, s.expires_at AS session_expires, s.revoked_at,
              u.id AS user_id, u.username, u.display_name, u.is_active
       FROM sessions s
       JOIN users u ON u.id = s.actor_id
       WHERE s.id = $1 AND s.actor_type = 'SUPERADMIN' AND u.role = 'SUPERADMIN'`,
      [sessionId]
    );

    if (res.rows.length === 0) return null;
    const row = res.rows[0];
    if (row.revoked_at || !row.is_active) return null;
    if (new Date(row.session_expires).getTime() <= Date.now()) return null;
    if (!safeCompareHex(row.token_hash, hmacHash(rawToken))) return null;

    return {
      sessionId: row.session_id,
      userId: row.user_id,
      username: row.username,
      displayName: row.display_name,
    };
  } catch {
    return null;
  }
}

export async function getRequestMeta(req?: Request): Promise<{ ip: string; ua: string }> {
  if (req) {
    return {
      ip: getClientIp(req),
      ua: req.headers.get("user-agent") || "",
    };
  }
  const { headers } = await import("next/headers");
  const h = await headers();
  return {
    ip: h.get("x-forwarded-for")?.split(",")[0].trim() || "127.0.0.1",
    ua: h.get("user-agent") || "",
  };
}
