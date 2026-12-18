import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { getClientIp, getOwnerSession, verifyCsrfOrigin } from "@/lib/auth";
import { recordAuditLog } from "@/lib/audit";
import { emitToOwner } from "@/lib/ws-hub";

export const dynamic = "force-dynamic";

const createCategorySchema = z.object({
  name: z.string().trim().min(1, "Nama kategori wajib diisi.").max(60),
  sortOrder: z.number().int().min(0).max(9999).optional(),
});

export async function GET(req: NextRequest) {
  const owner = await getOwnerSession(req);
  if (!owner) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const db = await getDb();
  const catRes = await db.query<{
    id: number;
    name: string;
    sort_order: number;
    created_at: string;
    product_count: string | number;
    available_stock: string | number;
  }>(
    `SELECT c.id, c.name, c.sort_order, c.created_at,
            COUNT(DISTINCT p.id) AS product_count,
            COUNT(pa.id) FILTER (WHERE pa.status = 'available') AS available_stock
     FROM categories c
     LEFT JOIN products p ON p.category_id = c.id
     LEFT JOIN product_accounts pa ON pa.product_id = p.id
     WHERE c.owner_id = $1
     GROUP BY c.id
     ORDER BY c.sort_order ASC, c.id ASC`,
    [owner.ownerId]
  );

  const prodRes = await db.query<{
    id: number;
    category_id: number;
    name: string;
    duration_label: string;
    sort_number: number;
    price: number;
    is_active: boolean;
    available_stock: string | number;
  }>(
    `SELECT p.id, p.category_id, p.name, p.duration_label, p.sort_number, p.price, p.is_active,
            COUNT(pa.id) FILTER (WHERE pa.status = 'available') AS available_stock
     FROM products p
     LEFT JOIN product_accounts pa ON pa.product_id = p.id
     WHERE p.owner_id = $1
     GROUP BY p.id
     ORDER BY p.sort_number ASC, p.id ASC`,
    [owner.ownerId]
  );

  const productsByCat = new Map<number, unknown[]>();
  for (const p of prodRes.rows) {
    const arr = productsByCat.get(p.category_id) || [];
    arr.push({
      id: p.id,
      name: p.name,
      durationLabel: p.duration_label,
      sortNumber: p.sort_number,
      price: p.price,
      isActive: p.is_active,
      stock: Number(p.available_stock || 0),
    });
    productsByCat.set(p.category_id, arr);
  }

  return NextResponse.json({
    categories: catRes.rows.map((c) => ({
      id: c.id,
      name: c.name,
      sortOrder: c.sort_order,
      createdAt: c.created_at,
      productCount: Number(c.product_count || 0),
      availableStock: Number(c.available_stock || 0),
      products: productsByCat.get(c.id) || [],
    })),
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

  const parsed = createCategorySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.errors[0]?.message || "Input tidak valid." },
      { status: 400 }
    );
  }

  const db = await getDb();
  const dup = await db.query<{ id: number }>(
    "SELECT id FROM categories WHERE owner_id = $1 AND LOWER(name) = LOWER($2)",
    [owner.ownerId, parsed.data.name]
  );
  if (dup.rows.length > 0) {
    return NextResponse.json({ error: "Nama kategori sudah ada." }, { status: 409 });
  }

  const maxSortRes = await db.query<{ max_sort: number | null }>(
    "SELECT MAX(sort_order) AS max_sort FROM categories WHERE owner_id = $1",
    [owner.ownerId]
  );
  const sortOrder = parsed.data.sortOrder ?? Number(maxSortRes.rows[0]?.max_sort || 0) + 1;

  const ins = await db.query<{ id: number; name: string; sort_order: number }>(
    `INSERT INTO categories (owner_id, name, sort_order)
     VALUES ($1, $2, $3) RETURNING id, name, sort_order`,
    [owner.ownerId, parsed.data.name, sortOrder]
  );

  await recordAuditLog({
    actorType: "OWNER",
    actorId: owner.ownerId,
    ownerId: owner.ownerId,
    action: "CATEGORY_CREATED",
    targetType: "category",
    targetId: ins.rows[0].id,
    metadata: { name: ins.rows[0].name },
    ipAddress: getClientIp(req),
  });
  emitToOwner(owner.ownerId, "category:updated", { id: ins.rows[0].id });

  return NextResponse.json({ category: ins.rows[0] }, { status: 201 });
}
