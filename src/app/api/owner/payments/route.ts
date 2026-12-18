import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/db";
import { getOwnerSession } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const owner = await getOwnerSession(req);
  if (!owner) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const status = searchParams.get("status") || "ALL";
  const q = (searchParams.get("q") || "").trim().toLowerCase();
  const startDate = searchParams.get("startDate") || "";
  const endDate = searchParams.get("endDate") || "";

  const db = await getDb();
  const params: unknown[] = [owner.ownerId];
  let where = "p.owner_id = $1";

  if (status !== "ALL") {
    params.push(status);
    where += ` AND p.status = $${params.length}`;
  }
  if (startDate) {
    params.push(new Date(`${startDate}T00:00:00+07:00`).toISOString());
    where += ` AND p.created_at >= $${params.length}`;
  }
  if (endDate) {
    params.push(new Date(`${endDate}T23:59:59+07:00`).toISOString());
    where += ` AND p.created_at <= $${params.length}`;
  }
  if (q) {
    params.push(`%${q}%`);
    const idx = params.length;
    where += ` AND (LOWER(o.order_code) LIKE $${idx} OR LOWER(o.buyer_name) LIKE $${idx} OR LOWER(o.telegram_id) LIKE $${idx} OR LOWER(o.product_name) LIKE $${idx})`;
  }

  const res = await db.query<{
    id: number;
    order_id: number;
    order_code: string;
    buyer_name: string;
    telegram_id: string;
    product_name: string;
    product_duration: string;
    provider: string;
    external_ref: string;
    amount: number;
    qris_image_path: string;
    proof_image_path: string;
    status: string;
    delivery_status: string;
    verified_by: string;
    verified_at: string | null;
    notes: string;
    created_at: string;
  }>(
    `SELECT p.id, p.order_id, o.order_code, o.buyer_name, o.telegram_id,
            o.product_name, o.product_duration, p.provider, p.external_ref,
            p.amount, p.qris_image_path, p.proof_image_path, p.status,
            o.delivery_status, p.verified_by, p.verified_at, p.notes, p.created_at
     FROM payments p
     JOIN orders o ON o.id = p.order_id
     WHERE ${where}
     ORDER BY p.created_at DESC
     LIMIT 250`,
    params
  );

  return NextResponse.json({ payments: res.rows });
}
