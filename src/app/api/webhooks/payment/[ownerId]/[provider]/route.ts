import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/db";
import { decryptSecret } from "@/lib/crypto";
import {
  verifyHmacWebhookSignature,
  verifyMidtransSignature,
  verifyTripaySignature,
  type GatewayConfig,
} from "@/lib/qris";
import { fulfillOrderPayment, rejectOrFailOrder } from "@/lib/orders";
import { getBotManager } from "@/lib/bot-manager";

export const dynamic = "force-dynamic";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ ownerId: string; provider: string }> }
) {
  const { ownerId: ownerParam, provider: rawProvider } = await context.params;
  const ownerId = Number.parseInt(ownerParam, 10);
  const provider = rawProvider.toUpperCase();

  if (!Number.isFinite(ownerId)) {
    return NextResponse.json({ error: "Invalid owner" }, { status: 400 });
  }

  const rawBody = await req.text();
  let payload: Record<string, unknown>;
  try {
    payload = JSON.parse(rawBody) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const db = await getDb();
  const qrisRes = await db.query<{
    gateway_config_encrypted: string;
    webhook_secret_encrypted: string;
  }>(
    "SELECT gateway_config_encrypted, webhook_secret_encrypted FROM qris_settings WHERE owner_id = $1",
    [ownerId]
  );
  if (qrisRes.rows.length === 0) {
    return NextResponse.json({ error: "QRIS config not found" }, { status: 404 });
  }

  let gwConfig: GatewayConfig = {};
  if (qrisRes.rows[0].gateway_config_encrypted) {
    try {
      gwConfig = JSON.parse(decryptSecret(qrisRes.rows[0].gateway_config_encrypted)) as GatewayConfig;
    } catch {
      gwConfig = {};
    }
  }
  let webhookSecret = "";
  if (qrisRes.rows[0].webhook_secret_encrypted) {
    try {
      webhookSecret = decryptSecret(qrisRes.rows[0].webhook_secret_encrypted);
    } catch {
      webhookSecret = "";
    }
  }

  let orderCode = "";
  let externalRef = "";
  let paidAmount: number | undefined;
  let outcome: "PAID" | "FAILED" | "EXPIRED" | "IGNORE" = "IGNORE";

  if (provider === "MIDTRANS") {
    const orderId = String(payload.order_id || "");
    const statusCode = String(payload.status_code || "");
    const grossAmount = String(payload.gross_amount || "");
    const sigKey = String(payload.signature_key || "");
    const txStatus = String(payload.transaction_status || "").toLowerCase();

    if (!gwConfig.serverKey) {
      return NextResponse.json({ error: "Midtrans Server Key missing" }, { status: 400 });
    }
    const valid = verifyMidtransSignature({
      orderId,
      statusCode,
      grossAmount,
      serverKey: gwConfig.serverKey,
      signatureKey: sigKey,
    });
    if (!valid) {
      return NextResponse.json({ error: "Invalid Midtrans signature" }, { status: 403 });
    }

    orderCode = orderId;
    externalRef = String(payload.transaction_id || "");
    paidAmount = Math.round(Number(grossAmount));
    if (txStatus === "settlement" || txStatus === "capture") outcome = "PAID";
    else if (txStatus === "expire") outcome = "EXPIRED";
    else if (txStatus === "deny" || txStatus === "cancel" || txStatus === "failure") {
      outcome = "FAILED";
    }
  } else if (provider === "XENDIT") {
    const callbackHeader = req.headers.get("x-callback-token") || "";
    const expectedToken = gwConfig.callbackToken || "";
    if (!expectedToken || !callbackHeader) {
      return NextResponse.json({ error: "Missing Xendit callback token" }, { status: 403 });
    }
    const a = Buffer.from(expectedToken);
    const b = Buffer.from(callbackHeader);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return NextResponse.json({ error: "Invalid Xendit callback token" }, { status: 403 });
    }

    const dataObj = (payload.data as Record<string, unknown>) || payload;
    orderCode = String(dataObj.reference_id || payload.external_id || "");
    externalRef = String(dataObj.id || payload.id || "");
    paidAmount = Number(dataObj.amount || payload.amount || 0);
    const status = String(dataObj.status || payload.status || "").toUpperCase();
    const event = String(payload.event || "").toLowerCase();
    if (status === "COMPLETED" || status === "SUCCEEDED" || status === "PAID" || event === "qr.payment") {
      outcome = "PAID";
    } else if (status === "EXPIRED") {
      outcome = "EXPIRED";
    } else if (status === "FAILED") {
      outcome = "FAILED";
    }
  } else if (provider === "TRIPAY") {
    const sigHeader = req.headers.get("x-callback-signature") || "";
    if (!gwConfig.privateKey || !sigHeader) {
      return NextResponse.json({ error: "Missing Tripay signature" }, { status: 403 });
    }
    if (!verifyTripaySignature(rawBody, gwConfig.privateKey, sigHeader)) {
      return NextResponse.json({ error: "Invalid Tripay signature" }, { status: 403 });
    }

    orderCode = String(payload.merchant_ref || "");
    externalRef = String(payload.reference || "");
    paidAmount = Number(payload.total_amount || payload.amount_received || 0);
    const status = String(payload.status || "").toUpperCase();
    if (status === "PAID") outcome = "PAID";
    else if (status === "EXPIRED") outcome = "EXPIRED";
    else if (status === "FAILED") outcome = "FAILED";
  } else if (provider === "EMVCO") {
    const sigHeader = req.headers.get("x-webhook-signature") || "";
    if (!webhookSecret || !sigHeader || !verifyHmacWebhookSignature(rawBody, webhookSecret, sigHeader)) {
      return NextResponse.json({ error: "Invalid HMAC webhook signature" }, { status: 403 });
    }
    orderCode = String(payload.order_code || payload.order_id || "");
    externalRef = String(payload.external_ref || "");
    paidAmount = payload.amount !== undefined ? Number(payload.amount) : undefined;
    const status = String(payload.status || "").toUpperCase();
    if (status === "PAID" || status === "SETTLEMENT") outcome = "PAID";
    else if (status === "EXPIRED") outcome = "EXPIRED";
    else if (status === "FAILED") outcome = "FAILED";
  } else {
    return NextResponse.json({ error: "Unsupported payment provider" }, { status: 400 });
  }

  if (!orderCode) {
    return NextResponse.json({ error: "Order code missing in webhook" }, { status: 400 });
  }

  const botManager = getBotManager();

  if (outcome === "PAID") {
    const result = await fulfillOrderPayment({
      orderCode,
      ownerId,
      verifiedBy: `WEBHOOK:${provider}`,
      externalRef,
      paidAmount,
      webhookPayload: payload,
      notes: `Terverifikasi otomatis via webhook ${provider}`,
    });

    if (result.status === "DELIVERED_READY" || result.status === "OUT_OF_STOCK_REFUND") {
      if (process.env.SEPARATE_BOT_WORKER !== "true") {
        await botManager.sendOrderDelivery(result);
      }
    }
    return NextResponse.json({ ok: true, status: result.status });
  }

  if (outcome === "FAILED" || outcome === "EXPIRED") {
    await rejectOrFailOrder({
      orderCode,
      ownerId,
      status: "FAILED",
      verifiedBy: `WEBHOOK:${provider}`,
      reason: `Pembayaran ${outcome} dari gateway ${provider}`,
    });
    return NextResponse.json({ ok: true, status: outcome });
  }

  return NextResponse.json({ ok: true, status: "IGNORED" });
}
