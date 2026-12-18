import fs from "fs";
import path from "path";
import http from "http";
import { parse as parseUrl } from "url";
import next from "next";
import { WebSocketServer } from "ws";
import { getDb } from "./src/db";
import { getBotManager } from "./src/lib/bot-manager";
import { expireStaleOrders } from "./src/lib/orders";
import { registerWsClient } from "./src/lib/ws-hub";
import { hmacHash, safeCompareHex } from "./src/lib/crypto";
import { evaluateAccessStatus, type AccessDurationType, type AccessStatus } from "./src/lib/access-duration";
import { OWNER_COOKIE_NAME, SUPERADMIN_COOKIE_NAME } from "./src/lib/constants";

function loadEnvFile(): void {
  const envPath = path.resolve(process.cwd(), ".env");
  if (!fs.existsSync(envPath)) return;
  const content = fs.readFileSync(envPath, "utf8");
  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eqIdx = trimmed.indexOf("=");
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    let val = trimmed.slice(eqIdx + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (process.env[key] === undefined || process.env[key] === "") {
      process.env[key] = val;
    }
  }
}

loadEnvFile();

function parseCookieHeader(cookieHeader: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;
  for (const part of cookieHeader.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    try {
      result[k] = decodeURIComponent(v);
    } catch {
      result[k] = v;
    }
  }
  return result;
}

async function authenticateWsRequest(
  cookieHeader: string | undefined,
  channel: string
): Promise<{ role: "OWNER" | "SUPERADMIN"; ownerId?: number; userId?: number } | null> {
  const cookies = parseCookieHeader(cookieHeader);
  const db = await getDb();

  if (channel === "superadmin") {
    const raw = cookies[SUPERADMIN_COOKIE_NAME];
    if (!raw) return null;
    const [sessionId, token] = raw.split(".");
    if (!sessionId || !token) return null;
    const res = await db.query<{
      token_hash: string;
      expires_at: string;
      revoked_at: string | null;
      user_id: number;
      is_active: boolean;
    }>(
      `SELECT s.token_hash, s.expires_at, s.revoked_at, u.id AS user_id, u.is_active
       FROM sessions s JOIN users u ON u.id = s.actor_id
       WHERE s.id = $1 AND s.actor_type = 'SUPERADMIN' AND u.role = 'SUPERADMIN'`,
      [sessionId]
    );
    const row = res.rows[0];
    if (!row || row.revoked_at || !row.is_active) return null;
    if (new Date(row.expires_at).getTime() <= Date.now()) return null;
    if (!safeCompareHex(row.token_hash, hmacHash(token))) return null;
    return { role: "SUPERADMIN", userId: row.user_id };
  }

  const raw = cookies[OWNER_COOKIE_NAME];
  if (!raw) return null;
  const [sessionId, token] = raw.split(".");
  if (!sessionId || !token) return null;
  const res = await db.query<{
    token_hash: string;
    session_expires: string;
    revoked_at: string | null;
    owner_id: number;
    is_deleted: boolean;
    duration_type: AccessDurationType;
    status: AccessStatus;
    expires_at: string | null;
  }>(
    `SELECT s.token_hash, s.expires_at AS session_expires, s.revoked_at,
            o.id AS owner_id, o.is_deleted, ak.duration_type, ak.status, ak.expires_at
     FROM sessions s
     JOIN owners o ON o.id = s.actor_id
     JOIN access_keys ak ON ak.owner_id = o.id
     WHERE s.id = $1 AND s.actor_type = 'OWNER'`,
    [sessionId]
  );
  const row = res.rows[0];
  if (!row || row.revoked_at || row.is_deleted) return null;
  if (new Date(row.session_expires).getTime() <= Date.now()) return null;
  if (!safeCompareHex(row.token_hash, hmacHash(token))) return null;
  const evalRes = evaluateAccessStatus(row.status, row.duration_type, row.expires_at);
  if (!evalRes.isActive) return null;
  return { role: "OWNER", ownerId: row.owner_id };
}

async function enforceOwnerAccessExpiry(): Promise<void> {
  try {
    const db = await getDb();
    const expired = await db.query<{ owner_id: number }>(
      `UPDATE access_keys
       SET status = 'KEDALUWARSA', updated_at = NOW()
       WHERE status = 'AKTIF' AND duration_type <> 'PERMANEN' AND expires_at <= NOW()
       RETURNING owner_id`
    );

    if (expired.rows.length > 0) {
      const settingRes = await db.query<{ value: { auto_stop_expired_bots?: boolean } }>(
        "SELECT value FROM website_settings WHERE key = 'general'"
      );
      const autoStop = settingRes.rows[0]?.value?.auto_stop_expired_bots !== false;
      if (autoStop) {
        const botManager = getBotManager();
        for (const row of expired.rows) {
          await botManager.stopBot(row.owner_id, true).catch(() => {});
        }
      }
    }
  } catch (err) {
    console.error("[AccessExpiry] Error:", err);
  }
}

async function main() {
  const dev = process.env.NODE_ENV !== "production";
  const hostname = process.env.HOST || "0.0.0.0";
  const port = Number.parseInt(process.env.PORT || "3000", 10);

  const db = await getDb();
  console.log(
    `[DB] Connected (${db.isExternalPostgres() ? "PostgreSQL" : "Embedded PGlite"}) & schema ready.`
  );

  const app = next({ dev, hostname, port });
  const handle = app.getRequestHandler();
  await app.prepare();

  const server = http.createServer((req, res) => {
    const parsedUrl = parseUrl(req.url || "/", true);
    handle(req, res, parsedUrl);
  });

  const wss = new WebSocketServer({ noServer: true });
  const nextUpgradeHandler = app.getUpgradeHandler();

  server.on("upgrade", async (req, socket, head) => {
    const parsed = parseUrl(req.url || "/", true);
    if (parsed.pathname === "/ws") {
      const channel = String(parsed.query.channel || "owner");
      const auth = await authenticateWsRequest(req.headers.cookie, channel);
      if (!auth) {
        socket.write("HTTP/1.1 401 Unauthorized\r\n\r\n");
        socket.destroy();
        return;
      }
      wss.handleUpgrade(req, socket, head, (ws) => {
        registerWsClient({
          ws,
          role: auth.role,
          ownerId: auth.ownerId,
          userId: auth.userId,
        });
        ws.send(
          JSON.stringify({
            event: "connected",
            role: auth.role,
            ownerId: auth.ownerId,
            timestamp: new Date().toISOString(),
          })
        );
      });
      return;
    }

    // Forward Next.js HMR / internal upgrades in dev mode
    nextUpgradeHandler(req, socket, head);
  });

  const separateWorker = process.env.SEPARATE_BOT_WORKER === "true";
  let expiryTimer: NodeJS.Timeout | undefined;
  let accessTimer: NodeJS.Timeout | undefined;

  if (!separateWorker) {
    const botManager = getBotManager();
    await botManager.syncAndAutoStartBots();

    expiryTimer = setInterval(async () => {
      try {
        const expired = await expireStaleOrders();
        for (const o of expired) {
          await botManager.notifyOrderExpired(o.ownerId, o.telegramId, o.orderCode);
        }
      } catch (err) {
        console.error("[OrderExpiry] Error:", err);
      }
    }, 15_000);

    accessTimer = setInterval(enforceOwnerAccessExpiry, 60_000);
  }

  server.listen(port, hostname, () => {
    console.log(`[AutoOrder] Server running at http://localhost:${port} (${dev ? "dev" : "prod"})`);
  });

  const shutdown = async () => {
    console.log("[AutoOrder] Shutting down gracefully...");
    if (expiryTimer) clearInterval(expiryTimer);
    if (accessTimer) clearInterval(accessTimer);
    const botManager = getBotManager();
    const reg = (globalThis as unknown as { __autoorderBots?: Map<number, unknown> }).__autoorderBots;
    if (reg) {
      for (const ownerId of reg.keys()) {
        await botManager.stopBot(ownerId, false).catch(() => {});
      }
    }
    server.close();
    await db.close().catch(() => {});
    process.exit(0);
  };

  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

main().catch((err) => {
  console.error("[Fatal]", err);
  process.exit(1);
});
