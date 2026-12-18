"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Bot, Play, Square, RotateCw, KeyRound, ShieldCheck, Copy, Activity } from "lucide-react";
import { useToast } from "@/components/ui/ToastProvider";
import { useRealtime } from "@/components/RealtimeProvider";
import { formatDateTimeID } from "@/lib/format";

interface BotInfo {
  botName: string;
  botUsername: string;
  tokenMasked: string;
  hasToken: boolean;
  status: string;
  desiredState: string;
  runMode: "POLLING" | "WEBHOOK";
  webhookUrl: string;
  defaultWebhookUrl: string;
  lastError: string;
  lastHeartbeatAt: string | null;
  startedAt: string | null;
}

export default function BotTokenPage() {
  const toast = useToast();
  const { subscribe } = useRealtime();
  const [info, setInfo] = useState<BotInfo | null>(null);
  const [botName, setBotName] = useState("");
  const [botUsername, setBotUsername] = useState("");
  const [apiToken, setApiToken] = useState("");
  const [runMode, setRunMode] = useState<"POLLING" | "WEBHOOK">("POLLING");
  const [webhookUrl, setWebhookUrl] = useState("");
  const [saving, setSaving] = useState(false);
  const [controlling, setControlling] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch("/api/owner/bot/token");
    if (res.ok) {
      const data = await res.json();
      const b = data.bot as BotInfo;
      setInfo(b);
      setBotName(b.botName);
      setBotUsername(b.botUsername);
      setRunMode(b.runMode || "POLLING");
      setWebhookUrl(b.webhookUrl || b.defaultWebhookUrl || "");
    }
  }, []);

  useEffect(() => {
    load();
    return subscribe(["bot:status"], load);
  }, [load, subscribe]);

  const handleSaveToken = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/owner/bot/token", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          botName: botName.trim(),
          botUsername: botUsername.trim(),
          apiToken: apiToken.trim(),
          runMode,
          webhookUrl: webhookUrl.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      toast.success("Konfigurasi Bot Tersimpan", "Token diverifikasi & dienkripsi dengan AES-256-GCM.");
      setApiToken("");
      load();
    } catch (err) {
      toast.error("Gagal menyimpan token", err instanceof Error ? err.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  const handleControl = async (action: "start" | "stop" | "restart") => {
    setControlling(true);
    try {
      const res = await fetch("/api/owner/bot/control", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      toast.success(
        action === "start"
          ? "Bot Telegram Dijalankan"
          : action === "stop"
          ? "Bot Telegram Dihentikan"
          : "Bot Telegram Direstart"
      );
      load();
    } catch (err) {
      toast.error("Gagal mengontrol bot", err instanceof Error ? err.message : undefined);
    } finally {
      setControlling(false);
    }
  };

  return (
    <div className="space-y-6 animate-fade-up max-w-4xl">
      <div>
        <h1 className="text-2xl font-bold text-white">Bot API Token &amp; LiveBot</h1>
        <p className="mt-1 text-sm text-zinc-400">
          Hubungkan Bot Telegram Anda menggunakan API Token dari @BotFather. Token dienkripsi penuh dan terisolasi per Owner.
        </p>
      </div>

      {/* Live Status & Controls */}
      <div className="rounded-2xl border border-white/10 bg-[#0d111d]/90 p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div
              className={`flex h-12 w-12 items-center justify-center rounded-2xl border ${
                info?.status === "ONLINE"
                  ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                  : info?.status === "ERROR"
                  ? "border-rose-500/40 bg-rose-500/15 text-rose-300"
                  : "border-zinc-700 bg-zinc-800/60 text-zinc-400"
              }`}
            >
              <Bot className="h-6 w-6" />
            </div>
            <div>
              <div className="flex items-center gap-2.5">
                <h2 className="text-base font-bold text-white">
                  {info?.botName || "Bot Belum Dikonfigurasi"}
                </h2>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                    info?.status === "ONLINE"
                      ? "bg-emerald-500/20 text-emerald-300"
                      : info?.status === "CONNECTING"
                      ? "bg-amber-500/20 text-amber-300"
                      : info?.status === "ERROR"
                      ? "bg-rose-500/20 text-rose-300"
                      : "bg-zinc-700/60 text-zinc-300"
                  }`}
                >
                  {info?.status || "OFFLINE"}
                </span>
              </div>
              <p className="text-xs text-zinc-400 mt-0.5">
                {info?.botUsername || "-"} · Mode: {info?.runMode || "POLLING"}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => handleControl("start")}
              disabled={controlling || !info?.hasToken || info?.status === "ONLINE"}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-40"
            >
              <Play className="h-3.5 w-3.5" />
              Mulai Bot
            </button>
            <button
              onClick={() => handleControl("stop")}
              disabled={controlling || info?.status === "OFFLINE"}
              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/30 bg-rose-500/15 px-4 py-2 text-xs font-semibold text-rose-200 hover:bg-rose-500/25 disabled:opacity-40"
            >
              <Square className="h-3.5 w-3.5" />
              Hentikan Bot
            </button>
            <button
              onClick={() => handleControl("restart")}
              disabled={controlling || !info?.hasToken}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-4 py-2 text-xs font-semibold text-white hover:bg-white/10 disabled:opacity-40"
            >
              <RotateCw className="h-3.5 w-3.5" />
              Restart Bot
            </button>
          </div>
        </div>

        {/* Monitoring Box */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 rounded-xl border border-white/5 bg-[#070910] p-4 text-xs">
          <div>
            <p className="text-zinc-500">Token Tersimpan</p>
            <p className="mt-1 font-mono text-zinc-200">
              {info?.hasToken ? info.tokenMasked : "Belum diisi"}
            </p>
          </div>
          <div>
            <p className="text-zinc-500 flex items-center gap-1">
              <Activity className="h-3 w-3 text-emerald-400" /> Heartbeat Terakhir
            </p>
            <p className="mt-1 text-zinc-200">
              {info?.lastHeartbeatAt ? formatDateTimeID(info.lastHeartbeatAt) : "-"}
            </p>
          </div>
          <div>
            <p className="text-zinc-500">Mulai Berjalan</p>
            <p className="mt-1 text-zinc-200">
              {info?.startedAt ? formatDateTimeID(info.startedAt) : "-"}
            </p>
          </div>
        </div>

        {info?.lastError && (
          <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">
            <strong>Error Koneksi:</strong> {info.lastError}
          </div>
        )}
      </div>

      {/* Token Configuration Form */}
      <form
        onSubmit={handleSaveToken}
        className="rounded-2xl border border-white/10 bg-[#0d111d]/90 p-6 space-y-4"
      >
        <div className="flex items-center gap-2 text-sm font-semibold text-white">
          <ShieldCheck className="h-4 w-4 text-violet-400" />
          Hubungkan &amp; Enkripsi Token BotFather
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-zinc-300">Nama Bot</label>
            <input
              type="text"
              required
              value={botName}
              onChange={(e) => setBotName(e.target.value)}
              placeholder="AutoOrder Store Bot"
              className="w-full rounded-xl border border-white/10 bg-[#070910] px-3.5 py-2.5 text-sm text-white"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-zinc-300">
              Username Bot (otomatis terisi saat verifikasi)
            </label>
            <input
              type="text"
              value={botUsername}
              onChange={(e) => setBotUsername(e.target.value)}
              placeholder="@tokoku_bot"
              className="w-full rounded-xl border border-white/10 bg-[#070910] px-3.5 py-2.5 text-sm text-white"
            />
          </div>
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-medium text-zinc-300">
            API Token BotFather
          </label>
          <input
            type="password"
            required={!info?.hasToken}
            value={apiToken}
            onChange={(e) => setApiToken(e.target.value)}
            placeholder={
              info?.hasToken
                ? `Token tersimpan (${info.tokenMasked}) — isi hanya jika ingin mengganti`
                : "1234567890:AAF..."
            }
            className="w-full rounded-xl border border-white/10 bg-[#070910] px-3.5 py-2.5 text-sm font-mono text-white"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-zinc-300">Mode Koneksi</label>
            <select
              value={runMode}
              onChange={(e) => setRunMode(e.target.value as "POLLING" | "WEBHOOK")}
              className="w-full rounded-xl border border-white/10 bg-[#070910] px-3.5 py-2.5 text-sm text-white"
            >
              <option value="POLLING">Long Polling (Cocok untuk Lokal &amp; VPS tanpa domain HTTPS)</option>
              <option value="WEBHOOK">Telegram Webhook (Wajib domain HTTPS publik)</option>
            </select>
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-zinc-300">
              URL Webhook Telegram
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={webhookUrl}
                onChange={(e) => setWebhookUrl(e.target.value)}
                className="flex-1 rounded-xl border border-white/10 bg-[#070910] px-3 py-2 text-xs font-mono text-zinc-200"
              />
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(webhookUrl);
                  toast.success("URL Webhook disalin");
                }}
                className="rounded-xl border border-white/10 px-3 text-zinc-300 hover:bg-white/10"
              >
                <Copy className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 to-blue-600 px-6 py-2.5 text-sm font-semibold text-white shadow-lg shadow-violet-600/25 hover:brightness-110 disabled:opacity-50"
        >
          <KeyRound className="h-4 w-4" />
          {saving ? "Memverifikasi & Menyimpan..." : "Simpan & Verifikasi Token"}
        </button>
      </form>
    </div>
  );
}
