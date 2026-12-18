import crypto from "crypto";
import fs from "fs";
import path from "path";

const STORAGE_ROOT = path.resolve(process.cwd(), "storage");
const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB

export type UploadBucket = "qris" | "welcome" | "broadcast" | "proofs" | "generated-qris";

function detectImageExtension(buffer: Buffer): "png" | "jpg" | "webp" | null {
  if (buffer.length < 12) return null;
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47
  ) {
    return "png";
  }
  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return "jpg";
  }
  // WEBP: RIFF....WEBP
  if (
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "webp";
  }
  return null;
}

export function getStorageRoot(): string {
  fs.mkdirSync(STORAGE_ROOT, { recursive: true });
  return STORAGE_ROOT;
}

export function saveUploadedImage(
  bucket: UploadBucket,
  ownerId: number,
  buffer: Buffer
): { relativePath: string; absolutePath: string; ext: string } {
  if (buffer.length === 0) {
    throw new Error("File gambar kosong.");
  }
  if (buffer.length > MAX_IMAGE_BYTES) {
    throw new Error("Ukuran gambar maksimal 5 MB.");
  }

  const ext = detectImageExtension(buffer);
  if (!ext) {
    throw new Error("Format gambar harus PNG, JPG/JPEG, atau WEBP yang valid.");
  }

  const dir = path.join(getStorageRoot(), bucket, String(ownerId));
  fs.mkdirSync(dir, { recursive: true });

  const filename = `${Date.now()}-${crypto.randomBytes(8).toString("hex")}.${ext}`;
  const absolutePath = path.join(dir, filename);
  fs.writeFileSync(absolutePath, buffer);

  const relativePath = `${bucket}/${ownerId}/${filename}`;
  return { relativePath, absolutePath, ext };
}

export function resolveSafeStoragePath(relativePath: string): string | null {
  if (!relativePath) return null;
  const normalized = relativePath.replace(/\\/g, "/").replace(/^\/+/, "");
  if (normalized.includes("..")) return null;
  const root = getStorageRoot();
  const resolved = path.resolve(root, normalized);
  if (!resolved.startsWith(root + path.sep) && resolved !== root) {
    return null;
  }
  if (!fs.existsSync(resolved) || !fs.statSync(resolved).isFile()) {
    return null;
  }
  return resolved;
}

export function deleteStoredFile(relativePath: string): void {
  const safePath = resolveSafeStoragePath(relativePath);
  if (safePath) {
    try {
      fs.unlinkSync(safePath);
    } catch {
      // ignore
    }
  }
}

export function getImageContentType(filePath: string): string {
  const lower = filePath.toLowerCase();
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".webp")) return "image/webp";
  return "image/jpeg";
}
