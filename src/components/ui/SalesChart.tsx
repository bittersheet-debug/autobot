"use client";

import React, { useState } from "react";

export interface SalesDataPoint {
  label: string;
  orders: number;
  revenue: number;
}

export function SalesChart({
  daily,
  monthly,
}: {
  daily: SalesDataPoint[];
  monthly: SalesDataPoint[];
}) {
  const [mode, setMode] = useState<"daily" | "monthly">("daily");
  const [metric, setMetric] = useState<"revenue" | "orders">("revenue");
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const data = mode === "daily" ? daily : monthly;
  const maxVal = Math.max(
    1,
    ...data.map((d) => (metric === "revenue" ? d.revenue : d.orders))
  );

  const formatVal = (v: number) =>
    metric === "revenue" ? `Rp${v.toLocaleString("id-ID")}` : `${v} order`;

  return (
    <div className="rounded-2xl border border-white/10 bg-[#0d111d]/90 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
        <div>
          <h3 className="text-base font-semibold text-white">
            Grafik Penjualan {mode === "daily" ? "Harian (14 Hari)" : "Bulanan (12 Bulan)"}
          </h3>
          <p className="text-xs text-zinc-400">
            Menampilkan transaksi pembayaran berhasil secara real-time
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-xl border border-white/10 bg-[#070910] p-1 text-xs">
            <button
              onClick={() => setMode("daily")}
              className={`rounded-lg px-3 py-1.5 font-medium transition ${
                mode === "daily"
                  ? "bg-violet-600 text-white shadow"
                  : "text-zinc-400 hover:text-white"
              }`}
            >
              Harian
            </button>
            <button
              onClick={() => setMode("monthly")}
              className={`rounded-lg px-3 py-1.5 font-medium transition ${
                mode === "monthly"
                  ? "bg-violet-600 text-white shadow"
                  : "text-zinc-400 hover:text-white"
              }`}
            >
              Bulanan
            </button>
          </div>
          <div className="inline-flex rounded-xl border border-white/10 bg-[#070910] p-1 text-xs">
            <button
              onClick={() => setMetric("revenue")}
              className={`rounded-lg px-2.5 py-1.5 font-medium transition ${
                metric === "revenue"
                  ? "bg-blue-600 text-white shadow"
                  : "text-zinc-400 hover:text-white"
              }`}
            >
              Pendapatan
            </button>
            <button
              onClick={() => setMetric("orders")}
              className={`rounded-lg px-2.5 py-1.5 font-medium transition ${
                metric === "orders"
                  ? "bg-blue-600 text-white shadow"
                  : "text-zinc-400 hover:text-white"
              }`}
            >
              Jumlah Order
            </button>
          </div>
        </div>
      </div>

      <div className="relative h-56 flex items-end gap-1.5 pt-8 pb-2">
        {/* Horizontal subtle guide lines */}
        <div className="pointer-events-none absolute inset-x-0 top-8 bottom-8 flex flex-col justify-between">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="w-full border-t border-dashed border-white/5" />
          ))}
        </div>

        {data.map((d, idx) => {
          const val = metric === "revenue" ? d.revenue : d.orders;
          const pct = Math.max(val > 0 ? 8 : 3, Math.round((val / maxVal) * 100));
          const isHovered = hoveredIdx === idx;
          return (
            <div
              key={d.label + idx}
              className="relative flex-1 flex flex-col items-center h-full justify-end group"
              onMouseEnter={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx(null)}
            >
              {isHovered && (
                <div className="absolute -top-2 z-20 whitespace-nowrap rounded-lg border border-violet-500/40 bg-[#13192c] px-2.5 py-1 text-[11px] font-medium text-white shadow-xl">
                  <span className="text-zinc-400">{d.label}: </span>
                  <span className="text-violet-300">{formatVal(val)}</span>
                </div>
              )}
              <div className="w-full flex-1 flex items-end px-0.5">
                <div
                  style={{ height: `${pct}%` }}
                  className={`w-full rounded-t-md transition-all duration-300 ${
                    val > 0
                      ? "bg-gradient-to-t from-violet-600/80 via-violet-500/85 to-blue-400 group-hover:brightness-125"
                      : "bg-white/5 group-hover:bg-white/10"
                  }`}
                />
              </div>
              <span className="mt-2 text-[10px] text-zinc-500 truncate max-w-full">
                {d.label}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
