import { NextRequest, NextResponse } from "next/server";
import { getSuperAdminSession } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const admin = await getSuperAdminSession(req);
  if (!admin) {
    return NextResponse.json({ authenticated: false });
  }
  return NextResponse.json({ authenticated: true, admin });
}
