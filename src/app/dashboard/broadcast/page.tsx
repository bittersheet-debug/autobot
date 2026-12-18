"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Megaphone, Upload, Send, Users, CheckCircle2, XCircle } from "lucide-react";
import { useToast } from "@/components/ui/ToastProvider";
import { useRealtime } from "@/components/RealtimeProvider";
import { formatDateTimeID } from "@/lib/format";

interface BroadcastRow {
  id: number;
  message_text: string;
  image_path: string;
  caption: string;
  total_recipients: number;
  sent_count: number;
  failed_count: number;
  status: string;
  error_summary: string;
  created_at: string;
  completed_at: string | null;
}

export default function BroadcastPage() {
  const toast = useToast();
  const { subscribe } = useRealtime();
  const [summary, setSummary] = useState({ total: 0, active: 0 });
  const [history, setHistory] = useState<BroadcastRow[]>([]);
  const [messageText, setMessageText] = useState("");
  const [caption, setCaption] = useState("");
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch("/api/owner/broadcasts");
    if (res.ok) {
      const data = await res.json();
      setSummary(data.recipientsSummary || { total: 0, active: 0 });
      setHistory(data.broadcasts || []);
    }
  }, []);

  useEffect(() => {
    load();
    return subscribe(["broadcast:progress"], load);
  }, [load, subscribe]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!messageText.trim() && !caption.trim()) {
      toast.error("Pesan broadcast wajib diisi.");
      return;
    }
    setSending(true);
    try {
      const form = new FormData();
      form.append("messageText", messageText);
      form.append("caption", caption || messageText);
      if (imageFile) form.append("image", imageFile);

      const res = await fetch("/api/owner/broadcasts", { method: "POST", body: form });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);

      toast.success(
        "Broadcast masuk antrean",
        `Mengirim ke ${data.totalRecipients} pelanggan aktif dengan rate-limiter aman.`
      );
      setMessageText("");
      setCaption("");
      setImageFile(null);
      setPreviewUrl(null);
      load();
    } catch (err) {
      toast.error("Gagal mengirim broadcast", err instanceof Error ? err.message : undefined);
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-6 animate-fade-up">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white">Broadcast Telegram</h1>
          <p className="mt-1 text-sm text-zinc-400">
            Kirim pengumuman atau promo ke seluruh pelanggan bot menggunakan antrean anti-rate-limit.
          </p>
        </div>
        <div className="flex items-center gap-3 rounded-xl border border-white/10 bg-[#0d111d] px-4 py-2.5 text-xs">
          <Users className="h-4 w-4 text-violet-400" />
          <span className="text-zinc-300">
            Penerima Aktif: <strong className="text-white">{summary.active}</strong> / {summary.total} pelanggan
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form
          onSubmit={handleSend}
          className="lg:col-span-7 rounded-2xl border border-white/10 bg-[#0d111d]/90 p-6 space-y-4"
        >
          <div>
            <label className="mb-1.5 block text-xs font-medium text-zinc-300">
              Upload Foto Broadcast (Opsional)
            </label>
            <label className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/5 px-4 py-2.5 text-xs font-medium text-white cursor-pointer hover:bg-white/10">
              <Upload className="h-4 w-4 text-violet-400" />
              {imageFile ? imageFile.name : "Pilih Gambar Banner"}
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) {
                    setImageFile(f);
                    setPreviewUrl(URL.createObjectURL(f));
                  }
                }}
                className="hidden"
              />
            </label>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-zinc-300">Tulis Pesan</label>
            <textarea
              rows={5}
              value={messageText}
              onChange={(e) => setMessageText(e.target.value)}
              placeholder="Halo kak! Stok Canva Pro & Netflix 30 Hari baru saja restock..."
              className="w-full rounded-xl border border-white/10 bg-[#070910] px-4 py-3 text-sm text-white focus:border-violet-500 focus:outline-none"
            />
          </div>

          {imageFile && (
            <div>
              <label className="mb-1.5 block text-xs font-medium text-zinc-300">
                Caption Foto (Opsional, kosongkan untuk pakai teks pesan di atas)
              </label>
              <textarea
                rows={3}
                value={caption}
                onChange={(e) => setCaption(e.target.value)}
                className="w-full rounded-xl border border-white/10 bg-[#070910] px-4 py-2.5 text-sm text-white"
              />
            </div>
          )}

          <button
            type="submit"
            disabled={sending || summary.active === 0}
            className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 to-blue-600 px-6 py-2.5 text-sm font-semibold text-white shadow-lg shadow-violet-600/25 hover:brightness-110 disabled:opacity-40"
          >
            <Send className="h-4 w-4" />
            {sending ? "Mengantrekan..." : `Kirim ke ${summary.active} Pelanggan`}
          </button>
        </form>

        {/* Live Preview */}
        <div className="lg:col-span-5 rounded-2xl border border-white/10 bg-[#0d111d]/90 p-5 space-y-3">
          <p className="text-xs font-semibold text-zinc-300 flex items-center gap-2">
            <Megaphone className="h-4 w-4 text-violet-400" />
            Preview Pesan Telegram
          </p>
          <div className="rounded-2xl bg-[#162033] p-3.5 text-xs text-zinc-100 space-y-2.5">
            {previewUrl && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={previewUrl} alt="Preview Broadcast" className="w-full max-h-48 object-cover rounded-xl" />
            )}
            <p className="whitespace-pre-wrap leading-relaxed">
              {caption || messageText || "Isi pesan broadcast Anda akan muncul di sini..."}
            </p>
          </div>
        </div>
      </div>

      {/* Broadcast History */}
      <div className="rounded-2xl border border-white/10 bg-[#0d111d]/90 p-5">
        <h3 className="text-sm font-semibold text-white mb-4">Riwayat Broadcast</h3>
        {history.length === 0 ? (
          <p className="py-6 text-center text-xs text-zinc-500">Belum ada riwayat broadcast.</p>
        ) : (
          <div className="space-y-3">
            {history.map((b) => (
              <div
                key={b.id}
                className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-white/5 bg-[#070910] p-4 text-xs"
              >
                <div className="min-w-0 flex-1">
                  <p className="font-medium text-white line-clamp-2">{b.caption || b.message_text}</p>
                  <p className="mt-1 text-[11px] text-zinc-500">{formatDateTimeID(b.created_at)}</p>
                </div>
                <div className="flex items-center gap-4 shrink-0">
                  <div className="text-center">
                    <p className="text-[10px] text-zinc-500">Penerima</p>
                    <p className="font-bold text-white">{b.total_recipients}</p>
                  </div>
                  <div className="text-center">
                    <p className="text-[10px] text-emerald-400 flex items-center gap-0.5">
                      <CheckCircle2 className="h-3 w-3" /> Berhasil
                    </p>
                    <p className="font-bold text-emerald-300">{b.sent_count}</p>
                  </div>
                  <div className="text-center">
                    <p className="text-[10px] text-rose-400 flex items-center gap-0.5">
                      <XCircle className="h-3 w-3" /> Gagal
                    </p>
                    <p className="font-bold text-rose-300">{b.failed_count}</p>
                  </div>
                  <span
                    className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${
                      b.status === "COMPLETED"
                        ? "bg-emerald-500/20 text-emerald-300"
                        : b.status === "SENDING" || b.status === "QUEUED"
                        ? "bg-blue-500/20 text-blue-300"
                        : "bg-rose-500/20 text-rose-300"
                    }`}
                  >
                    {b.status}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
