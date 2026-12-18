"use client";

import React, { useCallback, useEffect, useState } from "react";
import { FolderPlus, Pencil, Trash2, ChevronDown, ChevronRight, Package } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/ToastProvider";
import { useRealtime } from "@/components/RealtimeProvider";
import { formatRupiah } from "@/lib/format";

interface CategoryProduct {
  id: number;
  name: string;
  durationLabel: string;
  sortNumber: number;
  price: number;
  isActive: boolean;
  stock: number;
}

interface CategoryItem {
  id: number;
  name: string;
  sortOrder: number;
  productCount: number;
  availableStock: number;
  products: CategoryProduct[];
}

const SUGGESTED_EXAMPLES = ["Canva", "Netflix", "Spotify", "YouTube Premium", "CapCut", "Alight Motion", "Lainnya"];

export default function CategoriesPage() {
  const toast = useToast();
  const { subscribe } = useRealtime();
  const [categories, setCategories] = useState<CategoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [newName, setNewName] = useState("");
  const [saving, setSaving] = useState(false);
  const [expanded, setExpanded] = useState<Record<number, boolean>>({});
  const [editTarget, setEditTarget] = useState<CategoryItem | null>(null);
  const [editName, setEditName] = useState("");
  const [editSort, setEditSort] = useState(1);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/owner/categories");
      if (res.ok) {
        const data = await res.json();
        setCategories(data.categories || []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
    return subscribe(["category:updated", "product:updated", "stock:updated"], load);
  }, [load, subscribe]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    setSaving(true);
    try {
      const res = await fetch("/api/owner/categories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: newName.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      toast.success("Kategori ditambahkan", `"${newName}" langsung muncul di Bot Telegram.`);
      setNewName("");
      load();
    } catch (err) {
      toast.error("Gagal menambah kategori", err instanceof Error ? err.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  const handleQuickAdd = async (name: string) => {
    try {
      const res = await fetch("/api/owner/categories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      toast.success("Kategori ditambahkan", name);
      load();
    } catch (err) {
      toast.error("Gagal", err instanceof Error ? err.message : undefined);
    }
  };

  const handleUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTarget) return;
    try {
      const res = await fetch(`/api/owner/categories/${editTarget.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: editName, sortOrder: Number(editSort) }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      toast.success("Kategori diperbarui");
      setEditTarget(null);
      load();
    } catch (err) {
      toast.error("Gagal memperbarui", err instanceof Error ? err.message : undefined);
    }
  };

  const handleDelete = async (cat: CategoryItem) => {
    if (!confirm(`Hapus kategori "${cat.name}"?`)) return;
    try {
      const res = await fetch(`/api/owner/categories/${cat.id}`, { method: "DELETE" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      toast.success("Kategori dihapus");
      load();
    } catch (err) {
      toast.error("Tidak dapat menghapus", err instanceof Error ? err.message : undefined);
    }
  };

  return (
    <div className="space-y-6 animate-fade-up">
      <div>
        <h1 className="text-2xl font-bold text-white">Kategori Produk</h1>
        <p className="mt-1 text-sm text-zinc-400">
          Setiap kategori yang dibuat di sini otomatis tampil pada menu DAFTAR APLIKASI TERSEDIA di Telegram Bot.
        </p>
      </div>

      {/* Create Category Card */}
      <div className="rounded-2xl border border-white/10 bg-[#0d111d]/90 p-5 space-y-4">
        <form onSubmit={handleCreate} className="flex flex-col sm:flex-row gap-3">
          <input
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="Masukkan nama kategori baru (contoh: Canva, Netflix, Spotify)..."
            className="flex-1 rounded-xl border border-white/10 bg-[#070910] px-4 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:border-violet-500 focus:outline-none"
          />
          <button
            type="submit"
            disabled={saving || !newName.trim()}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 to-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:brightness-110 disabled:opacity-50"
          >
            <FolderPlus className="h-4 w-4" />
            {saving ? "Menyimpan..." : "Tambah Kategori"}
          </button>
        </form>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-zinc-500">Tambah cepat:</span>
          {SUGGESTED_EXAMPLES.filter(
            (ex) => !categories.some((c) => c.name.toLowerCase() === ex.toLowerCase())
          ).map((ex) => (
            <button
              key={ex}
              type="button"
              onClick={() => handleQuickAdd(ex)}
              className="rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-zinc-300 hover:border-violet-500/40 hover:text-white transition"
            >
              + {ex}
            </button>
          ))}
        </div>
      </div>

      {/* Category List */}
      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-16 rounded-2xl bg-white/5 animate-pulse" />
          ))}
        </div>
      ) : categories.length === 0 ? (
        <div className="rounded-2xl border border-white/10 bg-[#0d111d]/70 p-10 text-center text-sm text-zinc-400">
          Belum ada kategori produk. Tambahkan kategori pertama Anda di atas.
        </div>
      ) : (
        <div className="space-y-3">
          {categories.map((cat) => {
            const isOpen = !!expanded[cat.id];
            return (
              <div
                key={cat.id}
                className="rounded-2xl border border-white/10 bg-[#0d111d]/90 overflow-hidden"
              >
                <div className="flex items-center justify-between gap-4 px-5 py-4">
                  <button
                    onClick={() => setExpanded((p) => ({ ...p, [cat.id]: !p[cat.id] }))}
                    className="flex items-center gap-3 text-left min-w-0 flex-1"
                  >
                    {isOpen ? (
                      <ChevronDown className="h-4 w-4 text-violet-400 shrink-0" />
                    ) : (
                      <ChevronRight className="h-4 w-4 text-zinc-500 shrink-0" />
                    )}
                    <div className="min-w-0">
                      <p className="font-semibold text-white truncate">{cat.name}</p>
                      <p className="text-xs text-zinc-400">
                        {cat.productCount} Produk · {cat.availableStock} Stok Tersedia · Urutan #{cat.sortOrder}
                      </p>
                    </div>
                  </button>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      onClick={() => {
                        setEditTarget(cat);
                        setEditName(cat.name);
                        setEditSort(cat.sortOrder);
                      }}
                      className="rounded-lg border border-white/10 p-2 text-zinc-300 hover:bg-white/10 hover:text-white transition"
                      title="Edit Kategori"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                    <button
                      onClick={() => handleDelete(cat)}
                      className="rounded-lg border border-rose-500/20 bg-rose-500/10 p-2 text-rose-300 hover:bg-rose-500/20 transition"
                      title="Hapus Kategori"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                {isOpen && (
                  <div className="border-t border-white/10 bg-[#070910] px-5 py-3">
                    {cat.products.length === 0 ? (
                      <p className="text-xs text-zinc-500 py-2">
                        Belum ada produk dalam kategori ini.
                      </p>
                    ) : (
                      <div className="divide-y divide-white/5">
                        {cat.products.map((p) => (
                          <div
                            key={p.id}
                            className="flex items-center justify-between py-2.5 text-xs"
                          >
                            <div className="flex items-center gap-2.5">
                              <Package className="h-3.5 w-3.5 text-violet-400" />
                              <span className="font-mono text-zinc-400">#{p.sortNumber}</span>
                              <span className="font-medium text-white">{p.name}</span>
                              <span className="text-zinc-400">({p.durationLabel})</span>
                            </div>
                            <div className="flex items-center gap-4">
                              <span className="font-semibold text-zinc-200">
                                {formatRupiah(p.price)}
                              </span>
                              <span
                                className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                                  p.stock > 0
                                    ? "bg-emerald-500/20 text-emerald-300"
                                    : "bg-rose-500/20 text-rose-300"
                                }`}
                              >
                                {p.stock > 0 ? `${p.stock} Stok` : "HABIS"}
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      <Modal
        open={!!editTarget}
        onClose={() => setEditTarget(null)}
        title="Edit Kategori"
        maxWidth="max-w-md"
      >
        <form onSubmit={handleUpdate} className="space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-zinc-300">Nama Kategori</label>
            <input
              type="text"
              required
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
              className="w-full rounded-xl border border-white/10 bg-[#070910] px-3.5 py-2.5 text-sm text-white focus:border-violet-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-zinc-300">Urutan Tampil</label>
            <input
              type="number"
              min={0}
              value={editSort}
              onChange={(e) => setEditSort(Number(e.target.value))}
              className="w-full rounded-xl border border-white/10 bg-[#070910] px-3.5 py-2.5 text-sm text-white focus:border-violet-500 focus:outline-none"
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
              className="rounded-xl bg-violet-600 px-5 py-2 text-xs font-semibold text-white hover:bg-violet-500"
            >
              Simpan Perubahan
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
