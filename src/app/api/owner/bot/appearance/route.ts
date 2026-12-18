import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/db";
import { getClientIp, getOwnerSession, verifyCsrfOrigin } from "@/lib/auth";
import { deleteStoredFile, saveUploadedImage } from "@/lib/upload";
import { recordAuditLog } from "@/lib/audit";
import { emitToOwner } from "@/lib/ws-hub";

export const dynamic = "force-dynamic";

const DEFAULT_APPEARANCE = {
  welcomeImagePath: "",
  welcomeCaption:
    "HELLO! SELAMAT DATANG DI AUTOORDER STORE.\n\nSelamat datang di toko kami!\nSilakan pilih menu di bawah untuk melihat produk yang tersedia.",
  btnStartLabel: "MULAI ORDER",
  btnCatalogLabel: "DAFTAR APLIKASI TERSEDIA",
  btnHelpLabel: "BANTUAN",
  btnAdminLabel: "HUBUNGI ADMIN",
  helpText:
    "Pilih menu Daftar Aplikasi Tersedia, tentukan produk sesuai nomor, lalu lakukan pembayaran melalui QRIS. Akun otomatis dikirim setelah pembayaran berhasil.",
  adminContact: "",
  extraInfo: "",
};

export async function GET(req: NextRequest) {
  const owner = await getOwnerSession(req);
  if (!owner) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const db = await getDb();
  const res = await db.query<{
    welcome_image_path: string;
    welcome_caption: string;
    btn_start_label: string;
    btn_catalog_label: string;
    btn_help_label: string;
    btn_admin_label: string;
    help_text: string;
    admin_contact: string;
    extra_info: string;
    updated_at: string;
  }>("SELECT * FROM bot_appearances WHERE owner_id = $1", [owner.ownerId]);

  const row = res.rows[0];
  return NextResponse.json({
    appearance: row
      ? {
          welcomeImagePath: row.welcome_image_path,
          welcomeCaption: row.welcome_caption,
          btnStartLabel: row.btn_start_label,
          btnCatalogLabel: row.btn_catalog_label,
          btnHelpLabel: row.btn_help_label,
          btnAdminLabel: row.btn_admin_label,
          helpText: row.help_text,
          adminContact: row.admin_contact,
          extraInfo: row.extra_info,
          updatedAt: row.updated_at,
        }
      : DEFAULT_APPEARANCE,
  });
}

export async function POST(req: NextRequest) {
  if (!verifyCsrfOrigin(req)) {
    return NextResponse.json({ error: "CSRF validation failed" }, { status: 403 });
  }
  const owner = await getOwnerSession(req);
  if (!owner) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const db = await getDb();
  const prevRes = await db.query<{ welcome_image_path: string }>(
    "SELECT welcome_image_path FROM bot_appearances WHERE owner_id = $1",
    [owner.ownerId]
  );
  let welcomeImagePath = prevRes.rows[0]?.welcome_image_path || "";

  let welcomeCaption = DEFAULT_APPEARANCE.welcomeCaption;
  let btnStartLabel = DEFAULT_APPEARANCE.btnStartLabel;
  let btnCatalogLabel = DEFAULT_APPEARANCE.btnCatalogLabel;
  let btnHelpLabel = DEFAULT_APPEARANCE.btnHelpLabel;
  let btnAdminLabel = DEFAULT_APPEARANCE.btnAdminLabel;
  let helpText = DEFAULT_APPEARANCE.helpText;
  let adminContact = "";
  let extraInfo = "";

  try {
    const contentType = req.headers.get("content-type") || "";
    if (contentType.includes("multipart/form-data")) {
      const form = await req.formData();
      welcomeCaption = String(form.get("welcomeCaption") || "").trim() || DEFAULT_APPEARANCE.welcomeCaption;
      btnStartLabel = String(form.get("btnStartLabel") || "").trim() || "MULAI ORDER";
      btnCatalogLabel = String(form.get("btnCatalogLabel") || "").trim() || "DAFTAR APLIKASI TERSEDIA";
      btnHelpLabel = String(form.get("btnHelpLabel") || "").trim() || "BANTUAN";
      btnAdminLabel = String(form.get("btnAdminLabel") || "").trim() || "HUBUNGI ADMIN";
      helpText = String(form.get("helpText") || "").trim() || DEFAULT_APPEARANCE.helpText;
      adminContact = String(form.get("adminContact") || "").trim();
      extraInfo = String(form.get("extraInfo") || "").trim();

      if (String(form.get("removeImage")) === "true" && welcomeImagePath) {
        deleteStoredFile(welcomeImagePath);
        welcomeImagePath = "";
      }

      const file = form.get("welcomeImage");
      if (file && file instanceof File && file.size > 0) {
        const buf = Buffer.from(await file.arrayBuffer());
        const saved = saveUploadedImage("welcome", owner.ownerId, buf);
        if (welcomeImagePath && welcomeImagePath !== saved.relativePath) {
          deleteStoredFile(welcomeImagePath);
        }
        welcomeImagePath = saved.relativePath;
      }
    } else {
      const json = (await req.json()) as Record<string, unknown>;
      welcomeCaption = String(json.welcomeCaption || "").trim() || DEFAULT_APPEARANCE.welcomeCaption;
      btnStartLabel = String(json.btnStartLabel || "").trim() || "MULAI ORDER";
      btnCatalogLabel = String(json.btnCatalogLabel || "").trim() || "DAFTAR APLIKASI TERSEDIA";
      btnHelpLabel = String(json.btnHelpLabel || "").trim() || "BANTUAN";
      btnAdminLabel = String(json.btnAdminLabel || "").trim() || "HUBUNGI ADMIN";
      helpText = String(json.helpText || "").trim() || DEFAULT_APPEARANCE.helpText;
      adminContact = String(json.adminContact || "").trim();
      extraInfo = String(json.extraInfo || "").trim();
      if (json.removeImage === true && welcomeImagePath) {
        deleteStoredFile(welcomeImagePath);
        welcomeImagePath = "";
      }
    }
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal memproses tampilan bot." },
      { status: 400 }
    );
  }

  await db.query(
    `INSERT INTO bot_appearances (
      owner_id, welcome_image_path, welcome_caption,
      btn_start_label, btn_catalog_label, btn_help_label, btn_admin_label,
      help_text, admin_contact, extra_info, updated_at
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, NOW())
    ON CONFLICT (owner_id) DO UPDATE SET
      welcome_image_path = EXCLUDED.welcome_image_path,
      welcome_caption = EXCLUDED.welcome_caption,
      btn_start_label = EXCLUDED.btn_start_label,
      btn_catalog_label = EXCLUDED.btn_catalog_label,
      btn_help_label = EXCLUDED.btn_help_label,
      btn_admin_label = EXCLUDED.btn_admin_label,
      help_text = EXCLUDED.help_text,
      admin_contact = EXCLUDED.admin_contact,
      extra_info = EXCLUDED.extra_info,
      updated_at = NOW()`,
    [
      owner.ownerId,
      welcomeImagePath,
      welcomeCaption,
      btnStartLabel,
      btnCatalogLabel,
      btnHelpLabel,
      btnAdminLabel,
      helpText,
      adminContact,
      extraInfo,
    ]
  );

  await recordAuditLog({
    actorType: "OWNER",
    actorId: owner.ownerId,
    ownerId: owner.ownerId,
    action: "BOT_APPEARANCE_UPDATED",
    targetType: "bot_appearances",
    targetId: owner.ownerId,
    ipAddress: getClientIp(req),
  });
  emitToOwner(owner.ownerId, "bot:appearance_updated", {});

  return NextResponse.json({ ok: true, welcomeImagePath });
}
