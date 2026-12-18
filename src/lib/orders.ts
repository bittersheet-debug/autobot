import { getDb } from "@/db";
import { decryptSecret, generateOrderCode } from "./crypto";
import {
  createDynamicQrisCharge,
  renderQrPngBuffer,
  type GatewayConfig,
  type QrisMode,
  type QrisProvider,
} from "./qris";
import { resolveSafeStoragePath, saveUploadedImage } from "./upload";
import { recordAuditLog } from "./audit";
import { emitToOwner } from "./ws-hub";

export interface CreatedOrderResult {
  orderId: number;
  orderCode: string;
  productName: string;
  productDuration: string;
  amount: number;
  uniqueCode: number;
  totalAmount: number;
  paymentMode: QrisMode;
  paymentProvider: QrisProvider;
  qrisImageAbsolutePath: string;
  qrisImageRelativePath: string;
  qrisOwnerName: string;
  paymentNotes: string;
  expiresAt: Date;
  expiryMinutes: number;
}

export interface FulfillOrderResult {
  status:
    | "DELIVERED_READY"
    | "ALREADY_PROCESSED"
    | "OUT_OF_STOCK_REFUND"
    | "INVALID_STATE"
    | "AMOUNT_MISMATCH"
    | "NOT_FOUND";
  orderId?: number;
  orderCode?: string;
  ownerId?: number;
  telegramId?: string;
  productName?: string;
  productDuration?: string;
  productSnk?: string;
  totalAmount?: number;
  accountUsername?: string;
  accountPassword?: string;
  accountNotes?: string;
  message?: string;
}

export async function createPendingOrder(params: {
  ownerId: number;
  customerId: number | null;
  telegramId: string;
  buyerName: string;
  buyerUsername: string;
  productId: number;
}): Promise<CreatedOrderResult> {
  const db = await getDb();

  // 1. Load QRIS settings
  const qrisRes = await db.query<{
    mode: QrisMode;
    provider: QrisProvider;
    qris_image_path: string;
    qris_payload_raw: string;
    owner_name: string;
    payment_notes: string;
    min_amount: number;
    max_amount: number;
    expiry_minutes: number;
    use_unique_code: boolean;
    gateway_config_encrypted: string;
    is_active: boolean;
  }>("SELECT * FROM qris_settings WHERE owner_id = $1", [params.ownerId]);

  if (qrisRes.rows.length === 0 || !qrisRes.rows[0].is_active) {
    throw new Error("Pembayaran QRIS saat ini belum aktif. Silakan hubungi admin toko.");
  }
  const qris = qrisRes.rows[0];

  // 2. Load product & check available stock
  const prodRes = await db.query<{
    id: number;
    name: string;
    duration_label: string;
    price: number;
    snk_rules: string;
    is_active: boolean;
    available_stock: string | number;
  }>(
    `SELECT p.id, p.name, p.duration_label, p.price, p.snk_rules, p.is_active,
            COUNT(pa.id) FILTER (WHERE pa.status = 'available') AS available_stock
     FROM products p
     LEFT JOIN product_accounts pa ON pa.product_id = p.id
     WHERE p.id = $1 AND p.owner_id = $2
     GROUP BY p.id`,
    [params.productId, params.ownerId]
  );

  if (prodRes.rows.length === 0 || !prodRes.rows[0].is_active) {
    throw new Error("Produk tidak ditemukan atau sedang nonaktif.");
  }
  const prod = prodRes.rows[0];
  const stockCount = Number(prod.available_stock || 0);
  if (stockCount <= 0) {
    throw new Error("Stok produk saat ini sudah habis.");
  }

  if (prod.price < qris.min_amount || prod.price > qris.max_amount) {
    throw new Error(
      `Harga produk di luar batas nominal QRIS (${qris.min_amount} - ${qris.max_amount}).`
    );
  }

  // Unique code only if static QRIS + configured
  let uniqueCode = 0;
  if (qris.mode === "STATIC" && qris.use_unique_code) {
    uniqueCode = Math.floor(Math.random() * 99) + 1;
  }
  const totalAmount = prod.price + uniqueCode;
  const expiryMinutes = Math.max(5, Math.min(180, Number(qris.expiry_minutes || 15)));
  const expiresAt = new Date(Date.now() + expiryMinutes * 60_000);
  const orderCode = generateOrderCode();

  // 3. Prepare QRIS Image & String
  let qrisString = "";
  let externalRef = "";
  let qrisRelativePath = "";
  let qrisAbsolutePath = "";

  if (qris.mode === "DYNAMIC") {
    let gwConfig: GatewayConfig = {};
    if (qris.gateway_config_encrypted) {
      try {
        gwConfig = JSON.parse(decryptSecret(qris.gateway_config_encrypted)) as GatewayConfig;
      } catch {
        gwConfig = {};
      }
    }

    const charge = await createDynamicQrisCharge({
      provider: qris.provider === "MANUAL" ? "EMVCO" : qris.provider,
      orderCode,
      amount: totalAmount,
      productName: `${prod.name} (${prod.duration_label})`,
      buyerName: params.buyerName || params.buyerUsername || params.telegramId,
      expiryMinutes,
      baseQrisPayload: qris.qris_payload_raw,
      gatewayConfig: gwConfig,
    });

    qrisString = charge.qrString;
    externalRef = charge.externalRef;
    const saved = saveUploadedImage("generated-qris", params.ownerId, charge.qrImageBuffer);
    qrisRelativePath = saved.relativePath;
    qrisAbsolutePath = saved.absolutePath;
  } else {
    // STATIC QRIS
    if (qris.qris_image_path) {
      const abs = resolveSafeStoragePath(qris.qris_image_path);
      if (abs) {
        qrisRelativePath = qris.qris_image_path;
        qrisAbsolutePath = abs;
      }
    }
    if (!qrisAbsolutePath && qris.qris_payload_raw) {
      const buf = await renderQrPngBuffer(qris.qris_payload_raw);
      const saved = saveUploadedImage("generated-qris", params.ownerId, buf);
      qrisRelativePath = saved.relativePath;
      qrisAbsolutePath = saved.absolutePath;
      qrisString = qris.qris_payload_raw;
    }
    if (!qrisAbsolutePath) {
      throw new Error("Gambar QRIS statis belum diunggah oleh admin toko.");
    }
  }

  const paymentMethodLabel = `${qris.mode}_${qris.provider}`;

  // 4. Persist order + payment atomically
  const created = await db.transaction(async (tx) => {
    // Re-check stock inside tx
    const stockCheck = await tx.query<{ cnt: string | number }>(
      `SELECT COUNT(*) AS cnt FROM product_accounts
       WHERE owner_id = $1 AND product_id = $2 AND status = 'available'`,
      [params.ownerId, prod.id]
    );
    if (Number(stockCheck.rows[0]?.cnt || 0) <= 0) {
      throw new Error("Stok produk baru saja habis.");
    }

    const orderInsert = await tx.query<{ id: number }>(
      `INSERT INTO orders (
        order_code, owner_id, customer_id, telegram_id, buyer_name, buyer_username,
        product_id, product_name, product_duration, product_snk,
        amount, unique_code, total_amount, payment_method,
        payment_status, delivery_status, expires_at
      ) VALUES (
        $1, $2, $3, $4, $5, $6,
        $7, $8, $9, $10,
        $11, $12, $13, $14,
        'PENDING', 'PENDING', $15
      ) RETURNING id`,
      [
        orderCode,
        params.ownerId,
        params.customerId,
        params.telegramId,
        params.buyerName,
        params.buyerUsername,
        prod.id,
        prod.name,
        prod.duration_label,
        prod.snk_rules,
        prod.price,
        uniqueCode,
        totalAmount,
        paymentMethodLabel,
        expiresAt.toISOString(),
      ]
    );
    const orderId = orderInsert.rows[0].id;

    await tx.query(
      `INSERT INTO payments (
        order_id, owner_id, provider, external_ref, amount, qris_string, qris_image_path, status
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, 'PENDING')`,
      [
        orderId,
        params.ownerId,
        paymentMethodLabel,
        externalRef || orderCode,
        totalAmount,
        qrisString,
        qrisRelativePath,
      ]
    );

    return { orderId };
  });

  await recordAuditLog({
    actorType: "BOT",
    ownerId: params.ownerId,
    action: "ORDER_CREATED",
    targetType: "order",
    targetId: orderCode,
    metadata: {
      productId: prod.id,
      productName: prod.name,
      totalAmount,
      paymentMethod: paymentMethodLabel,
    },
  });

  emitToOwner(params.ownerId, "order:created", {
    orderId: created.orderId,
    orderCode,
    productName: prod.name,
    totalAmount,
    buyerName: params.buyerName,
  });
  emitToOwner(params.ownerId, "stats:updated", {});

  return {
    orderId: created.orderId,
    orderCode,
    productName: prod.name,
    productDuration: prod.duration_label,
    amount: prod.price,
    uniqueCode,
    totalAmount,
    paymentMode: qris.mode,
    paymentProvider: qris.provider,
    qrisImageAbsolutePath: qrisAbsolutePath,
    qrisImageRelativePath: qrisRelativePath,
    qrisOwnerName: qris.owner_name,
    paymentNotes: qris.payment_notes,
    expiresAt,
    expiryMinutes,
  };
}

/**
 * Atomically verifies & fulfills a paid order (called either by verified gateway webhook OR manual Owner approval).
 * Uses SELECT ... FOR UPDATE on order + FOR UPDATE SKIP LOCKED on product_accounts to guarantee:
 * - No double delivery on duplicate webhooks or double clicks
 * - No double selling of the same account under concurrency
 * - Safe REFUND transition if stock ran out while payment was in flight
 */
export async function fulfillOrderPayment(params: {
  orderCode: string;
  ownerId: number;
  verifiedBy: string;
  externalRef?: string;
  paidAmount?: number;
  webhookPayload?: Record<string, unknown>;
  notes?: string;
}): Promise<FulfillOrderResult> {
  const db = await getDb();

  const txOutcome = await db.transaction<FulfillOrderResult>(async (tx) => {
    const orderRes = await tx.query<{
      id: number;
      order_code: string;
      owner_id: number;
      telegram_id: string;
      product_id: number | null;
      product_name: string;
      product_duration: string;
      product_snk: string;
      total_amount: number;
      payment_status: string;
      delivery_status: string;
    }>(
      `SELECT id, order_code, owner_id, telegram_id, product_id, product_name,
              product_duration, product_snk, total_amount, payment_status, delivery_status
       FROM orders
       WHERE order_code = $1 AND owner_id = $2
       FOR UPDATE`,
      [params.orderCode, params.ownerId]
    );

    if (orderRes.rows.length === 0) {
      return { status: "NOT_FOUND", message: "Pesanan tidak ditemukan." };
    }
    const order = orderRes.rows[0];

    // Idempotency guard for duplicate webhooks / retries
    if (order.payment_status === "PAID" || order.delivery_status === "DELIVERED") {
      return {
        status: "ALREADY_PROCESSED",
        orderId: order.id,
        orderCode: order.order_code,
        ownerId: order.owner_id,
        telegramId: order.telegram_id,
        message: "Pembayaran pesanan ini sudah diproses sebelumnya.",
      };
    }

    if (
      order.payment_status === "FAILED" ||
      order.payment_status === "REFUNDED" ||
      order.delivery_status === "CANCELLED"
    ) {
      // If a gateway webhook reports settlement after local expiry, handle safely!
      if (order.payment_status !== "EXPIRED") {
        return {
          status: "INVALID_STATE",
          orderId: order.id,
          orderCode: order.order_code,
          message: `Status pesanan saat ini (${order.payment_status}) tidak dapat diproses.`,
        };
      }
    }

    if (
      params.paidAmount !== undefined &&
      Math.round(params.paidAmount) < Math.round(order.total_amount)
    ) {
      return {
        status: "AMOUNT_MISMATCH",
        orderId: order.id,
        orderCode: order.order_code,
        message: `Nominal pembayaran (${params.paidAmount}) kurang dari tagihan (${order.total_amount}).`,
      };
    }

    // Attempt atomic claim of 1 unsold account
    let claimedAccount: {
      id: number;
      username: string;
      password_encrypted: string;
      notes: string;
    } | null = null;

    if (order.product_id) {
      const accRes = await tx.query<{
        id: number;
        username: string;
        password_encrypted: string;
        notes: string;
      }>(
        `SELECT id, username, password_encrypted, notes
         FROM product_accounts
         WHERE owner_id = $1 AND product_id = $2 AND status = 'available'
         ORDER BY id ASC
         LIMIT 1
         FOR UPDATE SKIP LOCKED`,
        [order.owner_id, order.product_id]
      );
      if (accRes.rows.length > 0) {
        claimedAccount = accRes.rows[0];
      }
    }

    if (!claimedAccount) {
      // Safe out-of-stock refund handling
      await tx.query(
        `UPDATE orders
         SET payment_status = 'REFUNDED', delivery_status = 'REFUNDED', paid_at = NOW(), updated_at = NOW()
         WHERE id = $1`,
        [order.id]
      );

      const payRes = await tx.query<{ id: number }>(
        `UPDATE payments
         SET status = 'REFUNDED',
             external_ref = COALESCE(NULLIF($2, ''), external_ref),
             verified_by = $3,
             verified_at = NOW(),
             notes = $4,
             webhook_payload = COALESCE($5::jsonb, webhook_payload),
             updated_at = NOW()
         WHERE order_id = $1
         RETURNING id`,
        [
          order.id,
          params.externalRef || "",
          params.verifiedBy,
          "Stok habis saat pembayaran diterima. Pesanan ditandai REFUND.",
          params.webhookPayload ? JSON.stringify(params.webhookPayload) : null,
        ]
      );

      await tx.query(
        `INSERT INTO transactions (owner_id, order_id, payment_id, type, amount, status, description)
         VALUES ($1, $2, $3, 'REFUND', $4, 'REFUNDED', $5)`,
        [
          order.owner_id,
          order.id,
          payRes.rows[0]?.id ?? null,
          order.total_amount,
          `Refund otomatis karena stok ${order.product_name} habis (${order.order_code})`,
        ]
      );

      return {
        status: "OUT_OF_STOCK_REFUND",
        orderId: order.id,
        orderCode: order.order_code,
        ownerId: order.owner_id,
        telegramId: order.telegram_id,
        productName: order.product_name,
        totalAmount: order.total_amount,
        message: "Pembayaran diterima tetapi stok habis. Pesanan dialihkan ke REFUND.",
      };
    }

    // Mark account sold permanently
    await tx.query(
      `UPDATE product_accounts
       SET status = 'sold', order_id = $1, sold_at = NOW()
       WHERE id = $2`,
      [order.id, claimedAccount.id]
    );

    await tx.query(
      `UPDATE orders
       SET payment_status = 'PAID',
           delivery_status = 'PENDING',
           delivered_account_id = $2,
           paid_at = NOW(),
           updated_at = NOW()
       WHERE id = $1`,
      [order.id, claimedAccount.id]
    );

    const payRes = await tx.query<{ id: number }>(
      `UPDATE payments
       SET status = 'PAID',
           external_ref = COALESCE(NULLIF($2, ''), external_ref),
           verified_by = $3,
           verified_at = NOW(),
           notes = COALESCE(NULLIF($4, ''), notes),
           webhook_payload = COALESCE($5::jsonb, webhook_payload),
           updated_at = NOW()
       WHERE order_id = $1
       RETURNING id`,
      [
        order.id,
        params.externalRef || "",
        params.verifiedBy,
        params.notes || "",
        params.webhookPayload ? JSON.stringify(params.webhookPayload) : null,
      ]
    );

    await tx.query(
      `INSERT INTO transactions (owner_id, order_id, payment_id, type, amount, status, description)
       VALUES ($1, $2, $3, 'SALE', $4, 'PAID', $5)`,
      [
        order.owner_id,
        order.id,
        payRes.rows[0]?.id ?? null,
        order.total_amount,
        `Penjualan ${order.product_name} (${order.product_duration}) - ${order.order_code}`,
      ]
    );

    const plainPassword = decryptSecret(claimedAccount.password_encrypted);

    return {
      status: "DELIVERED_READY",
      orderId: order.id,
      orderCode: order.order_code,
      ownerId: order.owner_id,
      telegramId: order.telegram_id,
      productName: order.product_name,
      productDuration: order.product_duration,
      productSnk: order.product_snk,
      totalAmount: order.total_amount,
      accountUsername: claimedAccount.username,
      accountPassword: plainPassword,
      accountNotes: claimedAccount.notes,
    };
  });

  if (txOutcome.status === "DELIVERED_READY" && txOutcome.ownerId && txOutcome.orderId) {
    await recordAuditLog({
      actorType: params.verifiedBy.startsWith("WEBHOOK:") ? "WEBHOOK" : "OWNER",
      ownerId: txOutcome.ownerId,
      action: "PAYMENT_VERIFIED_AND_CLAIMED",
      targetType: "order",
      targetId: txOutcome.orderCode,
      metadata: {
        verifiedBy: params.verifiedBy,
        totalAmount: txOutcome.totalAmount,
      },
    });

    emitToOwner(txOutcome.ownerId, "payment:updated", {
      orderCode: txOutcome.orderCode,
      status: "PAID",
    });
    emitToOwner(txOutcome.ownerId, "order:updated", {
      orderCode: txOutcome.orderCode,
      paymentStatus: "PAID",
    });
    emitToOwner(txOutcome.ownerId, "stock:updated", {});
    emitToOwner(txOutcome.ownerId, "stats:updated", {});
  } else if (txOutcome.status === "OUT_OF_STOCK_REFUND" && txOutcome.ownerId) {
    await recordAuditLog({
      actorType: "SYSTEM",
      ownerId: txOutcome.ownerId,
      action: "ORDER_OUT_OF_STOCK_REFUND",
      targetType: "order",
      targetId: txOutcome.orderCode,
      metadata: { totalAmount: txOutcome.totalAmount },
    });
    emitToOwner(txOutcome.ownerId, "order:updated", {
      orderCode: txOutcome.orderCode,
      paymentStatus: "REFUNDED",
    });
    emitToOwner(txOutcome.ownerId, "stats:updated", {});
  }

  return txOutcome;
}

export async function markOrderDelivered(orderId: number, delivered: boolean): Promise<void> {
  const db = await getDb();
  const res = await db.query<{ owner_id: number; order_code: string }>(
    `UPDATE orders
     SET delivery_status = $2,
         delivered_at = CASE WHEN $2 = 'DELIVERED' THEN NOW() ELSE delivered_at END,
         updated_at = NOW()
     WHERE id = $1
     RETURNING owner_id, order_code`,
    [orderId, delivered ? "DELIVERED" : "FAILED"]
  );
  if (res.rows[0]) {
    emitToOwner(res.rows[0].owner_id, "order:updated", {
      orderCode: res.rows[0].order_code,
      deliveryStatus: delivered ? "DELIVERED" : "FAILED",
    });
  }
}

export async function rejectOrFailOrder(params: {
  orderCode: string;
  ownerId: number;
  status: "FAILED" | "REFUNDED";
  verifiedBy: string;
  reason: string;
}): Promise<boolean> {
  const db = await getDb();
  const ok = await db.transaction(async (tx) => {
    const check = await tx.query<{ id: number; payment_status: string; total_amount: number }>(
      `SELECT id, payment_status, total_amount FROM orders
       WHERE order_code = $1 AND owner_id = $2 FOR UPDATE`,
      [params.orderCode, params.ownerId]
    );
    if (check.rows.length === 0) return false;
    const order = check.rows[0];
    if (order.payment_status === "PAID") return false;

    await tx.query(
      `UPDATE orders
       SET payment_status = $2,
           delivery_status = CASE WHEN $2 = 'REFUNDED' THEN 'REFUNDED' ELSE 'CANCELLED' END,
           updated_at = NOW()
       WHERE id = $1`,
      [order.id, params.status]
    );
    await tx.query(
      `UPDATE payments
       SET status = $2, verified_by = $3, verified_at = NOW(), notes = $4, updated_at = NOW()
       WHERE order_id = $1`,
      [order.id, params.status, params.verifiedBy, params.reason]
    );
    return true;
  });

  if (ok) {
    await recordAuditLog({
      actorType: "OWNER",
      ownerId: params.ownerId,
      action: `ORDER_MARKED_${params.status}`,
      targetType: "order",
      targetId: params.orderCode,
      metadata: { reason: params.reason },
    });
    emitToOwner(params.ownerId, "order:updated", {
      orderCode: params.orderCode,
      paymentStatus: params.status,
    });
    emitToOwner(params.ownerId, "payment:updated", {
      orderCode: params.orderCode,
      status: params.status,
    });
    emitToOwner(params.ownerId, "stats:updated", {});
  }
  return ok;
}

export async function expireStaleOrders(): Promise<
  Array<{ ownerId: number; telegramId: string; orderCode: string }>
> {
  const db = await getDb();
  const res = await db.query<{
    id: number;
    owner_id: number;
    telegram_id: string;
    order_code: string;
  }>(
    `UPDATE orders
     SET payment_status = 'EXPIRED', delivery_status = 'CANCELLED', updated_at = NOW()
     WHERE payment_status = 'PENDING' AND expires_at <= NOW()
     RETURNING id, owner_id, telegram_id, order_code`
  );

  if (res.rows.length > 0) {
    const orderIds = res.rows.map((r) => r.id);
    await db.query(
      `UPDATE payments SET status = 'EXPIRED', updated_at = NOW()
       WHERE order_id = ANY($1::int[]) AND status = 'PENDING'`,
      [orderIds]
    );

    const notifiedOwners = new Set<number>();
    for (const row of res.rows) {
      if (!notifiedOwners.has(row.owner_id)) {
        notifiedOwners.add(row.owner_id);
        emitToOwner(row.owner_id, "order:updated", {
          orderCode: row.order_code,
          paymentStatus: "EXPIRED",
        });
        emitToOwner(row.owner_id, "stats:updated", {});
      }
    }
  }

  return res.rows.map((r) => ({
    ownerId: r.owner_id,
    telegramId: r.telegram_id,
    orderCode: r.order_code,
  }));
}
