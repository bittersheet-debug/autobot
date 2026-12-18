"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Search, Download } from "lucide-react";
import { useRealtime } from "@/components/RealtimeProvider";
import { formatDateTimeID, formatRupiah } from "@/lib/format";

interface OrderRow {
  id: number;
  order_code: string;
  buyer_name: string;
  buyer_username: string;
  telegram_id: string;
  product_name: string;
  product_duration: string;
  total_amount: number;
  payment_method: string;
  payment_status: string;
  delivery_status: string;
  created_at: string;
}

const PAY_LABELS: Record<string, { label: string; cls: string }> = {
  PENDING: { label: "Menunggu Pembayaran", cls: "bg-amber-500/20 text-amber-300" },
  WAITING_VERIFICATION: { label: "Menunggu Validasi", cls: "bg-blue-500/20 text-blue-300" },
  PAID: { label: "Pembayaran Berhasil", cls: "bg-emerald-500/20 text-emerald-300" },
  FAILED: { label: "Pembayaran Gagal", cls: "bg-rose-500/20 text-rose-300" },
  EXPIRED: { label: "Kedaluwarsa", cls: "bg-zinc-700/50 text-zinc-300" },
  REFUNDED: { label: "Refund", cls: "bg-purple-500/20 text-purple-300" },
};

const DELIV_LABELS: Record<string, string> = {
  PENDING: "Menunggu",
  DELIVERED: "Produk Terkirim",
  FAILED: "Gagal Kirim",
  CANCELLED: "Dibatalkan",
  REFUNDED: "Refund",
};

export default function OrdersHistoryPage() {
  const { subscribe } = useRealtime();
  const [orders, setOrders] = useState<OrderRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState("");
  const [paymentStatus, setPaymentStatus] = useState("ALL");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");

  const load = useCallback(async () => {
    const params = new URLSearchParams();
    if (q.trim()) params.set("q", q.trim());
    if (paymentStatus !== "ALL") params.set("paymentStatus", paymentStatus);
    if (startDate) params.set("startDate", startDate);
    if (endDate) params.set("endDate", endDate);

    try {
      const res = await fetch(`/api/owner/orders?${params.toString()}`);
      if (res.ok) {
        const d = await res.json();
        setOrders(d.orders || []);
      }
    } finally {
      setLoading(false);
    }
  }, [q, paymentStatus, startDate, endDate]);

  useEffect(() => {
    load();
    return subscribe(["order:created", "order:updated", "payment:updated"], load);
  }, [load, subscribe]);

  const exportUrl = `/api/owner/export?status=${encodeURIComponent(
    paymentStatus
  )}&startDate=${encodeURIComponent(startDate)}&endDate=${encodeURIComponent(endDate)}`;

  return (
    <div className="space-y-6 animate-fade-up">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white">Riwayat Pesanan</h1>
          <p className="mt-1 text-sm text-zinc-400">
            Pantau seluruh transaksi pesanan pelanggan Telegram Bot secara real-time.
          </p>
        </div>
        <a
          href={exportUrl}
          className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-[#0d111d] px-4 py-2.5 text-xs font-semibold text-white hover:bg-white/10 transition"
        >
          <Download className="h-4 w-4 text-violet-400" />
          Ekspor Laporan CSV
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
            placeholder="Cari ID Pesanan, pembeli, produk..."
            className="w-full rounded-xl border border-white/10 bg-[#0d111d] pl-10 pr-3.5 py-2.5 text-xs text-white focus:border-violet-500 focus:outline-none"
          />
        </div>
        <select
          value={paymentStatus}
          onChange={(e) => setPaymentStatus(e.target.value)}
          className="rounded-xl border border-white/10 bg-[#0d111d] px-3.5 py-2.5 text-xs text-white"
        >
          <option value="ALL">Semua Status Pembayaran</option>
          <option value="PENDING">Menunggu Pembayaran</option>
          <option value="WAITING_VERIFICATION">Menunggu Validasi</option>
          <option value="PAID">Pembayaran Berhasil</option>
          <option value="FAILED">Pembayaran Gagal</option>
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
              <th className="px-4 py-3.5">Telegram ID</th>
              <th className="px-4 py-3.5">Produk</th>
              <th className="px-4 py-3.5">Harga</th>
              <th className="px-4 py-3.5">Metode</th>
              <th className="px-4 py-3.5">Status Bayar</th>
              <th className="px-4 py-3.5">Pengiriman</th>
              <th className="px-4 py-3.5">Waktu</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/5">
            {loading ? (
              <tr>
                <td colSpan={9} className="px-4 py-10 text-center text-zinc-500">
                  Memuat riwayat pesanan...
                </td>
              </tr>
            ) : orders.length === 0 ? (
              <tr>
                <td colSpan={9} className="px-4 py-10 text-center text-zinc-500">
                  Belum ada data pesanan.
                </td>
              </tr>
            ) : (
              orders.map((o) => {
                const badge = PAY_LABELS[o.payment_status] || {
                  label: o.payment_status,
                  cls: "bg-zinc-700 text-zinc-200",
                };
                return (
                  <tr key={o.id} className="hover:bg-white/[0.02]">
                    <td className="px-4 py-3 font-mono font-semibold text-white">
                      {o.order_code}
                    </td>
                    <td className="px-4 py-3 text-zinc-200">
                      {o.buyer_name}
                      {o.buyer_username && (
                        <span className="block text-[11px] text-zinc-500">@{o.buyer_username}</span>
                      )}
                    </td>
                    <td className="px-4 py-3 font-mono text-zinc-400">{o.telegram_id}</td>
                    <td className="px-4 py-3 text-white">
                      {o.product_name}{" "}
                      <span className="text-zinc-400">({o.product_duration})</span>
                    </td>
                    <td className="px-4 py-3 font-semibold text-violet-300">
                      {formatRupiah(o.total_amount)}
                    </td>
                    <td className="px-4 py-3 text-zinc-400">{o.payment_method}</td>
                    <td className="px-4 py-3">
                      <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${badge.cls}`}>
                        {badge.label}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-zinc-300">
                      {DELIV_LABELS[o.delivery_status] || o.delivery_status}
                    </td>
                    <td className="px-4 py-3 text-zinc-400 whitespace-nowrap">
                      {formatDateTimeID(o.created_at)}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
