import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/db";
import { getOwnerSession } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const owner = await getOwnerSession(req);
  const db = await getDb();
  const settingsRes = await db.query<{ value: Record<string, unknown> }>(
    "SELECT value FROM website_settings WHERE key = 'general'"
  );
  const general = settingsRes.rows[0]?.value || {};

  if (!owner) {
    return NextResponse.json({
      authenticated: false,
      site: {
        siteName: general.site_name || "AutoOrder Portal",
        siteTagline: general.site_tagline || "",
        loginNotice: general.login_notice || "",
        maintenanceMode: Boolean(general.maintenance_mode),
      },
    });
  }

  return NextResponse.json({
    authenticated: true,
    owner,
    site: {
      siteName: general.site_name || "AutoOrder Portal",
      siteTagline: general.site_tagline || "",
    },
  });
}
