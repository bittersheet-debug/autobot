import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/db";
import { getClientIp, getSuperAdminSession, verifyCsrfOrigin } from "@/lib/auth";
import { recordAuditLog } from "@/lib/audit";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const admin = await getSuperAdminSession(req);
  if (!admin) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const db = await getDb();
  const res = await db.query<{ value: Record<string, unknown> }>(
    "SELECT value FROM website_settings WHERE key = 'durations'"
  );
  return NextResponse.json({ durations: res.rows[0]?.value || {} });
}

export async function PUT(req: NextRequest) {
  if (!verifyCsrfOrigin(req)) {
    return NextResponse.json({ error: "CSRF validation failed" }, { status: 403 });
  }
  const admin = await getSuperAdminSession(req);
  if (!admin) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await req.json();
  const db = await getDb();
  await db.query(
    `INSERT INTO website_settings (key, value, updated_at)
     VALUES ('durations', $1::jsonb, NOW())
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`,
    [JSON.stringify(body)]
  );

  await recordAuditLog({
    actorType: "SUPERADMIN",
    actorId: admin.userId,
    action: "DURATION_SETTINGS_UPDATED",
    targetType: "website_settings",
    targetId: "durations",
    ipAddress: getClientIp(req),
  });

  return NextResponse.json({ ok: true });
}
