"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Users,
  CheckCircle2,
  ClockAlert,
  ShieldAlert,
  Bot,
  Wallet,
  UserPlus,
  ScrollText,
} from "lucide-react";
import { useRealtime } from "@/components/RealtimeProvider";
import { formatDateTimeID, formatRupiah } from "@/lib/format";

interface AdminOverviewData {
  stats: {
    totalOwners: number;
    activeCount: number;
    monthlyOrYearlyActive: number;
    permanentCount: number;
    expiredCount: number;
    disabledCount: number;
    botsOnline: number;
    totalOrders: number;
    paidOrders: number;
    totalGmv: number;
  };
  recentLogs: Array<{
    id: number;
    actor_type: string;
    owner_id: number | null;
    action: string;
    target_type: string;
    target_id: string;
    created_at: string;
  }>;
}

export default function SuperAdminOverviewPage() {
  const { subscribe } = useRealtime();
  const [data, setData] = useState<AdminOverviewData | null>(null);

  const load = useCallback(async () => {
    const res = await fetch("/api/superadmin/overview");
    if (res.ok) setData(await res.json());
  }, []);

  useEffect(() => {
    load();
    return subscribe(["owner:created", "owner:updated", "owner:deleted", "bot:status"], load);
  }, [load, subscribe]);

  if (!data) {
    return (
      <div className="space-y-4 animate-pulse">
        <div className="h-8 w-64 rounded bg-white/10" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 rounded-2xl bg-white/5" />
          ))}
        </div>
      </div>
    );
  }

  const cards = [
    {
      label: "Total Owner Terdaftar",
      value: data.stats.totalOwners,
      icon: Users,
      cls: "border-indigo-500/30 bg-indigo-500/10 text-indigo-300",
    },
    {
      label: "Akses Aktif & Permanen",
      value: data.stats.activeCount,
      sub: `${data.stats.permanentCount} Permanen`,
      icon: CheckCircle2,
      cls: "border-emerald-500/30 bg-emerald-500/10 text-emerald-300",
    },
    {
      label: "Akses Kedaluwarsa",
      value: data.stats.expiredCount,
      icon: ClockAlert,
      cls: "border-amber-500/30 bg-amber-500/10 text-amber-300",
    },
    {
      label: "Akses Dinonaktifkan",
      value: data.stats.disabledCount,
      icon: ShieldAlert,
      cls: "border-rose-500/30 bg-rose-500/10 text-rose-300",
    },
    {
      label: "Bot Telegram Online",
      value: data.stats.botsOnline,
      icon: Bot,
      cls: "border-blue-500/30 bg-blue-500/10 text-blue-300",
    },
    {
      label: "Total Transaksi Platform",
      value: formatRupiah(data.stats.totalGmv),
      sub: `${data.stats.paidOrders} sukses dari ${data.stats.totalOrders} pesanan`,
      icon: Wallet,
      cls: "border-purple-500/30 bg-purple-500/10 text-purple-300",
    },
  ];

  return (
    <div className="space-y-6 animate-fade-up">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-white">
            SUPPORTDEHAN Command Overview
          </h1>
          <p className="mt-1 text-sm text-zinc-400">
            Pantau seluruh akun Owner, masa aktif lisensi, dan aktivitas keamanan sistem.
          </p>
        </div>
        <Link
          href="/supportdehan/owners/new"
          className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-purple-600 px-4 py-2.5 text-xs font-semibold text-white shadow-lg shadow-indigo-600/25 hover:brightness-110"
        >
          <UserPlus className="h-4 w-4" />
          Buat Akses Owner Baru
        </Link>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {cards.map((c) => {
          const Icon = c.icon;
          return (
            <div key={c.label} className={`rounded-2xl border p-5 ${c.cls}`}>
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-zinc-300">{c.label}</span>
                <Icon className="h-4 w-4" />
              </div>
              <p className="mt-3 text-2xl font-bold text-white">{c.value}</p>
              {c.sub && <p className="mt-1 text-xs text-zinc-400">{c.sub}</p>}
            </div>
          );
        })}
      </div>

      <div className="rounded-2xl border border-indigo-500/20 bg-[#090d18]/95 p-5">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-sm font-semibold text-white flex items-center gap-2">
            <ScrollText className="h-4 w-4 text-indigo-400" />
            Aktivitas Platform Terbaru
          </h3>
          <Link href="/supportdehan/logs" className="text-xs text-indigo-400 hover:text-indigo-300">
            Semua Log →
          </Link>
        </div>
        <div className="space-y-2 text-xs">
          {data.recentLogs.map((l) => (
            <div
              key={l.id}
              className="flex items-center justify-between rounded-xl border border-white/5 bg-[#05070e] px-3.5 py-2.5"
            >
              <div>
                <span className="font-semibold text-white">{l.action}</span>
                <span className="ml-2 text-zinc-400">
                  [{l.actor_type}] {l.target_type} {l.target_id}
                </span>
              </div>
              <span className="text-zinc-500">{formatDateTimeID(l.created_at)}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
