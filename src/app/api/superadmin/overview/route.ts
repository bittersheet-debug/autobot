import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/db";
import { getSuperAdminSession } from "@/lib/auth";
import {
  evaluateAccessStatus,
  type AccessDurationType,
  type AccessStatus,
} from "@/lib/access-duration";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const admin = await getSuperAdminSession(req);
  if (!admin) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const db = await getDb();

  const [ownersRes, botsRes, ordersRes, logsRes] = await Promise.all([
    db.query<{
      id: number;
      username: string;
      duration_type: AccessDurationType;
      status: AccessStatus;
      expires_at: string | null;
      created_at: string;
    }>(
      `SELECT o.id, o.username, ak.duration_type, ak.status, ak.expires_at, o.created_at
       FROM owners o
       JOIN access_keys ak ON ak.owner_id = o.id
       WHERE o.is_deleted = FALSE`
    ),
    db.query<{ status: string; cnt: string | number }>(
      `SELECT tb.status, COUNT(*) AS cnt
       FROM telegram_bots tb
       JOIN owners o ON o.id = tb.owner_id
       WHERE o.is_deleted = FALSE
       GROUP BY tb.status`
    ),
    db.query<{
      total_orders: string | number;
      paid_orders: string | number;
      total_gmv: string | number;
    }>(
      `SELECT COUNT(*) AS total_orders,
              COUNT(*) FILTER (WHERE payment_status = 'PAID') AS paid_orders,
              COALESCE(SUM(total_amount) FILTER (WHERE payment_status = 'PAID'), 0) AS total_gmv
       FROM orders`
    ),
    db.query<{
      id: number;
      actor_type: string;
      owner_id: number | null;
      action: string;
      target_type: string;
      target_id: string;
      created_at: string;
    }>(
      `SELECT id, actor_type, owner_id, action, target_type, target_id, created_at
       FROM audit_logs
       ORDER BY created_at DESC LIMIT 12`
    ),
  ]);

  let totalOwners = 0;
  let activeCount = 0;
  let permanentCount = 0;
  let expiredCount = 0;
  let disabledCount = 0;

  for (const o of ownersRes.rows) {
    totalOwners++;
    const ev = evaluateAccessStatus(o.status, o.duration_type, o.expires_at);
    if (ev.effectiveStatus === "PERMANEN") permanentCount++;
    else if (ev.effectiveStatus === "AKTIF") activeCount++;
    else if (ev.effectiveStatus === "KEDALUWARSA") expiredCount++;
    else if (ev.effectiveStatus === "DINONAKTIFKAN") disabledCount++;
  }

  const botsOnline = Number(
    botsRes.rows.find((b) => b.status === "ONLINE")?.cnt || 0
  );
  const ord = ordersRes.rows[0];

  return NextResponse.json({
    stats: {
      totalOwners,
      activeCount: activeCount + permanentCount,
      monthlyOrYearlyActive: activeCount,
      permanentCount,
      expiredCount,
      disabledCount,
      botsOnline,
      totalOrders: Number(ord?.total_orders || 0),
      paidOrders: Number(ord?.paid_orders || 0),
      totalGmv: Number(ord?.total_gmv || 0),
    },
    recentLogs: logsRes.rows,
  });
}
