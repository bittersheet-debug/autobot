import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/db";
import { getOwnerSession } from "@/lib/auth";

export const dynamic = "force-dynamic";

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

  const db = await getDb();
  const ordersRes = await db.query<{
    id: number;
    order_code: string;
    buyer_name: string;
    buyer_username: string;
    telegram_id: string;
    total_amount: number;
    payment_method: string;
    payment_status: string;
    delivery_status: string;
    created_at: string;
    paid_at: string | null;
  }>(
    `SELECT id, order_code, buyer_name, buyer_username, telegram_id,
            total_amount, payment_method, payment_status, delivery_status,
            created_at, paid_at
     FROM orders
     WHERE product_id = $1 AND owner_id = $2
     ORDER BY created_at DESC
     LIMIT 100`,
    [productId, owner.ownerId]
  );

  return NextResponse.json({ sales: ordersRes.rows });
}
