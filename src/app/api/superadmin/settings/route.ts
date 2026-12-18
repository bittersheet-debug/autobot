import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/db";
import { getClientIp, getSuperAdminSession, verifyCsrfOrigin } from "@/lib/auth";
import { hashPassword, verifyPassword } from "@/lib/crypto";
import { recordAuditLog } from "@/lib/audit";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const admin = await getSuperAdminSession(req);
  if (!admin) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const db = await getDb();
  const res = await db.query<{ key: string; value: Record<string, unknown> }>(
    "SELECT key, value FROM website_settings"
  );
  const settings: Record<string, unknown> = {};
  for (const r of res.rows) {
    settings[r.key] = r.value;
  }
  return NextResponse.json({ settings });
}

export async function PUT(req: NextRequest) {
  if (!verifyCsrfOrigin(req)) {
    return NextResponse.json({ error: "CSRF validation failed" }, { status: 403 });
  }
  const admin = await getSuperAdminSession(req);
  if (!admin) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = (await req.json()) as {
    general?: Record<string, unknown>;
    botDefaults?: Record<string, unknown>;
    passwordChange?: { currentPassword: string; newPassword: string };
  };

  const db = await getDb();

  if (body.general) {
    await db.query(
      `INSERT INTO website_settings (key, value, updated_at)
       VALUES ('general', $1::jsonb, NOW())
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`,
      [JSON.stringify(body.general)]
    );
  }

  if (body.botDefaults) {
    await db.query(
      `INSERT INTO website_settings (key, value, updated_at)
       VALUES ('bot_defaults', $1::jsonb, NOW())
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`,
      [JSON.stringify(body.botDefaults)]
    );
  }

  if (body.passwordChange) {
    const { currentPassword, newPassword } = body.passwordChange;
    if (!newPassword || newPassword.length < 8) {
      return NextResponse.json(
        { error: "Password baru minimal 8 karakter." },
        { status: 400 }
      );
    }
    const uRes = await db.query<{ password_hash: string }>(
      "SELECT password_hash FROM users WHERE id = $1",
      [admin.userId]
    );
    if (!uRes.rows[0] || !verifyPassword(currentPassword, uRes.rows[0].password_hash)) {
      return NextResponse.json(
        { error: "Password saat ini tidak sesuai." },
        { status: 400 }
      );
    }
    await db.query(
      "UPDATE users SET password_hash = $1, updated_at = NOW() WHERE id = $2",
      [hashPassword(newPassword), admin.userId]
    );
  }

  await recordAuditLog({
    actorType: "SUPERADMIN",
    actorId: admin.userId,
    action: "WEBSITE_SETTINGS_UPDATED",
    targetType: "website_settings",
    targetId: "general",
    ipAddress: getClientIp(req),
  });

  return NextResponse.json({ ok: true });
}
