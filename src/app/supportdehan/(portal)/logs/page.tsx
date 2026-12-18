"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Search } from "lucide-react";
import { formatDateTimeID } from "@/lib/format";

interface AuditLogRow {
  id: number;
  actor_type: string;
  owner_username: string | null;
  action: string;
  target_type: string;
  target_id: string;
  metadata: Record<string, unknown>;
  ip_address: string;
  created_at: string;
}

export default function SuperAdminLogsPage() {
  const [logs, setLogs] = useState<AuditLogRow[]>([]);
  const [actorType, setActorType] = useState("ALL");
  const [q, setQ] = useState("");

  const load = useCallback(async () => {
    const params = new URLSearchParams({ actorType });
    if (q.trim()) params.set("q", q.trim());
    const res = await fetch(`/api/superadmin/logs?${params.toString()}`);
    if (res.ok) {
      const d = await res.json();
      setLogs(d.logs || []);
    }
  }, [actorType, q]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="space-y-6 animate-fade-up">
      <div>
        <h1 className="text-2xl font-bold text-white">Riwayat Aktivitas Platform</h1>
        <p className="mt-1 text-sm text-zinc-400">
          Audit log lengkap aktivitas Super Admin, Owner, Bot, dan Webhook (kredensial sensitif disensor otomatis).
        </p>
      </div>

      <div className="flex flex-wrap gap-3">
        <div className="relative flex-1 min-w-[240px]">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-zinc-500" />
          <input
            type="text"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Cari aksi atau username owner..."
            className="w-full rounded-xl border border-white/10 bg-[#090d18] pl-10 pr-4 py-2.5 text-xs text-white"
          />
        </div>
        <select
          value={actorType}
          onChange={(e) => setActorType(e.target.value)}
          className="rounded-xl border border-white/10 bg-[#090d18] px-4 py-2.5 text-xs text-white"
        >
          <option value="ALL">Semua Aktor</option>
          <option value="SUPERADMIN">SUPERADMIN</option>
          <option value="OWNER">OWNER</option>
          <option value="BOT">BOT</option>
          <option value="WEBHOOK">WEBHOOK</option>
          <option value="SYSTEM">SYSTEM</option>
        </select>
      </div>

      <div className="overflow-x-auto rounded-2xl border border-indigo-500/20 bg-[#090d18]/95">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-white/10 text-zinc-400 bg-white/[0.02]">
              <th className="px-4 py-3.5">Waktu</th>
              <th className="px-4 py-3.5">Aktor</th>
              <th className="px-4 py-3.5">Owner</th>
              <th className="px-4 py-3.5">Aksi</th>
              <th className="px-4 py-3.5">Target</th>
              <th className="px-4 py-3.5">IP</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/5">
            {logs.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-10 text-center text-zinc-500">
                  Tidak ada log aktivitas.
                </td>
              </tr>
            ) : (
              logs.map((l) => (
                <tr key={l.id} className="hover:bg-white/[0.02]">
                  <td className="px-4 py-3 text-zinc-400 whitespace-nowrap">
                    {formatDateTimeID(l.created_at)}
                  </td>
                  <td className="px-4 py-3">
                    <span className="rounded bg-indigo-500/20 px-2 py-0.5 text-[10px] font-bold text-indigo-300">
                      {l.actor_type}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-zinc-200">{l.owner_username || "-"}</td>
                  <td className="px-4 py-3 font-semibold text-white">{l.action}</td>
                  <td className="px-4 py-3 font-mono text-zinc-400">
                    {l.target_type} {l.target_id}
                  </td>
                  <td className="px-4 py-3 font-mono text-zinc-500">{l.ip_address || "-"}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
