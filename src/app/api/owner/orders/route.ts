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
  const q = (searchParams.get("q") || "").trim().toLowerCase();
  const paymentStatus = searchParams.get("paymentStatus") || "ALL";
  const startDate = searchParams.get("startDate") || "";
  const endDate = searchParams.get("endDate") || "";

  const db = await getDb();
  const params: unknown[] = [owner.ownerId];
  let where = "o.owner_id = $1";

  if (paymentStatus !== "ALL") {
    params.push(paymentStatus);
    where += ` AND o.payment_status = $${params.length}`;
  }
  if (startDate) {
    params.push(new Date(`${startDate}T00:00:00+07:00`).toISOString());
    where += ` AND o.created_at >= $${params.length}`;
  }
  if (endDate) {
    params.push(new Date(`${endDate}T23:59:59+07:00`).toISOString());
    where += ` AND o.created_at <= $${params.length}`;
  }
  if (q) {
    params.push(`%${q}%`);
    const idx = params.length;
    where += ` AND (LOWER(o.order_code) LIKE $${idx} OR LOWER(o.buyer_name) LIKE $${idx} OR LOWER(o.telegram_id) LIKE $${idx} OR LOWER(o.product_name) LIKE $${idx})`;
  }

  const res = await db.query<{
    id: number;
    order_code: string;
    buyer_name: string;
    buyer_username: string;
    telegram_id: string;
    product_name: string;
    product_duration: string;
    total_amount: number;
    payment_method: string;
    payment_status: string;
    delivery_status: string;
    expires_at: string;
    paid_at: string | null;
    delivered_at: string | null;
    created_at: string;
  }>(
    `SELECT o.id, o.order_code, o.buyer_name, o.buyer_username, o.telegram_id,
            o.product_name, o.product_duration, o.total_amount, o.payment_method,
            o.payment_status, o.delivery_status, o.expires_at, o.paid_at, o.delivered_at, o.created_at
     FROM orders o
     WHERE ${where}
     ORDER BY o.created_at DESC
     LIMIT 250`,
    params
  );

  return NextResponse.json({ orders: res.rows });
}
