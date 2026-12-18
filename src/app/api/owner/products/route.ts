import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { getClientIp, getOwnerSession, verifyCsrfOrigin } from "@/lib/auth";
import { encryptSecret } from "@/lib/crypto";
import { parseAccountsTxt } from "@/lib/txt-parser";
import { recordAuditLog } from "@/lib/audit";
import { emitToOwner } from "@/lib/ws-hub";

export const dynamic = "force-dynamic";

const accountRowSchema = z.object({
  username: z.string().trim().min(1),
  password: z.string().trim().min(1),
  notes: z.string().trim().optional().default(""),
});

const createProductSchema = z.object({
  name: z.string().trim().min(1, "Nama barang wajib diisi.").max(120),
  durationLabel: z.string().trim().min(1, "Durasi wajib diisi.").max(60),
  categoryId: z.number().int().positive("Kategori wajib dipilih."),
  sortNumber: z.number().int().min(1).max(9999),
  price: z.number().int().min(0, "Harga tidak valid."),
  snkRules: z.string().max(4000).optional().default(""),
  inputMethod: z.enum(["TXT", "MANUAL"]),
  txtContent: z.string().optional().default(""),
  txtFilename: z.string().max(255).optional().default(""),
  manualAccounts: z.array(accountRowSchema).optional().default([]),
});

export async function GET(req: NextRequest) {
  const owner = await getOwnerSession(req);
  if (!owner) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const db = await getDb();
  const { searchParams } = new URL(req.url);
  const categoryId = searchParams.get("categoryId");
  const q = (searchParams.get("q") || "").trim().toLowerCase();

  const res = await db.query<{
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
    available_stock: string | number;
    sold_count: string | number;
  }>(
    `SELECT p.id, p.category_id, c.name AS category_name, p.name, p.duration_label,
            p.sort_number, p.price, p.snk_rules, p.is_active, p.created_at,
            COUNT(pa.id) FILTER (WHERE pa.status = 'available') AS available_stock,
            COUNT(pa.id) FILTER (WHERE pa.status = 'sold') AS sold_count
     FROM products p
     JOIN categories c ON c.id = p.category_id
     LEFT JOIN product_accounts pa ON pa.product_id = p.id
     WHERE p.owner_id = $1
     GROUP BY p.id, c.name, c.sort_order
     ORDER BY c.sort_order ASC, p.sort_number ASC, p.id ASC`,
    [owner.ownerId]
  );

  let items = res.rows.map((r) => {
    const stock = Number(r.available_stock || 0);
    return {
      id: r.id,
      categoryId: r.category_id,
      categoryName: r.category_name,
      name: r.name,
      durationLabel: r.duration_label,
      sortNumber: r.sort_number,
      price: r.price,
      snkRules: r.snk_rules,
      isActive: r.is_active,
      stock,
      soldCount: Number(r.sold_count || 0),
      statusLabel: !r.is_active ? "NONAKTIF" : stock === 0 ? "HABIS" : "TERSEDIA",
      createdAt: r.created_at,
    };
  });

  if (categoryId && Number.isFinite(Number(categoryId))) {
    items = items.filter((p) => p.categoryId === Number(categoryId));
  }
  if (q) {
    items = items.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.categoryName.toLowerCase().includes(q) ||
        p.durationLabel.toLowerCase().includes(q)
    );
  }

  return NextResponse.json({ products: items });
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

  const parsed = createProductSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.errors[0]?.message || "Data produk tidak valid." },
      { status: 400 }
    );
  }

  const data = parsed.data;
  const db = await getDb();

  // Verify category belongs to this owner
  const catCheck = await db.query<{ id: number }>(
    "SELECT id FROM categories WHERE id = $1 AND owner_id = $2",
    [data.categoryId, owner.ownerId]
  );
  if (catCheck.rows.length === 0) {
    return NextResponse.json({ error: "Kategori tidak ditemukan." }, { status: 404 });
  }

  let accountsToInsert: Array<{ username: string; password: string; notes: string }> = [];
  if (data.inputMethod === "TXT") {
    if (data.txtContent.trim()) {
      const parsedTxt = parseAccountsTxt(data.txtContent);
      accountsToInsert = parsedTxt.accounts;
    }
  } else {
    accountsToInsert = data.manualAccounts;
  }

  const created = await db.transaction(async (tx) => {
    const prodIns = await tx.query<{ id: number }>(
      `INSERT INTO products (
        owner_id, category_id, name, duration_label, sort_number, price, snk_rules, is_active
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, TRUE) RETURNING id`,
      [
        owner.ownerId,
        data.categoryId,
        data.name,
        data.durationLabel,
        data.sortNumber,
        data.price,
        data.snkRules,
      ]
    );
    const productId = prodIns.rows[0].id;

    if (accountsToInsert.length > 0) {
      const batchIns = await tx.query<{ id: number }>(
        `INSERT INTO stock (owner_id, product_id, input_method, source_filename, added_count)
         VALUES ($1, $2, $3, $4, $5) RETURNING id`,
        [
          owner.ownerId,
          productId,
          data.inputMethod,
          data.txtFilename || "",
          accountsToInsert.length,
        ]
      );
      const batchId = batchIns.rows[0].id;

      for (const acc of accountsToInsert) {
        await tx.query(
          `INSERT INTO product_accounts (
            owner_id, product_id, stock_batch_id, username, password_encrypted, notes, status
          ) VALUES ($1, $2, $3, $4, $5, $6, 'available')`,
          [
            owner.ownerId,
            productId,
            batchId,
            acc.username,
            encryptSecret(acc.password),
            acc.notes || "",
          ]
        );
      }
    }

    return { productId, addedStock: accountsToInsert.length };
  });

  await recordAuditLog({
    actorType: "OWNER",
    actorId: owner.ownerId,
    ownerId: owner.ownerId,
    action: "PRODUCT_CREATED",
    targetType: "product",
    targetId: created.productId,
    metadata: {
      name: data.name,
      duration: data.durationLabel,
      price: data.price,
      addedStock: created.addedStock,
    },
    ipAddress: getClientIp(req),
  });

  emitToOwner(owner.ownerId, "product:updated", { productId: created.productId });
  emitToOwner(owner.ownerId, "stock:updated", { productId: created.productId });
  emitToOwner(owner.ownerId, "stats:updated", {});

  return NextResponse.json(
    {
      ok: true,
      productId: created.productId,
      addedStock: created.addedStock,
    },
    { status: 201 }
  );
}
