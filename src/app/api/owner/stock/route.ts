import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { getClientIp, getOwnerSession, verifyCsrfOrigin } from "@/lib/auth";
import { decryptSecret, encryptSecret, maskSecret } from "@/lib/crypto";
import { parseAccountsTxt } from "@/lib/txt-parser";
import { recordAuditLog } from "@/lib/audit";
import { emitToOwner } from "@/lib/ws-hub";

export const dynamic = "force-dynamic";

const addStockSchema = z.object({
  productId: z.number().int().positive(),
  inputMethod: z.enum(["TXT", "MANUAL"]),
  txtContent: z.string().optional().default(""),
  txtFilename: z.string().max(255).optional().default(""),
  manualAccounts: z
    .array(
      z.object({
        username: z.string().trim().min(1),
        password: z.string().trim().min(1),
        notes: z.string().trim().optional().default(""),
      })
    )
    .optional()
    .default([]),
});

export async function GET(req: NextRequest) {
  const owner = await getOwnerSession(req);
  if (!owner) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const productId = searchParams.get("productId");
  const statusFilter = searchParams.get("status") || "all";
  const reveal = searchParams.get("reveal") === "1";

  const db = await getDb();
  const params: unknown[] = [owner.ownerId];
  let where = "pa.owner_id = $1";
  if (productId && Number.isFinite(Number(productId))) {
    params.push(Number(productId));
    where += ` AND pa.product_id = $${params.length}`;
  }
  if (statusFilter !== "all" && ["available", "reserved", "sold"].includes(statusFilter)) {
    params.push(statusFilter);
    where += ` AND pa.status = $${params.length}`;
  }

  const res = await db.query<{
    id: number;
    product_id: number;
    product_name: string;
    duration_label: string;
    username: string;
    password_encrypted: string;
    notes: string;
    status: string;
    order_id: number | null;
    sold_at: string | null;
    created_at: string;
  }>(
    `SELECT pa.id, pa.product_id, p.name AS product_name, p.duration_label,
            pa.username, pa.password_encrypted, pa.notes, pa.status,
            pa.order_id, pa.sold_at, pa.created_at
     FROM product_accounts pa
     JOIN products p ON p.id = pa.product_id
     WHERE ${where}
     ORDER BY CASE WHEN pa.status = 'available' THEN 0 ELSE 1 END, pa.id DESC
     LIMIT 300`,
    params
  );

  const batchesRes = await db.query<{
    id: number;
    product_id: number;
    product_name: string;
    input_method: string;
    source_filename: string;
    added_count: number;
    created_at: string;
  }>(
    `SELECT s.id, s.product_id, p.name AS product_name, s.input_method,
            s.source_filename, s.added_count, s.created_at
     FROM stock s
     JOIN products p ON p.id = s.product_id
     WHERE s.owner_id = $1
     ORDER BY s.created_at DESC
     LIMIT 50`,
    [owner.ownerId]
  );

  return NextResponse.json({
    items: res.rows.map((r) => {
      let pwd = "••••••";
      try {
        const plain = decryptSecret(r.password_encrypted);
        pwd = reveal ? plain : maskSecret(plain, 2, 2);
      } catch {
        pwd = "••••••";
      }
      return {
        id: r.id,
        productId: r.product_id,
        productName: r.product_name,
        durationLabel: r.duration_label,
        username: r.username,
        password: pwd,
        notes: r.notes,
        status: r.status,
        orderId: r.order_id,
        soldAt: r.sold_at,
        createdAt: r.created_at,
      };
    }),
    batches: batchesRes.rows,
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

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Payload tidak valid." }, { status: 400 });
  }

  const parsed = addStockSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Data stok tidak valid." }, { status: 400 });
  }
  const d = parsed.data;

  const db = await getDb();
  const prodCheck = await db.query<{ id: number; name: string }>(
    "SELECT id, name FROM products WHERE id = $1 AND owner_id = $2",
    [d.productId, owner.ownerId]
  );
  if (prodCheck.rows.length === 0) {
    return NextResponse.json({ error: "Produk tidak ditemukan." }, { status: 404 });
  }

  let accounts: Array<{ username: string; password: string; notes: string }> = [];
  if (d.inputMethod === "TXT") {
    accounts = parseAccountsTxt(d.txtContent).accounts;
  } else {
    accounts = d.manualAccounts;
  }

  if (accounts.length === 0) {
    return NextResponse.json(
      { error: "Minimal 1 akun valid harus dimasukkan." },
      { status: 400 }
    );
  }

  await db.transaction(async (tx) => {
    const batchRes = await tx.query<{ id: number }>(
      `INSERT INTO stock (owner_id, product_id, input_method, source_filename, added_count)
       VALUES ($1, $2, $3, $4, $5) RETURNING id`,
      [owner.ownerId, d.productId, d.inputMethod, d.txtFilename, accounts.length]
    );
    const batchId = batchRes.rows[0].id;

    for (const acc of accounts) {
      await tx.query(
        `INSERT INTO product_accounts (
          owner_id, product_id, stock_batch_id, username, password_encrypted, notes, status
        ) VALUES ($1, $2, $3, $4, $5, $6, 'available')`,
        [
          owner.ownerId,
          d.productId,
          batchId,
          acc.username,
          encryptSecret(acc.password),
          acc.notes || "",
        ]
      );
    }
  });

  await recordAuditLog({
    actorType: "OWNER",
    actorId: owner.ownerId,
    ownerId: owner.ownerId,
    action: "STOCK_ADDED",
    targetType: "product",
    targetId: d.productId,
    metadata: {
      productName: prodCheck.rows[0].name,
      method: d.inputMethod,
      addedCount: accounts.length,
    },
    ipAddress: getClientIp(req),
  });

  emitToOwner(owner.ownerId, "stock:updated", { productId: d.productId });
  emitToOwner(owner.ownerId, "stats:updated", {});

  return NextResponse.json({ ok: true, addedCount: accounts.length }, { status: 201 });
}
