import fs from "fs";
import path from "path";
import { getDb } from "./src/db";
import { getBotManager } from "./src/lib/bot-manager";
import { expireStaleOrders } from "./src/lib/orders";
import { decryptSecret } from "./src/lib/crypto";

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

async function main() {
  const db = await getDb();
  if (!db.isExternalPostgres()) {
    console.warn(
      "[Worker] Peringatan: Mode standalone worker membutuhkan PostgreSQL (DATABASE_URL) agar berbagi database dengan web server."
    );
  }

  const botManager = getBotManager();
  await botManager.syncAndAutoStartBots();
  console.log("[Worker] Telegram AutoOrder 24/7 Worker active.");

  // Poll pending deliveries & queued broadcasts every 5s when running as separate worker
  setInterval(async () => {
    try {
      const expired = await expireStaleOrders();
      for (const o of expired) {
        await botManager.notifyOrderExpired(o.ownerId, o.telegramId, o.orderCode);
      }

      // Deliver any paid orders created by web webhooks
      const pendingDeliveries = await db.query<{
        id: number;
        order_code: string;
        owner_id: number;
        telegram_id: string;
        product_name: string;
        product_duration: string;
        product_snk: string;
        total_amount: number;
        username: string;
        password_encrypted: string;
        notes: string;
      }>(
        `SELECT o.id, o.order_code, o.owner_id, o.telegram_id, o.product_name,
                o.product_duration, o.product_snk, o.total_amount,
                pa.username, pa.password_encrypted, pa.notes
         FROM orders o
         JOIN product_accounts pa ON pa.id = o.delivered_account_id
         WHERE o.payment_status = 'PAID' AND o.delivery_status = 'PENDING'
         LIMIT 20`
      );

      for (const row of pendingDeliveries.rows) {
        await botManager.sendOrderDelivery({
          status: "DELIVERED_READY",
          orderId: row.id,
          orderCode: row.order_code,
          ownerId: row.owner_id,
          telegramId: row.telegram_id,
          productName: row.product_name,
          productDuration: row.product_duration,
          productSnk: row.product_snk,
          totalAmount: row.total_amount,
          accountUsername: row.username,
          accountPassword: decryptSecret(row.password_encrypted),
          accountNotes: row.notes,
        });
      }

      // Process queued broadcasts
      const queuedBc = await db.query<{ id: number; owner_id: number }>(
        "SELECT id, owner_id FROM broadcasts WHERE status = 'QUEUED' ORDER BY id ASC LIMIT 5"
      );
      for (const bc of queuedBc.rows) {
        void botManager.runBroadcastJob(bc.id, bc.owner_id);
      }
    } catch (err) {
      console.error("[Worker] Loop error:", err);
    }
  }, 5000);
}

main().catch((err) => {
  console.error("[Worker Fatal]", err);
  process.exit(1);
});
