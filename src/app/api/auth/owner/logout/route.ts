import { NextRequest, NextResponse } from "next/server";
import {
  getClientIp,
  getOwnerSession,
  OWNER_COOKIE_NAME,
  revokeSessionByCookieValue,
  verifyCsrfOrigin,
} from "@/lib/auth";
import { recordAuditLog } from "@/lib/audit";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  if (!verifyCsrfOrigin(req)) {
    return NextResponse.json({ error: "CSRF validation failed" }, { status: 403 });
  }
  const owner = await getOwnerSession(req);
  const cookieVal = req.cookies.get(OWNER_COOKIE_NAME)?.value;
  await revokeSessionByCookieValue(cookieVal);

  if (owner) {
    await recordAuditLog({
      actorType: "OWNER",
      actorId: owner.ownerId,
      ownerId: owner.ownerId,
      action: "OWNER_LOGOUT",
      targetType: "owner",
      targetId: owner.ownerId,
      ipAddress: getClientIp(req),
    });
  }

  const res = NextResponse.json({ ok: true });
  res.cookies.delete(OWNER_COOKIE_NAME);
  return res;
}
