import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/db";
import { getSuperAdminSession } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const admin = await getSuperAdminSession(req);
  if (!admin) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const actorType = searchParams.get("actorType") || "ALL";
  const q = (searchParams.get("q") || "").trim().toLowerCase();

  const db = await getDb();
  const params: unknown[] = [];
  let where = "1=1";
  if (actorType !== "ALL") {
    params.push(actorType);
    where += ` AND al.actor_type = $${params.length}`;
  }
  if (q) {
    params.push(`%${q}%`);
    const idx = params.length;
    where += ` AND (LOWER(al.action) LIKE $${idx} OR LOWER(COALESCE(o.username, '')) LIKE $${idx} OR LOWER(al.target_id) LIKE $${idx})`;
  }

  const res = await db.query<{
    id: number;
    actor_type: string;
    actor_id: number | null;
    owner_id: number | null;
    owner_username: string | null;
    action: string;
    target_type: string;
    target_id: string;
    metadata: Record<string, unknown>;
    ip_address: string;
    created_at: string;
  }>(
    `SELECT al.id, al.actor_type, al.actor_id, al.owner_id, o.username AS owner_username,
            al.action, al.target_type, al.target_id, al.metadata, al.ip_address, al.created_at
     FROM audit_logs al
     LEFT JOIN owners o ON o.id = al.owner_id
     WHERE ${where}
     ORDER BY al.created_at DESC
     LIMIT 200`,
    params
  );

  return NextResponse.json({ logs: res.rows });
}
