import fs from "fs";
import path from "path";
import type { DatabaseClient } from "./index";
import { hashPassword } from "../lib/crypto";

const g = globalThis as unknown as {
  __autoorderMigrated?: boolean;
  __autoorderMigratePromise?: Promise<void>;
};

export async function ensureSchemaAndSeed(db: DatabaseClient): Promise<void> {
  if (g.__autoorderMigrated) return;
  if (g.__autoorderMigratePromise) {
    return g.__autoorderMigratePromise;
  }

  g.__autoorderMigratePromise = (async () => {
    const schemaPath = path.resolve(process.cwd(), "src", "db", "schema.sql");
    const schemaSql = fs.readFileSync(schemaPath, "utf8");
    await db.exec(schemaSql);

    // Bootstrap Super Admin (SUPPORTDEHAN) if not exists
    const superUsername = (process.env.SUPERADMIN_USERNAME || "supportdehan").trim().toLowerCase();
    const superPassword = process.env.SUPERADMIN_PASSWORD || "SupportDehan!2026";

    const existing = await db.query<{ id: number }>(
      "SELECT id FROM users WHERE username = $1 AND role = 'SUPERADMIN'",
      [superUsername]
    );

    if (existing.rows.length === 0) {
      const passHash = hashPassword(superPassword);
      await db.query(
        `INSERT INTO users (username, password_hash, role, display_name)
         VALUES ($1, $2, 'SUPERADMIN', 'Super Admin SUPPORTDEHAN')`,
        [superUsername, passHash]
      );
    }

    // Seed default website_settings
    const defaults: Array<[string, unknown]> = [
      [
        "general",
        {
          site_name: "AutoOrder Portal",
          site_tagline: "Platform Otomatisasi Penjualan Produk Digital & Telegram Bot 24 Jam",
          maintenance_mode: false,
          auto_stop_expired_bots: true,
          login_notice: "",
        },
      ],
      [
        "durations",
        {
          PERBULAN: { label: "Perbulan (1 Bulan Kalender)", enabled: true, description: "Aktif tepat 1 bulan kalender sejak tanggal mulai." },
          PERTAHUN: { label: "Pertahun (1 Tahun Kalender)", enabled: true, description: "Aktif tepat 1 tahun kalender sejak tanggal mulai." },
          PERMANEN: { label: "Permanen (Selamanya)", enabled: true, description: "Aktif tanpa batas waktu selama tidak dinonaktifkan." },
          enforce_auto_expiry: true,
        },
      ],
      [
        "bot_defaults",
        {
          welcome_caption:
            "HELLO! SELAMAT DATANG DI AUTOORDER STORE.\n\nSelamat datang di toko kami!\nSilakan pilih menu di bawah untuk melihat produk yang tersedia.",
          btn_start_label: "MULAI ORDER",
          btn_catalog_label: "DAFTAR APLIKASI TERSEDIA",
          btn_help_label: "BANTUAN",
          btn_admin_label: "HUBUNGI ADMIN",
        },
      ],
    ];

    for (const [key, val] of defaults) {
      await db.query(
        `INSERT INTO website_settings (key, value)
         VALUES ($1, $2::jsonb)
         ON CONFLICT (key) DO NOTHING`,
        [key, JSON.stringify(val)]
      );
    }

    // Ensure column default and existing rows use real newlines instead of literal \n
    await db.query(
      `ALTER TABLE bot_appearances
       ALTER COLUMN welcome_caption
       SET DEFAULT E'HELLO! SELAMAT DATANG DI AUTOORDER STORE.\n\nSelamat datang di toko kami!\nSilakan pilih menu di bawah untuk melihat produk yang tersedia.'`
    );
    await db.query(
      `UPDATE bot_appearances
       SET welcome_caption = REPLACE(welcome_caption, '\\n', E'\n')
       WHERE welcome_caption LIKE '%\\n%'`
    );

    g.__autoorderMigrated = true;
  })();

  return g.__autoorderMigratePromise;
}
