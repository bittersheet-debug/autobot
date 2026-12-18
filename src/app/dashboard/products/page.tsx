"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Plus,
  Search,
  Pencil,
  Layers,
  Trash2,
  Eye,
  History,
  EyeOff,
} from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { StockAddModal } from "@/components/StockAddModal";
import { useToast } from "@/components/ui/ToastProvider";
import { useRealtime } from "@/components/RealtimeProvider";
import { formatDateTimeID, formatRupiah } from "@/lib/format";

interface ProductRow {
  id: number;
  categoryId: number;
  categoryName: string;
  name: string;
  durationLabel: string;
  sortNumber: number;
  price: number;
  snkRules: string;
  isActive: boolean;
  stock: number;
  soldCount: number;
  statusLabel: string;
}

interface CategoryOpt {
  id: number;
  name: string;
}

export default function ProductsListPage() {
  const toast = useToast();
  const { subscribe } = useRealtime();
  const [products, setProducts] = useState<ProductRow[]>([]);
  const [categories, setCategories] = useState<CategoryOpt[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [catFilter, setCatFilter] = useState("ALL");

  // Modals
  const [editItem, setEditItem] = useState<ProductRow | null>(null);
  const [stockTarget, setStockTarget] = useState<ProductRow | null>(null);
  const [detailTarget, setDetailTarget] = useState<{
    product: ProductRow;
    accounts: Array<{ id: number; username: string; password: string; notes: string; status: string }>;
    revealed: boolean;
  } | null>(null);
  const [salesTarget, setSalesTarget] = useState<{
    product: ProductRow;
    sales: Array<{
      id: number;
      order_code: string;
      buyer_name: string;
      total_amount: number;
      payment_status: string;
      created_at: string;
    }>;
  } | null>(null);

  const load = useCallback(async () => {
    try {
      const [pRes, cRes] = await Promise.all([
        fetch("/api/owner/products"),
        fetch("/api/owner/categories"),
      ]);
      if (pRes.ok) {
        const d = await pRes.json();
        setProducts(d.products || []);
      }
      if (cRes.ok) {
        const d = await cRes.json();
        setCategories(d.categories || []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
    return subscribe(["product:updated", "stock:updated", "category:updated"], load);
  }, [load, subscribe]);

  const filtered = products.filter((p) => {
    if (catFilter !== "ALL" && p.categoryId !== Number(catFilter)) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      return (
        p.name.toLowerCase().includes(q) ||
        p.categoryName.toLowerCase().includes(q) ||
        p.durationLabel.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const openDetail = async (p: ProductRow, reveal = false) => {
    const res = await fetch(`/api/owner/products/${p.id}${reveal ? "?reveal=1" : ""}`);
    const data = await res.json();
    if (res.ok) {
      setDetailTarget({ product: p, accounts: data.accounts || [], revealed: reveal });
    }
  };

  const openSales = async (p: ProductRow) => {
    const res = await fetch(`/api/owner/products/${p.id}/sales`);
    const data = await res.json();
    if (res.ok) {
      setSalesTarget({ product: p, sales: data.sales || [] });
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editItem) return;
    try {
      const res = await fetch(`/api/owner/products/${editItem.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: editItem.name,
          durationLabel: editItem.durationLabel,
          categoryId: editItem.categoryId,
          sortNumber: Number(editItem.sortNumber),
          price: Number(editItem.price),
          snkRules: editItem.snkRules,
          isActive: editItem.isActive,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      toast.success("Produk diperbarui", "Harga dan info produk di Bot Telegram ikut berubah.");
      setEditItem(null);
      load();
    } catch (err) {
      toast.error("Gagal mengedit", err instanceof Error ? err.message : undefined);
    }
  };

  const handleDelete = async (p: ProductRow) => {
    if (!confirm(`Hapus produk "${p.name} (${p.durationLabel})"?`)) return;
    const res = await fetch(`/api/owner/products/${p.id}`, { method: "DELETE" });
    if (res.ok) {
      toast.success("Produk dihapus");
      load();
    } else {
      toast.error("Gagal menghapus produk");
    }
  };

  return (
    <div className="space-y-6 animate-fade-up">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white">Daftar Barang</h1>
          <p className="mt-1 text-sm text-zinc-400">
            Kelola seluruh produk, harga, stok, dan riwayat penjualan per produk.
          </p>
        </div>
        <Link
          href="/dashboard/products/new"
          className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 to-blue-600 px-4 py-2.5 text-xs font-semibold text-white shadow-lg shadow-violet-600/25 hover:brightness-110"
        >
          <Plus className="h-4 w-4" />
          Tambah Barang
        </Link>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-zinc-500" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari nama barang, kategori, atau durasi..."
            className="w-full rounded-xl border border-white/10 bg-[#0d111d] pl-10 pr-4 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:border-violet-500 focus:outline-none"
          />
        </div>
        <select
          value={catFilter}
          onChange={(e) => setCatFilter(e.target.value)}
          className="rounded-xl border border-white/10 bg-[#0d111d] px-4 py-2.5 text-sm text-white focus:border-violet-500 focus:outline-none"
        >
          <option value="ALL">Semua Kategori</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </div>

      {/* Table */}
      <div className="overflow-x-auto rounded-2xl border border-white/10 bg-[#0d111d]/90">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-white/10 text-zinc-400 bg-white/[0.02]">
              <th className="px-4 py-3.5 font-semibold">Nomor</th>
              <th className="px-4 py-3.5 font-semibold">Nama Barang</th>
              <th className="px-4 py-3.5 font-semibold">Kategori</th>
              <th className="px-4 py-3.5 font-semibold">Durasi</th>
              <th className="px-4 py-3.5 font-semibold">Harga</th>
              <th className="px-4 py-3.5 font-semibold">Stok</th>
              <th className="px-4 py-3.5 font-semibold">Status</th>
              <th className="px-4 py-3.5 font-semibold text-right">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/5">
            {loading ? (
              <tr>
                <td colSpan={8} className="px-4 py-10 text-center text-zinc-500">
                  Memuat daftar barang...
                </td>
              </tr>
            ) : filtered.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-4 py-10 text-center text-zinc-500">
                  Belum ada produk yang sesuai filter.
                </td>
              </tr>
            ) : (
              filtered.map((p) => (
                <tr key={p.id} className="hover:bg-white/[0.02] transition">
                  <td className="px-4 py-3.5 font-mono text-zinc-300">#{p.sortNumber}</td>
                  <td className="px-4 py-3.5 font-semibold text-white">{p.name}</td>
                  <td className="px-4 py-3.5 text-zinc-300">{p.categoryName}</td>
                  <td className="px-4 py-3.5 text-zinc-300">{p.durationLabel}</td>
                  <td className="px-4 py-3.5 font-semibold text-violet-300">
                    {formatRupiah(p.price)}
                  </td>
                  <td className="px-4 py-3.5 font-semibold text-white">{p.stock} Stok</td>
                  <td className="px-4 py-3.5">
                    <span
                      className={`inline-flex rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                        p.statusLabel === "TERSEDIA"
                          ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/30"
                          : p.statusLabel === "HABIS"
                          ? "bg-rose-500/20 text-rose-300 border border-rose-500/30"
                          : "bg-zinc-700/40 text-zinc-300"
                      }`}
                    >
                      {p.statusLabel}
                    </span>
                  </td>
                  <td className="px-4 py-3.5">
                    <div className="flex items-center justify-end gap-1.5">
                      <button
                        onClick={() => setStockTarget(p)}
                        className="rounded-lg border border-violet-500/30 bg-violet-500/10 px-2.5 py-1.5 text-[11px] font-medium text-violet-200 hover:bg-violet-500/20 inline-flex items-center gap-1"
                        title="Tambah Stok"
                      >
                        <Layers className="h-3.5 w-3.5" />
                        Stok
                      </button>
                      <button
                        onClick={() => setEditItem({ ...p })}
                        className="rounded-lg border border-white/10 p-1.5 text-zinc-300 hover:bg-white/10"
                        title="Edit Produk"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        onClick={() => openDetail(p, false)}
                        className="rounded-lg border border-white/10 p-1.5 text-zinc-300 hover:bg-white/10"
                        title="Lihat Detail"
                      >
                        <Eye className="h-3.5 w-3.5" />
                      </button>
                      <button
                        onClick={() => openSales(p)}
                        className="rounded-lg border border-white/10 p-1.5 text-zinc-300 hover:bg-white/10"
                        title="Lihat Riwayat Penjualan"
                      >
                        <History className="h-3.5 w-3.5" />
                      </button>
                      <button
                        onClick={() => handleDelete(p)}
                        className="rounded-lg border border-rose-500/25 bg-rose-500/10 p-1.5 text-rose-300 hover:bg-rose-500/20"
                        title="Hapus"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Add Stock Modal */}
      {stockTarget && (
        <StockAddModal
          open={!!stockTarget}
          onClose={() => setStockTarget(null)}
          productId={stockTarget.id}
          productName={`${stockTarget.name} (${stockTarget.durationLabel})`}
          onSuccess={load}
        />
      )}

      {/* Edit Product Modal */}
      <Modal
        open={!!editItem}
        onClose={() => setEditItem(null)}
        title="Edit Produk"
        maxWidth="max-w-lg"
      >
        {editItem && (
          <form onSubmit={handleSaveEdit} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs text-zinc-300">Nama Barang</label>
                <input
                  type="text"
                  required
                  value={editItem.name}
                  onChange={(e) => setEditItem({ ...editItem, name: e.target.value })}
                  className="w-full rounded-xl border border-white/10 bg-[#070910] px-3 py-2 text-sm text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-zinc-300">Durasi</label>
                <input
                  type="text"
                  required
                  value={editItem.durationLabel}
                  onChange={(e) => setEditItem({ ...editItem, durationLabel: e.target.value })}
                  className="w-full rounded-xl border border-white/10 bg-[#070910] px-3 py-2 text-sm text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-zinc-300">Kategori</label>
                <select
                  value={editItem.categoryId}
                  onChange={(e) =>
                    setEditItem({ ...editItem, categoryId: Number(e.target.value) })
                  }
                  className="w-full rounded-xl border border-white/10 bg-[#070910] px-3 py-2 text-sm text-white"
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs text-zinc-300">Nomor Barang</label>
                <input
                  type="number"
                  min={1}
                  value={editItem.sortNumber}
                  onChange={(e) =>
                    setEditItem({ ...editItem, sortNumber: Number(e.target.value) })
                  }
                  className="w-full rounded-xl border border-white/10 bg-[#070910] px-3 py-2 text-sm text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-zinc-300">Harga (Rp)</label>
                <input
                  type="number"
                  min={0}
                  value={editItem.price}
                  onChange={(e) => setEditItem({ ...editItem, price: Number(e.target.value) })}
                  className="w-full rounded-xl border border-white/10 bg-[#070910] px-3 py-2 text-sm text-white"
                />
              </div>
              <div className="flex items-end pb-1">
                <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editItem.isActive}
                    onChange={(e) => setEditItem({ ...editItem, isActive: e.target.checked })}
                    className="rounded border-white/20 bg-black text-violet-600"
                  />
                  Tampilkan di Bot Telegram
                </label>
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs text-zinc-300">SNK / Rules</label>
              <textarea
                rows={4}
                value={editItem.snkRules}
                onChange={(e) => setEditItem({ ...editItem, snkRules: e.target.value })}
                className="w-full rounded-xl border border-white/10 bg-[#070910] px-3 py-2 text-sm text-white"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditItem(null)}
                className="rounded-xl border border-white/10 px-4 py-2 text-xs text-zinc-300"
              >
                Batal
              </button>
              <button
                type="submit"
                className="rounded-xl bg-violet-600 px-5 py-2 text-xs font-semibold text-white hover:bg-violet-500"
              >
                Simpan Perubahan
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Product Detail Modal */}
      <Modal
        open={!!detailTarget}
        onClose={() => setDetailTarget(null)}
        title={detailTarget ? `${detailTarget.product.name} (${detailTarget.product.durationLabel})` : "Detail"}
        subtitle={detailTarget ? `Kategori: ${detailTarget.product.categoryName} · Harga: ${formatRupiah(detailTarget.product.price)}` : ""}
        maxWidth="max-w-2xl"
      >
        {detailTarget && (
          <div className="space-y-4 text-xs">
            <div className="rounded-xl border border-white/10 bg-[#070910] p-3.5">
              <p className="font-semibold text-zinc-300 mb-1">SNK / Rules:</p>
              <p className="whitespace-pre-wrap text-zinc-400">
                {detailTarget.product.snkRules || "Tidak ada SNK khusus."}
              </p>
            </div>

            <div className="flex items-center justify-between">
              <p className="font-semibold text-white">
                Daftar Akun Stok ({detailTarget.accounts.length})
              </p>
              <button
                onClick={() => openDetail(detailTarget.product, !detailTarget.revealed)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-3 py-1.5 text-[11px] text-zinc-300 hover:bg-white/10"
              >
                {detailTarget.revealed ? (
                  <>
                    <EyeOff className="h-3.5 w-3.5" /> Sembunyikan Password
                  </>
                ) : (
                  <>
                    <Eye className="h-3.5 w-3.5" /> Tampilkan Password
                  </>
                )}
              </button>
            </div>

            <div className="max-h-64 overflow-y-auto divide-y divide-white/5 rounded-xl border border-white/10 bg-[#070910]">
              {detailTarget.accounts.length === 0 ? (
                <p className="p-4 text-center text-zinc-500">Belum ada stok akun.</p>
              ) : (
                detailTarget.accounts.map((acc) => (
                  <div key={acc.id} className="flex items-center justify-between px-3.5 py-2.5">
                    <div className="font-mono">
                      <span className="text-white">{acc.username}</span>
                      <span className="text-zinc-500"> / </span>
                      <span className="text-violet-300">{acc.password}</span>
                      {acc.notes && <span className="ml-2 text-zinc-500">({acc.notes})</span>}
                    </div>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                        acc.status === "available"
                          ? "bg-emerald-500/20 text-emerald-300"
                          : "bg-zinc-700/60 text-zinc-300"
                      }`}
                    >
                      {acc.status === "available" ? "TERSEDIA" : "TERJUAL"}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* Product Sales Modal */}
      <Modal
        open={!!salesTarget}
        onClose={() => setSalesTarget(null)}
        title="Riwayat Penjualan Produk"
        subtitle={salesTarget ? `${salesTarget.product.name} (${salesTarget.product.durationLabel})` : ""}
        maxWidth="max-w-2xl"
      >
        {salesTarget && (
          <div className="space-y-2 text-xs">
            {salesTarget.sales.length === 0 ? (
              <p className="py-8 text-center text-zinc-500">Belum ada riwayat penjualan untuk produk ini.</p>
            ) : (
              <div className="divide-y divide-white/5 rounded-xl border border-white/10 bg-[#070910]">
                {salesTarget.sales.map((s) => (
                  <div key={s.id} className="flex items-center justify-between px-4 py-3">
                    <div>
                      <p className="font-semibold text-white">
                        {s.order_code} · {s.buyer_name}
                      </p>
                      <p className="text-zinc-500">{formatDateTimeID(s.created_at)}</p>
                    </div>
                    <div className="text-right">
                      <p className="font-semibold text-white">{formatRupiah(s.total_amount)}</p>
                      <span className="text-[11px] text-zinc-400">{s.payment_status}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
