import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/db";
import { getClientIp, getOwnerSession, verifyCsrfOrigin } from "@/lib/auth";
import { decryptSecret, encryptSecret, generateRandomToken, maskSecret } from "@/lib/crypto";
import {
  decodeQrFromImageBuffer,
  extractMerchantNameFromQris,
  isValidEmvcoQris,
  type GatewayConfig,
} from "@/lib/qris";
import { deleteStoredFile, saveUploadedImage } from "@/lib/upload";
import { recordAuditLog } from "@/lib/audit";
import { emitToOwner } from "@/lib/ws-hub";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const owner = await getOwnerSession(req);
  if (!owner) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const db = await getDb();
  const res = await db.query<{
    mode: string;
    provider: string;
    qris_image_path: string;
    qris_payload_raw: string;
    owner_name: string;
    payment_notes: string;
    min_amount: number;
    max_amount: number;
    expiry_minutes: number;
    use_unique_code: boolean;
    gateway_config_encrypted: string;
    webhook_secret_encrypted: string;
    is_active: boolean;
    updated_at: string;
  }>("SELECT * FROM qris_settings WHERE owner_id = $1", [owner.ownerId]);

  const row = res.rows[0] || {
    mode: "STATIC",
    provider: "MANUAL",
    qris_image_path: "",
    qris_payload_raw: "",
    owner_name: owner.storeName,
    payment_notes: "Silakan transfer sesuai nominal yang tertera pada invoice.",
    min_amount: 1000,
    max_amount: 10000000,
    expiry_minutes: 15,
    use_unique_code: false,
    gateway_config_encrypted: "",
    webhook_secret_encrypted: "",
    is_active: true,
    updated_at: new Date().toISOString(),
  };

  let gwMasked: Record<string, unknown> = { sandbox: false };
  if (row.gateway_config_encrypted) {
    try {
      const cfg = JSON.parse(decryptSecret(row.gateway_config_encrypted)) as GatewayConfig;
      gwMasked = {
        sandbox: Boolean(cfg.sandbox),
        hasServerKey: Boolean(cfg.serverKey),
        serverKeyMasked: cfg.serverKey ? maskSecret(cfg.serverKey, 6, 4) : "",
        hasSecretKey: Boolean(cfg.secretKey),
        secretKeyMasked: cfg.secretKey ? maskSecret(cfg.secretKey, 6, 4) : "",
        hasCallbackToken: Boolean(cfg.callbackToken),
        hasApiKey: Boolean(cfg.apiKey),
        hasPrivateKey: Boolean(cfg.privateKey),
        merchantCode: cfg.merchantCode || "",
        channelCode: cfg.channelCode || "QRIS",
      };
    } catch {
      gwMasked = { sandbox: false };
    }
  }

  let webhookSecretMasked = "";
  if (row.webhook_secret_encrypted) {
    try {
      webhookSecretMasked = maskSecret(decryptSecret(row.webhook_secret_encrypted), 6, 4);
    } catch {
      webhookSecretMasked = "";
    }
  }

  const publicUrl = (process.env.APP_PUBLIC_URL || "http://localhost:3000").replace(/\/+$/, "");

  return NextResponse.json({
    qris: {
      mode: row.mode,
      provider: row.provider,
      qrisImagePath: row.qris_image_path,
      hasQrisPayload: Boolean(row.qris_payload_raw),
      qrisPayloadPreview: row.qris_payload_raw
        ? `${row.qris_payload_raw.slice(0, 24)}...${row.qris_payload_raw.slice(-8)}`
        : "",
      ownerName: row.owner_name,
      paymentNotes: row.payment_notes,
      minAmount: row.min_amount,
      maxAmount: row.max_amount,
      expiryMinutes: row.expiry_minutes,
      useUniqueCode: row.use_unique_code,
      isActive: row.is_active,
      gateway: gwMasked,
      hasWebhookSecret: Boolean(webhookSecretMasked),
      webhookSecretMasked,
      webhookUrls: {
        midtrans: `${publicUrl}/api/webhooks/payment/${owner.ownerId}/midtrans`,
        xendit: `${publicUrl}/api/webhooks/payment/${owner.ownerId}/xendit`,
        tripay: `${publicUrl}/api/webhooks/payment/${owner.ownerId}/tripay`,
        emvco: `${publicUrl}/api/webhooks/payment/${owner.ownerId}/emvco`,
      },
      updatedAt: row.updated_at,
    },
  });
}

export async function POST(req: NextRequest) {
  if (!verifyCsrfOrigin(req)) {
    return NextResponse.json({ error: "CSRF validation failed" }, { status: 403 });
  }
  const owner = await getOwnerSession(req);
  if (!owner) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const db = await getDb();
  const existingRes = await db.query<{
    qris_image_path: string;
    qris_payload_raw: string;
    gateway_config_encrypted: string;
    webhook_secret_encrypted: string;
  }>(
    "SELECT qris_image_path, qris_payload_raw, gateway_config_encrypted, webhook_secret_encrypted FROM qris_settings WHERE owner_id = $1",
    [owner.ownerId]
  );
  const existing = existingRes.rows[0];

  let prevGateway: GatewayConfig = {};
  if (existing?.gateway_config_encrypted) {
    try {
      prevGateway = JSON.parse(decryptSecret(existing.gateway_config_encrypted)) as GatewayConfig;
    } catch {
      prevGateway = {};
    }
  }

  const contentType = req.headers.get("content-type") || "";
  let mode = "STATIC";
  let provider = "MANUAL";
  let ownerName = "";
  let paymentNotes = "";
  let minAmount = 1000;
  let maxAmount = 10000000;
  let expiryMinutes = 15;
  let useUniqueCode = false;
  let isActive = true;
  let qrisPayloadRaw = existing?.qris_payload_raw || "";
  let qrisImagePath = existing?.qris_image_path || "";
  let decodedFromUpload = false;
  let newGateway: GatewayConfig = { ...prevGateway };
  let regenerateWebhookSecret = false;

  try {
    if (contentType.includes("multipart/form-data")) {
      const form = await req.formData();
      mode = String(form.get("mode") || "STATIC").toUpperCase();
      provider = String(form.get("provider") || "MANUAL").toUpperCase();
      ownerName = String(form.get("ownerName") || "").trim();
      paymentNotes = String(form.get("paymentNotes") || "").trim();
      minAmount = Math.max(100, Number(form.get("minAmount") || 1000));
      maxAmount = Math.max(minAmount, Number(form.get("maxAmount") || 10000000));
      expiryMinutes = Math.max(5, Math.min(180, Number(form.get("expiryMinutes") || 15)));
      useUniqueCode = String(form.get("useUniqueCode")) === "true";
      isActive = String(form.get("isActive")) !== "false";
      regenerateWebhookSecret = String(form.get("regenerateWebhookSecret")) === "true";

      const rawPayloadInput = String(form.get("qrisPayloadRaw") || "").trim();
      if (rawPayloadInput) {
        if (!isValidEmvcoQris(rawPayloadInput)) {
          return NextResponse.json(
            { error: "String QRIS EMVCo yang dimasukkan tidak valid (CRC gagal)." },
            { status: 400 }
          );
        }
        qrisPayloadRaw = rawPayloadInput;
      }

      const file = form.get("qrisImage");
      if (file && file instanceof File && file.size > 0) {
        const buf = Buffer.from(await file.arrayBuffer());
        const saved = saveUploadedImage("qris", owner.ownerId, buf);
        if (qrisImagePath && qrisImagePath !== saved.relativePath) {
          deleteStoredFile(qrisImagePath);
        }
        qrisImagePath = saved.relativePath;

        const decoded = decodeQrFromImageBuffer(buf);
        if (decoded && isValidEmvcoQris(decoded)) {
          qrisPayloadRaw = decoded;
          decodedFromUpload = true;
          if (!ownerName) {
            ownerName = extractMerchantNameFromQris(decoded);
          }
        }
      }

      const gwJson = form.get("gatewayConfig");
      if (gwJson && typeof gwJson === "string") {
        const parsedGw = JSON.parse(gwJson) as GatewayConfig;
        newGateway = {
          sandbox: Boolean(parsedGw.sandbox),
          serverKey: parsedGw.serverKey?.trim() || prevGateway.serverKey,
          clientKey: parsedGw.clientKey?.trim() || prevGateway.clientKey,
          secretKey: parsedGw.secretKey?.trim() || prevGateway.secretKey,
          callbackToken: parsedGw.callbackToken?.trim() || prevGateway.callbackToken,
          apiKey: parsedGw.apiKey?.trim() || prevGateway.apiKey,
          privateKey: parsedGw.privateKey?.trim() || prevGateway.privateKey,
          merchantCode: parsedGw.merchantCode?.trim() || prevGateway.merchantCode,
          channelCode: parsedGw.channelCode?.trim() || prevGateway.channelCode || "QRIS",
        };
      }
    } else {
      const json = (await req.json()) as Record<string, unknown>;
      mode = String(json.mode || "STATIC").toUpperCase();
      provider = String(json.provider || "MANUAL").toUpperCase();
      ownerName = String(json.ownerName || "").trim();
      paymentNotes = String(json.paymentNotes || "").trim();
      minAmount = Math.max(100, Number(json.minAmount || 1000));
      maxAmount = Math.max(minAmount, Number(json.maxAmount || 10000000));
      expiryMinutes = Math.max(5, Math.min(180, Number(json.expiryMinutes || 15)));
      useUniqueCode = Boolean(json.useUniqueCode);
      isActive = json.isActive !== false;
      regenerateWebhookSecret = Boolean(json.regenerateWebhookSecret);

      const rawPayloadInput = String(json.qrisPayloadRaw || "").trim();
      if (rawPayloadInput) {
        if (!isValidEmvcoQris(rawPayloadInput)) {
          return NextResponse.json(
            { error: "String QRIS EMVCo yang dimasukkan tidak valid (CRC gagal)." },
            { status: 400 }
          );
        }
        qrisPayloadRaw = rawPayloadInput;
      }

      if (json.gatewayConfig && typeof json.gatewayConfig === "object") {
        const parsedGw = json.gatewayConfig as GatewayConfig;
        newGateway = {
          sandbox: Boolean(parsedGw.sandbox),
          serverKey: parsedGw.serverKey?.trim() || prevGateway.serverKey,
          clientKey: parsedGw.clientKey?.trim() || prevGateway.clientKey,
          secretKey: parsedGw.secretKey?.trim() || prevGateway.secretKey,
          callbackToken: parsedGw.callbackToken?.trim() || prevGateway.callbackToken,
          apiKey: parsedGw.apiKey?.trim() || prevGateway.apiKey,
          privateKey: parsedGw.privateKey?.trim() || prevGateway.privateKey,
          merchantCode: parsedGw.merchantCode?.trim() || prevGateway.merchantCode,
          channelCode: parsedGw.channelCode?.trim() || prevGateway.channelCode || "QRIS",
        };
      }
    }
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal menyimpan pengaturan QRIS." },
      { status: 400 }
    );
  }

  if (!["DYNAMIC", "STATIC"].includes(mode)) mode = "STATIC";
  if (!["MANUAL", "EMVCO", "MIDTRANS", "XENDIT", "TRIPAY"].includes(provider)) {
    provider = mode === "DYNAMIC" ? "EMVCO" : "MANUAL";
  }

  let webhookSecretEnc = existing?.webhook_secret_encrypted || "";
  let generatedPlainWebhookSecret: string | undefined;
  if (!webhookSecretEnc || regenerateWebhookSecret) {
    generatedPlainWebhookSecret = `whsec_${generateRandomToken(20)}`;
    webhookSecretEnc = encryptSecret(generatedPlainWebhookSecret);
  }

  const gwEnc = encryptSecret(JSON.stringify(newGateway));

  await db.query(
    `INSERT INTO qris_settings (
      owner_id, mode, provider, qris_image_path, qris_payload_raw,
      owner_name, payment_notes, min_amount, max_amount, expiry_minutes,
      use_unique_code, gateway_config_encrypted, webhook_secret_encrypted, is_active, updated_at
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, NOW())
    ON CONFLICT (owner_id) DO UPDATE SET
      mode = EXCLUDED.mode,
      provider = EXCLUDED.provider,
      qris_image_path = EXCLUDED.qris_image_path,
      qris_payload_raw = EXCLUDED.qris_payload_raw,
      owner_name = EXCLUDED.owner_name,
      payment_notes = EXCLUDED.payment_notes,
      min_amount = EXCLUDED.min_amount,
      max_amount = EXCLUDED.max_amount,
      expiry_minutes = EXCLUDED.expiry_minutes,
      use_unique_code = EXCLUDED.use_unique_code,
      gateway_config_encrypted = EXCLUDED.gateway_config_encrypted,
      webhook_secret_encrypted = EXCLUDED.webhook_secret_encrypted,
      is_active = EXCLUDED.is_active,
      updated_at = NOW()`,
    [
      owner.ownerId,
      mode,
      provider,
      qrisImagePath,
      qrisPayloadRaw,
      ownerName,
      paymentNotes,
      minAmount,
      maxAmount,
      expiryMinutes,
      useUniqueCode,
      gwEnc,
      webhookSecretEnc,
      isActive,
    ]
  );

  await recordAuditLog({
    actorType: "OWNER",
    actorId: owner.ownerId,
    ownerId: owner.ownerId,
    action: "QRIS_SETTINGS_UPDATED",
    targetType: "qris_settings",
    targetId: owner.ownerId,
    metadata: { mode, provider, isActive, decodedFromUpload },
    ipAddress: getClientIp(req),
  });

  emitToOwner(owner.ownerId, "qris:updated", { mode, provider, isActive });

  return NextResponse.json({
    ok: true,
    decodedFromUpload,
    generatedWebhookSecret: generatedPlainWebhookSecret,
  });
}
