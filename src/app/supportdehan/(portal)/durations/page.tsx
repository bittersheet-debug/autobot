"use client";

import React, { useEffect, useState } from "react";
import { CalendarClock, Save } from "lucide-react";
import { useToast } from "@/components/ui/ToastProvider";
import { calculateExpiryDate } from "@/lib/access-duration";
import { formatDateID } from "@/lib/format";

interface DurationConfig {
  PERBULAN: { label: string; enabled: boolean; description: string };
  PERTAHUN: { label: string; enabled: boolean; description: string };
  PERMANEN: { label: string; enabled: boolean; description: string };
  enforce_auto_expiry: boolean;
}

export default function DurationsSettingsPage() {
  const toast = useToast();
  const [cfg, setCfg] = useState<DurationConfig | null>(null);
  const [simDate, setSimDate] = useState("2026-12-19");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetch("/api/superadmin/durations")
      .then((r) => r.json())
      .then((d) => {
        if (d.durations) setCfg(d.durations);
      })
      .catch(() => {});
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cfg) return;
    setSaving(true);
    try {
      const res = await fetch("/api/superadmin/durations", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(cfg),
      });
      if (!res.ok) throw new Error();
      toast.success("Pengaturan durasi disimpan");
    } catch {
      toast.error("Gagal menyimpan pengaturan durasi");
    } finally {
      setSaving(false);
    }
  };

  const base = new Date(`${simDate}T00:00:00+07:00`);
  const simMonth = !Number.isNaN(base.getTime()) ? calculateExpiryDate(base, "PERBULAN") : null;
  const simYear = !Number.isNaN(base.getTime()) ? calculateExpiryDate(base, "PERTAHUN") : null;

  return (
    <div className="space-y-6 animate-fade-up max-w-3xl">
      <div>
        <h1 className="text-2xl font-bold text-white">Pengaturan Durasi Akses</h1>
        <p className="mt-1 text-sm text-zinc-400">
          Konfigurasi aturan perhitungan kalender otomatis untuk akses PERBULAN, PERTAHUN, dan PERMANEN.
        </p>
      </div>

      {/* Calendar Simulator */}
      <div className="rounded-2xl border border-indigo-500/25 bg-[#090d18]/95 p-5 space-y-3">
        <div className="flex items-center gap-2 text-sm font-semibold text-white">
          <CalendarClock className="h-4 w-4 text-indigo-400" />
          Simulasi Perhitungan Kalender Otomatis
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <div>
            <label className="mb-1 block text-zinc-400">Tanggal Mulai</label>
            <input
              type="date"
              value={simDate}
              onChange={(e) => setSimDate(e.target.value)}
              className="w-full rounded-xl border border-white/10 bg-[#05070e] px-3 py-2 text-white"
            />
          </div>
          <div className="rounded-xl border border-white/10 bg-[#05070e] p-3">
            <p className="text-zinc-500">PERBULAN Berakhir</p>
            <p className="mt-1 font-bold text-emerald-300">
              {simMonth ? formatDateID(simMonth) : "-"}
            </p>
          </div>
          <div className="rounded-xl border border-white/10 bg-[#05070e] p-3">
            <p className="text-zinc-500">PERTAHUN Berakhir</p>
            <p className="mt-1 font-bold text-indigo-300">
              {simYear ? formatDateID(simYear) : "-"}
            </p>
          </div>
        </div>
      </div>

      {cfg && (
        <form
          onSubmit={handleSave}
          className="rounded-2xl border border-white/10 bg-[#090d18]/95 p-6 space-y-4"
        >
          {(["PERBULAN", "PERTAHUN", "PERMANEN"] as const).map((k) => (
            <div key={k} className="rounded-xl border border-white/10 bg-[#05070e] p-4 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-white">{k}</span>
                <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={cfg[k].enabled}
                    onChange={(e) =>
                      setCfg({ ...cfg, [k]: { ...cfg[k], enabled: e.target.checked } })
                    }
                    className="rounded border-white/20 bg-black text-indigo-600"
                  />
                  Aktif
                </label>
              </div>
              <input
                type="text"
                value={cfg[k].label}
                onChange={(e) => setCfg({ ...cfg, [k]: { ...cfg[k], label: e.target.value } })}
                className="w-full rounded-lg border border-white/10 bg-[#090d18] px-3 py-2 text-xs text-white"
              />
              <input
                type="text"
                value={cfg[k].description}
                onChange={(e) =>
                  setCfg({ ...cfg, [k]: { ...cfg[k], description: e.target.value } })
                }
                className="w-full rounded-lg border border-white/10 bg-[#090d18] px-3 py-2 text-xs text-zinc-400"
              />
            </div>
          ))}

          <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
            <input
              type="checkbox"
              checked={cfg.enforce_auto_expiry}
              onChange={(e) => setCfg({ ...cfg, enforce_auto_expiry: e.target.checked })}
              className="rounded border-white/20 bg-black text-indigo-600"
            />
            Tolak login &amp; tandai KEDALUWARSA secara otomatis tepat saat melewati tanggal berakhir
          </label>

          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
          >
            <Save className="h-4 w-4" />
            {saving ? "Menyimpan..." : "Simpan Pengaturan Durasi"}
          </button>
        </form>
      )}
    </div>
  );
}
