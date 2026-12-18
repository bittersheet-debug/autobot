import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { getClientIp, getSuperAdminSession, verifyCsrfOrigin } from "@/lib/auth";
import {
  decryptSecret,
  encryptSecret,
  generateAccessKey,
  hmacHash,
  maskSecret,
} from "@/lib/crypto";
import {
  calculateExpiryDate,
  evaluateAccessStatus,
  type AccessDurationType,
  type AccessStatus,
} from "@/lib/access-duration";
import { recordAuditLog } from "@/lib/audit";
import { emitToSuperAdmin } from "@/lib/ws-hub";

export const dynamic = "force-dynamic";

const createOwnerSchema = z.object({
  username: z
    .string()
    .trim()
    .min(3, "Username minimal 3 karakter.")
    .max(40)
    .regex(/^[a-zA-Z0-9_.-]+$/, "Username hanya boleh huruf, angka, titik, garis bawah, atau strip."),
  telegramId: z.string().trim().min(1, "ID Telegram wajib diisi.").max(40),
  storeName: z.string().trim().max(80).optional(),
  notes: z.string().trim().max(300).optional().default(""),
  durationType: z.enum(["PERBULAN", "PERTAHUN", "PERMANEN"]),
  startsAt: z.string().optional(),
  expiresAt: z.string().nullable().optional(),
  status: z.enum(["AKTIF", "DINONAKTIFKAN", "PERMANEN"]).optional(),
});

export async function GET(req: NextRequest) {
  const admin = await getSuperAdminSession(req);
  if (!admin) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const filter = (searchParams.get("filter") || "all").toLowerCase();
  const q = (searchParams.get("q") || "").trim().toLowerCase();

  const db = await getDb();
  const res = await db.query<{
    id: number;
    username: string;
    telegram_id: string;
    store_name: string;
    notes: string;
    created_at: string;
    key_encrypted: string;
    key_masked: string;
    duration_type: AccessDurationType;
    starts_at: string;
    expires_at: string | null;
    status: AccessStatus;
    last_used_at: string | null;
    bot_status: string | null;
    bot_username: string | null;
    product_count: string | number;
    order_count: string | number;
  }>(
    `SELECT o.id, o.username, o.telegram_id, o.store_name, o.notes, o.created_at,
            ak.key_encrypted, ak.key_masked, ak.duration_type, ak.starts_at, ak.expires_at,
            ak.status, ak.last_used_at,
            tb.status AS bot_status, tb.bot_username,
            (SELECT COUNT(*) FROM products p WHERE p.owner_id = o.id) AS product_count,
            (SELECT COUNT(*) FROM orders ord WHERE ord.owner_id = o.id) AS order_count
     FROM owners o
     JOIN access_keys ak ON ak.owner_id = o.id
     LEFT JOIN telegram_bots tb ON tb.owner_id = o.id
     WHERE o.is_deleted = FALSE
     ORDER BY o.created_at DESC`
  );

  let owners = res.rows.map((r) => {
    const evalRes = evaluateAccessStatus(r.status, r.duration_type, r.expires_at);
    let plainKey = r.key_masked;
    try {
      plainKey = decryptSecret(r.key_encrypted);
    } catch {
      plainKey = r.key_masked;
    }
    return {
      id: r.id,
      username: r.username,
      telegramId: r.telegram_id,
      storeName: r.store_name,
      notes: r.notes,
      createdAt: r.created_at,
      accessKey: plainKey,
      keyMasked: r.key_masked,
      durationType: r.duration_type,
      startsAt: r.starts_at,
      expiresAt: r.expires_at,
      status: evalRes.effectiveStatus,
      isActive: evalRes.isActive,
      lastUsedAt: r.last_used_at,
      botStatus: r.bot_status || "OFFLINE",
      botUsername: r.bot_username || "",
      productCount: Number(r.product_count || 0),
      orderCount: Number(r.order_count || 0),
    };
  });

  if (filter === "active") {
    owners = owners.filter((o) => o.status === "AKTIF" || o.status === "PERMANEN");
  } else if (filter === "expired") {
    owners = owners.filter((o) => o.status === "KEDALUWARSA" || o.status === "DINONAKTIFKAN");
  } else if (filter === "permanent") {
    owners = owners.filter((o) => o.status === "PERMANEN");
  }

  if (q) {
    owners = owners.filter(
      (o) =>
        o.username.toLowerCase().includes(q) ||
        o.telegramId.toLowerCase().includes(q) ||
        o.storeName.toLowerCase().includes(q) ||
        o.accessKey.toLowerCase().includes(q)
    );
  }

  return NextResponse.json({ owners });
}

export async function POST(req: NextRequest) {
  if (!verifyCsrfOrigin(req)) {
    return NextResponse.json({ error: "CSRF validation failed" }, { status: 403 });
  }
  const admin = await getSuperAdminSession(req);
  if (!admin) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Payload tidak valid." }, { status: 400 });
  }

  const parsed = createOwnerSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.errors[0]?.message || "Data owner tidak valid." },
      { status: 400 }
    );
  }

  const d = parsed.data;
  const username = d.username.toLowerCase();
  const db = await getDb();

  const dup = await db.query<{ id: number }>(
    "SELECT id FROM owners WHERE LOWER(username) = $1",
    [username]
  );
  if (dup.rows.length > 0) {
    return NextResponse.json({ error: "Username Owner sudah terdaftar." }, { status: 409 });
  }

  const startsAt = d.startsAt ? new Date(d.startsAt) : new Date();
  if (Number.isNaN(startsAt.getTime())) {
    return NextResponse.json({ error: "Tanggal mulai tidak valid." }, { status: 400 });
  }

  let expiresAt: Date | null = null;
  if (d.durationType !== "PERMANEN") {
    expiresAt = d.expiresAt
      ? new Date(d.expiresAt)
      : calculateExpiryDate(startsAt, d.durationType);
    if (expiresAt && Number.isNaN(expiresAt.getTime())) {
      return NextResponse.json({ error: "Tanggal berakhir tidak valid." }, { status: 400 });
    }
  }

  let finalStatus: AccessStatus =
    d.status === "DINONAKTIFKAN"
      ? "DINONAKTIFKAN"
      : d.durationType === "PERMANEN"
      ? "PERMANEN"
      : "AKTIF";

  if (finalStatus === "AKTIF" && expiresAt && expiresAt.getTime() <= Date.now()) {
    finalStatus = "KEDALUWARSA";
  }

  const rawAccessKey = generateAccessKey();
  const keyHash = hmacHash(rawAccessKey);
  const keyEncrypted = encryptSecret(rawAccessKey);
  const keyMasked = maskSecret(rawAccessKey, 7, 4);
  const storeName = d.storeName?.trim() || `${d.username} Store`;

  const created = await db.transaction(async (tx) => {
    const ownerIns = await tx.query<{ id: number }>(
      `INSERT INTO owners (username, telegram_id, store_name, notes, created_by)
       VALUES ($1, $2, $3, $4, $5) RETURNING id`,
      [username, d.telegramId, storeName, d.notes, admin.userId]
    );
    const ownerId = ownerIns.rows[0].id;

    await tx.query(
      `INSERT INTO access_keys (
        owner_id, key_hash, key_encrypted, key_masked, duration_type, starts_at, expires_at, status
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [
        ownerId,
        keyHash,
        keyEncrypted,
        keyMasked,
        d.durationType,
        startsAt.toISOString(),
        expiresAt ? expiresAt.toISOString() : null,
        finalStatus,
      ]
    );

    // Initialize default owner tables
    await tx.query(
      `INSERT INTO qris_settings (owner_id, owner_name) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
      [ownerId, storeName]
    );
    await tx.query(
      `INSERT INTO bot_appearances (owner_id) VALUES ($1) ON CONFLICT DO NOTHING`,
      [ownerId]
    );
    await tx.query(
      `INSERT INTO telegram_bots (owner_id, bot_name) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
      [ownerId, `${storeName} Bot`]
    );

    return { ownerId };
  });

  await recordAuditLog({
    actorType: "SUPERADMIN",
    actorId: admin.userId,
    ownerId: created.ownerId,
    action: "OWNER_CREATED",
    targetType: "owner",
    targetId: created.ownerId,
    metadata: {
      username,
      telegramId: d.telegramId,
      durationType: d.durationType,
      status: finalStatus,
    },
    ipAddress: getClientIp(req),
  });

  emitToSuperAdmin("owner:created", { ownerId: created.ownerId, username });

  return NextResponse.json(
    {
      ok: true,
      owner: {
        id: created.ownerId,
        username,
        telegramId: d.telegramId,
        storeName,
        accessKey: rawAccessKey,
        durationType: d.durationType,
        startsAt: startsAt.toISOString(),
        expiresAt: expiresAt ? expiresAt.toISOString() : null,
        status: finalStatus,
      },
    },
    { status: 201 }
  );
}
