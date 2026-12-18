import { NextRequest, NextResponse } from "next/server";
import {
  getClientIp,
  getSuperAdminSession,
  revokeSessionByCookieValue,
  SUPERADMIN_COOKIE_NAME,
  verifyCsrfOrigin,
} from "@/lib/auth";
import { recordAuditLog } from "@/lib/audit";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  if (!verifyCsrfOrigin(req)) {
    return NextResponse.json({ error: "CSRF validation failed" }, { status: 403 });
  }
  const admin = await getSuperAdminSession(req);
  const cookieVal = req.cookies.get(SUPERADMIN_COOKIE_NAME)?.value;
  await revokeSessionByCookieValue(cookieVal);

  if (admin) {
    await recordAuditLog({
      actorType: "SUPERADMIN",
      actorId: admin.userId,
      action: "SUPERADMIN_LOGOUT",
      targetType: "user",
      targetId: admin.userId,
      ipAddress: getClientIp(req),
    });
  }

  const res = NextResponse.json({ ok: true });
  res.cookies.delete(SUPERADMIN_COOKIE_NAME);
  return res;
}
