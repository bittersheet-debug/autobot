"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Save, LogOut, ShieldCheck, KeyRound, Clock } from "lucide-react";
import { useToast } from "@/components/ui/ToastProvider";
import { formatDateTimeID } from "@/lib/format";

interface AccountInfo {
  ownerId: number;
  username: string;
  telegramId: string;
  storeName: string;
  durationType: string;
  accessStatus: string;
  startsAt: string;
  expiresAt: string | null;
  keyMasked: string;
  lastUsedAt: string | null;
}

export default function OwnerAccountPage() {
  const router = useRouter();
  const toast = useToast();
  const [account, setAccount] = useState<AccountInfo | null>(null);
  const [logs, setLogs] = useState<
    Array<{
      id: number;
      actor_type: string;
      action: string;
      target_type: string;
      target_id: string;
      ip_address: string;
      created_at: string;
    }>
  >([]);
  const [storeName, setStoreName] = useState("");
  const [telegramId, setTelegramId] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetch("/api/owner/account")
      .then((r) => r.json())
      .then((d) => {
        if (d.account) {
          setAccount(d.account);
          setStoreName(d.account.storeName);
          setTelegramId(d.account.telegramId);
        }
        setLogs(d.logs || []);
      })
      .catch(() => {});
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/owner/account", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ storeName, telegramId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      toast.success("Profil toko diperbarui");
    } catch (err) {
      toast.error("Gagal menyimpan", err instanceof Error ? err.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  const handleLogout = async () => {
    await fetch("/api/auth/owner/logout", { method: "POST" });
    router.replace("/login");
  };

  return (
    <div className="space-y-6 animate-fade-up max-w-4xl">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white">Pengaturan Akun Owner</h1>
          <p className="mt-1 text-sm text-zinc-400">
            Informasi lisensi akses Anda, profil toko, dan riwayat keamanan akun.
          </p>
        </div>
        <button
          onClick={handleLogout}
          className="inline-flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/15 px-4 py-2 text-xs font-semibold text-rose-200 hover:bg-rose-500/25"
        >
          <LogOut className="h-4 w-4" />
          Logout
        </button>
      </div>

      {/* License Status Card */}
      {account && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="rounded-2xl border border-white/10 bg-[#0d111d]/90 p-5">
            <p className="text-xs text-zinc-400 flex items-center gap-1.5">
              <ShieldCheck className="h-4 w-4 text-emerald-400" /> Status Akses
            </p>
            <p className="mt-2 text-lg font-bold text-emerald-300">{account.accessStatus}</p>
            <p className="mt-1 text-xs text-zinc-500">Paket: {account.durationType}</p>
          </div>
          <div className="rounded-2xl border border-white/10 bg-[#0d111d]/90 p-5">
            <p className="text-xs text-zinc-400 flex items-center gap-1.5">
              <KeyRound className="h-4 w-4 text-violet-400" /> ID Akses
            </p>
            <p className="mt-2 text-base font-mono font-bold text-white">{account.keyMasked}</p>
            <p className="mt-1 text-xs text-zinc-500">Username: @{account.username}</p>
          </div>
          <div className="rounded-2xl border border-white/10 bg-[#0d111d]/90 p-5">
            <p className="text-xs text-zinc-400 flex items-center gap-1.5">
              <Clock className="h-4 w-4 text-blue-400" /> Masa Berlaku
            </p>
            <p className="mt-2 text-sm font-semibold text-white">
              {account.expiresAt ? formatDateTimeID(account.expiresAt) : "Permanen (Selamanya)"}
            </p>
            <p className="mt-1 text-xs text-zinc-500">
              Mulai: {formatDateTimeID(account.startsAt)}
            </p>
          </div>
        </div>
      )}

      {/* Profile Update Form */}
      <form
        onSubmit={handleSave}
        className="rounded-2xl border border-white/10 bg-[#0d111d]/90 p-6 space-y-4"
      >
        <h3 className="text-sm font-semibold text-white">Informasi Toko</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="mb-1.5 block text-xs text-zinc-300">Nama Toko</label>
            <input
              type="text"
              required
              value={storeName}
              onChange={(e) => setStoreName(e.target.value)}
              className="w-full rounded-xl border border-white/10 bg-[#070910] px-3.5 py-2.5 text-sm text-white"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs text-zinc-300">ID Telegram Owner</label>
            <input
              type="text"
              value={telegramId}
              onChange={(e) => setTelegramId(e.target.value)}
              className="w-full rounded-xl border border-white/10 bg-[#070910] px-3.5 py-2.5 text-sm text-white"
            />
          </div>
        </div>
        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 to-blue-600 px-5 py-2.5 text-xs font-semibold text-white hover:brightness-110 disabled:opacity-50"
        >
          <Save className="h-4 w-4" />
          {saving ? "Menyimpan..." : "Simpan Perubahan"}
        </button>
      </form>

      {/* Audit Logs */}
      <div className="rounded-2xl border border-white/10 bg-[#0d111d]/90 p-5">
        <h3 className="text-sm font-semibold text-white mb-4">Audit Log Keamanan Akun</h3>
        <div className="space-y-2 text-xs">
          {logs.length === 0 ? (
            <p className="text-zinc-500">Belum ada catatan aktivitas.</p>
          ) : (
            logs.map((l) => (
              <div
                key={l.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/5 bg-[#070910] px-3.5 py-2.5"
              >
                <div>
                  <span className="font-semibold text-white">{l.action}</span>
                  <span className="ml-2 text-zinc-400">
                    ({l.actor_type} · IP: {l.ip_address || "internal"})
                  </span>
                </div>
                <span className="text-zinc-500">{formatDateTimeID(l.created_at)}</span>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
