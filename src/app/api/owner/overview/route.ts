import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/db";
import { getOwnerSession } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const owner = await getOwnerSession(req);
  if (!owner) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const db = await getDb();
  const oid = owner.ownerId;

  const [
    countsRes,
    orderStatsRes,
    custRes,
    botRes,
    dailyRes,
    monthlyRes,
    recentOrdersRes,
    recentAuditRes,
  ] = await Promise.all([
    db.query<{
      total_products: string | number;
      total_categories: string | number;
      total_stock: string | number;
    }>(
      `SELECT
        (SELECT COUNT(*) FROM products WHERE owner_id = $1) AS total_products,
        (SELECT COUNT(*) FROM categories WHERE owner_id = $1) AS total_categories,
        (SELECT COUNT(*) FROM product_accounts WHERE owner_id = $1 AND status = 'available') AS total_stock`,
      [oid]
    ),
    db.query<{
      total_orders: string | number;
      success_tx: string | number;
      total_revenue: string | number;
    }>(
      `SELECT
        COUNT(*) AS total_orders,
        COUNT(*) FILTER (WHERE payment_status = 'PAID') AS success_tx,
        COALESCE(SUM(total_amount) FILTER (WHERE payment_status = 'PAID'), 0) AS total_revenue
       FROM orders WHERE owner_id = $1`,
      [oid]
    ),
    db.query<{ total_customers: string | number }>(
      "SELECT COUNT(*) AS total_customers FROM telegram_customers WHERE owner_id = $1",
      [oid]
    ),
    db.query<{
      bot_name: string;
      bot_username: string;
      status: string;
      run_mode: string;
      last_heartbeat_at: string | null;
      last_error: string;
      started_at: string | null;
    }>(
      `SELECT bot_name, bot_username, status, run_mode, last_heartbeat_at, last_error, started_at
       FROM telegram_bots WHERE owner_id = $1`,
      [oid]
    ),
    db.query<{ day: string; orders_count: string | number; revenue: string | number }>(
      `SELECT TO_CHAR(DATE_TRUNC('day', created_at AT TIME ZONE 'Asia/Jakarta'), 'YYYY-MM-DD') AS day,
              COUNT(*) FILTER (WHERE payment_status = 'PAID') AS orders_count,
              COALESCE(SUM(total_amount) FILTER (WHERE payment_status = 'PAID'), 0) AS revenue
       FROM orders
       WHERE owner_id = $1 AND created_at >= NOW() - INTERVAL '14 days'
       GROUP BY 1
       ORDER BY 1 ASC`,
      [oid]
    ),
    db.query<{ month: string; orders_count: string | number; revenue: string | number }>(
      `SELECT TO_CHAR(DATE_TRUNC('month', created_at AT TIME ZONE 'Asia/Jakarta'), 'YYYY-MM') AS month,
              COUNT(*) FILTER (WHERE payment_status = 'PAID') AS orders_count,
              COALESCE(SUM(total_amount) FILTER (WHERE payment_status = 'PAID'), 0) AS revenue
       FROM orders
       WHERE owner_id = $1 AND created_at >= NOW() - INTERVAL '12 months'
       GROUP BY 1
       ORDER BY 1 ASC`,
      [oid]
    ),
    db.query<{
      id: number;
      order_code: string;
      buyer_name: string;
      product_name: string;
      total_amount: number;
      payment_status: string;
      delivery_status: string;
      created_at: string;
    }>(
      `SELECT id, order_code, buyer_name, product_name, total_amount, payment_status, delivery_status, created_at
       FROM orders WHERE owner_id = $1
       ORDER BY created_at DESC LIMIT 8`,
      [oid]
    ),
    db.query<{
      id: number;
      actor_type: string;
      action: string;
      target_type: string;
      target_id: string;
      created_at: string;
    }>(
      `SELECT id, actor_type, action, target_type, target_id, created_at
       FROM audit_logs WHERE owner_id = $1
       ORDER BY created_at DESC LIMIT 10`,
      [oid]
    ),
  ]);

  // Fill complete 14-day series in Asia/Jakarta
  const dailyMap = new Map(
    dailyRes.rows.map((r) => [
      r.day,
      { orders: Number(r.orders_count || 0), revenue: Number(r.revenue || 0) },
    ])
  );
  const dailySales: Array<{ date: string; label: string; orders: number; revenue: number }> = [];
  for (let i = 13; i >= 0; i--) {
    const d = new Date(Date.now() - i * 86400_000);
    const key = d.toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });
    const label = d.toLocaleDateString("id-ID", {
      timeZone: "Asia/Jakarta",
      day: "2-digit",
      month: "short",
    });
    const entry = dailyMap.get(key) || { orders: 0, revenue: 0 };
    dailySales.push({ date: key, label, orders: entry.orders, revenue: entry.revenue });
  }

  // Fill complete 12-month series
  const monthlyMap = new Map(
    monthlyRes.rows.map((r) => [
      r.month,
      { orders: Number(r.orders_count || 0), revenue: Number(r.revenue || 0) },
    ])
  );
  const monthlySales: Array<{ month: string; label: string; orders: number; revenue: number }> = [];
  const nowJakarta = new Date();
  for (let i = 11; i >= 0; i--) {
    const d = new Date(nowJakarta.getFullYear(), nowJakarta.getMonth() - i, 1);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const key = `${y}-${m}`;
    const label = d.toLocaleDateString("id-ID", { month: "short", year: "2-digit" });
    const entry = monthlyMap.get(key) || { orders: 0, revenue: 0 };
    monthlySales.push({ month: key, label, orders: entry.orders, revenue: entry.revenue });
  }

  const c = countsRes.rows[0];
  const o = orderStatsRes.rows[0];
  const bot = botRes.rows[0] || {
    bot_name: "",
    bot_username: "",
    status: "OFFLINE",
    run_mode: "POLLING",
    last_heartbeat_at: null,
    last_error: "",
    started_at: null,
  };

  return NextResponse.json({
    stats: {
      totalProducts: Number(c?.total_products || 0),
      totalCategories: Number(c?.total_categories || 0),
      totalAvailableStock: Number(c?.total_stock || 0),
      totalOrders: Number(o?.total_orders || 0),
      totalSuccessfulTransactions: Number(o?.success_tx || 0),
      totalRevenue: Number(o?.total_revenue || 0),
      totalCustomers: Number(custRes.rows[0]?.total_customers || 0),
    },
    bot: {
      botName: bot.bot_name,
      botUsername: bot.bot_username,
      status: bot.status,
      runMode: bot.run_mode,
      lastHeartbeatAt: bot.last_heartbeat_at,
      lastError: bot.last_error,
      startedAt: bot.started_at,
    },
    dailySales,
    monthlySales,
    recentOrders: recentOrdersRes.rows,
    recentActivities: recentAuditRes.rows,
  });
}
