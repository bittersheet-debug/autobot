import { Telegraf, Markup, Input, type Context } from "telegraf";
import { getDb } from "@/db";
import { decryptSecret, encryptSecret, generateRandomToken, maskSecret } from "./crypto";
import { evaluateAccessStatus, type AccessDurationType, type AccessStatus } from "./access-duration";
import { formatDateTimeID, formatRupiah } from "./format";
import {
  createPendingOrder,
  markOrderDelivered,
  rejectOrFailOrder,
  type FulfillOrderResult,
} from "./orders";
import { resolveSafeStoragePath, saveUploadedImage } from "./upload";
import { recordAuditLog } from "./audit";
import { emitToOwner, emitToSuperAdmin } from "./ws-hub";

interface ManagedBot {
  ownerId: number;
  bot: Telegraf;
  mode: "POLLING" | "WEBHOOK";
  startedAt: Date;
  heartbeatTimer?: NodeJS.Timeout;
}

const g = globalThis as unknown as {
  __autoorderBots?: Map<number, ManagedBot>;
  __autoorderBroadcastQueueRunning?: Set<number>;
};

function getBotRegistry(): Map<number, ManagedBot> {
  if (!g.__autoorderBots) {
    g.__autoorderBots = new Map();
  }
  return g.__autoorderBots;
}

function escapeHtml(text: string): string {
  return String(text ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function buildAdminButton(label: string, adminContact: string) {
  const clean = (adminContact || "").trim();
  if (clean.startsWith("https://t.me/") || clean.startsWith("http://t.me/")) {
    return Markup.button.url(label, clean);
  }
  if (clean.startsWith("@") && clean.length > 2) {
    return Markup.button.url(label, `https://t.me/${clean.slice(1)}`);
  }
  return Markup.button.callback(label, "menu:admin");
}

async function upsertTelegramCustomer(
  ownerId: number,
  from: { id: number; username?: string; first_name?: string; last_name?: string }
): Promise<number | null> {
  const db = await getDb();
  const res = await db.query<{ id: number }>(
    `INSERT INTO telegram_customers (owner_id, telegram_id, username, first_name, last_name, is_blocked, last_active_at)
     VALUES ($1, $2, $3, $4, $5, FALSE, NOW())
     ON CONFLICT (owner_id, telegram_id)
     DO UPDATE SET
       username = EXCLUDED.username,
       first_name = EXCLUDED.first_name,
       last_name = EXCLUDED.last_name,
       is_blocked = FALSE,
       last_active_at = NOW()
     RETURNING id`,
    [
      ownerId,
      String(from.id),
      from.username || "",
      from.first_name || "",
      from.last_name || "",
    ]
  );
  emitToOwner(ownerId, "customer:active", { telegramId: String(from.id) });
  return res.rows[0]?.id ?? null;
}

async function sendWelcomeMenu(ownerId: number, ctx: Context) {
  const db = await getDb();
  const appRes = await db.query<{
    welcome_image_path: string;
    welcome_caption: string;
    btn_start_label: string;
    btn_catalog_label: string;
    btn_help_label: string;
    btn_admin_label: string;
    admin_contact: string;
    extra_info: string;
  }>("SELECT * FROM bot_appearances WHERE owner_id = $1", [ownerId]);

  const appearance = appRes.rows[0] || {
    welcome_image_path: "",
    welcome_caption:
      "HELLO! SELAMAT DATANG DI AUTOORDER STORE.\n\nSelamat datang di toko kami!\nSilakan pilih menu di bawah untuk melihat produk yang tersedia.",
    btn_start_label: "MULAI ORDER",
    btn_catalog_label: "DAFTAR APLIKASI TERSEDIA",
    btn_help_label: "BANTUAN",
    btn_admin_label: "HUBUNGI ADMIN",
    admin_contact: "",
    extra_info: "",
  };

  let caption = escapeHtml(appearance.welcome_caption);
  if (appearance.extra_info?.trim()) {
    caption += `\n\n${escapeHtml(appearance.extra_info.trim())}`;
  }

  const keyboard = Markup.inlineKeyboard([
    [Markup.button.callback(appearance.btn_start_label || "MULAI ORDER", "menu:catalog")],
    [
      Markup.button.callback(
        appearance.btn_catalog_label || "DAFTAR APLIKASI TERSEDIA",
        "menu:catalog"
      ),
    ],
    [
      Markup.button.callback(appearance.btn_help_label || "BANTUAN", "menu:help"),
      buildAdminButton(
        appearance.btn_admin_label || "HUBUNGI ADMIN",
        appearance.admin_contact
      ),
    ],
  ]);

  const imgPath = resolveSafeStoragePath(appearance.welcome_image_path);
  if (imgPath) {
    await ctx.replyWithPhoto(Input.fromLocalFile(imgPath), {
      caption,
      parse_mode: "HTML",
      ...keyboard,
    });
  } else {
    await ctx.reply(caption, {
      parse_mode: "HTML",
      ...keyboard,
    });
  }
}

function attachHandlers(bot: Telegraf, ownerId: number): void {
  bot.catch((err) => {
    console.error(`[Bot owner=${ownerId}] Telegraf error:`, err);
  });

  bot.start(async (ctx) => {
    if (ctx.from) {
      await upsertTelegramCustomer(ownerId, ctx.from);
    }
    await sendWelcomeMenu(ownerId, ctx);
  });

  bot.action("menu:home", async (ctx) => {
    await ctx.answerCbQuery().catch(() => {});
    if (ctx.from) await upsertTelegramCustomer(ownerId, ctx.from);
    await sendWelcomeMenu(ownerId, ctx);
  });

  bot.action("menu:catalog", async (ctx) => {
    await ctx.answerCbQuery().catch(() => {});
    if (ctx.from) await upsertTelegramCustomer(ownerId, ctx.from);

    const db = await getDb();
    const cats = await db.query<{
      id: number;
      name: string;
      product_count: string | number;
    }>(
      `SELECT c.id, c.name, COUNT(p.id) FILTER (WHERE p.is_active = TRUE) AS product_count
       FROM categories c
       LEFT JOIN products p ON p.category_id = c.id
       WHERE c.owner_id = $1
       GROUP BY c.id
       ORDER BY c.sort_order ASC, c.id ASC`,
      [ownerId]
    );

    if (cats.rows.length === 0) {
      await ctx.reply("Belum ada kategori produk yang tersedia saat ini.", {
        ...Markup.inlineKeyboard([[Markup.button.callback("⬅️ Kembali", "menu:home")]]),
      });
      return;
    }

    const rows: ReturnType<typeof Markup.button.callback>[][] = [];
    for (let i = 0; i < cats.rows.length; i += 2) {
      const pair = cats.rows.slice(i, i + 2).map((c) =>
        Markup.button.callback(c.name.toUpperCase(), `cat:${c.id}`)
      );
      rows.push(pair);
    }
    rows.push([Markup.button.callback("🏠 Menu Utama", "menu:home")]);

    await ctx.reply("<b>PILIH KATEGORI:</b>\n\nSilakan pilih kategori produk di bawah ini:", {
      parse_mode: "HTML",
      ...Markup.inlineKeyboard(rows),
    });
  });

  bot.action(/^cat:(\d+)$/, async (ctx) => {
    await ctx.answerCbQuery().catch(() => {});
    const categoryId = Number(ctx.match[1]);
    if (ctx.from) await upsertTelegramCustomer(ownerId, ctx.from);

    const db = await getDb();
    const catRes = await db.query<{ id: number; name: string }>(
      "SELECT id, name FROM categories WHERE id = $1 AND owner_id = $2",
      [categoryId, ownerId]
    );
    if (catRes.rows.length === 0) {
      await ctx.reply("Kategori tidak ditemukan.");
      return;
    }
    const category = catRes.rows[0];

    const prodRes = await db.query<{
      id: number;
      name: string;
      duration_label: string;
      sort_number: number;
      price: number;
      available_stock: string | number;
    }>(
      `SELECT p.id, p.name, p.duration_label, p.sort_number, p.price,
              COUNT(pa.id) FILTER (WHERE pa.status = 'available') AS available_stock
       FROM products p
       LEFT JOIN product_accounts pa ON pa.product_id = p.id
       WHERE p.owner_id = $1 AND p.category_id = $2 AND p.is_active = TRUE
       GROUP BY p.id
       ORDER BY p.sort_number ASC, p.id ASC`,
      [ownerId, categoryId]
    );

    if (prodRes.rows.length === 0) {
      await ctx.reply(
        `<b>DAFTAR PRODUK ${escapeHtml(category.name.toUpperCase())}:</b>\n\nBelum ada produk pada kategori ini.`,
        {
          parse_mode: "HTML",
          ...Markup.inlineKeyboard([[Markup.button.callback("⬅️ Pilih Kategori", "menu:catalog")]]),
        }
      );
      return;
    }

    const lines = prodRes.rows.map((p) => {
      const stk = Number(p.available_stock || 0);
      const stockLabel = stk > 0 ? `Stok ${stk}x` : "HABIS";
      return `${p.sort_number}. ${escapeHtml(p.name)} — ${escapeHtml(p.duration_label)} — ${stockLabel} — ${formatRupiah(p.price)}`;
    });

    const numberButtons = prodRes.rows.map((p) =>
      Markup.button.callback(`${p.sort_number}`, `prod:${p.id}`)
    );
    const buttonRows: ReturnType<typeof Markup.button.callback>[][] = [];
    for (let i = 0; i < numberButtons.length; i += 4) {
      buttonRows.push(numberButtons.slice(i, i + 4));
    }
    buttonRows.push([Markup.button.callback("⬅️ Pilih Kategori", "menu:catalog")]);

    await ctx.reply(
      `<b>DAFTAR PRODUK ${escapeHtml(category.name.toUpperCase())}:</b>\n\n${lines.join("\n")}\n\nPilih nomor barang di bawah:`,
      {
        parse_mode: "HTML",
        ...Markup.inlineKeyboard(buttonRows),
      }
    );
  });

  bot.action(/^prod:(\d+)$/, async (ctx) => {
    await ctx.answerCbQuery().catch(() => {});
    const productId = Number(ctx.match[1]);
    if (ctx.from) await upsertTelegramCustomer(ownerId, ctx.from);

    const db = await getDb();
    const res = await db.query<{
      id: number;
      category_id: number;
      name: string;
      duration_label: string;
      price: number;
      is_active: boolean;
      available_stock: string | number;
    }>(
      `SELECT p.id, p.category_id, p.name, p.duration_label, p.price, p.is_active,
              COUNT(pa.id) FILTER (WHERE pa.status = 'available') AS available_stock
       FROM products p
       LEFT JOIN product_accounts pa ON pa.product_id = p.id
       WHERE p.id = $1 AND p.owner_id = $2
       GROUP BY p.id`,
      [productId, ownerId]
    );

    if (res.rows.length === 0 || !res.rows[0].is_active) {
      await ctx.reply("Produk tidak tersedia.");
      return;
    }

    const p = res.rows[0];
    const stock = Number(p.available_stock || 0);
    const title = `${escapeHtml(p.name.toUpperCase())} — ${escapeHtml(p.duration_label.toUpperCase())}`;

    if (stock > 0) {
      const msg =
        `<b>${title}</b>\n\n` +
        `Hello! Ini ${escapeHtml(p.name)} — ${escapeHtml(p.duration_label)}.\n\n` +
        `Masih tersedia stok untuk Anda yang berminat!\n\n` +
        `<b>Informasi:</b>\n` +
        `- Nama Barang: ${escapeHtml(p.name)}\n` +
        `- Durasi: ${escapeHtml(p.duration_label)}\n` +
        `- Stok: ${stock}x\n` +
        `- Harga: ${formatRupiah(p.price)}`;

      await ctx.reply(msg, {
        parse_mode: "HTML",
        ...Markup.inlineKeyboard([
          [Markup.button.callback("💳 BAYAR SEKARANG", `buy:${p.id}`)],
          [Markup.button.callback("⬅️ Kembali", `cat:${p.category_id}`)],
        ]),
      });
    } else {
      const msg =
        `<b>${title}</b>\n\n` +
        `Hello! Ini ${escapeHtml(p.name)} — ${escapeHtml(p.duration_label)}.\n\n` +
        `Mohon maaf, produk saat ini sedang tidak tersedia karena stok telah habis.`;

      // IMPORTANT: NO payment button when stock is 0
      await ctx.reply(msg, {
        parse_mode: "HTML",
        ...Markup.inlineKeyboard([
          [Markup.button.callback("⬅️ Kembali", `cat:${p.category_id}`)],
        ]),
      });
    }
  });

  bot.action(/^buy:(\d+)$/, async (ctx) => {
    await ctx.answerCbQuery("Membuat tagihan QRIS...").catch(() => {});
    if (!ctx.from) return;

    const productId = Number(ctx.match[1]);
    const customerId = await upsertTelegramCustomer(ownerId, ctx.from);
    const buyerName = [ctx.from.first_name, ctx.from.last_name].filter(Boolean).join(" ").trim() ||
      ctx.from.username ||
      String(ctx.from.id);

    try {
      const order = await createPendingOrder({
        ownerId,
        customerId,
        telegramId: String(ctx.from.id),
        buyerName,
        buyerUsername: ctx.from.username || "",
        productId,
      });

      let caption =
        `<b>DETAIL PEMBAYARAN</b>\n\n` +
        `Produk: <b>${escapeHtml(order.productName)}</b>\n` +
        `Durasi: ${escapeHtml(order.productDuration)}\n` +
        `Harga: <b>${formatRupiah(order.totalAmount)}</b>\n` +
        `ID Pesanan: <code>${escapeHtml(order.orderCode)}</code>\n` +
        `Batas Waktu: ${order.expiryMinutes} Menit (s/d ${escapeHtml(formatDateTimeID(order.expiresAt))})\n`;

      if (order.qrisOwnerName) {
        caption += `Penerima QRIS: ${escapeHtml(order.qrisOwnerName)}\n`;
      }
      if (order.uniqueCode > 0) {
        caption += `<i>(Termasuk kode unik Rp${order.uniqueCode})</i>\n`;
      }
      caption += `\nSilakan scan QRIS di atas untuk melakukan pembayaran.`;
      if (order.paymentNotes) {
        caption += `\n\n<i>${escapeHtml(order.paymentNotes)}</i>`;
      }

      const buttons: ReturnType<typeof Markup.button.callback>[][] = [];
      if (order.paymentMode === "STATIC") {
        buttons.push([
          Markup.button.callback("📤 Kirim Bukti Pembayaran", `proof:${order.orderCode}`),
        ]);
      }
      buttons.push([
        Markup.button.callback("🔄 Cek Status Pembayaran", `check:${order.orderCode}`),
        Markup.button.callback("❌ Batalkan", `cancel:${order.orderCode}`),
      ]);

      await ctx.replyWithPhoto(Input.fromLocalFile(order.qrisImageAbsolutePath), {
        caption,
        parse_mode: "HTML",
        ...Markup.inlineKeyboard(buttons),
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Gagal membuat pesanan.";
      await ctx.reply(`❌ ${escapeHtml(message)}`, { parse_mode: "HTML" });
    }
  });

  bot.action(/^check:([A-Z0-9-]+)$/, async (ctx) => {
    await ctx.answerCbQuery("Memeriksa status...").catch(() => {});
    const orderCode = ctx.match[1];
    const db = await getDb();
    const res = await db.query<{
      payment_status: string;
      delivery_status: string;
      total_amount: number;
      expires_at: string;
    }>(
      `SELECT payment_status, delivery_status, total_amount, expires_at
       FROM orders WHERE order_code = $1 AND owner_id = $2`,
      [orderCode, ownerId]
    );
    if (res.rows.length === 0) {
      await ctx.reply("Pesanan tidak ditemukan.");
      return;
    }
    const o = res.rows[0];
    const statusMap: Record<string, string> = {
      PENDING: "Menunggu Pembayaran",
      WAITING_VERIFICATION: "Menunggu Validasi Admin",
      PAID: "Pembayaran Berhasil",
      FAILED: "Pembayaran Gagal",
      EXPIRED: "Kedaluwarsa",
      REFUNDED: "Refund",
    };
    await ctx.reply(
      `<b>STATUS PESANAN</b> <code>${escapeHtml(orderCode)}</code>\n` +
        `Nominal: ${formatRupiah(o.total_amount)}\n` +
        `Pembayaran: <b>${statusMap[o.payment_status] || o.payment_status}</b>\n` +
        `Pengiriman: <b>${o.delivery_status}</b>`,
      { parse_mode: "HTML" }
    );
  });

  bot.action(/^cancel:([A-Z0-9-]+)$/, async (ctx) => {
    await ctx.answerCbQuery().catch(() => {});
    const orderCode = ctx.match[1];
    const ok = await rejectOrFailOrder({
      orderCode,
      ownerId,
      status: "FAILED",
      verifiedBy: `BUYER:${ctx.from?.id || "unknown"}`,
      reason: "Dibatalkan oleh pembeli melalui Telegram",
    });
    if (ok) {
      await ctx.reply(`Pesanan <code>${escapeHtml(orderCode)}</code> telah dibatalkan.`, {
        parse_mode: "HTML",
      });
    } else {
      await ctx.reply("Pesanan tidak dapat dibatalkan (sudah diproses atau tidak ditemukan).");
    }
  });

  bot.action(/^proof:([A-Z0-9-]+)$/, async (ctx) => {
    await ctx.answerCbQuery().catch(() => {});
    if (!ctx.from) return;
    const orderCode = ctx.match[1];
    const db = await getDb();
    await db.query(
      `UPDATE telegram_customers SET pending_proof_order_code = $1
       WHERE owner_id = $2 AND telegram_id = $3`,
      [orderCode, ownerId, String(ctx.from.id)]
    );
    await ctx.reply(
      `Silakan kirimkan <b>foto/screenshot bukti pembayaran</b> untuk pesanan <code>${escapeHtml(orderCode)}</code> langsung di chat ini.`,
      { parse_mode: "HTML" }
    );
  });

  bot.on("photo", async (ctx) => {
    if (!ctx.from || !ctx.message.photo?.length) return;
    const db = await getDb();
    const tgId = String(ctx.from.id);

    const custRes = await db.query<{ pending_proof_order_code: string }>(
      "SELECT pending_proof_order_code FROM telegram_customers WHERE owner_id = $1 AND telegram_id = $2",
      [ownerId, tgId]
    );
    let targetOrderCode = custRes.rows[0]?.pending_proof_order_code || "";

    if (!targetOrderCode) {
      const latestPending = await db.query<{ order_code: string }>(
        `SELECT order_code FROM orders
         WHERE owner_id = $1 AND telegram_id = $2 AND payment_status = 'PENDING'
         ORDER BY created_at DESC LIMIT 1`,
        [ownerId, tgId]
      );
      targetOrderCode = latestPending.rows[0]?.order_code || "";
    }

    if (!targetOrderCode) {
      await ctx.reply("Tidak ada pesanan aktif yang menunggu bukti pembayaran.");
      return;
    }

    try {
      const largest = ctx.message.photo[ctx.message.photo.length - 1];
      if ((largest.file_size || 0) > 5 * 1024 * 1024) {
        await ctx.reply("Ukuran file gambar terlalu besar (maksimal 5 MB).");
        return;
      }
      const fileUrl = await ctx.telegram.getFileLink(largest.file_id);
      const res = await fetch(fileUrl.toString());
      const buf = Buffer.from(await res.arrayBuffer());
      const saved = saveUploadedImage("proofs", ownerId, buf);

      await db.transaction(async (tx) => {
        const oRes = await tx.query<{ id: number; payment_status: string }>(
          `SELECT id, payment_status FROM orders
           WHERE order_code = $1 AND owner_id = $2 FOR UPDATE`,
          [targetOrderCode, ownerId]
        );
        if (oRes.rows.length === 0) return;
        const order = oRes.rows[0];
        if (order.payment_status !== "PENDING" && order.payment_status !== "WAITING_VERIFICATION") {
          return;
        }
        await tx.query(
          `UPDATE orders SET payment_status = 'WAITING_VERIFICATION', updated_at = NOW() WHERE id = $1`,
          [order.id]
        );
        await tx.query(
          `UPDATE payments
           SET proof_image_path = $2, status = 'WAITING_VERIFICATION', updated_at = NOW()
           WHERE order_id = $1`,
          [order.id, saved.relativePath]
        );
        await tx.query(
          `UPDATE telegram_customers SET pending_proof_order_code = ''
           WHERE owner_id = $1 AND telegram_id = $2`,
          [ownerId, tgId]
        );
      });

      emitToOwner(ownerId, "payment:proof_uploaded", {
        orderCode: targetOrderCode,
        proofImagePath: saved.relativePath,
      });
      emitToOwner(ownerId, "order:updated", {
        orderCode: targetOrderCode,
        paymentStatus: "WAITING_VERIFICATION",
      });

      await ctx.reply(
        `✅ Bukti pembayaran untuk pesanan <code>${escapeHtml(targetOrderCode)}</code> berhasil diterima.\n\n` +
          `Admin akan memvalidasi pembayaran Anda terlebih dahulu sebelum produk dikirim.`,
        { parse_mode: "HTML" }
      );
    } catch (err) {
      const message = err instanceof Error ? err.message : "Gagal memproses foto bukti.";
      await ctx.reply(`❌ ${escapeHtml(message)}`, { parse_mode: "HTML" });
    }
  });

  bot.action("menu:help", async (ctx) => {
    await ctx.answerCbQuery().catch(() => {});
    const db = await getDb();
    const res = await db.query<{ help_text: string }>(
      "SELECT help_text FROM bot_appearances WHERE owner_id = $1",
      [ownerId]
    );
    const helpText =
      res.rows[0]?.help_text ||
      "Pilih menu Daftar Aplikasi Tersedia, pilih produk sesuai nomor, lalu lakukan pembayaran melalui QRIS.";
    await ctx.reply(`<b>BANTUAN</b>\n\n${escapeHtml(helpText)}`, {
      parse_mode: "HTML",
      ...Markup.inlineKeyboard([[Markup.button.callback("🏠 Menu Utama", "menu:home")]]),
    });
  });

  bot.action("menu:admin", async (ctx) => {
    await ctx.answerCbQuery().catch(() => {});
    const db = await getDb();
    const res = await db.query<{ admin_contact: string }>(
      "SELECT admin_contact FROM bot_appearances WHERE owner_id = $1",
      [ownerId]
    );
    const contact = res.rows[0]?.admin_contact || "Belum diatur oleh pemilik toko.";
    await ctx.reply(`<b>HUBUNGI ADMIN</b>\n\nKontak Admin: ${escapeHtml(contact)}`, {
      parse_mode: "HTML",
      ...Markup.inlineKeyboard([[Markup.button.callback("🏠 Menu Utama", "menu:home")]]),
    });
  });
}

export class BotManager {
  async verifyToken(rawToken: string): Promise<{ id: number; firstName: string; username: string }> {
    const tempBot = new Telegraf(rawToken.trim());
    const me = await tempBot.telegram.getMe();
    return {
      id: me.id,
      firstName: me.first_name,
      username: me.username || "",
    };
  }

  async saveBotToken(params: {
    ownerId: number;
    botName: string;
    botUsername?: string;
    rawToken?: string;
    runMode?: "POLLING" | "WEBHOOK";
    webhookUrl?: string;
  }) {
    const db = await getDb();
    const existing = await db.query<{
      token_encrypted: string;
      token_masked: string;
      webhook_secret: string;
      bot_username: string;
    }>("SELECT token_encrypted, token_masked, webhook_secret, bot_username FROM telegram_bots WHERE owner_id = $1", [
      params.ownerId,
    ]);

    let tokenEncrypted = existing.rows[0]?.token_encrypted || "";
    let tokenMasked = existing.rows[0]?.token_masked || "";
    let verifiedUsername = params.botUsername || existing.rows[0]?.bot_username || "";
    let verifiedName = params.botName;

    if (params.rawToken && params.rawToken.trim()) {
      const cleanToken = params.rawToken.trim();
      const me = await this.verifyToken(cleanToken);
      tokenEncrypted = encryptSecret(cleanToken);
      tokenMasked = maskSecret(cleanToken, 8, 5);
      verifiedUsername = me.username ? `@${me.username}` : verifiedUsername;
      if (!verifiedName) verifiedName = me.firstName;
    }

    if (!tokenEncrypted) {
      throw new Error("API Token BotFather wajib diisi.");
    }

    const webhookSecret = existing.rows[0]?.webhook_secret || generateRandomToken(20);
    const runMode = params.runMode || "POLLING";
    const publicBase = (process.env.APP_PUBLIC_URL || "").replace(/\/+$/, "");
    const defaultWebhookUrl = publicBase
      ? `${publicBase}/api/webhooks/telegram/${params.ownerId}`
      : "";
    const webhookUrl = params.webhookUrl?.trim() || defaultWebhookUrl;

    await db.query(
      `INSERT INTO telegram_bots (
        owner_id, bot_name, bot_username, token_encrypted, token_masked,
        run_mode, webhook_url, webhook_secret, updated_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NOW())
      ON CONFLICT (owner_id) DO UPDATE SET
        bot_name = EXCLUDED.bot_name,
        bot_username = EXCLUDED.bot_username,
        token_encrypted = EXCLUDED.token_encrypted,
        token_masked = EXCLUDED.token_masked,
        run_mode = EXCLUDED.run_mode,
        webhook_url = EXCLUDED.webhook_url,
        updated_at = NOW()`,
      [
        params.ownerId,
        verifiedName,
        verifiedUsername,
        tokenEncrypted,
        tokenMasked,
        runMode,
        webhookUrl,
        webhookSecret,
      ]
    );

    await recordAuditLog({
      actorType: "OWNER",
      ownerId: params.ownerId,
      action: "BOT_TOKEN_SAVED",
      targetType: "telegram_bot",
      targetId: params.ownerId,
      metadata: { botName: verifiedName, botUsername: verifiedUsername, runMode },
    });

    emitToOwner(params.ownerId, "bot:status", {
      botName: verifiedName,
      botUsername: verifiedUsername,
    });
  }

  async startBot(ownerId: number): Promise<void> {
    const db = await getDb();

    // Verify Owner access is still active
    const ownerRes = await db.query<{
      is_deleted: boolean;
      duration_type: AccessDurationType;
      status: AccessStatus;
      expires_at: string | null;
    }>(
      `SELECT o.is_deleted, ak.duration_type, ak.status, ak.expires_at
       FROM owners o JOIN access_keys ak ON ak.owner_id = o.id
       WHERE o.id = $1`,
      [ownerId]
    );
    if (ownerRes.rows.length === 0 || ownerRes.rows[0].is_deleted) {
      throw new Error("Owner tidak ditemukan.");
    }
    const evalAccess = evaluateAccessStatus(
      ownerRes.rows[0].status,
      ownerRes.rows[0].duration_type,
      ownerRes.rows[0].expires_at
    );
    if (!evalAccess.isActive) {
      throw new Error("Akses Owner sudah kedaluwarsa atau dinonaktifkan.");
    }

    const botRes = await db.query<{
      token_encrypted: string;
      run_mode: "POLLING" | "WEBHOOK";
      webhook_url: string;
      webhook_secret: string;
    }>("SELECT token_encrypted, run_mode, webhook_url, webhook_secret FROM telegram_bots WHERE owner_id = $1", [
      ownerId,
    ]);

    if (botRes.rows.length === 0 || !botRes.rows[0].token_encrypted) {
      throw new Error("Token Bot Telegram belum dikonfigurasi.");
    }
    const row = botRes.rows[0];
    const token = decryptSecret(row.token_encrypted);

    // Stop any previously running bot instance cleanly
    await this.stopBot(ownerId, false);

    await db.query(
      `UPDATE telegram_bots SET status = 'CONNECTING', desired_state = 'RUNNING', last_error = '', updated_at = NOW()
       WHERE owner_id = $1`,
      [ownerId]
    );
    emitToOwner(ownerId, "bot:status", { status: "CONNECTING" });

    const bot = new Telegraf(token);
    attachHandlers(bot, ownerId);

    try {
      const me = await bot.telegram.getMe();
      const useWebhook =
        row.run_mode === "WEBHOOK" && row.webhook_url.startsWith("https://");

      if (useWebhook) {
        await bot.telegram.setWebhook(row.webhook_url, {
          secret_token: row.webhook_secret,
          drop_pending_updates: false,
        });
      } else {
        await bot.telegram.deleteWebhook({ drop_pending_updates: false });
        // launch() in Telegraf resolves only when bot stops in some versions or after polling starts;
        // call launch() without blocking if polling loop stays open, catching runtime polling errors
        void bot.launch({ dropPendingUpdates: false }).catch(async (err) => {
          const msg = err instanceof Error ? err.message : String(err);
          console.error(`[Bot owner=${ownerId}] Polling error:`, msg);
          const dbInner = await getDb();
          await dbInner.query(
            `UPDATE telegram_bots SET status = 'ERROR', last_error = $2, updated_at = NOW() WHERE owner_id = $1`,
            [ownerId, msg.slice(0, 500)]
          );
          emitToOwner(ownerId, "bot:status", { status: "ERROR", lastError: msg });
          emitToSuperAdmin("bot:status", { ownerId, status: "ERROR" });
        });
      }

      const startedAt = new Date();
      const heartbeatTimer = setInterval(async () => {
        try {
          await bot.telegram.getMe();
          const d = await getDb();
          await d.query(
            "UPDATE telegram_bots SET last_heartbeat_at = NOW(), status = 'ONLINE' WHERE owner_id = $1",
            [ownerId]
          );
        } catch (err) {
          const msg = err instanceof Error ? err.message : "Heartbeat failed";
          const d = await getDb();
          await d.query(
            "UPDATE telegram_bots SET status = 'ERROR', last_error = $2 WHERE owner_id = $1",
            [ownerId, msg.slice(0, 500)]
          );
          emitToOwner(ownerId, "bot:status", { status: "ERROR", lastError: msg });
        }
      }, 45_000);

      getBotRegistry().set(ownerId, {
        ownerId,
        bot,
        mode: useWebhook ? "WEBHOOK" : "POLLING",
        startedAt,
        heartbeatTimer,
      });

      await db.query(
        `UPDATE telegram_bots
         SET bot_username = $2, status = 'ONLINE', desired_state = 'RUNNING',
             run_mode = $3, last_error = '', last_heartbeat_at = NOW(),
             started_at = NOW(), updated_at = NOW()
         WHERE owner_id = $1`,
        [ownerId, me.username ? `@${me.username}` : "", useWebhook ? "WEBHOOK" : "POLLING"]
      );

      await recordAuditLog({
        actorType: "OWNER",
        ownerId,
        action: "BOT_STARTED",
        targetType: "telegram_bot",
        targetId: ownerId,
        metadata: { mode: useWebhook ? "WEBHOOK" : "POLLING", username: me.username },
      });

      emitToOwner(ownerId, "bot:status", {
        status: "ONLINE",
        botUsername: me.username ? `@${me.username}` : "",
        mode: useWebhook ? "WEBHOOK" : "POLLING",
        startedAt: startedAt.toISOString(),
      });
      emitToSuperAdmin("bot:status", { ownerId, status: "ONLINE" });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Gagal menghubungkan bot.";
      await db.query(
        `UPDATE telegram_bots SET status = 'ERROR', last_error = $2, updated_at = NOW() WHERE owner_id = $1`,
        [ownerId, msg.slice(0, 500)]
      );
      emitToOwner(ownerId, "bot:status", { status: "ERROR", lastError: msg });
      throw err;
    }
  }

  async stopBot(ownerId: number, persistDesired = true): Promise<void> {
    const registry = getBotRegistry();
    const managed = registry.get(ownerId);
    if (managed) {
      if (managed.heartbeatTimer) clearInterval(managed.heartbeatTimer);
      try {
        if (managed.mode === "WEBHOOK") {
          await managed.bot.telegram.deleteWebhook({ drop_pending_updates: false }).catch(() => {});
        } else {
          managed.bot.stop("STOP_REQUESTED");
        }
      } catch {
        // ignore if already stopped
      }
      registry.delete(ownerId);
    }

    const db = await getDb();
    if (persistDesired) {
      await db.query(
        `UPDATE telegram_bots
         SET status = 'OFFLINE', desired_state = 'STOPPED', updated_at = NOW()
         WHERE owner_id = $1`,
        [ownerId]
      );
      await recordAuditLog({
        actorType: "OWNER",
        ownerId,
        action: "BOT_STOPPED",
        targetType: "telegram_bot",
        targetId: ownerId,
      });
      emitToOwner(ownerId, "bot:status", { status: "OFFLINE" });
      emitToSuperAdmin("bot:status", { ownerId, status: "OFFLINE" });
    }
  }

  async restartBot(ownerId: number): Promise<void> {
    await this.stopBot(ownerId, true);
    await sleep(300);
    await this.startBot(ownerId);
  }

  async getOrCreateWebhookBot(ownerId: number): Promise<Telegraf | null> {
    const existing = getBotRegistry().get(ownerId);
    if (existing) return existing.bot;

    const db = await getDb();
    const res = await db.query<{ token_encrypted: string }>(
      "SELECT token_encrypted FROM telegram_bots WHERE owner_id = $1",
      [ownerId]
    );
    if (!res.rows[0]?.token_encrypted) return null;
    const token = decryptSecret(res.rows[0].token_encrypted);
    const bot = new Telegraf(token);
    attachHandlers(bot, ownerId);
    getBotRegistry().set(ownerId, {
      ownerId,
      bot,
      mode: "WEBHOOK",
      startedAt: new Date(),
    });
    return bot;
  }

  async syncAndAutoStartBots(): Promise<void> {
    try {
      const db = await getDb();
      const rows = await db.query<{
        owner_id: number;
        is_deleted: boolean;
        duration_type: AccessDurationType;
        access_status: AccessStatus;
        expires_at: string | null;
      }>(
        `SELECT tb.owner_id, o.is_deleted, ak.duration_type, ak.status AS access_status, ak.expires_at
         FROM telegram_bots tb
         JOIN owners o ON o.id = tb.owner_id
         JOIN access_keys ak ON ak.owner_id = o.id
         WHERE tb.desired_state = 'RUNNING' AND tb.token_encrypted <> ''`
      );

      for (const row of rows.rows) {
        if (row.is_deleted) continue;
        const evalRes = evaluateAccessStatus(
          row.access_status,
          row.duration_type,
          row.expires_at
        );
        if (!evalRes.isActive) continue;
        this.startBot(row.owner_id).catch((err) => {
          console.error(`[AutoStart] Failed owner=${row.owner_id}:`, err);
        });
      }
    } catch (err) {
      console.error("[BotManager] Auto-start error:", err);
    }
  }

  private async getTelegramClient(ownerId: number): Promise<Telegraf["telegram"] | null> {
    const running = getBotRegistry().get(ownerId);
    if (running) return running.bot.telegram;

    const db = await getDb();
    const res = await db.query<{ token_encrypted: string }>(
      "SELECT token_encrypted FROM telegram_bots WHERE owner_id = $1",
      [ownerId]
    );
    if (!res.rows[0]?.token_encrypted) return null;
    const token = decryptSecret(res.rows[0].token_encrypted);
    return new Telegraf(token).telegram;
  }

  async sendOrderDelivery(result: FulfillOrderResult): Promise<boolean> {
    if (!result.ownerId || !result.telegramId || !result.orderId) return false;
    const telegram = await this.getTelegramClient(result.ownerId);
    if (!telegram) {
      await markOrderDelivered(result.orderId, false);
      return false;
    }

    try {
      if (result.status === "OUT_OF_STOCK_REFUND") {
        await telegram.sendMessage(
          result.telegramId,
          `⚠️ <b>PEMBERITAHUAN PESANAN</b>\n\n` +
            `Pembayaran untuk pesanan <code>${escapeHtml(result.orderCode || "")}</code> (${escapeHtml(result.productName || "")}) telah diterima, namun stok produk baru saja habis.\n\n` +
            `Pesanan Anda otomatis masuk daftar <b>REFUND</b> dan admin kami telah menerima notifikasi untuk mengembalikan dana Anda.`,
          { parse_mode: "HTML" }
        );
        return true;
      }

      if (result.status === "DELIVERED_READY") {
        let msg =
          `<b>PAYMENT SUCCESS!</b>\n\n` +
          `<b>TELAH DIBAYAR! MASUK!</b>\n\n` +
          `Pesanan Anda berhasil dibayar.\n\n` +
          `Berikut informasi akun yang telah Anda beli:\n\n` +
          `Nama Barang: <b>${escapeHtml(result.productName || "")}</b>\n` +
          `Durasi: ${escapeHtml(result.productDuration || "")}\n\n` +
          `Username: <code>${escapeHtml(result.accountUsername || "")}</code>\n` +
          `Password: <code>${escapeHtml(result.accountPassword || "")}</code>\n`;

        if (result.accountNotes?.trim()) {
          msg += `Catatan: <code>${escapeHtml(result.accountNotes.trim())}</code>\n`;
        }

        if (result.productSnk?.trim()) {
          msg += `\n<b>SNK / RULES PENGGUNAAN APLIKASI:</b>\n\n${escapeHtml(result.productSnk.trim())}\n`;
        }

        msg += `\nTerima kasih telah melakukan pembelian!`;

        await telegram.sendMessage(result.telegramId, msg, { parse_mode: "HTML" });
        await markOrderDelivered(result.orderId, true);
        return true;
      }
      return false;
    } catch (err) {
      console.error(`[BotManager] Failed delivering order ${result.orderCode}:`, err);
      await markOrderDelivered(result.orderId, false);
      return false;
    }
  }

  async notifyOrderExpired(ownerId: number, telegramId: string, orderCode: string): Promise<void> {
    const telegram = await this.getTelegramClient(ownerId);
    if (!telegram) return;
    try {
      await telegram.sendMessage(
        telegramId,
        `⌛ Waktu pembayaran untuk pesanan <code>${escapeHtml(orderCode)}</code> telah habis. Pesanan dibatalkan otomatis dan stok tidak dikurangi.`,
        { parse_mode: "HTML" }
      );
    } catch {
      // ignore if user blocked bot
    }
  }

  async notifyOrderRejected(
    ownerId: number,
    telegramId: string,
    orderCode: string,
    reason: string
  ): Promise<void> {
    const telegram = await this.getTelegramClient(ownerId);
    if (!telegram) return;
    try {
      await telegram.sendMessage(
        telegramId,
        `❌ Pembayaran untuk pesanan <code>${escapeHtml(orderCode)}</code> ditolak/gagal.\nAlasan: ${escapeHtml(reason)}`,
        { parse_mode: "HTML" }
      );
    } catch {
      // ignore
    }
  }

  async runBroadcastJob(broadcastId: number, ownerId: number): Promise<void> {
    if (!g.__autoorderBroadcastQueueRunning) {
      g.__autoorderBroadcastQueueRunning = new Set();
    }
    if (g.__autoorderBroadcastQueueRunning.has(broadcastId)) return;
    g.__autoorderBroadcastQueueRunning.add(broadcastId);

    const db = await getDb();
    try {
      const bcRes = await db.query<{
        id: number;
        message_text: string;
        image_path: string;
        caption: string;
      }>("SELECT id, message_text, image_path, caption FROM broadcasts WHERE id = $1 AND owner_id = $2", [
        broadcastId,
        ownerId,
      ]);
      if (bcRes.rows.length === 0) return;
      const bc = bcRes.rows[0];

      const telegram = await this.getTelegramClient(ownerId);
      if (!telegram) {
        await db.query(
          `UPDATE broadcasts SET status = 'FAILED', error_summary = 'Bot Telegram belum terhubung.', completed_at = NOW()
           WHERE id = $1`,
          [broadcastId]
        );
        emitToOwner(ownerId, "broadcast:progress", {
          broadcastId,
          status: "FAILED",
        });
        return;
      }

      const recipients = await db.query<{ id: number; telegram_id: string }>(
        `SELECT id, telegram_id FROM telegram_customers
         WHERE owner_id = $1 AND is_blocked = FALSE AND allow_broadcast = TRUE
         ORDER BY id ASC`,
        [ownerId]
      );

      const total = recipients.rows.length;
      await db.query(
        `UPDATE broadcasts SET status = 'SENDING', total_recipients = $2 WHERE id = $1`,
        [broadcastId, total]
      );
      emitToOwner(ownerId, "broadcast:progress", {
        broadcastId,
        status: "SENDING",
        totalRecipients: total,
        sentCount: 0,
        failedCount: 0,
      });

      const imgAbs = resolveSafeStoragePath(bc.image_path);
      const textToSend = escapeHtml(bc.caption || bc.message_text);

      let sent = 0;
      let failed = 0;

      for (const customer of recipients.rows) {
        let attempts = 0;
        let delivered = false;
        while (attempts < 2 && !delivered) {
          attempts++;
          try {
            if (imgAbs) {
              await telegram.sendPhoto(customer.telegram_id, Input.fromLocalFile(imgAbs), {
                caption: textToSend,
                parse_mode: "HTML",
              });
            } else {
              await telegram.sendMessage(customer.telegram_id, textToSend, {
                parse_mode: "HTML",
              });
            }
            delivered = true;
            sent++;
          } catch (err: unknown) {
            const tgErr = err as { response?: { error_code?: number; parameters?: { retry_after?: number }; description?: string } };
            const code = tgErr?.response?.error_code;
            const retryAfter = tgErr?.response?.parameters?.retry_after;

            if (code === 429 && retryAfter) {
              await sleep((retryAfter + 1) * 1000);
              continue;
            }
            if (code === 403 || code === 400) {
              // User blocked the bot or chat doesn't exist
              await db.query(
                "UPDATE telegram_customers SET is_blocked = TRUE WHERE id = $1",
                [customer.id]
              );
              failed++;
              break;
            }
            failed++;
            break;
          }
        }

        // Update progress every 5 messages or on completion
        if ((sent + failed) % 5 === 0 || sent + failed === total) {
          await db.query(
            `UPDATE broadcasts SET sent_count = $2, failed_count = $3 WHERE id = $1`,
            [broadcastId, sent, failed]
          );
          emitToOwner(ownerId, "broadcast:progress", {
            broadcastId,
            status: "SENDING",
            totalRecipients: total,
            sentCount: sent,
            failedCount: failed,
          });
        }

        // Rate-limiting delay (~15 msg/sec max)
        await sleep(70);
      }

      await db.query(
        `UPDATE broadcasts
         SET status = 'COMPLETED', sent_count = $2, failed_count = $3, completed_at = NOW()
         WHERE id = $1`,
        [broadcastId, sent, failed]
      );
      emitToOwner(ownerId, "broadcast:progress", {
        broadcastId,
        status: "COMPLETED",
        totalRecipients: total,
        sentCount: sent,
        failedCount: failed,
      });
    } finally {
      g.__autoorderBroadcastQueueRunning.delete(broadcastId);
    }
  }
}

export function getBotManager(): BotManager {
  return new BotManager();
}
