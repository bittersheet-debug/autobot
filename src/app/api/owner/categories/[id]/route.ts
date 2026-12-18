import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { getClientIp, getOwnerSession, verifyCsrfOrigin } from "@/lib/auth";
import { recordAuditLog } from "@/lib/audit";
import { emitToOwner } from "@/lib/ws-hub";

export const dynamic = "force-dynamic";

const updateSchema = z.object({
  name: z.string().trim().min(1).max(60),
  sortOrder: z.number().int().min(0).max(9999).optional(),
});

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
  const catId = Number.parseInt(id, 10);
  if (!Number.isFinite(catId)) {
    return NextResponse.json({ error: "ID kategori tidak valid." }, { status: 400 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Payload tidak valid." }, { status: 400 });
  }

  const parsed = updateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Nama kategori tidak valid." }, { status: 400 });
  }

  const db = await getDb();
  const dup = await db.query<{ id: number }>(
    "SELECT id FROM categories WHERE owner_id = $1 AND LOWER(name) = LOWER($2) AND id <> $3",
    [owner.ownerId, parsed.data.name, catId]
  );
  if (dup.rows.length > 0) {
    return NextResponse.json({ error: "Nama kategori sudah digunakan." }, { status: 409 });
  }

  const res = await db.query<{ id: number; name: string; sort_order: number }>(
    `UPDATE categories
     SET name = $1,
         sort_order = COALESCE($2, sort_order),
         updated_at = NOW()
     WHERE id = $3 AND owner_id = $4
     RETURNING id, name, sort_order`,
    [parsed.data.name, parsed.data.sortOrder ?? null, catId, owner.ownerId]
  );

  if (res.rows.length === 0) {
    return NextResponse.json({ error: "Kategori tidak ditemukan." }, { status: 404 });
  }

  await recordAuditLog({
    actorType: "OWNER",
    actorId: owner.ownerId,
    ownerId: owner.ownerId,
    action: "CATEGORY_UPDATED",
    targetType: "category",
    targetId: catId,
    metadata: { name: parsed.data.name },
    ipAddress: getClientIp(req),
  });
  emitToOwner(owner.ownerId, "category:updated", { id: catId });

  return NextResponse.json({ category: res.rows[0] });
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
  const catId = Number.parseInt(id, 10);
  if (!Number.isFinite(catId)) {
    return NextResponse.json({ error: "ID kategori tidak valid." }, { status: 400 });
  }

  const db = await getDb();
  const prodCheck = await db.query<{ cnt: string | number }>(
    "SELECT COUNT(*) AS cnt FROM products WHERE category_id = $1 AND owner_id = $2",
    [catId, owner.ownerId]
  );
  if (Number(prodCheck.rows[0]?.cnt || 0) > 0) {
    return NextResponse.json(
      { error: "Kategori masih memiliki produk. Pindahkan atau hapus produk terlebih dahulu." },
      { status: 409 }
    );
  }

  const del = await db.query<{ id: number }>(
    "DELETE FROM categories WHERE id = $1 AND owner_id = $2 RETURNING id",
    [catId, owner.ownerId]
  );
  if (del.rows.length === 0) {
    return NextResponse.json({ error: "Kategori tidak ditemukan." }, { status: 404 });
  }

  await recordAuditLog({
    actorType: "OWNER",
    actorId: owner.ownerId,
    ownerId: owner.ownerId,
    action: "CATEGORY_DELETED",
    targetType: "category",
    targetId: catId,
    ipAddress: getClientIp(req),
  });
  emitToOwner(owner.ownerId, "category:updated", { id: catId });

  return NextResponse.json({ ok: true });
}
