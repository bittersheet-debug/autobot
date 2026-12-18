"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { QrCode, Upload, Save, Copy, CheckCircle2, RefreshCw } from "lucide-react";
import { useToast } from "@/components/ui/ToastProvider";
import { formatDateTimeID, formatRupiah } from "@/lib/format";

interface QrisState {
  mode: "DYNAMIC" | "STATIC";
  provider: "MANUAL" | "EMVCO" | "MIDTRANS" | "XENDIT" | "TRIPAY";
  qrisImagePath: string;
  hasQrisPayload: boolean;
  qrisPayloadPreview: string;
  ownerName: string;
  paymentNotes: string;
  minAmount: number;
  maxAmount: number;
  expiryMinutes: number;
  useUniqueCode: boolean;
  isActive: boolean;
  gateway: {
    sandbox?: boolean;
    hasServerKey?: boolean;
    serverKeyMasked?: string;
    hasSecretKey?: boolean;
    secretKeyMasked?: string;
    hasCallbackToken?: boolean;
    hasApiKey?: boolean;
    hasPrivateKey?: boolean;
    merchantCode?: string;
    channelCode?: string;
  };
  hasWebhookSecret: boolean;
  webhookSecretMasked: string;
  webhookUrls: Record<string, string>;
}

export default function QrisSettingsPage() {
  const toast = useToast();
  const [qris, setQris] = useState<QrisState | null>(null);
  const [recentPayments, setRecentPayments] = useState<
    Array<{
      id: number;
      order_code: string;
      buyer_name: string;
      amount: number;
      provider: string;
      status: string;
      created_at: string;
    }>
  >([]);

  const [mode, setMode] = useState<"DYNAMIC" | "STATIC">("STATIC");
  const [provider, setProvider] = useState<"MANUAL" | "EMVCO" | "MIDTRANS" | "XENDIT" | "TRIPAY">("MANUAL");
  const [ownerName, setOwnerName] = useState("");
  const [paymentNotes, setPaymentNotes] = useState("");
  const [minAmount, setMinAmount] = useState(1000);
  const [maxAmount, setMaxAmount] = useState(10000000);
  const [expiryMinutes, setExpiryMinutes] = useState(15);
  const [useUniqueCode, setUseUniqueCode] = useState(false);
  const [isActive, setIsActive] = useState(true);
  const [qrisPayloadRaw, setQrisPayloadRaw] = useState("");
  const [qrisFile, setQrisFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  // Gateway inputs (blank means keep existing)
  const [sandbox, setSandbox] = useState(false);
  const [serverKey, setServerKey] = useState("");
  const [clientKey, setClientKey] = useState("");
  const [secretKey, setSecretKey] = useState("");
  const [callbackToken, setCallbackToken] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [privateKey, setPrivateKey] = useState("");
  const [merchantCode, setMerchantCode] = useState("");
  const [newWebhookSecret, setNewWebhookSecret] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    const [qRes, pRes] = await Promise.all([
      fetch("/api/owner/qris"),
      fetch("/api/owner/payments"),
    ]);
    if (qRes.ok) {
      const data = await qRes.json();
      const s = data.qris as QrisState;
      setQris(s);
      setMode(s.mode);
      setProvider(s.provider);
      setOwnerName(s.ownerName);
      setPaymentNotes(s.paymentNotes);
      setMinAmount(s.minAmount);
      setMaxAmount(s.maxAmount);
      setExpiryMinutes(s.expiryMinutes);
      setUseUniqueCode(s.useUniqueCode);
      setIsActive(s.isActive);
      setSandbox(Boolean(s.gateway?.sandbox));
      setMerchantCode(s.gateway?.merchantCode || "");
    }
    if (pRes.ok) {
      const pData = await pRes.json();
      setRecentPayments((pData.payments || []).slice(0, 8));
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleSave = async (e: React.FormEvent, regenWebhook = false) => {
    e.preventDefault();
    setSaving(true);
    try {
      const form = new FormData();
      form.append("mode", mode);
      form.append("provider", mode === "STATIC" ? "MANUAL" : provider === "MANUAL" ? "EMVCO" : provider);
      form.append("ownerName", ownerName);
      form.append("paymentNotes", paymentNotes);
      form.append("minAmount", String(minAmount));
      form.append("maxAmount", String(maxAmount));
      form.append("expiryMinutes", String(expiryMinutes));
      form.append("useUniqueCode", String(useUniqueCode));
      form.append("isActive", String(isActive));
      if (qrisPayloadRaw.trim()) form.append("qrisPayloadRaw", qrisPayloadRaw.trim());
      if (qrisFile) form.append("qrisImage", qrisFile);
      if (regenWebhook) form.append("regenerateWebhookSecret", "true");

      form.append(
        "gatewayConfig",
        JSON.stringify({
          sandbox,
          serverKey: serverKey.trim() || undefined,
          clientKey: clientKey.trim() || undefined,
          secretKey: secretKey.trim() || undefined,
          callbackToken: callbackToken.trim() || undefined,
          apiKey: apiKey.trim() || undefined,
          privateKey: privateKey.trim() || undefined,
          merchantCode: merchantCode.trim() || undefined,
        })
      );

      const res = await fetch("/api/owner/qris", { method: "POST", body: form });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);

      if (data.generatedWebhookSecret) {
        setNewWebhookSecret(data.generatedWebhookSecret);
      }
      toast.success(
        "Pengaturan QRIS disimpan",
        data.decodedFromUpload
          ? "String QRIS EMVCo berhasil diekstrak otomatis dari gambar!"
          : undefined
      );
      setQrisFile(null);
      setPreviewUrl(null);
      setQrisPayloadRaw("");
      setServerKey("");
      setSecretKey("");
      setApiKey("");
      setPrivateKey("");
      load();
    } catch (err) {
      toast.error("Gagal menyimpan QRIS", err instanceof Error ? err.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  const copyText = (text: string, label: string) => {
    navigator.clipboard.writeText(text);
    toast.success(`${label} disalin`);
  };

  return (
    <div className="space-y-6 animate-fade-up">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white">Pengaturan Pembayaran QRIS</h1>
          <p className="mt-1 text-sm text-zinc-400">
            Atur QRIS Dinamis (nominal otomatis + webhook) atau QRIS Statis (validasi manual).
          </p>
        </div>
        <div className="flex items-center gap-3 rounded-xl border border-white/10 bg-[#0d111d] px-4 py-2.5">
          <span className="text-xs font-medium text-zinc-300">Status QRIS</span>
          <button
            type="button"
            onClick={() => setIsActive((v) => !v)}
            className={`rounded-full px-3 py-1 text-xs font-bold transition ${
              isActive
                ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/40"
                : "bg-rose-500/20 text-rose-300 border border-rose-500/40"
            }`}
          >
            {isActive ? "AKTIF" : "NONAKTIF"}
          </button>
        </div>
      </div>

      <form onSubmit={(e) => handleSave(e, false)} className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-5">
          {/* Mode Selector */}
          <div className="rounded-2xl border border-white/10 bg-[#0d111d]/90 p-5 space-y-4">
            <h3 className="text-sm font-semibold text-white">Jenis Pembayaran QRIS</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => {
                  setMode("DYNAMIC");
                  if (provider === "MANUAL") setProvider("MIDTRANS");
                }}
                className={`rounded-xl border p-4 text-left transition ${
                  mode === "DYNAMIC"
                    ? "border-violet-500 bg-violet-600/15"
                    : "border-white/10 bg-[#070910] hover:border-white/20"
                }`}
              >
                <p className="font-semibold text-sm text-white">A. QRIS Dinamis (Nominal Otomatis)</p>
                <p className="mt-1 text-xs text-zinc-400">
                  QRIS menghasilkan nominal persis harga barang + verifikasi otomatis via webhook gateway.
                </p>
              </button>

              <button
                type="button"
                onClick={() => {
                  setMode("STATIC");
                  setProvider("MANUAL");
                }}
                className={`rounded-xl border p-4 text-left transition ${
                  mode === "STATIC"
                    ? "border-violet-500 bg-violet-600/15"
                    : "border-white/10 bg-[#070910] hover:border-white/20"
                }`}
              >
                <p className="font-semibold text-sm text-white">B. QRIS Statis (Validasi Manual)</p>
                <p className="mt-1 text-xs text-zinc-400">
                  Unggah gambar QRIS toko. Pembeli membayar lalu Anda validasi manual di Dashboard.
                </p>
              </button>
            </div>

            {mode === "DYNAMIC" && (
              <div className="space-y-4 pt-2 border-t border-white/10">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-zinc-300">
                    Penyedia QRIS Dinamis
                  </label>
                  <select
                    value={provider}
                    onChange={(e) => setProvider(e.target.value as typeof provider)}
                    className="w-full rounded-xl border border-white/10 bg-[#070910] px-3.5 py-2.5 text-sm text-white"
                  >
                    <option value="MIDTRANS">Midtrans Core API (QRIS Dinamis + Webhook)</option>
                    <option value="XENDIT">Xendit QR Codes API (QRIS Dinamis + Webhook)</option>
                    <option value="TRIPAY">Tripay Closed Payment (QRIS + Webhook)</option>
                    <option value="EMVCO">EMVCo Dynamic Converter (Auto Nominal dari QRIS Anda)</option>
                  </select>
                </div>

                {provider !== "EMVCO" && (
                  <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={sandbox}
                      onChange={(e) => setSandbox(e.target.checked)}
                      className="rounded border-white/20 bg-black text-violet-600"
                    />
                    Gunakan Mode Sandbox / Testing Gateway
                  </label>
                )}

                {provider === "MIDTRANS" && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="mb-1 block text-xs text-zinc-400">
                        Server Key {qris?.gateway?.hasServerKey && `(${qris.gateway.serverKeyMasked})`}
                      </label>
                      <input
                        type="password"
                        value={serverKey}
                        onChange={(e) => setServerKey(e.target.value)}
                        placeholder={qris?.gateway?.hasServerKey ? "Kosongkan jika tidak diubah" : "SB-Mid-server-..."}
                        className="w-full rounded-xl border border-white/10 bg-[#070910] px-3 py-2 text-xs text-white"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs text-zinc-400">Client Key (opsional)</label>
                      <input
                        type="text"
                        value={clientKey}
                        onChange={(e) => setClientKey(e.target.value)}
                        placeholder="SB-Mid-client-..."
                        className="w-full rounded-xl border border-white/10 bg-[#070910] px-3 py-2 text-xs text-white"
                      />
                    </div>
                  </div>
                )}

                {provider === "XENDIT" && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="mb-1 block text-xs text-zinc-400">
                        Secret API Key {qris?.gateway?.hasSecretKey && `(${qris.gateway.secretKeyMasked})`}
                      </label>
                      <input
                        type="password"
                        value={secretKey}
                        onChange={(e) => setSecretKey(e.target.value)}
                        placeholder="xnd_production_..."
                        className="w-full rounded-xl border border-white/10 bg-[#070910] px-3 py-2 text-xs text-white"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs text-zinc-400">
                        Callback Verification Token {qris?.gateway?.hasCallbackToken && "(Tersimpan)"}
                      </label>
                      <input
                        type="password"
                        value={callbackToken}
                        onChange={(e) => setCallbackToken(e.target.value)}
                        placeholder="Token webhook Xendit"
                        className="w-full rounded-xl border border-white/10 bg-[#070910] px-3 py-2 text-xs text-white"
                      />
                    </div>
                  </div>
                )}

                {provider === "TRIPAY" && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="mb-1 block text-xs text-zinc-400">Merchant Code</label>
                      <input
                        type="text"
                        value={merchantCode}
                        onChange={(e) => setMerchantCode(e.target.value)}
                        placeholder="T12345"
                        className="w-full rounded-xl border border-white/10 bg-[#070910] px-3 py-2 text-xs text-white"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs text-zinc-400">
                        API Key {qris?.gateway?.hasApiKey && "(Tersimpan)"}
                      </label>
                      <input
                        type="password"
                        value={apiKey}
                        onChange={(e) => setApiKey(e.target.value)}
                        className="w-full rounded-xl border border-white/10 bg-[#070910] px-3 py-2 text-xs text-white"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs text-zinc-400">
                        Private Key {qris?.gateway?.hasPrivateKey && "(Tersimpan)"}
                      </label>
                      <input
                        type="password"
                        value={privateKey}
                        onChange={(e) => setPrivateKey(e.target.value)}
                        className="w-full rounded-xl border border-white/10 bg-[#070910] px-3 py-2 text-xs text-white"
                      />
                    </div>
                  </div>
                )}

                {provider === "EMVCO" && (
                  <div>
                    <label className="mb-1 block text-xs text-zinc-300">
                      String Payload QRIS EMVCo (Opsional jika gambar QRIS sudah terdeteksi)
                    </label>
                    <input
                      type="text"
                      value={qrisPayloadRaw}
                      onChange={(e) => setQrisPayloadRaw(e.target.value)}
                      placeholder={
                        qris?.hasQrisPayload
                          ? `Payload tersimpan: ${qris.qrisPayloadPreview}`
                          : "00020101021126..."
                      }
                      className="w-full rounded-xl border border-white/10 bg-[#070910] px-3.5 py-2.5 text-xs font-mono text-white"
                    />
                  </div>
                )}

                {qris?.webhookUrls && (
                  <div className="rounded-xl border border-blue-500/25 bg-blue-500/10 p-3.5 space-y-2 text-xs">
                    <p className="font-semibold text-blue-200">URL Webhook Pembayaran Anda:</p>
                    <div className="flex items-center gap-2">
                      <code className="flex-1 truncate rounded bg-black/50 px-2.5 py-1.5 text-[11px] text-zinc-200">
                        {qris.webhookUrls[provider.toLowerCase()] || qris.webhookUrls.emvco}
                      </code>
                      <button
                        type="button"
                        onClick={() =>
                          copyText(
                            qris.webhookUrls[provider.toLowerCase()] || qris.webhookUrls.emvco,
                            "URL Webhook"
                          )
                        }
                        className="rounded-lg bg-blue-600 px-2.5 py-1.5 text-[11px] font-medium text-white hover:bg-blue-500"
                      >
                        <Copy className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    {provider === "EMVCO" && (
                      <div className="flex items-center justify-between pt-1">
                        <span className="text-[11px] text-zinc-400">
                          HMAC Secret: {qris.webhookSecretMasked || "Belum dibuat"}
                        </span>
                        <button
                          type="button"
                          onClick={(e) => handleSave(e, true)}
                          className="inline-flex items-center gap-1 text-[11px] text-blue-300 hover:text-blue-200"
                        >
                          <RefreshCw className="h-3 w-3" /> Regenerate Secret
                        </button>
                      </div>
                    )}
                    {newWebhookSecret && (
                      <div className="rounded-lg bg-black/60 p-2 text-[11px] text-emerald-300 font-mono break-all">
                        Secret Baru (Simpan sekarang): {newWebhookSecret}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* General QRIS Info & Nominal Settings */}
          <div className="rounded-2xl border border-white/10 bg-[#0d111d]/90 p-5 space-y-4">
            <h3 className="text-sm font-semibold text-white">Detail Merchant &amp; Nominal</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-zinc-300">
                  Nama Pemilik QRIS
                </label>
                <input
                  type="text"
                  value={ownerName}
                  onChange={(e) => setOwnerName(e.target.value)}
                  placeholder="Contoh: AutoOrder Official Store"
                  className="w-full rounded-xl border border-white/10 bg-[#070910] px-3.5 py-2.5 text-sm text-white"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-zinc-300">
                  Batas Waktu Pembayaran (Menit)
                </label>
                <input
                  type="number"
                  min={5}
                  max={180}
                  value={expiryMinutes}
                  onChange={(e) => setExpiryMinutes(Number(e.target.value))}
                  className="w-full rounded-xl border border-white/10 bg-[#070910] px-3.5 py-2.5 text-sm text-white"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-zinc-300">
                  Minimal Nominal Transaksi (Rp)
                </label>
                <input
                  type="number"
                  min={100}
                  value={minAmount}
                  onChange={(e) => setMinAmount(Number(e.target.value))}
                  className="w-full rounded-xl border border-white/10 bg-[#070910] px-3.5 py-2.5 text-sm text-white"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-zinc-300">
                  Maksimal Nominal Transaksi (Rp)
                </label>
                <input
                  type="number"
                  min={1000}
                  value={maxAmount}
                  onChange={(e) => setMaxAmount(Number(e.target.value))}
                  className="w-full rounded-xl border border-white/10 bg-[#070910] px-3.5 py-2.5 text-sm text-white"
                />
              </div>
            </div>

            {mode === "STATIC" && (
              <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={useUniqueCode}
                  onChange={(e) => setUseUniqueCode(e.target.checked)}
                  className="rounded border-white/20 bg-black text-violet-600"
                />
                Tambahkan kode unik acak (Rp1–Rp99) untuk memudahkan pencocokan transfer manual
              </label>
            )}

            <div>
              <label className="mb-1.5 block text-xs font-medium text-zinc-300">
                Keterangan Pembayaran (Ditampilkan ke pembeli)
              </label>
              <textarea
                rows={3}
                value={paymentNotes}
                onChange={(e) => setPaymentNotes(e.target.value)}
                className="w-full rounded-xl border border-white/10 bg-[#070910] px-3.5 py-2.5 text-sm text-white"
              />
            </div>

            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 to-blue-600 px-6 py-2.5 text-sm font-semibold text-white shadow-lg shadow-violet-600/25 hover:brightness-110 disabled:opacity-50"
            >
              <Save className="h-4 w-4" />
              {saving ? "Menyimpan..." : "Simpan Pengaturan QRIS"}
            </button>
          </div>
        </div>

        {/* Upload QRIS Image Column */}
        <div className="space-y-5">
          <div className="rounded-2xl border border-white/10 bg-[#0d111d]/90 p-5 space-y-4">
            <h3 className="text-sm font-semibold text-white flex items-center gap-2">
              <QrCode className="h-4 w-4 text-violet-400" />
              Foto QRIS Toko
            </h3>
            <div className="aspect-square rounded-2xl border border-white/10 bg-white p-3 flex items-center justify-center overflow-hidden">
              {previewUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={previewUrl} alt="Preview QRIS" className="max-h-full max-w-full object-contain" />
              ) : qris?.qrisImagePath ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={`/api/files/${qris.qrisImagePath}`}
                  alt="QRIS Tersimpan"
                  className="max-h-full max-w-full object-contain"
                />
              ) : (
                <div className="text-center text-zinc-400 text-xs px-4">
                  Belum ada foto QRIS diunggah
                </div>
              )}
            </div>
            <label className="flex items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/5 px-4 py-2.5 text-xs font-medium text-white cursor-pointer hover:bg-white/10 transition">
              <Upload className="h-4 w-4 text-violet-400" />
              Upload Foto QRIS (PNG/JPG)
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) {
                    setQrisFile(f);
                    setPreviewUrl(URL.createObjectURL(f));
                  }
                }}
                className="hidden"
              />
            </label>
            {qris?.hasQrisPayload && (
              <div className="flex items-center gap-2 text-[11px] text-emerald-300">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                Payload EMVCo QRIS terdeteksi &amp; siap untuk konversi nominal otomatis.
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-white/10 bg-[#0d111d]/90 p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-white">Riwayat Pembayaran</h3>
              <Link href="/dashboard/payments" className="text-xs text-violet-400 hover:text-violet-300">
                Kelola →
              </Link>
            </div>
            {recentPayments.length === 0 ? (
              <p className="text-xs text-zinc-500">Belum ada pembayaran.</p>
            ) : (
              <div className="space-y-2 text-xs">
                {recentPayments.map((p) => (
                  <div
                    key={p.id}
                    className="flex items-center justify-between rounded-xl border border-white/5 bg-[#070910] px-3 py-2"
                  >
                    <div>
                      <p className="font-mono font-semibold text-white">{p.order_code}</p>
                      <p className="text-[11px] text-zinc-500">{formatDateTimeID(p.created_at)}</p>
                    </div>
                    <div className="text-right">
                      <p className="font-semibold text-zinc-200">{formatRupiah(p.amount)}</p>
                      <span className="text-[10px] text-zinc-400">{p.status}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </form>
    </div>
  );
}
