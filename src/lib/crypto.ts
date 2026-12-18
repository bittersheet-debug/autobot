import crypto from "crypto";

function getEncryptionSecret(): Buffer {
  const raw =
    process.env.APP_ENCRYPTION_KEY ||
    process.env.SESSION_SECRET ||
    "autoorder-dev-fallback-secret-change-in-production-32bytes";
  return crypto.createHash("sha256").update(raw).digest();
}

function getHmacSecret(): string {
  return (
    process.env.SESSION_SECRET ||
    process.env.APP_ENCRYPTION_KEY ||
    "autoorder-dev-hmac-secret-change-in-production"
  );
}

/**
 * Encrypts sensitive strings (Telegram Bot Tokens, Access Keys, Gateway Keys, Product Account Passwords)
 * using AES-256-GCM with a random 12-byte IV per ciphertext.
 */
export function encryptSecret(plaintext: string): string {
  if (!plaintext) return "";
  const key = getEncryptionSecret();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString("hex")}:${tag.toString("hex")}:${encrypted.toString("hex")}`;
}

export function decryptSecret(payload: string): string {
  if (!payload) return "";
  const parts = payload.split(":");
  if (parts.length !== 3) {
    throw new Error("Invalid encrypted secret format");
  }
  const [ivHex, tagHex, dataHex] = parts;
  const key = getEncryptionSecret();
  const iv = Buffer.from(ivHex, "hex");
  const tag = Buffer.from(tagHex, "hex");
  const encrypted = Buffer.from(dataHex, "hex");
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString("utf8");
}

/**
 * Salted scrypt password hashing for Super Admin / user passwords.
 */
export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `scrypt:${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(":");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  const [, salt, hashHex] = parts;
  const expected = Buffer.from(hashHex, "hex");
  const actual = crypto.scryptSync(password, salt, 64);
  if (expected.length !== actual.length) return false;
  return crypto.timingSafeEqual(expected, actual);
}

/**
 * Deterministic keyed HMAC-SHA256 hash for fast lookup + constant-time verification of Access Keys & Session Tokens.
 */
export function hmacHash(value: string): string {
  return crypto.createHmac("sha256", getHmacSecret()).update(value).digest("hex");
}

export function safeCompareHex(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(a, "hex"), Buffer.from(b, "hex"));
  } catch {
    return false;
  }
}

/**
 * Generates a high-entropy random ID Akses for Owners, e.g. AO-8K9M-2P4X-7Q1Z
 */
export function generateAccessKey(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const seg = (len: number) => {
    const bytes = crypto.randomBytes(len);
    let out = "";
    for (let i = 0; i < len; i++) {
      out += alphabet[bytes[i] % alphabet.length];
    }
    return out;
  };
  return `AO-${seg(4)}-${seg(4)}-${seg(4)}`;
}

export function maskSecret(secret: string, prefixLen = 5, suffixLen = 4): string {
  if (!secret) return "";
  if (secret.length <= prefixLen + suffixLen) {
    return "*".repeat(secret.length);
  }
  return `${secret.slice(0, prefixLen)}••••••${secret.slice(-suffixLen)}`;
}

export function generateOrderCode(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = crypto.randomBytes(8);
  let out = "";
  for (let i = 0; i < 8; i++) {
    out += alphabet[bytes[i] % alphabet.length];
  }
  return `ORD-${out}`;
}

export function generateRandomToken(byteLength = 32): string {
  return crypto.randomBytes(byteLength).toString("hex");
}
