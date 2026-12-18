"use client";

import React, { useState } from "react";
import { Upload, Plus, Trash2, FileText, CheckCircle2 } from "lucide-react";
import { Modal } from "./ui/Modal";
import { useToast } from "./ui/ToastProvider";

interface ManualRow {
  username: string;
  password: string;
  notes: string;
}

export function StockAddModal({
  open,
  onClose,
  productId,
  productName,
  onSuccess,
}: {
  open: boolean;
  onClose: () => void;
  productId: number;
  productName: string;
  onSuccess: () => void;
}) {
  const toast = useToast();
  const [method, setMethod] = useState<"TXT" | "MANUAL">("TXT");
  const [txtContent, setTxtContent] = useState("");
  const [txtFilename, setTxtFilename] = useState("");
  const [previewAccounts, setPreviewAccounts] = useState<ManualRow[]>([]);
  const [manualRows, setManualRows] = useState<ManualRow[]>([
    { username: "", password: "", notes: "" },
  ]);
  const [submitting, setSubmitting] = useState(false);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setTxtFilename(file.name);
    const form = new FormData();
    form.append("file", file);
    try {
      const res = await fetch("/api/owner/stock/parse-txt", { method: "POST", body: form });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gagal membaca TXT");
      const text = await file.text();
      setTxtContent(text);
      setPreviewAccounts(data.accounts || []);
      toast.info(`Terdeteksi ${data.count} akun valid dari ${file.name}`);
    } catch (err) {
      toast.error("Gagal memproses TXT", err instanceof Error ? err.message : undefined);
    }
  };

  const handleParseText = async (content: string) => {
    setTxtContent(content);
    if (!content.trim()) {
      setPreviewAccounts([]);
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
        setPreviewAccounts(data.accounts || []);
      }
    } catch {
      // ignore typing preview errors
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const payload =
        method === "TXT"
          ? { productId, inputMethod: "TXT", txtContent, txtFilename }
          : {
              productId,
              inputMethod: "MANUAL",
              manualAccounts: manualRows.filter((r) => r.username.trim() && r.password.trim()),
            };

      const res = await fetch("/api/owner/stock", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gagal menambahkan stok");
      toast.success("Stok berhasil ditambahkan", `${data.addedCount} akun masuk ke ${productName}`);
      setTxtContent("");
      setPreviewAccounts([]);
      setManualRows([{ username: "", password: "", notes: "" }]);
      onSuccess();
      onClose();
    } catch (err) {
      toast.error("Gagal menambahkan stok", err instanceof Error ? err.message : undefined);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Tambah Stok Akun"
      subtitle={`Produk: ${productName}`}
      maxWidth="max-w-2xl"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-2 gap-2 rounded-xl border border-white/10 bg-[#070910] p-1">
          <button
            type="button"
            onClick={() => setMethod("TXT")}
            className={`flex items-center justify-center gap-2 rounded-lg py-2 text-xs font-semibold transition ${
              method === "TXT" ? "bg-violet-600 text-white" : "text-zinc-400 hover:text-white"
            }`}
          >
            <Upload className="h-4 w-4" />
            Upload File TXT
          </button>
          <button
            type="button"
            onClick={() => setMethod("MANUAL")}
            className={`flex items-center justify-center gap-2 rounded-lg py-2 text-xs font-semibold transition ${
              method === "MANUAL" ? "bg-violet-600 text-white" : "text-zinc-400 hover:text-white"
            }`}
          >
            <Plus className="h-4 w-4" />
            Input Manual
          </button>
        </div>

        {method === "TXT" ? (
          <div className="space-y-3">
            <label className="flex flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-white/15 bg-[#070910] p-5 cursor-pointer hover:border-violet-500/50 transition">
              <FileText className="h-7 w-7 text-violet-400" />
              <span className="text-xs font-medium text-zinc-200">
                {txtFilename ? `File dipilih: ${txtFilename}` : "Pilih file .TXT berisi daftar akun"}
              </span>
              <span className="text-[11px] text-zinc-500">
                Format: 1. Username : ... &amp; Password : ...
              </span>
              <input type="file" accept=".txt,text/plain" onChange={handleFileChange} className="hidden" />
            </label>
            <textarea
              rows={5}
              value={txtContent}
              onChange={(e) => handleParseText(e.target.value)}
              placeholder={"1. Username : PalePale\n   Password : Orangsugeh\n\n2. Username : AkunKedua\n   Password : PasswordKedua"}
              className="w-full rounded-xl border border-white/10 bg-[#070910] px-3.5 py-2.5 text-xs font-mono text-zinc-100 placeholder:text-zinc-600 focus:border-violet-500 focus:outline-none"
            />
            {previewAccounts.length > 0 && (
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-300 flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>
                  Terdeteksi <strong>{previewAccounts.length}</strong> pasangan akun siap ditambahkan.
                </span>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-2.5">
            {manualRows.map((row, idx) => (
              <div key={idx} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                <input
                  type="text"
                  placeholder="Username / Email"
                  value={row.username}
                  onChange={(e) => {
                    const copy = [...manualRows];
                    copy[idx].username = e.target.value;
                    setManualRows(copy);
                  }}
                  className="sm:col-span-4 rounded-xl border border-white/10 bg-[#070910] px-3 py-2 text-xs text-white focus:border-violet-500 focus:outline-none"
                />
                <input
                  type="text"
                  placeholder="Password"
                  value={row.password}
                  onChange={(e) => {
                    const copy = [...manualRows];
                    copy[idx].password = e.target.value;
                    setManualRows(copy);
                  }}
                  className="sm:col-span-4 rounded-xl border border-white/10 bg-[#070910] px-3 py-2 text-xs text-white focus:border-violet-500 focus:outline-none"
                />
                <input
                  type="text"
                  placeholder="Catatan (opsional)"
                  value={row.notes}
                  onChange={(e) => {
                    const copy = [...manualRows];
                    copy[idx].notes = e.target.value;
                    setManualRows(copy);
                  }}
                  className="sm:col-span-3 rounded-xl border border-white/10 bg-[#070910] px-3 py-2 text-xs text-white focus:border-violet-500 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setManualRows(manualRows.filter((_, i) => i !== idx))}
                  disabled={manualRows.length === 1}
                  className="sm:col-span-1 flex items-center justify-center rounded-lg p-2 text-zinc-400 hover:bg-rose-500/15 hover:text-rose-300 disabled:opacity-30"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
            <button
              type="button"
              onClick={() => setManualRows([...manualRows, { username: "", password: "", notes: "" }])}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-violet-400 hover:text-violet-300"
            >
              <Plus className="h-3.5 w-3.5" /> Tambah Baris Akun
            </button>
          </div>
        )}

        <div className="flex justify-end gap-2 pt-2 border-t border-white/10">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-white/10 px-4 py-2 text-xs font-medium text-zinc-300 hover:bg-white/5"
          >
            Batal
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="rounded-xl bg-gradient-to-r from-violet-600 to-blue-600 px-5 py-2 text-xs font-semibold text-white hover:brightness-110 disabled:opacity-50"
          >
            {submitting ? "Menyimpan..." : "Simpan Stok"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
