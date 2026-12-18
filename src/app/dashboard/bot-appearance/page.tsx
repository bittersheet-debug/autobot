"use client";

import React, { useEffect, useState } from "react";
import { Upload, Save, Trash2, Bot } from "lucide-react";
import { useToast } from "@/components/ui/ToastProvider";

export default function BotAppearancePage() {
  const toast = useToast();
  const [welcomeImagePath, setWelcomeImagePath] = useState("");
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [removeImage, setRemoveImage] = useState(false);

  const [welcomeCaption, setWelcomeCaption] = useState("");
  const [btnStartLabel, setBtnStartLabel] = useState("MULAI ORDER");
  const [btnCatalogLabel, setBtnCatalogLabel] = useState("DAFTAR APLIKASI TERSEDIA");
  const [btnHelpLabel, setBtnHelpLabel] = useState("BANTUAN");
  const [btnAdminLabel, setBtnAdminLabel] = useState("HUBUNGI ADMIN");
  const [helpText, setHelpText] = useState("");
  const [adminContact, setAdminContact] = useState("");
  const [extraInfo, setExtraInfo] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetch("/api/owner/bot/appearance")
      .then((r) => r.json())
      .then((d) => {
        if (d.appearance) {
          const a = d.appearance;
          setWelcomeImagePath(a.welcomeImagePath || "");
          setWelcomeCaption(a.welcomeCaption || "");
          setBtnStartLabel(a.btnStartLabel || "MULAI ORDER");
          setBtnCatalogLabel(a.btnCatalogLabel || "DAFTAR APLIKASI TERSEDIA");
          setBtnHelpLabel(a.btnHelpLabel || "BANTUAN");
          setBtnAdminLabel(a.btnAdminLabel || "HUBUNGI ADMIN");
          setHelpText(a.helpText || "");
          setAdminContact(a.adminContact || "");
          setExtraInfo(a.extraInfo || "");
        }
      })
      .catch(() => {});
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const form = new FormData();
      form.append("welcomeCaption", welcomeCaption);
      form.append("btnStartLabel", btnStartLabel);
      form.append("btnCatalogLabel", btnCatalogLabel);
      form.append("btnHelpLabel", btnHelpLabel);
      form.append("btnAdminLabel", btnAdminLabel);
      form.append("helpText", helpText);
      form.append("adminContact", adminContact);
      form.append("extraInfo", extraInfo);
      form.append("removeImage", String(removeImage));
      if (imageFile) form.append("welcomeImage", imageFile);

      const res = await fetch("/api/owner/bot/appearance", { method: "POST", body: form });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setWelcomeImagePath(data.welcomeImagePath || "");
      setImageFile(null);
      setPreviewUrl(null);
      setRemoveImage(false);
      toast.success("Tampilan Bot disimpan", "Perubahan langsung aktif di Telegram saat pembeli /start.");
    } catch (err) {
      toast.error("Gagal menyimpan", err instanceof Error ? err.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  const activeImageSrc = removeImage
    ? null
    : previewUrl || (welcomeImagePath ? `/api/files/${welcomeImagePath}` : null);

  return (
    <div className="space-y-6 animate-fade-up">
      <div>
        <h1 className="text-2xl font-bold text-white">Pengaturan Tampilan Bot</h1>
        <p className="mt-1 text-sm text-zinc-400">
          Edit foto sambutan, teks ucapan, nama seluruh tombol, dan kontak admin Telegram Bot Anda.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-7 rounded-2xl border border-white/10 bg-[#0d111d]/90 p-6 space-y-4"
        >
          <div>
            <label className="mb-1.5 block text-xs font-medium text-zinc-300">
              Foto Profil / Foto Sambutan Bot
            </label>
            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/5 px-4 py-2 text-xs font-medium text-white cursor-pointer hover:bg-white/10">
                <Upload className="h-4 w-4 text-violet-400" />
                Upload Foto Sambutan
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) {
                      setImageFile(f);
                      setPreviewUrl(URL.createObjectURL(f));
                      setRemoveImage(false);
                    }
                  }}
                  className="hidden"
                />
              </label>
              {activeImageSrc && (
                <button
                  type="button"
                  onClick={() => {
                    setRemoveImage(true);
                    setImageFile(null);
                    setPreviewUrl(null);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300 hover:bg-rose-500/20"
                >
                  <Trash2 className="h-3.5 w-3.5" /> Hapus Foto
                </button>
              )}
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-zinc-300">
              Caption / Teks Sambutan
            </label>
            <textarea
              rows={5}
              value={welcomeCaption}
              onChange={(e) => setWelcomeCaption(e.target.value)}
              className="w-full rounded-xl border border-white/10 bg-[#070910] px-4 py-3 text-sm text-white focus:border-violet-500 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-zinc-300">
                Nama Tombol Mulai
              </label>
              <input
                type="text"
                value={btnStartLabel}
                onChange={(e) => setBtnStartLabel(e.target.value)}
                className="w-full rounded-xl border border-white/10 bg-[#070910] px-3.5 py-2 text-sm text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-zinc-300">
                Nama Tombol Daftar Aplikasi Tersedia
              </label>
              <input
                type="text"
                value={btnCatalogLabel}
                onChange={(e) => setBtnCatalogLabel(e.target.value)}
                className="w-full rounded-xl border border-white/10 bg-[#070910] px-3.5 py-2 text-sm text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-zinc-300">
                Nama Tombol Bantuan
              </label>
              <input
                type="text"
                value={btnHelpLabel}
                onChange={(e) => setBtnHelpLabel(e.target.value)}
                className="w-full rounded-xl border border-white/10 bg-[#070910] px-3.5 py-2 text-sm text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-zinc-300">
                Nama Tombol Hubungi Admin
              </label>
              <input
                type="text"
                value={btnAdminLabel}
                onChange={(e) => setBtnAdminLabel(e.target.value)}
                className="w-full rounded-xl border border-white/10 bg-[#070910] px-3.5 py-2 text-sm text-white"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-zinc-300">
              Kontak Admin (Username Telegram @... atau link t.me/...)
            </label>
            <input
              type="text"
              value={adminContact}
              onChange={(e) => setAdminContact(e.target.value)}
              placeholder="@admin_toko atau https://t.me/admin_toko"
              className="w-full rounded-xl border border-white/10 bg-[#070910] px-3.5 py-2 text-sm text-white"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-zinc-300">
              Isi Pesan Tombol Bantuan
            </label>
            <textarea
              rows={3}
              value={helpText}
              onChange={(e) => setHelpText(e.target.value)}
              className="w-full rounded-xl border border-white/10 bg-[#070910] px-3.5 py-2.5 text-sm text-white"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-zinc-300">
              Informasi Tambahan (Footer sambutan)
            </label>
            <textarea
              rows={2}
              value={extraInfo}
              onChange={(e) => setExtraInfo(e.target.value)}
              placeholder="Contoh: Layanan aktif 24 Jam otomatis!"
              className="w-full rounded-xl border border-white/10 bg-[#070910] px-3.5 py-2.5 text-sm text-white"
            />
          </div>

          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 to-blue-600 px-6 py-2.5 text-sm font-semibold text-white shadow-lg shadow-violet-600/25 hover:brightness-110 disabled:opacity-50"
          >
            <Save className="h-4 w-4" />
            {saving ? "Menyimpan..." : "Simpan Tampilan Bot"}
          </button>
        </form>

        {/* Live Telegram Preview */}
        <div className="lg:col-span-5">
          <div className="sticky top-6 rounded-2xl border border-white/10 bg-[#0a0f1d] p-5">
            <div className="flex items-center gap-2.5 border-b border-white/10 pb-3 mb-4">
              <div className="flex h-8 w-8 items-center justify-center rounded-full bg-blue-600">
                <Bot className="h-4 w-4 text-white" />
              </div>
              <div>
                <p className="text-xs font-semibold text-white">Preview Tampilan Telegram</p>
                <p className="text-[11px] text-emerald-400">bot online</p>
              </div>
            </div>

            <div className="rounded-2xl bg-[#162033] p-3 text-xs text-zinc-100 space-y-2.5 shadow-inner">
              {activeImageSrc && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={activeImageSrc}
                  alt="Preview Welcome"
                  className="w-full max-h-48 object-cover rounded-xl"
                />
              )}
              <p className="whitespace-pre-wrap leading-relaxed">
                {welcomeCaption}
                {extraInfo.trim() ? `\n\n${extraInfo.trim()}` : ""}
              </p>
            </div>

            <div className="mt-2 space-y-1.5 text-xs font-semibold text-white">
              <div className="rounded-xl bg-[#1e2b45] py-2.5 text-center border border-white/5">
                {btnStartLabel || "MULAI ORDER"}
              </div>
              <div className="rounded-xl bg-[#1e2b45] py-2.5 text-center border border-white/5">
                {btnCatalogLabel || "DAFTAR APLIKASI TERSEDIA"}
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <div className="rounded-xl bg-[#1e2b45] py-2.5 text-center border border-white/5">
                  {btnHelpLabel || "BANTUAN"}
                </div>
                <div className="rounded-xl bg-[#1e2b45] py-2.5 text-center border border-white/5">
                  {btnAdminLabel || "HUBUNGI ADMIN"}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
