# Telegram AutoOrder Bot & Owner Management Portal

Sistem penjualan produk digital otomatis 24 jam berbasis **Telegram Bot (Telegraf)** yang terintegrasi real-time dengan **Owner Dashboard** dan **Super Admin Portal (SUPPORTDEHAN)**.

---

## Arsitektur Utama

1. **Halaman Login Owner (`/login` & `/`)**
   - Autentikasi menggunakan **Username** dan **ID Akses** resmi yang dibuat oleh Super Admin.
   - Validasi status akses (`AKTIF`, `PERMANEN`, `KEDALUWARSA`, `DINONAKTIFKAN`) secara real-time pada login dan setiap sesi API.
2. **Owner Dashboard (`/dashboard`)**
   - 12 menu lengkap: Overview (+ grafik penjualan harian & bulanan), Kategori Produk, Tambah Barang, Daftar Barang, Manajemen Stok, Pembayaran QRIS (Dinamis & Statis), Pengaturan Tampilan Bot, Bot API Token, Broadcast, Riwayat Pesanan, Riwayat Pembayaran, Pengaturan Akun.
   - Sinkronisasi real-time via WebSocket (`/ws`).
3. **Super Admin SUPPORTDEHAN (`/supportdehan`)**
   - Portal terpisah (`/supportdehan/login`) untuk mengelola seluruh Owner, generate ID Akses otomatis, durasi kalender (`PERBULAN`, `PERTAHUN`, `PERMANEN`), perpanjangan/penonaktifan, audit log, dan pengaturan website.
4. **Multi-Tenant Telegram Bot Engine (`src/lib/bot-manager.ts`)**
   - Mendukung banyak Owner dan banyak Bot Telegram berjalan bersamaan 24 jam.
   - Mendukung mode **Long Polling** (lokal/VPS tanpa HTTPS) maupun **Telegram Webhook** (`/api/webhooks/telegram/:ownerId`).
   - Penguncian stok atomik (`SELECT ... FOR UPDATE SKIP LOCKED`) untuk mencegah double-selling dan double-delivery.

---

## Persiapan & Instalasi Lokal

### 1. Prasyarat
- **Node.js 20+** (direkomendasikan Node.js 22/24)
- **PostgreSQL 14+** (Opsional untuk lokal: jika `DATABASE_URL` dikosongkan, sistem otomatis memakai PostgreSQL embedded via PGlite di `./data/pgdata`).

### 2. Instalasi Dependensi & Konfigurasi `.env`
```bash
npm install
cp .env.example .env
```

Isi variabel penting di `.env`:
```env
PORT=3000
NODE_ENV=development
APP_PUBLIC_URL=http://localhost:3000
DATABASE_URL=
APP_ENCRYPTION_KEY=<64-char-hex-acak>
SESSION_SECRET=<64-char-hex-acak>
SUPERADMIN_USERNAME=supportdehan
SUPERADMIN_PASSWORD=PasswordKuatAnda!2026
SEPARATE_BOT_WORKER=false
```

### 3. Menjalankan Aplikasi (Mode Development)
```bash
npm run dev
```
Buka:
- **Login Owner**: `http://localhost:3000`
- **Portal Super Admin SUPPORTDEHAN**: `http://localhost:3000/supportdehan/login`

---

## Cara Menggunakan Sistem

1. Login ke `/supportdehan/login` menggunakan kredensial `SUPERADMIN_USERNAME` & `SUPERADMIN_PASSWORD` dari `.env`.
2. Buka **Tambah Owner**, isi Username, ID Telegram, pilih durasi (`PERBULAN` / `PERTAHUN` / `PERMANEN`), lalu klik **BUAT AKSES**. Salin **ID Akses** yang dihasilkan sistem.
3. Buka `/login` dan masuk sebagai Owner menggunakan **Username + ID Akses**.
4. Di Owner Dashboard:
   - Buat kategori di **Kategori Produk** (misal: `Canva`, `Netflix`, `Spotify`).
   - Tambahkan produk & stok akun (TXT / Manual) di **Tambah Barang**.
   - Atur QRIS (Dinamis via Midtrans/Xendit/Tripay/EMVCo atau Statis manual) di **Pembayaran QRIS**.
   - Masukkan Token dari `@BotFather` di **Bot API Token**, simpan & klik **Mulai Bot**.
   - Kustomisasi foto & tombol sambutan di **Pengaturan Tampilan Bot**.

---

## Deployment Production (Server / VPS 24 Jam)

### 1. Siapkan PostgreSQL
Buat database PostgreSQL di VPS dan isi `DATABASE_URL` di `.env`:
```env
DATABASE_URL=postgresql://autoorder_user:strong_password@127.0.0.1:5432/autoorder_db
APP_PUBLIC_URL=https://domain-anda.com
NODE_ENV=production
```

### 2. Build & Jalankan dengan PM2 (24 Jam Non-Stop)
```bash
npm run build
npm install -g pm2
pm2 start npx --name "autoorder-server" -- tsx server.ts
pm2 save
pm2 startup
```

### 3. Opsional: Mode Worker Terpisah (Multi-Process)
Jika ingin memisahkan proses web dengan worker Telegram 24 jam pada PostgreSQL:
- Set `SEPARATE_BOT_WORKER=true` di `.env`
- Jalankan 2 proses PM2:
  ```bash
  pm2 start npx --name "autoorder-web" -- tsx server.ts
  pm2 start npx --name "autoorder-worker" -- tsx worker.ts
  ```

### 4. Reverse Proxy Nginx + HTTPS
Arahkan domain HTTPS ke `127.0.0.1:3000` dengan header `Upgrade` dan `Connection "upgrade"` untuk WebSocket `/ws`.

---

## Pengujian & Verifikasi
```bash
npm run typecheck
npm test
npm run build
```
