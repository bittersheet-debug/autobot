import crypto from "crypto";
import QRCode from "qrcode";
import jsQR from "jsqr";
import { PNG } from "pngjs";
import jpeg from "jpeg-js";

export type QrisMode = "DYNAMIC" | "STATIC";
export type QrisProvider = "MANUAL" | "EMVCO" | "MIDTRANS" | "XENDIT" | "TRIPAY";

export interface GatewayConfig {
  sandbox?: boolean;
  // Midtrans
  serverKey?: string;
  clientKey?: string;
  // Xendit
  secretKey?: string;
  callbackToken?: string;
  // Tripay
  apiKey?: string;
  privateKey?: string;
  merchantCode?: string;
  channelCode?: string;
}

/**
 * Computes EMVCo CRC-16/CCITT-FALSE (poly 0x1021, init 0xFFFF) uppercase 4-hex string.
 */
export function computeCrc16Ccitt(input: string): string {
  let crc = 0xffff;
  for (let i = 0; i < input.length; i++) {
    crc ^= input.charCodeAt(i) << 8;
    for (let j = 0; j < 8; j++) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

interface TlvEntry {
  tag: string;
  value: string;
}

export function parseEmvcoTlv(payload: string): TlvEntry[] {
  const clean = payload.trim();
  const entries: TlvEntry[] = [];
  let idx = 0;
  while (idx + 4 <= clean.length) {
    const tag = clean.slice(idx, idx + 2);
    const lenStr = clean.slice(idx + 2, idx + 4);
    const len = Number.parseInt(lenStr, 10);
    if (!Number.isFinite(len) || len < 0 || idx + 4 + len > clean.length) {
      throw new Error("Format string QRIS EMVCo tidak valid.");
    }
    const value = clean.slice(idx + 4, idx + 4 + len);
    entries.push({ tag, value });
    idx += 4 + len;
  }
  if (idx !== clean.length) {
    throw new Error("Panjang payload QRIS tidak konsisten.");
  }
  return entries;
}

export function serializeEmvcoTlv(entries: TlvEntry[]): string {
  let body = "";
  for (const { tag, value } of entries) {
    if (tag === "63") continue; // Recomputed below
    const len = String(value.length).padStart(2, "0");
    body += `${tag}${len}${value}`;
  }
  const withCrcPrefix = `${body}6304`;
  const crc = computeCrc16Ccitt(withCrcPrefix);
  return `${withCrcPrefix}${crc}`;
}

/**
 * Converts any static/dynamic Bank Indonesia QRIS payload into a Dynamic QRIS
 * embedding the exact IDR nominal in Tag 54 + Point of Initiation 12 + fresh CRC16.
 */
export function buildDynamicEmvcoQris(baseQrisPayload: string, amountIdr: number): string {
  const entries = parseEmvcoTlv(baseQrisPayload);
  const amountInt = Math.max(1, Math.round(amountIdr));
  const amountStr = String(amountInt);

  const filtered = entries.filter((e) => e.tag !== "63");
  const setOrUpdate = (tag: string, value: string) => {
    const existing = filtered.find((e) => e.tag === tag);
    if (existing) {
      existing.value = value;
    } else {
      filtered.push({ tag, value });
    }
  };

  // Tag 01: Point of Initiation Method -> "12" (Dynamic QRIS)
  setOrUpdate("01", "12");
  // Tag 53: Transaction Currency -> "360" (IDR)
  if (!filtered.some((e) => e.tag === "53")) {
    setOrUpdate("53", "360");
  }
  // Tag 54: Exact Transaction Amount
  setOrUpdate("54", amountStr);

  // Keep tags in canonical ascending order before Tag 63
  filtered.sort((a, b) => a.tag.localeCompare(b.tag));
  return serializeEmvcoTlv(filtered);
}

export function extractMerchantNameFromQris(payload: string): string {
  try {
    const entries = parseEmvcoTlv(payload);
    const tag59 = entries.find((e) => e.tag === "59");
    return tag59?.value || "";
  } catch {
    return "";
  }
}

export function isValidEmvcoQris(payload: string): boolean {
  try {
    const trimmed = payload.trim();
    if (!trimmed.startsWith("000201")) return false;
    const entries = parseEmvcoTlv(trimmed);
    const crcEntry = entries.find((e) => e.tag === "63");
    if (!crcEntry || crcEntry.value.length !== 4) return false;
    const withoutCrc = trimmed.slice(0, -4);
    const expected = computeCrc16Ccitt(withoutCrc);
    return crcEntry.value.toUpperCase() === expected;
  } catch {
    return false;
  }
}

/**
 * Decodes QRIS EMVCo payload string from an uploaded PNG or JPEG image buffer.
 */
export function decodeQrFromImageBuffer(buffer: Buffer): string | null {
  try {
    // Try PNG
    if (buffer[0] === 0x89 && buffer[1] === 0x50) {
      const png = PNG.sync.read(buffer);
      const code = jsQR(new Uint8ClampedArray(png.data), png.width, png.height);
      return code?.data?.trim() || null;
    }
    // Try JPEG
    if (buffer[0] === 0xff && buffer[1] === 0xd8) {
      const raw = jpeg.decode(buffer, { useTArray: true });
      const code = jsQR(new Uint8ClampedArray(raw.data), raw.width, raw.height);
      return code?.data?.trim() || null;
    }
    return null;
  } catch {
    return null;
  }
}

export async function renderQrPngBuffer(qrContent: string): Promise<Buffer> {
  return QRCode.toBuffer(qrContent, {
    type: "png",
    width: 520,
    margin: 3,
    errorCorrectionLevel: "M",
    color: {
      dark: "#0B0F19",
      light: "#FFFFFF",
    },
  });
}

export interface DynamicChargeResult {
  qrString: string;
  qrImageBuffer: Buffer;
  externalRef: string;
  rawResponse?: Record<string, unknown>;
}

/**
 * Calls official Payment Gateway APIs (Midtrans, Xendit, Tripay) or EMVCo dynamic converter
 * to generate a dynamic QRIS bound to the exact order total.
 */
export async function createDynamicQrisCharge(params: {
  provider: QrisProvider;
  orderCode: string;
  amount: number;
  productName: string;
  buyerName: string;
  expiryMinutes: number;
  baseQrisPayload?: string;
  gatewayConfig?: GatewayConfig;
}): Promise<DynamicChargeResult> {
  const { provider, orderCode, amount, productName, buyerName, expiryMinutes, gatewayConfig } =
    params;

  if (provider === "MIDTRANS") {
    const serverKey = gatewayConfig?.serverKey?.trim();
    if (!serverKey) {
      throw new Error("Server Key Midtrans belum dikonfigurasi.");
    }
    const baseUrl = gatewayConfig?.sandbox
      ? "https://api.sandbox.midtrans.com"
      : "https://api.midtrans.com";
    const authHeader = "Basic " + Buffer.from(`${serverKey}:`).toString("base64");
    const res = await fetch(`${baseUrl}/v2/charge`, {
      method: "POST",
      headers: {
        Authorization: authHeader,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        payment_type: "qris",
        transaction_details: {
          order_id: orderCode,
          gross_amount: Math.round(amount),
        },
        item_details: [
          {
            id: orderCode,
            price: Math.round(amount),
            quantity: 1,
            name: productName.slice(0, 50),
          },
        ],
        customer_details: {
          first_name: (buyerName || "Customer").slice(0, 40),
        },
        custom_expiry: {
          expiry_duration: Math.max(1, expiryMinutes),
          unit: "minute",
        },
      }),
    });

    const data = (await res.json()) as Record<string, unknown>;
    if (!res.ok || (data.status_code && !String(data.status_code).startsWith("2"))) {
      throw new Error(
        `Midtrans QRIS error: ${String(data.status_message || res.statusText)}`
      );
    }

    const qrString = String(data.qr_string || "");
    let qrImageBuffer: Buffer;
    if (qrString) {
      qrImageBuffer = await renderQrPngBuffer(qrString);
    } else {
      const actions = Array.isArray(data.actions) ? data.actions : [];
      const qrAction = actions.find(
        (a: Record<string, unknown>) => a.name === "generate-qr-code"
      ) as Record<string, unknown> | undefined;
      if (!qrAction?.url) {
        throw new Error("Midtrans tidak mengembalikan qr_string atau URL QR.");
      }
      const imgRes = await fetch(String(qrAction.url));
      qrImageBuffer = Buffer.from(await imgRes.arrayBuffer());
    }

    return {
      qrString,
      qrImageBuffer,
      externalRef: String(data.transaction_id || orderCode),
      rawResponse: data,
    };
  }

  if (provider === "XENDIT") {
    const secretKey = gatewayConfig?.secretKey?.trim();
    if (!secretKey) {
      throw new Error("Secret Key Xendit belum dikonfigurasi.");
    }
    const authHeader = "Basic " + Buffer.from(`${secretKey}:`).toString("base64");
    const expiresAt = new Date(Date.now() + expiryMinutes * 60_000).toISOString();
    const res = await fetch("https://api.xendit.co/qr_codes", {
      method: "POST",
      headers: {
        Authorization: authHeader,
        "Content-Type": "application/json",
        "api-version": "2022-07-31",
      },
      body: JSON.stringify({
        reference_id: orderCode,
        type: "DYNAMIC",
        currency: "IDR",
        amount: Math.round(amount),
        expires_at: expiresAt,
      }),
    });

    const data = (await res.json()) as Record<string, unknown>;
    if (!res.ok || !data.qr_string) {
      throw new Error(`Xendit QRIS error: ${String(data.message || res.statusText)}`);
    }
    const qrString = String(data.qr_string);
    const qrImageBuffer = await renderQrPngBuffer(qrString);
    return {
      qrString,
      qrImageBuffer,
      externalRef: String(data.id || orderCode),
      rawResponse: data,
    };
  }

  if (provider === "TRIPAY") {
    const apiKey = gatewayConfig?.apiKey?.trim();
    const privateKey = gatewayConfig?.privateKey?.trim();
    const merchantCode = gatewayConfig?.merchantCode?.trim();
    if (!apiKey || !privateKey || !merchantCode) {
      throw new Error("Konfigurasi Tripay (API Key, Private Key, Merchant Code) belum lengkap.");
    }
    const baseUrl = gatewayConfig?.sandbox
      ? "https://tripay.co.id/api-sandbox"
      : "https://tripay.co.id/api";
    const amountInt = Math.round(amount);
    const signature = crypto
      .createHmac("sha256", privateKey)
      .update(`${merchantCode}${orderCode}${amountInt}`)
      .digest("hex");

    const res = await fetch(`${baseUrl}/transaction/create`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        method: gatewayConfig?.channelCode || "QRIS",
        merchant_ref: orderCode,
        amount: amountInt,
        customer_name: buyerName || "Telegram Customer",
        customer_email: `${orderCode.toLowerCase()}@autoorder.local`,
        order_items: [
          {
            name: productName,
            price: amountInt,
            quantity: 1,
          },
        ],
        expired_time: Math.floor(Date.now() / 1000) + expiryMinutes * 60,
        signature,
      }),
    });

    const json = (await res.json()) as { success?: boolean; message?: string; data?: Record<string, unknown> };
    if (!res.ok || !json.success || !json.data) {
      throw new Error(`Tripay QRIS error: ${json.message || res.statusText}`);
    }

    const qrString = String(json.data.qr_string || "");
    let qrImageBuffer: Buffer;
    if (qrString) {
      qrImageBuffer = await renderQrPngBuffer(qrString);
    } else if (json.data.qr_url) {
      const imgRes = await fetch(String(json.data.qr_url));
      qrImageBuffer = Buffer.from(await imgRes.arrayBuffer());
    } else {
      throw new Error("Tripay tidak mengembalikan data QRIS.");
    }

    return {
      qrString,
      qrImageBuffer,
      externalRef: String(json.data.reference || orderCode),
      rawResponse: json.data,
    };
  }

  // EMVCO fallback: convert owner's base QRIS payload into dynamic QRIS with exact amount
  const basePayload = (params.baseQrisPayload || "").trim();
  if (!basePayload) {
    throw new Error(
      "String QRIS EMVCo belum tersedia. Unggah gambar QRIS yang terbaca QR-nya atau tempel string QRIS Anda."
    );
  }
  const dynamicString = buildDynamicEmvcoQris(basePayload, amount);
  const qrImageBuffer = await renderQrPngBuffer(dynamicString);
  return {
    qrString: dynamicString,
    qrImageBuffer,
    externalRef: orderCode,
  };
}

export function verifyMidtransSignature(params: {
  orderId: string;
  statusCode: string;
  grossAmount: string;
  serverKey: string;
  signatureKey: string;
}): boolean {
  const raw = `${params.orderId}${params.statusCode}${params.grossAmount}${params.serverKey}`;
  const expected = crypto.createHash("sha512").update(raw).digest("hex");
  try {
    return crypto.timingSafeEqual(
      Buffer.from(expected, "hex"),
      Buffer.from(params.signatureKey, "hex")
    );
  } catch {
    return false;
  }
}

export function verifyTripaySignature(
  rawBody: string,
  privateKey: string,
  signatureHeader: string
): boolean {
  const expected = crypto.createHmac("sha256", privateKey).update(rawBody).digest("hex");
  try {
    return crypto.timingSafeEqual(
      Buffer.from(expected, "hex"),
      Buffer.from(signatureHeader, "hex")
    );
  } catch {
    return false;
  }
}

export function verifyHmacWebhookSignature(
  rawBody: string,
  secret: string,
  signatureHeader: string
): boolean {
  const expected = crypto.createHmac("sha256", secret).update(rawBody).digest("hex");
  try {
    return crypto.timingSafeEqual(
      Buffer.from(expected, "hex"),
      Buffer.from(signatureHeader, "hex")
    );
  } catch {
    return false;
  }
}
