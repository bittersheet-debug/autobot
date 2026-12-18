"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Package,
  FolderTree,
  Layers,
  ShoppingBag,
  CheckCircle2,
  Wallet,
  Users,
  Bot,
  Activity,
  ArrowUpRight,
  RefreshCw,
} from "lucide-react";
import { SalesChart, type SalesDataPoint } from "@/components/ui/SalesChart";
import { useRealtime } from "@/components/RealtimeProvider";
import { formatDateTimeID, formatRupiah } from "@/lib/format";

interface OverviewData {
  stats: {
    totalProducts: number;
    totalCategories: number;
    totalAvailableStock: number;
    totalOrders: number;
    totalSuccessfulTransactions: number;
    totalRevenue: number;
    totalCustomers: number;
  };
  bot: {
    botName: string;
    botUsername: string;
    status: string;
    runMode: string;
    lastHeartbeatAt: string | null;
    lastError: string;
  };
  dailySales: SalesDataPoint[];
  monthlySales: SalesDataPoint[];
  recentOrders: Array<{
    id: number;
    order_code: string;
    buyer_name: string;
    product_name: string;
    total_amount: number;
    payment_status: string;
    delivery_status: string;
    created_at: string;
  }>;
  recentActivities: Array<{
    id: number;
    actor_type: string;
    action: string;
    target_type: string;
    target_id: string;
    created_at: string;
  }>;
}

export default function OwnerOverviewPage() {
  const { subscribe } = useRealtime();
  const [data, setData] = useState<OverviewData | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/owner/overview");
      if (res.ok) {
        setData(await res.json());
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
    return subscribe(
      [
        "order:created",
        "order:updated",
        "payment:updated",
        "stock:updated",
        "product:updated",
        "category:updated",
        "bot:status",
        "customer:active",
        "stats:updated",
      ],
      () => {
        load();
      }
    );
  }, [load, subscribe]);

  if (loading || !data) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="h-8 w-56 rounded-lg bg-white/10" />
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="h-28 rounded-2xl bg-white/5 border border-white/10" />
          ))}
        </div>
        <div className="h-72 rounded-2xl bg-white/5 border border-white/10" />
      </div>
    );
  }

  const statCards = [
    {
      label: "Total Pendapatan",
      value: formatRupiah(data.stats.totalRevenue),
      icon: Wallet,
      accent: "from-violet-600/20 to-blue-600/10 border-violet-500/30 text-violet-300",
    },
    {
      label: "Transaksi Berhasil",
      value: String(data.stats.totalSuccessfulTransactions),
      icon: CheckCircle2,
      accent: "from-emerald-600/20 to-teal-600/10 border-emerald-500/30 text-emerald-300",
    },
    {
      label: "Total Pesanan",
      value: String(data.stats.totalOrders),
      icon: ShoppingBag,
      accent: "from-blue-600/20 to-cyan-600/10 border-blue-500/30 text-blue-300",
    },
    {
      label: "Stok Tersedia",
      value: `${data.stats.totalAvailableStock} Akun`,
      icon: Layers,
      accent: "from-amber-600/20 to-orange-600/10 border-amber-500/30 text-amber-300",
    },
    {
      label: "Total Produk",
      value: String(data.stats.totalProducts),
      icon: Package,
      accent: "from-fuchsia-600/20 to-purple-600/10 border-fuchsia-500/30 text-fuchsia-300",
    },
    {
      label: "Total Kategori",
      value: String(data.stats.totalCategories),
      icon: FolderTree,
      accent: "from-indigo-600/20 to-violet-600/10 border-indigo-500/30 text-indigo-300",
    },
    {
      label: "Jumlah Pelanggan",
      value: String(data.stats.totalCustomers),
      icon: Users,
      accent: "from-sky-600/20 to-blue-600/10 border-sky-500/30 text-sky-300",
    },
    {
      label: "Status Telegram Bot",
      value: data.bot.status,
      sub: data.bot.botUsername || "Belum diatur",
      icon: Bot,
      accent:
        data.bot.status === "ONLINE"
          ? "from-emerald-600/25 to-blue-600/15 border-emerald-500/40 text-emerald-300"
          : "from-rose-600/20 to-zinc-800/40 border-rose-500/30 text-rose-300",
    },
  ];

  return (
    <div className="space-y-6 animate-fade-up">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">Overview Toko</h1>
          <p className="mt-1 text-sm text-zinc-400">
            Ringkasan real-time produk, stok, transaksi QRIS, dan status Bot Telegram Anda.
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            onClick={load}
            className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-[#0d111d] px-3.5 py-2 text-xs font-medium text-zinc-300 hover:bg-white/5 transition"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
          <Link
            href="/dashboard/products/new"
            className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-violet-600 to-blue-600 px-4 py-2 text-xs font-semibold text-white shadow-lg shadow-violet-600/25 hover:brightness-110 transition"
          >
            Tambah Barang
            <ArrowUpRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>

      {/* Stat Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {statCards.map((c) => {
          const Icon = c.icon;
          return (
            <div
              key={c.label}
              className={`rounded-2xl border bg-gradient-to-br p-5 transition hover:border-white/20 ${c.accent}`}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-zinc-300">{c.label}</span>
                <div className="rounded-xl bg-black/30 p-2">
                  <Icon className="h-4 w-4" />
                </div>
              </div>
              <p className="mt-3 text-2xl font-bold text-white tracking-tight">{c.value}</p>
              {c.sub && <p className="mt-1 text-xs text-zinc-400 truncate">{c.sub}</p>}
            </div>
          );
        })}
      </div>

      {/* Sales Charts */}
      <SalesChart daily={data.dailySales} monthly={data.monthlySales} />

      {/* Recent Orders & Recent Activities */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-2xl border border-white/10 bg-[#0d111d]/90 p-5">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-semibold text-white">Pesanan Terbaru</h3>
            <Link
              href="/dashboard/orders"
              className="text-xs font-medium text-violet-400 hover:text-violet-300"
            >
              Lihat Semua →
            </Link>
          </div>
          {data.recentOrders.length === 0 ? (
            <p className="py-8 text-center text-xs text-zinc-500">
              Belum ada pesanan masuk dari Telegram Bot.
            </p>
          ) : (
            <div className="space-y-2.5">
              {data.recentOrders.map((o) => (
                <div
                  key={o.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-white/5 bg-[#070910] px-3.5 py-2.5 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-white truncate">
                      {o.product_name}{" "}
                      <span className="font-mono text-zinc-400">({o.order_code})</span>
                    </p>
                    <p className="text-[11px] text-zinc-400 truncate">
                      {o.buyer_name} · {formatDateTimeID(o.created_at)}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="font-semibold text-white">{formatRupiah(o.total_amount)}</p>
                    <span
                      className={`inline-block mt-0.5 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                        o.payment_status === "PAID"
                          ? "bg-emerald-500/20 text-emerald-300"
                          : o.payment_status === "PENDING" ||
                            o.payment_status === "WAITING_VERIFICATION"
                          ? "bg-amber-500/20 text-amber-300"
                          : "bg-rose-500/20 text-rose-300"
                      }`}
                    >
                      {o.payment_status}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-white/10 bg-[#0d111d]/90 p-5">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-semibold text-white flex items-center gap-2">
              <Activity className="h-4 w-4 text-blue-400" />
              Aktivitas Terbaru
            </h3>
            <Link
              href="/dashboard/account"
              className="text-xs font-medium text-violet-400 hover:text-violet-300"
            >
              Audit Log →
            </Link>
          </div>
          {data.recentActivities.length === 0 ? (
            <p className="py-8 text-center text-xs text-zinc-500">Belum ada aktivitas tercatat.</p>
          ) : (
            <div className="space-y-2.5">
              {data.recentActivities.map((act) => (
                <div
                  key={act.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-white/5 bg-[#070910] px-3.5 py-2.5 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-medium text-zinc-200 truncate">{act.action}</p>
                    <p className="text-[11px] text-zinc-500">
                      {act.actor_type} · {act.target_type} {act.target_id}
                    </p>
                  </div>
                  <span className="text-[11px] text-zinc-500 shrink-0">
                    {formatDateTimeID(act.created_at)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
