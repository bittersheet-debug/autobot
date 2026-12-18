"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Plus, Trash2, Eye, EyeOff } from "lucide-react";
import { StockAddModal } from "@/components/StockAddModal";
import { useToast } from "@/components/ui/ToastProvider";
import { useRealtime } from "@/components/RealtimeProvider";
import { formatDateTimeID } from "@/lib/format";

interface StockItem {
  id: number;
  productId: number;
  productName: string;
  durationLabel: string;
  username: string;
  password: string;
  notes: string;
  status: string;
  orderId: number | null;
  soldAt: string | null;
  createdAt: string;
}

interface ProductOpt {
  id: number;
  name: string;
  durationLabel: string;
  stock: number;
}

export default function StockManagementPage() {
  const toast = useToast();
  const { subscribe } = useRealtime();
  const [items, setItems] = useState<StockItem[]>([]);
  const [products, setProducts] = useState<ProductOpt[]>([]);
  const [batches, setBatches] = useState<
    Array<{
      id: number;
      product_name: string;
      input_method: string;
      source_filename: string;
      added_count: number;
      created_at: string;
    }>
  >([]);
  const [productFilter, setProductFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("all");
  const [reveal, setReveal] = useState(false);
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [selectedProductId, setSelectedProductId] = useState<number | null>(null);

  const load = useCallback(async () => {
    const params = new URLSearchParams();
    if (productFilter !== "ALL") params.set("productId", productFilter);
    if (statusFilter !== "all") params.set("status", statusFilter);
    if (reveal) params.set("reveal", "1");

    const [sRes, pRes] = await Promise.all([
      fetch(`/api/owner/stock?${params.toString()}`),
      fetch("/api/owner/products"),
    ]);
    if (sRes.ok) {
      const d = await sRes.json();
      setItems(d.items || []);
      setBatches(d.batches || []);
    }
    if (pRes.ok) {
      const d = await pRes.json();
      setProducts(d.products || []);
      if (!selectedProductId && d.products?.length > 0) {
        setSelectedProductId(d.products[0].id);
      }
    }
  }, [productFilter, statusFilter, reveal, selectedProductId]);

  useEffect(() => {
    load();
    return subscribe(["stock:updated", "product:updated"], load);
  }, [load, subscribe]);

  const handleDelete = async (item: StockItem) => {
    if (!confirm(`Hapus stok akun "${item.username}"?`)) return;
    const res = await fetch(`/api/owner/stock/${item.id}`, { method: "DELETE" });
    const data = await res.json();
    if (!res.ok) {
      toast.error("Tidak dapat menghapus", data.error);
      return;
    }
    toast.success("Akun stok dihapus");
    load();
  };

  const selectedProdObj = products.find((p) => p.id === selectedProductId) || products[0];

  return (
    <div className="space-y-6 animate-fade-up">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white">Manajemen Stok</h1>
          <p className="mt-1 text-sm text-zinc-400">
            Pantau stok tersedia vs terjual, impor TXT/Manual, dan kelola akun produk.
          </p>
        </div>
        {products.length > 0 && (
          <button
            onClick={() => setAddModalOpen(true)}
            className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 to-blue-600 px-4 py-2.5 text-xs font-semibold text-white shadow-lg shadow-violet-600/25 hover:brightness-110"
          >
            <Plus className="h-4 w-4" />
            Tambah Stok Akun
          </button>
        )}
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3">
        <select
          value={productFilter}
          onChange={(e) => setProductFilter(e.target.value)}
          className="rounded-xl border border-white/10 bg-[#0d111d] px-4 py-2.5 text-xs text-white focus:border-violet-500 focus:outline-none"
        >
          <option value="ALL">Semua Produk</option>
          {products.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name} ({p.durationLabel}) — {p.stock} Stok
            </option>
          ))}
        </select>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-xl border border-white/10 bg-[#0d111d] px-4 py-2.5 text-xs text-white focus:border-violet-500 focus:outline-none"
        >
          <option value="all">Semua Status</option>
          <option value="available">Tersedia</option>
          <option value="sold">Sudah Terjual</option>
        </select>

        <button
          onClick={() => setReveal((v) => !v)}
          className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#0d111d] px-3.5 py-2.5 text-xs text-zinc-300 hover:bg-white/5"
        >
          {reveal ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
          {reveal ? "Sembunyikan Password" : "Tampilkan Password"}
        </button>
      </div>

      {/* Stock Table */}
      <div className="overflow-x-auto rounded-2xl border border-white/10 bg-[#0d111d]/90">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-white/10 text-zinc-400 bg-white/[0.02]">
              <th className="px-4 py-3.5">Produk</th>
              <th className="px-4 py-3.5">Username</th>
              <th className="px-4 py-3.5">Password</th>
              <th className="px-4 py-3.5">Catatan</th>
              <th className="px-4 py-3.5">Status</th>
              <th className="px-4 py-3.5">Waktu</th>
              <th className="px-4 py-3.5 text-right">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/5">
            {items.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-10 text-center text-zinc-500">
                  Belum ada data stok akun.
                </td>
              </tr>
            ) : (
              items.map((item) => (
                <tr key={item.id} className="hover:bg-white/[0.02]">
                  <td className="px-4 py-3 font-medium text-white">
                    {item.productName}{" "}
                    <span className="text-zinc-400">({item.durationLabel})</span>
                  </td>
                  <td className="px-4 py-3 font-mono text-zinc-200">{item.username}</td>
                  <td className="px-4 py-3 font-mono text-violet-300">{item.password}</td>
                  <td className="px-4 py-3 text-zinc-400">{item.notes || "-"}</td>
                  <td className="px-4 py-3">
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                        item.status === "available"
                          ? "bg-emerald-500/20 text-emerald-300"
                          : "bg-zinc-700/50 text-zinc-300"
                      }`}
                    >
                      {item.status === "available" ? "TERSEDIA" : "TERJUAL"}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-zinc-400">
                    {formatDateTimeID(item.soldAt || item.createdAt)}
                  </td>
                  <td className="px-4 py-3 text-right">
                    {item.status === "available" && (
                      <button
                        onClick={() => handleDelete(item)}
                        className="rounded-lg border border-rose-500/25 bg-rose-500/10 p-1.5 text-rose-300 hover:bg-rose-500/20"
                        title="Hapus akun belum terjual"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Recent Import Batches */}
      {batches.length > 0 && (
        <div className="rounded-2xl border border-white/10 bg-[#0d111d]/90 p-5">
          <h3 className="text-sm font-semibold text-white mb-3">Riwayat Input Stok</h3>
          <div className="space-y-2 text-xs">
            {batches.slice(0, 10).map((b) => (
              <div
                key={b.id}
                className="flex items-center justify-between rounded-xl border border-white/5 bg-[#070910] px-3.5 py-2.5"
              >
                <div>
                  <span className="font-semibold text-white">{b.product_name}</span>
                  <span className="ml-2 text-zinc-400">
                    via {b.input_method} {b.source_filename ? `(${b.source_filename})` : ""}
                  </span>
                </div>
                <div className="flex items-center gap-3">
                  <span className="font-semibold text-emerald-300">+{b.added_count} Akun</span>
                  <span className="text-zinc-500">{formatDateTimeID(b.created_at)}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {addModalOpen && selectedProdObj && (
        <div className="hidden" />
      )}

      {/* Modal with product picker inside wrapper */}
      {addModalOpen && products.length > 0 && (
        <StockAddModalWrapper
          products={products}
          selectedProductId={selectedProductId || products[0].id}
          onChangeProduct={setSelectedProductId}
          onClose={() => setAddModalOpen(false)}
          onSuccess={load}
        />
      )}
    </div>
  );
}

function StockAddModalWrapper({
  products,
  selectedProductId,
  onChangeProduct,
  onClose,
  onSuccess,
}: {
  products: ProductOpt[];
  selectedProductId: number;
  onChangeProduct: (id: number) => void;
  onClose: () => void;
  onSuccess: () => void;
}) {
  const prod = products.find((p) => p.id === selectedProductId) || products[0];
  return (
    <div className="space-y-2">
      <div className="fixed top-4 left-1/2 -translate-x-1/2 z-[60] bg-[#141a2e] border border-violet-500/40 rounded-xl px-4 py-2 shadow-2xl flex items-center gap-2 text-xs">
        <span className="text-zinc-300">Target Produk:</span>
        <select
          value={selectedProductId}
          onChange={(e) => onChangeProduct(Number(e.target.value))}
          className="rounded-lg border border-white/10 bg-[#070910] px-2.5 py-1 text-white"
        >
          {products.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name} ({p.durationLabel})
            </option>
          ))}
        </select>
      </div>
      <StockAddModal
        open={true}
        onClose={onClose}
        productId={prod.id}
        productName={`${prod.name} (${prod.durationLabel})`}
        onSuccess={onSuccess}
      />
    </div>
  );
}
