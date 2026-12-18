"use client";

import React, { useEffect, useState } from "react";
import { Save, Lock } from "lucide-react";
import { useToast } from "@/components/ui/ToastProvider";

export default function WebsiteSettingsPage() {
  const toast = useToast();
  const [siteName, setSiteName] = useState("AutoOrder Portal");
  const [siteTagline, setSiteTagline] = useState("");
  const [loginNotice, setLoginNotice] = useState("");
  const [maintenanceMode, setMaintenanceMode] = useState(false);
  const [autoStopExpiredBots, setAutoStopExpiredBots] = useState(true);
  const [savingGeneral, setSavingGeneral] = useState(false);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [savingPass, setSavingPass] = useState(false);

  useEffect(() => {
    fetch("/api/superadmin/settings")
      .then((r) => r.json())
      .then((d) => {
        const g = d.settings?.general;
        if (g) {
          setSiteName(g.site_name || "AutoOrder Portal");
          setSiteTagline(g.site_tagline || "");
          setLoginNotice(g.login_notice || "");
          setMaintenanceMode(Boolean(g.maintenance_mode));
          setAutoStopExpiredBots(g.auto_stop_expired_bots !== false);
        }
      })
      .catch(() => {});
  }, []);

  const handleSaveGeneral = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingGeneral(true);
    try {
      const res = await fetch("/api/superadmin/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          general: {
            site_name: siteName,
            site_tagline: siteTagline,
            login_notice: loginNotice,
            maintenance_mode: maintenanceMode,
            auto_stop_expired_bots: autoStopExpiredBots,
          },
        }),
      });
      if (!res.ok) throw new Error();
      toast.success("Pengaturan Website disimpan");
    } catch {
      toast.error("Gagal menyimpan pengaturan");
    } finally {
      setSavingGeneral(false);
    }
  };

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPass(true);
    try {
      const res = await fetch("/api/superadmin/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          passwordChange: { currentPassword, newPassword },
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      toast.success("Password Super Admin diperbarui");
      setCurrentPassword("");
      setNewPassword("");
    } catch (err) {
      toast.error("Gagal mengganti password", err instanceof Error ? err.message : undefined);
    } finally {
      setSavingPass(false);
    }
  };

  return (
    <div className="space-y-6 animate-fade-up max-w-3xl">
      <div>
        <h1 className="text-2xl font-bold text-white">Pengaturan Website</h1>
        <p className="mt-1 text-sm text-zinc-400">
          Konfigurasi identitas portal, mode pemeliharaan, kebijakan bot kedaluwarsa, dan keamanan Super Admin.
        </p>
      </div>

      <form
        onSubmit={handleSaveGeneral}
        className="rounded-2xl border border-indigo-500/20 bg-[#090d18]/95 p-6 space-y-4"
      >
        <h3 className="text-sm font-semibold text-white">Identitas &amp; Kebijakan Sistem</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="mb-1.5 block text-xs text-zinc-300">Nama Website</label>
            <input
              type="text"
              required
              value={siteName}
              onChange={(e) => setSiteName(e.target.value)}
              className="w-full rounded-xl border border-white/10 bg-[#05070e] px-3.5 py-2.5 text-sm text-white"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs text-zinc-300">Tagline</label>
            <input
              type="text"
              value={siteTagline}
              onChange={(e) => setSiteTagline(e.target.value)}
              className="w-full rounded-xl border border-white/10 bg-[#05070e] px-3.5 py-2.5 text-sm text-white"
            />
          </div>
        </div>

        <div>
          <label className="mb-1.5 block text-xs text-zinc-300">
            Pengumuman di Halaman Login Owner (Opsional)
          </label>
          <input
            type="text"
            value={loginNotice}
            onChange={(e) => setLoginNotice(e.target.value)}
            placeholder="Contoh: Hubungi @supportdehan untuk perpanjangan akses"
            className="w-full rounded-xl border border-white/10 bg-[#05070e] px-3.5 py-2.5 text-sm text-white"
          />
        </div>

        <div className="space-y-2.5 pt-1 text-xs text-zinc-300">
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={autoStopExpiredBots}
              onChange={(e) => setAutoStopExpiredBots(e.target.checked)}
              className="rounded border-white/20 bg-black text-indigo-600"
            />
            Otomatis hentikan Telegram Bot milik Owner saat masa akses kedaluwarsa
          </label>
          <label className="flex items-center gap-2 cursor-pointer text-amber-300">
            <input
              type="checkbox"
              checked={maintenanceMode}
              onChange={(e) => setMaintenanceMode(e.target.checked)}
              className="rounded border-white/20 bg-black text-amber-500"
            />
            Aktifkan Mode Pemeliharaan (menahan login Owner sementara)
          </label>
        </div>

        <button
          type="submit"
          disabled={savingGeneral}
          className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
        >
          <Save className="h-4 w-4" />
          {savingGeneral ? "Menyimpan..." : "Simpan Pengaturan Website"}
        </button>
      </form>

      <form
        onSubmit={handlePasswordChange}
        className="rounded-2xl border border-white/10 bg-[#090d18]/95 p-6 space-y-4"
      >
        <h3 className="text-sm font-semibold text-white flex items-center gap-2">
          <Lock className="h-4 w-4 text-amber-400" />
          Ubah Password Super Admin SUPPORTDEHAN
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="mb-1.5 block text-xs text-zinc-300">Password Saat Ini</label>
            <input
              type="password"
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="w-full rounded-xl border border-white/10 bg-[#05070e] px-3.5 py-2.5 text-sm text-white"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs text-zinc-300">Password Baru (min. 8 karakter)</label>
            <input
              type="password"
              required
              minLength={8}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="w-full rounded-xl border border-white/10 bg-[#05070e] px-3.5 py-2.5 text-sm text-white"
            />
          </div>
        </div>
        <button
          type="submit"
          disabled={savingPass}
          className="rounded-xl border border-amber-500/30 bg-amber-500/15 px-5 py-2.5 text-xs font-semibold text-amber-200 hover:bg-amber-500/25 disabled:opacity-50"
        >
          {savingPass ? "Memperbarui..." : "Update Password Admin"}
        </button>
      </form>
    </div>
  );
}
