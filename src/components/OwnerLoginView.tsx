"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Bot, KeyRound, Lock, User, ArrowRight, AlertTriangle, Shield } from "lucide-react";
import { useToast } from "./ui/ToastProvider";

export function OwnerLoginView() {
  const router = useRouter();
  const toast = useToast();
  const [username, setUsername] = useState("");
  const [accessKey, setAccessKey] = useState("");
  const [loading, setLoading] = useState(false);
  const [checkingSession, setCheckingSession] = useState(true);
  const [errorMsg, setErrorMsg] = useState("");
  const [siteInfo, setSiteInfo] = useState<{
    siteName: string;
    siteTagline: string;
    loginNotice: string;
    maintenanceMode: boolean;
  }>({
    siteName: "AutoOrder Portal",
    siteTagline: "Telegram AutoOrder Bot & Store Management System",
    loginNotice: "",
    maintenanceMode: false,
  });

  useEffect(() => {
    fetch("/api/auth/owner/me")
      .then((r) => r.json())
      .then((data) => {
        if (data.authenticated) {
          router.replace("/dashboard");
          return;
        }
        if (data.site) setSiteInfo(data.site);
      })
      .catch(() => {})
      .finally(() => setCheckingSession(false));
  }, [router]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg("");
    setLoading(true);
    try {
      const res = await fetch("/api/auth/owner/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, accessKey }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || "Login gagal. Periksa Username dan ID Akses Anda.");
        toast.error("Login Ditolak", data.error);
        setLoading(false);
        return;
      }
      toast.success("Login Berhasil", `Selamat datang, ${data.owner?.storeName || username}`);
      router.replace("/dashboard");
    } catch {
      setErrorMsg("Terjadi gangguan koneksi ke server.");
      setLoading(false);
    }
  };

  if (checkingSession) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#06080f]">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-violet-500 border-t-transparent" />
      </div>
    );
  }

  return (
    <div className="relative min-h-screen flex flex-col justify-center items-center overflow-hidden bg-[#06080f] px-4 py-12">
      {/* Background atmospheric glow */}
      <div className="pointer-events-none absolute -top-40 left-1/4 h-96 w-96 rounded-full bg-violet-600/20 blur-[128px]" />
      <div className="pointer-events-none absolute -bottom-40 right-1/4 h-96 w-96 rounded-full bg-blue-600/15 blur-[128px]" />

      <div className="relative z-10 w-full max-w-md animate-fade-up">
        <div className="mb-8 text-center">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-violet-600 to-blue-600 shadow-2xl shadow-violet-600/30 ring-1 ring-white/20">
            <Bot className="h-7 w-7 text-white" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-white">{siteInfo.siteName}</h1>
          <p className="mt-1.5 text-sm text-zinc-400">{siteInfo.siteTagline}</p>
        </div>

        {siteInfo.loginNotice && (
          <div className="mb-4 rounded-xl border border-violet-500/30 bg-violet-500/10 px-4 py-3 text-xs text-violet-200">
            {siteInfo.loginNotice}
          </div>
        )}

        <div className="rounded-2xl border border-white/10 bg-[#0d111d]/90 p-7 shadow-2xl backdrop-blur-xl">
          <div className="mb-6">
            <h2 className="text-lg font-semibold text-white">Login Owner Dashboard</h2>
            <p className="mt-1 text-xs text-zinc-400">
              Masuk menggunakan Username dan ID Akses resmi dari Super Admin SUPPORTDEHAN.
            </p>
          </div>

          {errorMsg && (
            <div className="mb-5 flex items-start gap-2.5 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
              <span>{errorMsg}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-zinc-300">Username</label>
              <div className="relative">
                <User className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-zinc-500" />
                <input
                  type="text"
                  required
                  autoComplete="username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Masukkan username owner"
                  className="w-full rounded-xl border border-white/10 bg-[#070910] pl-10 pr-4 py-3 text-sm text-white placeholder:text-zinc-600 focus:border-violet-500 focus:ring-1 focus:ring-violet-500 focus:outline-none transition"
                />
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-zinc-300">ID Akses</label>
              <div className="relative">
                <KeyRound className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-zinc-500" />
                <input
                  type="password"
                  required
                  autoComplete="current-password"
                  value={accessKey}
                  onChange={(e) => setAccessKey(e.target.value)}
                  placeholder="Contoh: AO-XXXX-XXXX-XXXX"
                  className="w-full rounded-xl border border-white/10 bg-[#070910] pl-10 pr-4 py-3 text-sm font-mono text-white placeholder:text-zinc-600 focus:border-violet-500 focus:ring-1 focus:ring-violet-500 focus:outline-none transition"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading || siteInfo.maintenanceMode}
              className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 to-blue-600 py-3 text-sm font-semibold text-white shadow-lg shadow-violet-600/25 hover:brightness-110 transition disabled:opacity-50"
            >
              <Lock className="h-4 w-4" />
              {loading ? "Memverifikasi Akses..." : "Login ke Dashboard"}
              {!loading && <ArrowRight className="h-4 w-4" />}
            </button>
          </form>

          <div className="mt-6 border-t border-white/10 pt-4 flex items-center justify-between text-xs text-zinc-500">
            <span>Akses terenkripsi 24/7</span>
            <Link
              href="/supportdehan/login"
              className="inline-flex items-center gap-1 text-zinc-400 hover:text-violet-300 transition"
            >
              <Shield className="h-3.5 w-3.5" />
              Portal SUPPORTDEHAN
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
