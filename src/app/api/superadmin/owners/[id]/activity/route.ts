import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/db";
import { getSuperAdminSession } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const admin = await getSuperAdminSession(req);
  if (!admin) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { id } = await context.params;
  const ownerId = Number.parseInt(id, 10);
  if (!Number.isFinite(ownerId)) {
    return NextResponse.json({ error: "ID tidak valid." }, { status: 400 });
  }

  const db = await getDb();
  const [ownerRes, statsRes, logsRes] = await Promise.all([
    db.query<{
      id: number;
      username: string;
      telegram_id: string;
      store_name: string;
      bot_status: string | null;
      bot_username: string | null;
    }>(
      `SELECT o.id, o.username, o.telegram_id, o.store_name, tb.status AS bot_status, tb.bot_username
       FROM owners o
       LEFT JOIN telegram_bots tb ON tb.owner_id = o.id
       WHERE o.id = $1`,
      [ownerId]
    ),
    db.query<{
      products: string | number;
      orders: string | number;
      revenue: string | number;
      customers: string | number;
    }>(
      `SELECT
        (SELECT COUNT(*) FROM products WHERE owner_id = $1) AS products,
        (SELECT COUNT(*) FROM orders WHERE owner_id = $1) AS orders,
        (SELECT COALESCE(SUM(total_amount), 0) FROM orders WHERE owner_id = $1 AND payment_status = 'PAID') AS revenue,
        (SELECT COUNT(*) FROM telegram_customers WHERE owner_id = $1) AS customers`,
      [ownerId]
    ),
    db.query<{
      id: number;
      actor_type: string;
      action: string;
      target_type: string;
      target_id: string;
      ip_address: string;
      created_at: string;
    }>(
      `SELECT id, actor_type, action, target_type, target_id, ip_address, created_at
       FROM audit_logs WHERE owner_id = $1
       ORDER BY created_at DESC LIMIT 40`,
      [ownerId]
    ),
  ]);

  if (ownerRes.rows.length === 0) {
    return NextResponse.json({ error: "Owner tidak ditemukan." }, { status: 404 });
  }

  const st = statsRes.rows[0];
  return NextResponse.json({
    owner: ownerRes.rows[0],
    stats: {
      products: Number(st?.products || 0),
      orders: Number(st?.orders || 0),
      revenue: Number(st?.revenue || 0),
      customers: Number(st?.customers || 0),
    },
    logs: logsRes.rows,
  });
}
