"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Search, Download, CheckCircle2, XCircle, Eye, RotateCcw } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/ToastProvider";
import { useRealtime } from "@/components/RealtimeProvider";
import { formatDateTimeID, formatRupiah } from "@/lib/format";

interface PaymentRow {
  id: number;
  order_id: number;
  order_code: string;
  buyer_name: string;
  telegram_id: string;
  product_name: string;
  product_duration: string;
  provider: string;
  external_ref: string;
  amount: number;
  proof_image_path: string;
  status: string;
  delivery_status: string;
  verified_by: string;
  verified_at: string | null;
  notes: string;
  created_at: string;
}

export default function PaymentsHistoryPage() {
  const toast = useToast();
  const { subscribe } = useRealtime();
  const [payments, setPayments] = useState<PaymentRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");

  const [inspectTarget, setInspectTarget] = useState<PaymentRow | null>(null);
  const [notes, setNotes] = useState("");
  const [processing, setProcessing] = useState(false);

  const load = useCallback(async () => {
    const params = new URLSearchParams();
    if (q.trim()) params.set("q", q.trim());
    if (statusFilter !== "ALL") params.set("status", statusFilter);
    if (startDate) params.set("startDate", startDate);
    if (endDate) params.set("endDate", endDate);

    try {
      const res = await fetch(`/api/owner/payments?${params.toString()}`);
      if (res.ok) {
        const d = await res.json();
        setPayments(d.payments || []);
      }
    } finally {
      setLoading(false);
    }
  }, [q, statusFilter, startDate, endDate]);

  useEffect(() => {
    load();
    return subscribe(["payment:updated", "payment:proof_uploaded", "order:created"], load);
  }, [load, subscribe]);

  const handleAction = async (paymentId: number, action: "APPROVE" | "REJECT" | "REFUND") => {
    setProcessing(true);
    try {
      const res = await fetch(`/api/owner/payments/${paymentId}/verify`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, notes }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gagal memverifikasi");

      toast.success(
        action === "APPROVE"
          ? "Pembayaran Divalidasi & Akun Dikirim"
          : action === "REFUND"
          ? "Pesanan Ditandai Refund"
          : "Pembayaran Ditolak",
        data.message
      );
      setInspectTarget(null);
      setNotes("");
      load();
    } catch (err) {
      toast.error("Gagal memproses", err instanceof Error ? err.message : undefined);
    } finally {
      setProcessing(false);
    }
  };

  return (
    <div className="space-y-6 animate-fade-up">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white">Riwayat &amp; Validasi Pembayaran</h1>
          <p className="mt-1 text-sm text-zinc-400">
            Periksa nominal transaksi, ID pesanan, dan bukti transfer sebelum menyetujui QRIS Statis.
          </p>
        </div>
        <a
          href={`/api/owner/export?status=${encodeURIComponent(statusFilter)}`}
          className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-[#0d111d] px-4 py-2.5 text-xs font-semibold text-white hover:bg-white/10"
        >
          <Download className="h-4 w-4 text-violet-400" />
          Ekspor Laporan
        </a>
      </div>

      {/* Filters */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-zinc-500" />
          <input
            type="text"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Cari ID Pesanan atau pembeli..."
            className="w-full rounded-xl border border-white/10 bg-[#0d111d] pl-10 pr-3.5 py-2.5 text-xs text-white"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-xl border border-white/10 bg-[#0d111d] px-3.5 py-2.5 text-xs text-white"
        >
          <option value="ALL">Semua Status</option>
          <option value="WAITING_VERIFICATION">Menunggu Validasi (Ada Bukti)</option>
          <option value="PENDING">Menunggu Pembayaran</option>
          <option value="PAID">Berhasil</option>
          <option value="FAILED">Gagal / Ditolak</option>
          <option value="EXPIRED">Kedaluwarsa</option>
          <option value="REFUNDED">Refund</option>
        </select>
        <input
          type="date"
          value={startDate}
          onChange={(e) => setStartDate(e.target.value)}
          className="rounded-xl border border-white/10 bg-[#0d111d] px-3.5 py-2.5 text-xs text-white"
        />
        <input
          type="date"
          value={endDate}
          onChange={(e) => setEndDate(e.target.value)}
          className="rounded-xl border border-white/10 bg-[#0d111d] px-3.5 py-2.5 text-xs text-white"
        />
      </div>

      {/* Table */}
      <div className="overflow-x-auto rounded-2xl border border-white/10 bg-[#0d111d]/90">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-white/10 text-zinc-400 bg-white/[0.02]">
              <th className="px-4 py-3.5">ID Pesanan</th>
              <th className="px-4 py-3.5">Pembeli</th>
              <th className="px-4 py-3.5">Produk</th>
              <th className="px-4 py-3.5">Nominal</th>
              <th className="px-4 py-3.5">Provider</th>
              <th className="px-4 py-3.5">Bukti</th>
              <th className="px-4 py-3.5">Status</th>
              <th className="px-4 py-3.5">Waktu</th>
              <th className="px-4 py-3.5 text-right">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/5">
            {loading ? (
              <tr>
                <td colSpan={9} className="px-4 py-10 text-center text-zinc-500">
                  Memuat riwayat pembayaran...
                </td>
              </tr>
            ) : payments.length === 0 ? (
              <tr>
                <td colSpan={9} className="px-4 py-10 text-center text-zinc-500">
                  Belum ada data pembayaran.
                </td>
              </tr>
            ) : (
              payments.map((p) => (
                <tr key={p.id} className="hover:bg-white/[0.02]">
                  <td className="px-4 py-3 font-mono font-semibold text-white">{p.order_code}</td>
                  <td className="px-4 py-3 text-zinc-200">{p.buyer_name}</td>
                  <td className="px-4 py-3 text-zinc-200">
                    {p.product_name} ({p.product_duration})
                  </td>
                  <td className="px-4 py-3 font-bold text-violet-300">{formatRupiah(p.amount)}</td>
                  <td className="px-4 py-3 text-zinc-400">{p.provider}</td>
                  <td className="px-4 py-3">
                    {p.proof_image_path ? (
                      <button
                        onClick={() => setInspectTarget(p)}
                        className="inline-flex items-center gap-1 text-blue-300 hover:underline"
                      >
                        <Eye className="h-3.5 w-3.5" /> Lihat Bukti
                      </button>
                    ) : (
                      <span className="text-zinc-600">-</span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                        p.status === "PAID"
                          ? "bg-emerald-500/20 text-emerald-300"
                          : p.status === "WAITING_VERIFICATION"
                          ? "bg-blue-500/20 text-blue-300"
                          : p.status === "PENDING"
                          ? "bg-amber-500/20 text-amber-300"
                          : "bg-rose-500/20 text-rose-300"
                      }`}
                    >
                      {p.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-zinc-400 whitespace-nowrap">
                    {formatDateTimeID(p.created_at)}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button
                      onClick={() => {
                        setInspectTarget(p);
                        setNotes(p.notes || "");
                      }}
                      className="rounded-lg border border-violet-500/30 bg-violet-500/10 px-3 py-1.5 text-[11px] font-semibold text-violet-200 hover:bg-violet-500/20"
                    >
                      Periksa
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Inspect & Verify Modal */}
      <Modal
        open={!!inspectTarget}
        onClose={() => setInspectTarget(null)}
        title={`Detail Pembayaran ${inspectTarget?.order_code || ""}`}
        subtitle="Pastikan nominal mutasi masuk sesuai sebelum menyetujui."
        maxWidth="max-w-lg"
      >
        {inspectTarget && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 gap-3 rounded-xl border border-white/10 bg-[#070910] p-4">
              <div>
                <p className="text-zinc-500">ID Pesanan</p>
                <p className="font-mono font-bold text-white">{inspectTarget.order_code}</p>
              </div>
              <div>
                <p className="text-zinc-500">Nominal Tagihan</p>
                <p className="font-bold text-emerald-300 text-sm">
                  {formatRupiah(inspectTarget.amount)}
                </p>
              </div>
              <div>
                <p className="text-zinc-500">Pembeli</p>
                <p className="text-zinc-200">
                  {inspectTarget.buyer_name} ({inspectTarget.telegram_id})
                </p>
              </div>
              <div>
                <p className="text-zinc-500">Status Saat Ini</p>
                <p className="font-semibold text-white">{inspectTarget.status}</p>
              </div>
            </div>

            {inspectTarget.proof_image_path && (
              <div className="space-y-1.5">
                <p className="font-semibold text-zinc-300">Bukti Transaksi Unggahan Pembeli:</p>
                <div className="rounded-xl border border-white/10 bg-black p-2 flex justify-center">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={`/api/files/${inspectTarget.proof_image_path}`}
                    alt="Bukti Pembayaran"
                    className="max-h-72 rounded-lg object-contain"
                  />
                </div>
              </div>
            )}

            {(inspectTarget.status === "PENDING" ||
              inspectTarget.status === "WAITING_VERIFICATION" ||
              inspectTarget.status === "EXPIRED") && (
              <>
                <div>
                  <label className="mb-1 block text-zinc-300">Catatan Verifikasi</label>
                  <input
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Contoh: Mutasi QRIS masuk Rp15.000"
                    className="w-full rounded-xl border border-white/10 bg-[#070910] px-3.5 py-2 text-white"
                  />
                </div>
                <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-white/10">
                  <button
                    disabled={processing}
                    onClick={() => handleAction(inspectTarget.id, "REJECT")}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/30 bg-rose-500/15 px-4 py-2 font-semibold text-rose-200 hover:bg-rose-500/25 disabled:opacity-50"
                  >
                    <XCircle className="h-4 w-4" /> Tolak Pembayaran
                  </button>
                  <button
                    disabled={processing}
                    onClick={() => handleAction(inspectTarget.id, "REFUND")}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-purple-500/30 bg-purple-500/15 px-4 py-2 font-semibold text-purple-200 hover:bg-purple-500/25 disabled:opacity-50"
                  >
                    <RotateCcw className="h-4 w-4" /> Tandai Refund
                  </button>
                  <button
                    disabled={processing}
                    onClick={() => handleAction(inspectTarget.id, "APPROVE")}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-5 py-2 font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
                  >
                    <CheckCircle2 className="h-4 w-4" /> Validasi &amp; Kirim Akun
                  </button>
                </div>
              </>
            )}

            {inspectTarget.verified_by && (
              <p className="text-[11px] text-zinc-500">
                Diverifikasi oleh: {inspectTarget.verified_by} pada{" "}
                {formatDateTimeID(inspectTarget.verified_at)}
              </p>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
