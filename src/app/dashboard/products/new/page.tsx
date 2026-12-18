"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Upload, Plus, Trash2, FileText, Save, CheckCircle2, AlertCircle } from "lucide-react";
import { useToast } from "@/components/ui/ToastProvider";

const DURATION_PRESETS = ["1 Hari", "7 Hari", "30 Hari", "1 Tahun", "Lifetime", "Custom"];

interface CategoryOption {
  id: number;
  name: string;
}

interface ManualAccountRow {
  username: string;
  password: string;
  notes: string;
}

export default function NewProductPage() {
  const router = useRouter();
  const toast = useToast();

  const [categories, setCategories] = useState<CategoryOption[]>([]);
  const [name, setName] = useState("");
  const [durationPreset, setDurationPreset] = useState("1 Hari");
  const [customDuration, setCustomDuration] = useState("");
  const [categoryId, setCategoryId] = useState<number | "">("");
  const [sortNumber, setSortNumber] = useState(1);
  const [price, setPrice] = useState("5000");
  const [snkRules, setSnkRules] = useState("");

  const [inputMethod, setInputMethod] = useState<"TXT" | "MANUAL">("TXT");
  const [txtContent, setTxtContent] = useState("");
  const [txtFilename, setTxtFilename] = useState("");
  const [parsedPreview, setParsedPreview] = useState<ManualAccountRow[]>([]);
  const [manualRows, setManualRows] = useState<ManualAccountRow[]>([
    { username: "", password: "", notes: "" },
  ]);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    fetch("/api/owner/categories")
      .then((r) => r.json())
      .then((d) => {
        const list = d.categories || [];
        setCategories(list);
        if (list.length > 0) setCategoryId(list[0].id);
      })
      .catch(() => {});
  }, []);

  const validManualCount = manualRows.filter(
    (r) => r.username.trim() && r.password.trim()
  ).length;
  const computedStock = inputMethod === "TXT" ? parsedPreview.length : validManualCount;

  const parseTxtContent = async (content: string) => {
    setTxtContent(content);
    if (!content.trim()) {
      setParsedPreview([]);
      return;
    }
    try {
      const res = await fetch("/api/owner/stock/parse-txt", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content }),
      });
      const data = await res.json();
      if (res.ok) {
        setParsedPreview(data.accounts || []);
      }
    } catch {
      // ignore
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setTxtFilename(file.name);
    const form = new FormData();
    form.append("file", file);
    try {
      const res = await fetch("/api/owner/stock/parse-txt", { method: "POST", body: form });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      const rawText = await file.text();
      setTxtContent(rawText);
      setParsedPreview(data.accounts || []);
      toast.success("File TXT berhasil dibaca", `${data.count} akun ditemukan.`);
    } catch (err) {
      toast.error("Gagal membaca file TXT", err instanceof Error ? err.message : undefined);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const finalDuration =
      durationPreset === "Custom" ? customDuration.trim() : durationPreset;

    if (!categoryId) {
      toast.error("Kategori wajib dipilih", "Buat kategori terlebih dahulu jika belum ada.");
      return;
    }
    if (!finalDuration) {
      toast.error("Durasi produk wajib diisi");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/owner/products", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          durationLabel: finalDuration,
          categoryId: Number(categoryId),
          sortNumber: Number(sortNumber),
          price: Math.max(0, Number(price)),
          snkRules,
          inputMethod,
          txtContent,
          txtFilename,
          manualAccounts: manualRows.filter((r) => r.username.trim() && r.password.trim()),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gagal menyimpan barang");

      toast.success(
        "Barang berhasil disimpan",
        `Produk ditambahkan dengan ${data.addedStock} stok dan langsung sinkron ke Bot Telegram.`
      );
      router.push("/dashboard/products");
    } catch (err) {
      toast.error("Gagal menyimpan barang", err instanceof Error ? err.message : undefined);
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6 animate-fade-up max-w-4xl">
      <div>
        <h1 className="text-2xl font-bold text-white">Tambah Barang / Produk</h1>
        <p className="mt-1 text-sm text-zinc-400">
          Tambahkan produk digital baru beserta stok akun (Upload TXT atau Input Manual).
        </p>
      </div>

      {categories.length === 0 && (
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs text-amber-200">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>Anda belum memiliki kategori produk.</span>
          </div>
          <Link
            href="/dashboard/categories"
            className="rounded-lg bg-amber-500 px-3 py-1.5 font-semibold text-black hover:bg-amber-400"
          >
            Buat Kategori Dulu
          </Link>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-6">
        <div className="rounded-2xl border border-white/10 bg-[#0d111d]/90 p-6 space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-zinc-300">
                1. Nama Barang
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Contoh: Canva Pro"
                className="w-full rounded-xl border border-white/10 bg-[#070910] px-4 py-2.5 text-sm text-white focus:border-violet-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-zinc-300">
                2. Durasi Produk
              </label>
              <div className="flex gap-2">
                <select
                  value={durationPreset}
                  onChange={(e) => setDurationPreset(e.target.value)}
                  className="flex-1 rounded-xl border border-white/10 bg-[#070910] px-3.5 py-2.5 text-sm text-white focus:border-violet-500 focus:outline-none"
                >
                  {DURATION_PRESETS.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
                {durationPreset === "Custom" && (
                  <input
                    type="text"
                    required
                    value={customDuration}
                    onChange={(e) => setCustomDuration(e.target.value)}
                    placeholder="Contoh: 14 Hari"
                    className="flex-1 rounded-xl border border-white/10 bg-[#070910] px-3.5 py-2.5 text-sm text-white focus:border-violet-500 focus:outline-none"
                  />
                )}
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-zinc-300">
                3. Kategori Produk
              </label>
              <select
                required
                value={categoryId}
                onChange={(e) => setCategoryId(Number(e.target.value))}
                className="w-full rounded-xl border border-white/10 bg-[#070910] px-3.5 py-2.5 text-sm text-white focus:border-violet-500 focus:outline-none"
              >
                <option value="">-- Pilih Kategori --</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-zinc-300">
                  4. Nomor Barang (Telegram)
                </label>
                <input
                  type="number"
                  min={1}
                  required
                  value={sortNumber}
                  onChange={(e) => setSortNumber(Number(e.target.value))}
                  className="w-full rounded-xl border border-white/10 bg-[#070910] px-3.5 py-2.5 text-sm text-white focus:border-violet-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-zinc-300">
                  5. Harga Produk (Rp)
                </label>
                <input
                  type="number"
                  min={0}
                  step={100}
                  required
                  value={price}
                  onChange={(e) => setPrice(e.target.value)}
                  className="w-full rounded-xl border border-white/10 bg-[#070910] px-3.5 py-2.5 text-sm text-white focus:border-violet-500 focus:outline-none"
                />
              </div>
            </div>
          </div>

          {/* 6. Auto-calculated stock badge */}
          <div className="flex items-center justify-between rounded-xl border border-violet-500/25 bg-violet-500/10 px-4 py-3">
            <div>
              <p className="text-xs font-semibold text-violet-200">
                6. Stok Barang (Dihitung Otomatis dari Akun)
              </p>
              <p className="text-[11px] text-zinc-400">
                Setiap pasangan username &amp; password dihitung 1 stok dan hanya dijual 1 kali.
              </p>
            </div>
            <span className="rounded-xl bg-violet-600 px-4 py-1.5 text-sm font-bold text-white">
              {computedStock} Stok
            </span>
          </div>

          {/* 7. Account Input Method */}
          <div className="space-y-4">
            <label className="block text-xs font-medium text-zinc-300">
              7. Metode Input Akun
            </label>
            <div className="grid grid-cols-2 gap-2 rounded-xl border border-white/10 bg-[#070910] p-1">
              <button
                type="button"
                onClick={() => setInputMethod("TXT")}
                className={`flex items-center justify-center gap-2 rounded-lg py-2.5 text-xs font-semibold transition ${
                  inputMethod === "TXT"
                    ? "bg-violet-600 text-white shadow"
                    : "text-zinc-400 hover:text-white"
                }`}
              >
                <Upload className="h-4 w-4" />
                A. Upload File TXT
              </button>
              <button
                type="button"
                onClick={() => setInputMethod("MANUAL")}
                className={`flex items-center justify-center gap-2 rounded-lg py-2.5 text-xs font-semibold transition ${
                  inputMethod === "MANUAL"
                    ? "bg-violet-600 text-white shadow"
                    : "text-zinc-400 hover:text-white"
                }`}
              >
                <Plus className="h-4 w-4" />
                B. Input Manual
              </button>
            </div>

            {inputMethod === "TXT" ? (
              <div className="space-y-3">
                <label className="flex flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-white/15 bg-[#070910] p-6 cursor-pointer hover:border-violet-500/50 transition">
                  <FileText className="h-8 w-8 text-violet-400" />
                  <span className="text-xs font-medium text-zinc-200">
                    {txtFilename ? `File dipilih: ${txtFilename}` : "Klik untuk unggah file .TXT akun"}
                  </span>
                  <span className="text-[11px] text-zinc-500 text-center">
                    Diproses aman sebagai teks biasa. Contoh: 1. Username : PalePale / Password : Orangsugeh
                  </span>
                  <input type="file" accept=".txt,text/plain" onChange={handleFileUpload} className="hidden" />
                </label>

                <textarea
                  rows={6}
                  value={txtContent}
                  onChange={(e) => parseTxtContent(e.target.value)}
                  placeholder={"1. Username : PalePale\n   Password : Orangsugeh\n\n2. Username : AkunKedua\n   Password : PasswordKedua"}
                  className="w-full rounded-xl border border-white/10 bg-[#070910] px-4 py-3 text-xs font-mono text-zinc-100 placeholder:text-zinc-600 focus:border-violet-500 focus:outline-none"
                />

                {parsedPreview.length > 0 && (
                  <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3.5 text-xs text-emerald-200 space-y-2">
                    <div className="flex items-center gap-2 font-semibold">
                      <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                      <span>Preview: {parsedPreview.length} akun siap diimpor</span>
                    </div>
                    <div className="max-h-32 overflow-y-auto space-y-1 font-mono text-[11px] text-zinc-300">
                      {parsedPreview.slice(0, 10).map((acc, i) => (
                        <div key={i}>
                          {i + 1}. {acc.username} | •••••• {acc.notes ? `(${acc.notes})` : ""}
                        </div>
                      ))}
                      {parsedPreview.length > 10 && (
                        <div className="text-zinc-400">...dan {parsedPreview.length - 10} akun lainnya</div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-3">
                {manualRows.map((row, idx) => (
                  <div key={idx} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                    <input
                      type="text"
                      placeholder="Username"
                      value={row.username}
                      onChange={(e) => {
                        const next = [...manualRows];
                        next[idx].username = e.target.value;
                        setManualRows(next);
                      }}
                      className="sm:col-span-4 rounded-xl border border-white/10 bg-[#070910] px-3.5 py-2.5 text-xs text-white focus:border-violet-500 focus:outline-none"
                    />
                    <input
                      type="text"
                      placeholder="Password"
                      value={row.password}
                      onChange={(e) => {
                        const next = [...manualRows];
                        next[idx].password = e.target.value;
                        setManualRows(next);
                      }}
                      className="sm:col-span-4 rounded-xl border border-white/10 bg-[#070910] px-3.5 py-2.5 text-xs text-white focus:border-violet-500 focus:outline-none"
                    />
                    <input
                      type="text"
                      placeholder="Catatan tambahan (opsional)"
                      value={row.notes}
                      onChange={(e) => {
                        const next = [...manualRows];
                        next[idx].notes = e.target.value;
                        setManualRows(next);
                      }}
                      className="sm:col-span-3 rounded-xl border border-white/10 bg-[#070910] px-3.5 py-2.5 text-xs text-white focus:border-violet-500 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setManualRows(manualRows.filter((_, i) => i !== idx))}
                      disabled={manualRows.length === 1}
                      className="sm:col-span-1 flex items-center justify-center rounded-xl p-2.5 text-zinc-400 hover:bg-rose-500/15 hover:text-rose-300 disabled:opacity-30"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))}
                <button
                  type="button"
                  onClick={() =>
                    setManualRows([...manualRows, { username: "", password: "", notes: "" }])
                  }
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-violet-400 hover:text-violet-300"
                >
                  <Plus className="h-4 w-4" />
                  Tambah Baris Akun
                </button>
              </div>
            )}
          </div>

          {/* 8. SNK */}
          <div>
            <label className="mb-1.5 block text-xs font-medium text-zinc-300">
              8. Syarat dan Ketentuan (SNK / Rules)
            </label>
            <textarea
              rows={4}
              value={snkRules}
              onChange={(e) => setSnkRules(e.target.value)}
              placeholder="Contoh: Dilarang mengganti password akun. Garansi berlaku sesuai durasi aktif..."
              className="w-full rounded-xl border border-white/10 bg-[#070910] px-4 py-3 text-sm text-white placeholder:text-zinc-600 focus:border-violet-500 focus:outline-none"
            />
          </div>
        </div>

        <div className="flex justify-end gap-3">
          <Link
            href="/dashboard/products"
            className="rounded-xl border border-white/10 px-5 py-2.5 text-sm font-medium text-zinc-300 hover:bg-white/5"
          >
            Batal
          </Link>
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 to-blue-600 px-6 py-2.5 text-sm font-semibold text-white shadow-lg shadow-violet-600/25 hover:brightness-110 disabled:opacity-50"
          >
            <Save className="h-4 w-4" />
            {submitting ? "Menyimpan..." : "Simpan Barang"}
          </button>
        </div>
      </form>
    </div>
  );
}
