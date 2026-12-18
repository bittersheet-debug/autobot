"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Search,
  UserPlus,
  Eye,
  EyeOff,
  Copy,
  Pencil,
  CalendarPlus,
  Power,
  RefreshCw,
  Trash2,
  Activity,
} from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/ToastProvider";
import { useRealtime } from "@/components/RealtimeProvider";
import { formatDateID, formatDateTimeID, formatRupiah } from "@/lib/format";

export interface OwnerRow {
  id: number;
  username: string;
  telegramId: string;
  storeName: string;
  notes: string;
  createdAt: string;
  accessKey: string;
  keyMasked: string;
  durationType: "PERBULAN" | "PERTAHUN" | "PERMANEN";
  startsAt: string;
  expiresAt: string | null;
  status: "AKTIF" | "KEDALUWARSA" | "DINONAKTIFKAN" | "PERMANEN";
  isActive: boolean;
  botStatus: string;
  botUsername: string;
  productCount: number;
  orderCount: number;
}

const STATUS_STYLE: Record<string, string> = {
  AKTIF: "bg-emerald-500/20 text-emerald-300 border border-emerald-500/30",
  PERMANEN: "bg-indigo-500/20 text-indigo-300 border border-indigo-500/30",
  KEDALUWARSA: "bg-amber-500/20 text-amber-300 border border-amber-500/30",
  DINONAKTIFKAN: "bg-rose-500/20 text-rose-300 border border-rose-500/30",
};

export function OwnersTableClient({
  filter,
  title,
  subtitle,
  accessFocused = false,
}: {
  filter: "all" | "active" | "expired";
  title: string;
  subtitle: string;
  accessFocused?: boolean;
}) {
  const toast = useToast();
  const { subscribe } = useRealtime();
  const [owners, setOwners] = useState<OwnerRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState("");
  const [revealed, setRevealed] = useState<Record<number, boolean>>({});

  // Modals
  const [editTarget, setEditTarget] = useState<OwnerRow | null>(null);
  const [durationTarget, setDurationTarget] = useState<OwnerRow | null>(null);
  const [extendDurationType, setExtendDurationType] = useState<"PERBULAN" | "PERTAHUN" | "PERMANEN">("PERBULAN");
  const [activityTarget, setActivityTarget] = useState<{
    owner: { username: string; telegram_id: string; store_name: string; bot_status: string };
    stats: { products: number; orders: number; revenue: number; customers: number };
    logs: Array<{ id: number; action: string; actor_type: string; created_at: string }>;
  } | null>(null);

  const load = useCallback(async () => {
    const params = new URLSearchParams({ filter });
    if (q.trim()) params.set("q", q.trim());
    try {
      const res = await fetch(`/api/superadmin/owners?${params.toString()}`);
      if (res.ok) {
        const d = await res.json();
        setOwners(d.owners || []);
      }
    } finally {
      setLoading(false);
    }
  }, [filter, q]);

  useEffect(() => {
    load();
    return subscribe(["owner:created", "owner:updated", "owner:deleted", "bot:status"], load);
  }, [load, subscribe]);

  const copyKey = (key: string) => {
    navigator.clipboard.writeText(key);
    toast.success("ID Akses disalin ke clipboard");
  };

  const handleAccessAction = async (
    ownerId: number,
    action: "EXTEND" | "CHANGE_DURATION" | "DISABLE" | "ENABLE" | "REGENERATE_KEY",
    durationType?: "PERBULAN" | "PERTAHUN" | "PERMANEN"
  ) => {
    try {
      const res = await fetch(`/api/superadmin/owners/${ownerId}/access`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, durationType }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      if (data.newAccessKey) {
        toast.success("ID Akses Baru Dibuat", `ID Baru: ${data.newAccessKey}`);
      } else {
        toast.success("Status Akses Diperbarui");
      }
      setDurationTarget(null);
      load();
    } catch (err) {
      toast.error("Gagal memperbarui akses", err instanceof Error ? err.message : undefined);
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTarget) return;
    try {
      const res = await fetch(`/api/superadmin/owners/${editTarget.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username: editTarget.username,
          telegramId: editTarget.telegramId,
          storeName: editTarget.storeName,
          notes: editTarget.notes,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      toast.success("Data Owner diperbarui");
      setEditTarget(null);
      load();
    } catch (err) {
      toast.error("Gagal menyimpan", err instanceof Error ? err.message : undefined);
    }
  };

  const handleDelete = async (o: OwnerRow) => {
    if (!confirm(`Hapus Owner "${o.username}" dan cabut seluruh akses serta bot-nya?`)) return;
    const res = await fetch(`/api/superadmin/owners/${o.id}`, { method: "DELETE" });
    if (res.ok) {
      toast.success("Owner & akses dihapus");
      load();
    } else {
      toast.error("Gagal menghapus Owner");
    }
  };

  const openActivity = async (o: OwnerRow) => {
    const res = await fetch(`/api/superadmin/owners/${o.id}/activity`);
    if (res.ok) {
      setActivityTarget(await res.json());
    }
  };

  return (
    <div className="space-y-6 animate-fade-up">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white">{title}</h1>
          <p className="mt-1 text-sm text-zinc-400">{subtitle}</p>
        </div>
        <Link
          href="/supportdehan/owners/new"
          className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-purple-600 px-4 py-2.5 text-xs font-semibold text-white shadow-lg shadow-indigo-600/25 hover:brightness-110"
        >
          <UserPlus className="h-4 w-4" />
          Tambah Owner
        </Link>
      </div>

      {/* Search */}
      <div className="relative max-w-md">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-zinc-500" />
        <input
          type="text"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Cari username, ID Telegram, atau ID Akses..."
          className="w-full rounded-xl border border-white/10 bg-[#090d18] pl-10 pr-4 py-2.5 text-xs text-white focus:border-indigo-500 focus:outline-none"
        />
      </div>

      {/* Table */}
      <div className="overflow-x-auto rounded-2xl border border-indigo-500/20 bg-[#090d18]/95">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-white/10 text-zinc-400 bg-white/[0.02]">
              <th className="px-3 py-3">Username</th>
              <th className="px-3 py-3">ID Telegram</th>
              <th className="px-3 py-3">ID Akses</th>
              <th className="px-3 py-3">Dibuat</th>
              <th className="px-3 py-3">Durasi</th>
              <th className="px-3 py-3">Kedaluwarsa</th>
              <th className="px-3 py-3">Status</th>
              {!accessFocused && <th className="px-3 py-3">Bot</th>}
              <th className="px-3 py-3 text-right">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/5">
            {loading ? (
              <tr>
                <td colSpan={9} className="px-3 py-10 text-center text-zinc-500">
                  Memuat data Owner...
                </td>
              </tr>
            ) : owners.length === 0 ? (
              <tr>
                <td colSpan={9} className="px-3 py-10 text-center text-zinc-500">
                  Tidak ada data Owner pada filter ini.
                </td>
              </tr>
            ) : (
              owners.map((o) => {
                const isShown = !!revealed[o.id];
                return (
                  <tr key={o.id} className="hover:bg-white/[0.02]">
                    <td className="px-3 py-3">
                      <p className="font-semibold text-white whitespace-nowrap">{o.username}</p>
                      <p className="text-[11px] text-zinc-500 truncate max-w-[130px]">{o.storeName}</p>
                    </td>
                    <td className="px-3 py-3 font-mono text-zinc-300 whitespace-nowrap">{o.telegramId}</td>
                    <td className="px-3 py-3">
                      <div className="flex items-center gap-1 whitespace-nowrap">
                        <code className="whitespace-nowrap rounded bg-black/50 px-2 py-1 font-mono text-[11px] text-indigo-300">
                          {isShown ? o.accessKey : o.keyMasked}
                        </code>
                        <button
                          onClick={() => setRevealed((p) => ({ ...p, [o.id]: !p[o.id] }))}
                          className="rounded p-1 text-zinc-400 hover:bg-white/10 hover:text-white"
                          title={isShown ? "Sembunyikan" : "Lihat ID Akses"}
                        >
                          {isShown ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                        </button>
                        <button
                          onClick={() => copyKey(o.accessKey)}
                          className="rounded p-1 text-zinc-400 hover:bg-white/10 hover:text-white"
                          title="Salin ID Akses"
                        >
                          <Copy className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                    <td className="px-3 py-3 text-zinc-400 whitespace-nowrap">
                      {formatDateID(o.createdAt)}
                    </td>
                    <td className="px-3 py-3 font-medium text-zinc-200 whitespace-nowrap">{o.durationType}</td>
                    <td className="px-3 py-3 text-zinc-300 whitespace-nowrap">
                      {o.durationType === "PERMANEN"
                        ? "Selamanya"
                        : formatDateID(o.expiresAt)}
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap">
                      <span
                        className={`inline-flex rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                          STATUS_STYLE[o.status] || "bg-zinc-700 text-zinc-200"
                        }`}
                      >
                        {o.status}
                      </span>
                    </td>
                    {!accessFocused && (
                      <td className="px-3 py-3 whitespace-nowrap">
                        <span
                          className={`text-[11px] font-semibold ${
                            o.botStatus === "ONLINE" ? "text-emerald-400" : "text-zinc-500"
                          }`}
                        >
                          {o.botStatus}
                        </span>
                      </td>
                    )}
                    <td className="px-3 py-3">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          onClick={() => {
                            setDurationTarget(o);
                            setExtendDurationType(o.durationType);
                          }}
                          className="rounded-lg border border-indigo-500/30 bg-indigo-500/10 p-1.5 text-indigo-300 hover:bg-indigo-500/20"
                          title="Perpanjang / Ubah Durasi"
                        >
                          <CalendarPlus className="h-3.5 w-3.5" />
                        </button>
                        <button
                          onClick={() =>
                            handleAccessAction(
                              o.id,
                              o.status === "DINONAKTIFKAN" || o.status === "KEDALUWARSA"
                                ? "ENABLE"
                                : "DISABLE"
                            )
                          }
                          className={`rounded-lg border p-1.5 ${
                            o.isActive
                              ? "border-amber-500/30 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20"
                              : "border-emerald-500/30 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20"
                          }`}
                          title={o.isActive ? "Nonaktifkan Akses" : "Aktifkan Kembali"}
                        >
                          <Power className="h-3.5 w-3.5" />
                        </button>
                        <button
                          onClick={() => {
                            if (confirm(`Buat ulang ID Akses untuk ${o.username}? ID lama akan langsung tidak berlaku.`)) {
                              handleAccessAction(o.id, "REGENERATE_KEY");
                            }
                          }}
                          className="rounded-lg border border-white/10 p-1.5 text-zinc-300 hover:bg-white/10"
                          title="Regenerate ID Akses"
                        >
                          <RefreshCw className="h-3.5 w-3.5" />
                        </button>
                        <button
                          onClick={() => setEditTarget({ ...o })}
                          className="rounded-lg border border-white/10 p-1.5 text-zinc-300 hover:bg-white/10"
                          title="Edit Data Owner"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          onClick={() => openActivity(o)}
                          className="rounded-lg border border-white/10 p-1.5 text-zinc-300 hover:bg-white/10"
                          title="Lihat Aktivitas Owner"
                        >
                          <Activity className="h-3.5 w-3.5" />
                        </button>
                        <button
                          onClick={() => handleDelete(o)}
                          className="rounded-lg border border-rose-500/25 bg-rose-500/10 p-1.5 text-rose-300 hover:bg-rose-500/20"
                          title="Hapus Akses"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Edit Owner Modal */}
      <Modal
        open={!!editTarget}
        onClose={() => setEditTarget(null)}
        title="Edit Data Owner"
        maxWidth="max-w-md"
      >
        {editTarget && (
          <form onSubmit={handleSaveEdit} className="space-y-4">
            <div>
              <label className="mb-1 block text-xs text-zinc-300">Username</label>
              <input
                type="text"
                required
                value={editTarget.username}
                onChange={(e) => setEditTarget({ ...editTarget, username: e.target.value })}
                className="w-full rounded-xl border border-white/10 bg-[#05070e] px-3.5 py-2 text-sm text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-zinc-300">ID Telegram</label>
              <input
                type="text"
                required
                value={editTarget.telegramId}
                onChange={(e) => setEditTarget({ ...editTarget, telegramId: e.target.value })}
                className="w-full rounded-xl border border-white/10 bg-[#05070e] px-3.5 py-2 text-sm text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-zinc-300">Nama Toko</label>
              <input
                type="text"
                required
                value={editTarget.storeName}
                onChange={(e) => setEditTarget({ ...editTarget, storeName: e.target.value })}
                className="w-full rounded-xl border border-white/10 bg-[#05070e] px-3.5 py-2 text-sm text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-zinc-300">Catatan</label>
              <textarea
                rows={2}
                value={editTarget.notes}
                onChange={(e) => setEditTarget({ ...editTarget, notes: e.target.value })}
                className="w-full rounded-xl border border-white/10 bg-[#05070e] px-3.5 py-2 text-sm text-white"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditTarget(null)}
                className="rounded-xl border border-white/10 px-4 py-2 text-xs text-zinc-300"
              >
                Batal
              </button>
              <button
                type="submit"
                className="rounded-xl bg-indigo-600 px-5 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
              >
                Simpan
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Extend / Change Duration Modal */}
      <Modal
        open={!!durationTarget}
        onClose={() => setDurationTarget(null)}
        title={`Kelola Durasi: ${durationTarget?.username || ""}`}
        maxWidth="max-w-md"
      >
        {durationTarget && (
          <div className="space-y-4 text-xs">
            <div className="rounded-xl border border-white/10 bg-[#05070e] p-3.5 space-y-1">
              <p className="text-zinc-400">
                Durasi saat ini: <strong className="text-white">{durationTarget.durationType}</strong>
              </p>
              <p className="text-zinc-400">
                Berakhir:{" "}
                <strong className="text-white">
                  {durationTarget.expiresAt ? formatDateID(durationTarget.expiresAt) : "Permanen"}
                </strong>
              </p>
            </div>

            <div>
              <label className="mb-1.5 block font-medium text-zinc-300">Pilih Paket Durasi</label>
              <select
                value={extendDurationType}
                onChange={(e) =>
                  setExtendDurationType(e.target.value as "PERBULAN" | "PERTAHUN" | "PERMANEN")
                }
                className="w-full rounded-xl border border-white/10 bg-[#05070e] px-3.5 py-2.5 text-sm text-white"
              >
                <option value="PERBULAN">PERBULAN (1 Bulan Kalender)</option>
                <option value="PERTAHUN">PERTAHUN (1 Tahun Kalender)</option>
                <option value="PERMANEN">PERMANEN (Selamanya)</option>
              </select>
            </div>

            <div className="flex flex-wrap justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() =>
                  handleAccessAction(durationTarget.id, "CHANGE_DURATION", extendDurationType)
                }
                className="rounded-xl border border-white/15 bg-white/5 px-4 py-2 font-semibold text-white hover:bg-white/10"
              >
                Set Durasi Baru (Mulai Hari Ini)
              </button>
              <button
                type="button"
                onClick={() => handleAccessAction(durationTarget.id, "EXTEND", extendDurationType)}
                className="rounded-xl bg-indigo-600 px-5 py-2 font-semibold text-white hover:bg-indigo-500"
              >
                Perpanjang Akses
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Activity Modal */}
      <Modal
        open={!!activityTarget}
        onClose={() => setActivityTarget(null)}
        title={`Aktivitas Owner: ${activityTarget?.owner.username || ""}`}
        maxWidth="max-w-2xl"
      >
        {activityTarget && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="rounded-xl border border-white/10 bg-[#05070e] p-3">
                <p className="text-zinc-500">Produk</p>
                <p className="mt-1 text-base font-bold text-white">{activityTarget.stats.products}</p>
              </div>
              <div className="rounded-xl border border-white/10 bg-[#05070e] p-3">
                <p className="text-zinc-500">Pesanan</p>
                <p className="mt-1 text-base font-bold text-white">{activityTarget.stats.orders}</p>
              </div>
              <div className="rounded-xl border border-white/10 bg-[#05070e] p-3">
                <p className="text-zinc-500">Omzet</p>
                <p className="mt-1 text-base font-bold text-emerald-300">
                  {formatRupiah(activityTarget.stats.revenue)}
                </p>
              </div>
              <div className="rounded-xl border border-white/10 bg-[#05070e] p-3">
                <p className="text-zinc-500">Pelanggan Bot</p>
                <p className="mt-1 text-base font-bold text-white">{activityTarget.stats.customers}</p>
              </div>
            </div>

            <div className="max-h-72 overflow-y-auto divide-y divide-white/5 rounded-xl border border-white/10 bg-[#05070e]">
              {activityTarget.logs.length === 0 ? (
                <p className="p-6 text-center text-zinc-500">Belum ada catatan aktivitas.</p>
              ) : (
                activityTarget.logs.map((l) => (
                  <div key={l.id} className="flex items-center justify-between px-3.5 py-2.5">
                    <div>
                      <span className="font-semibold text-white">{l.action}</span>
                      <span className="ml-2 text-zinc-500">({l.actor_type})</span>
                    </div>
                    <span className="text-zinc-400">{formatDateTimeID(l.created_at)}</span>
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
