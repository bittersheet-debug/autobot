import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { getClientIp, getOwnerSession, verifyCsrfOrigin } from "@/lib/auth";
import { decryptSecret, maskSecret } from "@/lib/crypto";
import { recordAuditLog } from "@/lib/audit";
import { emitToOwner } from "@/lib/ws-hub";

export const dynamic = "force-dynamic";

const updateSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  durationLabel: z.string().trim().min(1).max(60).optional(),
  categoryId: z.number().int().positive().optional(),
  sortNumber: z.number().int().min(1).max(9999).optional(),
  price: z.number().int().min(0).optional(),
  snkRules: z.string().max(4000).optional(),
  isActive: z.boolean().optional(),
});

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const owner = await getOwnerSession(req);
  if (!owner) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { id } = await context.params;
  const productId = Number.parseInt(id, 10);
  if (!Number.isFinite(productId)) {
    return NextResponse.json({ error: "ID tidak valid." }, { status: 400 });
  }

  const reveal = new URL(req.url).searchParams.get("reveal") === "1";
  const db = await getDb();

  const prodRes = await db.query<{
    id: number;
    category_id: number;
    category_name: string;
    name: string;
    duration_label: string;
    sort_number: number;
    price: number;
    snk_rules: string;
    is_active: boolean;
    created_at: string;
  }>(
    `SELECT p.*, c.name AS category_name
     FROM products p
     JOIN categories c ON c.id = p.category_id
     WHERE p.id = $1 AND p.owner_id = $2`,
    [productId, owner.ownerId]
  );

  if (prodRes.rows.length === 0) {
    return NextResponse.json({ error: "Produk tidak ditemukan." }, { status: 404 });
  }

  const accountsRes = await db.query<{
    id: number;
    username: string;
    password_encrypted: string;
    notes: string;
    status: string;
    order_id: number | null;
    sold_at: string | null;
    created_at: string;
  }>(
    `SELECT id, username, password_encrypted, notes, status, order_id, sold_at, created_at
     FROM product_accounts
     WHERE product_id = $1 AND owner_id = $2
     ORDER BY CASE WHEN status = 'available' THEN 0 ELSE 1 END, id ASC`,
    [productId, owner.ownerId]
  );

  const accounts = accountsRes.rows.map((a) => {
    let passwordDisplay = "••••••••";
    try {
      const plain = decryptSecret(a.password_encrypted);
      passwordDisplay = reveal ? plain : maskSecret(plain, 2, 2);
    } catch {
      passwordDisplay = "••••••••";
    }
    return {
      id: a.id,
      username: a.username,
      password: passwordDisplay,
      notes: a.notes,
      status: a.status,
      orderId: a.order_id,
      soldAt: a.sold_at,
      createdAt: a.created_at,
    };
  });

  const p = prodRes.rows[0];
  return NextResponse.json({
    product: {
      id: p.id,
      categoryId: p.category_id,
      categoryName: p.category_name,
      name: p.name,
      durationLabel: p.duration_label,
      sortNumber: p.sort_number,
      price: p.price,
      snkRules: p.snk_rules,
      isActive: p.is_active,
      createdAt: p.created_at,
    },
    accounts,
  });
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  if (!verifyCsrfOrigin(req)) {
    return NextResponse.json({ error: "CSRF validation failed" }, { status: 403 });
  }
  const owner = await getOwnerSession(req);
  if (!owner) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { id } = await context.params;
  const productId = Number.parseInt(id, 10);
  if (!Number.isFinite(productId)) {
    return NextResponse.json({ error: "ID tidak valid." }, { status: 400 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Payload tidak valid." }, { status: 400 });
  }

  const parsed = updateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Data update tidak valid." }, { status: 400 });
  }
  const d = parsed.data;
  const db = await getDb();

  if (d.categoryId !== undefined) {
    const catCheck = await db.query<{ id: number }>(
      "SELECT id FROM categories WHERE id = $1 AND owner_id = $2",
      [d.categoryId, owner.ownerId]
    );
    if (catCheck.rows.length === 0) {
      return NextResponse.json({ error: "Kategori tidak ditemukan." }, { status: 404 });
    }
  }

  const res = await db.query<{ id: number }>(
    `UPDATE products
     SET name = COALESCE($1, name),
         duration_label = COALESCE($2, duration_label),
         category_id = COALESCE($3, category_id),
         sort_number = COALESCE($4, sort_number),
         price = COALESCE($5, price),
         snk_rules = COALESCE($6, snk_rules),
         is_active = COALESCE($7, is_active),
         updated_at = NOW()
     WHERE id = $8 AND owner_id = $9
     RETURNING id`,
    [
      d.name ?? null,
      d.durationLabel ?? null,
      d.categoryId ?? null,
      d.sortNumber ?? null,
      d.price ?? null,
      d.snkRules ?? null,
      d.isActive ?? null,
      productId,
      owner.ownerId,
    ]
  );

  if (res.rows.length === 0) {
    return NextResponse.json({ error: "Produk tidak ditemukan." }, { status: 404 });
  }

  await recordAuditLog({
    actorType: "OWNER",
    actorId: owner.ownerId,
    ownerId: owner.ownerId,
    action: "PRODUCT_UPDATED",
    targetType: "product",
    targetId: productId,
    metadata: d as Record<string, unknown>,
    ipAddress: getClientIp(req),
  });
  emitToOwner(owner.ownerId, "product:updated", { productId });

  return NextResponse.json({ ok: true });
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  if (!verifyCsrfOrigin(req)) {
    return NextResponse.json({ error: "CSRF validation failed" }, { status: 403 });
  }
  const owner = await getOwnerSession(req);
  if (!owner) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { id } = await context.params;
  const productId = Number.parseInt(id, 10);
  if (!Number.isFinite(productId)) {
    return NextResponse.json({ error: "ID tidak valid." }, { status: 400 });
  }

  const db = await getDb();
  const del = await db.query<{ id: number; name: string }>(
    "DELETE FROM products WHERE id = $1 AND owner_id = $2 RETURNING id, name",
    [productId, owner.ownerId]
  );
  if (del.rows.length === 0) {
    return NextResponse.json({ error: "Produk tidak ditemukan." }, { status: 404 });
  }

  await recordAuditLog({
    actorType: "OWNER",
    actorId: owner.ownerId,
    ownerId: owner.ownerId,
    action: "PRODUCT_DELETED",
    targetType: "product",
    targetId: productId,
    metadata: { name: del.rows[0].name },
    ipAddress: getClientIp(req),
  });
  emitToOwner(owner.ownerId, "product:updated", { productId });
  emitToOwner(owner.ownerId, "stats:updated", {});

  return NextResponse.json({ ok: true });
}
