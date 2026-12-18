"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { KeyRound, Copy, CheckCircle2, UserPlus, Sparkles } from "lucide-react";
import { useToast } from "@/components/ui/ToastProvider";
import { calculateExpiryDate, type AccessDurationType } from "@/lib/access-duration";
import { formatDateID } from "@/lib/format";

export default function AddOwnerPage() {
  const toast = useToast();
  const todayStr = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });

  const [username, setUsername] = useState("");
  const [telegramId, setTelegramId] = useState("");
  const [storeName, setStoreName] = useState("");
  const [notes, setNotes] = useState("");
  const [durationType, setDurationType] = useState<AccessDurationType>("PERBULAN");
  const [startsAt, setStartsAt] = useState(todayStr);
  const [customExpiresAt, setCustomExpiresAt] = useState("");
  const [status, setStatus] = useState<"AKTIF" | "DINONAKTIFKAN" | "PERMANEN">("AKTIF");
  const [submitting, setSubmitting] = useState(false);

  const [createdResult, setCreatedResult] = useState<{
    username: string;
    telegramId: string;
    accessKey: string;
    durationType: string;
    expiresAt: string | null;
    status: string;
  } | null>(null);

  const computedExpiryPreview = useMemo(() => {
    if (durationType === "PERMANEN") return "Selamanya (Permanen)";
    if (customExpiresAt) return formatDateID(new Date(`${customExpiresAt}T23:59:59+07:00`));
    const start = new Date(`${startsAt}T00:00:00+07:00`);
    if (Number.isNaN(start.getTime())) return "-";
    const exp = calculateExpiryDate(start, durationType);
    return exp ? formatDateID(exp) : "-";
  }, [durationType, startsAt, customExpiresAt]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const startIso = new Date(`${startsAt}T00:00:00+07:00`).toISOString();
      const expIso =
        durationType === "PERMANEN"
          ? null
          : customExpiresAt
          ? new Date(`${customExpiresAt}T23:59:59+07:00`).toISOString()
          : undefined;

      const res = await fetch("/api/superadmin/owners", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username: username.trim(),
          telegramId: telegramId.trim(),
          storeName: storeName.trim() || undefined,
          notes: notes.trim(),
          durationType,
          startsAt: startIso,
          expiresAt: expIso,
          status: durationType === "PERMANEN" ? "PERMANEN" : status,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gagal membuat akses owner");

      setCreatedResult(data.owner);
      toast.success("ID Akses Owner Dibuat", `Owner ${data.owner.username} siap login!`);
      setUsername("");
      setTelegramId("");
      setStoreName("");
      setNotes("");
      setCustomExpiresAt("");
    } catch (err) {
      toast.error("Gagal membuat akses", err instanceof Error ? err.message : undefined);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6 animate-fade-up max-w-3xl">
      <div>
        <h1 className="text-2xl font-bold text-white">Tambah Owner &amp; Buat ID Akses</h1>
        <p className="mt-1 text-sm text-zinc-400">
          Sistem akan menghasilkan ID Akses acak yang aman dan menghitung masa berlaku kalender secara otomatis.
        </p>
      </div>

      {createdResult && (
        <div className="rounded-2xl border border-emerald-500/40 bg-emerald-500/10 p-6 space-y-4 animate-fade-up">
          <div className="flex items-center gap-2.5 text-emerald-300 font-bold text-base">
            <CheckCircle2 className="h-5 w-5" />
            Akses Owner Berhasil Dibuat!
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl bg-black/40 p-4 text-xs">
            <div>
              <p className="text-zinc-400">Username Login</p>
              <p className="mt-0.5 font-bold text-white text-sm">{createdResult.username}</p>
            </div>
            <div>
              <p className="text-zinc-400">ID Telegram</p>
              <p className="mt-0.5 font-mono text-zinc-200">{createdResult.telegramId}</p>
            </div>
            <div className="sm:col-span-2">
              <p className="text-zinc-400">ID Akses (Dibuat Otomatis)</p>
              <div className="mt-1 flex items-center gap-2">
                <code className="flex-1 rounded-lg bg-indigo-950/80 border border-indigo-500/40 px-3.5 py-2 font-mono text-base font-bold text-indigo-200">
                  {createdResult.accessKey}
                </code>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(
                      `Username: ${createdResult.username}\nID Akses: ${createdResult.accessKey}`
                    );
                    toast.success("Kredensial Owner disalin");
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-emerald-500"
                >
                  <Copy className="h-4 w-4" /> Salin
                </button>
              </div>
            </div>
            <div>
              <p className="text-zinc-400">Durasi &amp; Status</p>
              <p className="mt-0.5 text-white font-semibold">
                {createdResult.durationType} · {createdResult.status}
              </p>
            </div>
            <div>
              <p className="text-zinc-400">Berakhir</p>
              <p className="mt-0.5 text-white font-semibold">
                {createdResult.expiresAt ? formatDateID(createdResult.expiresAt) : "Permanen"}
              </p>
            </div>
          </div>
          <div className="flex justify-end">
            <Link
              href="/supportdehan/owners"
              className="text-xs font-semibold text-emerald-300 hover:underline"
            >
              Lihat Daftar Owner →
            </Link>
          </div>
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        className="rounded-2xl border border-indigo-500/20 bg-[#090d18]/95 p-6 space-y-5"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-zinc-300">Username</label>
            <input
              type="text"
              required
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="Contoh: tokopremium"
              className="w-full rounded-xl border border-white/10 bg-[#05070e] px-3.5 py-2.5 text-sm text-white focus:border-indigo-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-zinc-300">ID Telegram</label>
            <input
              type="text"
              required
              value={telegramId}
              onChange={(e) => setTelegramId(e.target.value)}
              placeholder="Contoh: 123456789 atau @username"
              className="w-full rounded-xl border border-white/10 bg-[#05070e] px-3.5 py-2.5 text-sm text-white focus:border-indigo-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-zinc-300">
              Nama Toko (Opsional)
            </label>
            <input
              type="text"
              value={storeName}
              onChange={(e) => setStoreName(e.target.value)}
              placeholder="AutoOrder Premium Store"
              className="w-full rounded-xl border border-white/10 bg-[#05070e] px-3.5 py-2.5 text-sm text-white"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-zinc-300">ID Akses</label>
            <div className="flex items-center gap-2 rounded-xl border border-indigo-500/30 bg-indigo-500/10 px-3.5 py-2.5 text-xs text-indigo-200">
              <Sparkles className="h-4 w-4 text-indigo-400 shrink-0" />
              <span>Dibuat otomatis secara acak &amp; aman saat menekan BUAT AKSES</span>
            </div>
          </div>
        </div>

        {/* Duration Selection */}
        <div className="space-y-2">
          <label className="block text-xs font-medium text-zinc-300">Durasi Akses</label>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {(
              [
                {
                  id: "PERBULAN",
                  title: "A. PERBULAN",
                  desc: "Aktif 1 bulan kalender (misal 19 Des → 19 Jan)",
                },
                {
                  id: "PERTAHUN",
                  title: "B. PERTAHUN",
                  desc: "Aktif 1 tahun kalender (misal 19 Des 2026 → 19 Des 2027)",
                },
                {
                  id: "PERMANEN",
                  title: "C. PERMANEN",
                  desc: "Berlaku selamanya selama tidak dinonaktifkan",
                },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  setDurationType(opt.id);
                  if (opt.id === "PERMANEN") setStatus("PERMANEN");
                  else if (status === "PERMANEN") setStatus("AKTIF");
                }}
                className={`rounded-xl border p-3.5 text-left transition ${
                  durationType === opt.id
                    ? "border-indigo-500 bg-indigo-600/20"
                    : "border-white/10 bg-[#05070e] hover:border-white/20"
                }`}
              >
                <p className="text-xs font-bold text-white">{opt.title}</p>
                <p className="mt-1 text-[11px] text-zinc-400">{opt.desc}</p>
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-zinc-300">Tanggal Mulai</label>
            <input
              type="date"
              value={startsAt}
              onChange={(e) => setStartsAt(e.target.value)}
              className="w-full rounded-xl border border-white/10 bg-[#05070e] px-3.5 py-2.5 text-sm text-white"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-zinc-300">
              Tanggal Berakhir ({durationType === "PERMANEN" ? "Selamanya" : "Otomatis / Custom"})
            </label>
            {durationType === "PERMANEN" ? (
              <div className="rounded-xl border border-white/10 bg-[#05070e] px-3.5 py-2.5 text-sm text-indigo-300 font-semibold">
                Selamanya
              </div>
            ) : (
              <input
                type="date"
                value={customExpiresAt}
                onChange={(e) => setCustomExpiresAt(e.target.value)}
                className="w-full rounded-xl border border-white/10 bg-[#05070e] px-3.5 py-2.5 text-sm text-white"
              />
            )}
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-zinc-300">Status Akses</label>
            <select
              value={durationType === "PERMANEN" ? "PERMANEN" : status}
              onChange={(e) =>
                setStatus(e.target.value as "AKTIF" | "DINONAKTIFKAN" | "PERMANEN")
              }
              disabled={durationType === "PERMANEN"}
              className="w-full rounded-xl border border-white/10 bg-[#05070e] px-3.5 py-2.5 text-sm text-white disabled:opacity-60"
            >
              <option value="AKTIF">AKTIF</option>
              <option value="DINONAKTIFKAN">DINONAKTIFKAN</option>
              {durationType === "PERMANEN" && <option value="PERMANEN">PERMANEN</option>}
            </select>
          </div>
        </div>

        <div className="rounded-xl border border-white/10 bg-[#05070e] px-4 py-3 text-xs text-zinc-300 flex items-center justify-between">
          <span>Estimasi Masa Berlaku Berakhir:</span>
          <strong className="text-indigo-300">{computedExpiryPreview}</strong>
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-medium text-zinc-300">Catatan Admin (Opsional)</label>
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Catatan paket atau kontak owner"
            className="w-full rounded-xl border border-white/10 bg-[#05070e] px-3.5 py-2.5 text-sm text-white"
          />
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-purple-600 px-6 py-3 text-sm font-bold text-white shadow-lg shadow-indigo-600/25 hover:brightness-110 disabled:opacity-50"
        >
          {submitting ? (
            "Membuat Akses..."
          ) : (
            <>
              <KeyRound className="h-4 w-4" />
              <UserPlus className="h-4 w-4" />
              BUAT AKSES
            </>
          )}
        </button>
      </form>
    </div>
  );
}
