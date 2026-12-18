"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ShieldCheck, Lock, User, ArrowRight, AlertTriangle } from "lucide-react";
import { useToast } from "@/components/ui/ToastProvider";

export default function SuperAdminLoginPage() {
  const router = useRouter();
  const toast = useToast();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [checking, setChecking] = useState(true);
  const [errorMsg, setErrorMsg] = useState("");

  useEffect(() => {
    fetch("/api/auth/superadmin/me")
      .then((r) => r.json())
      .then((d) => {
        if (d.authenticated) {
          router.replace("/supportdehan");
        }
      })
      .catch(() => {})
      .finally(() => setChecking(false));
  }, [router]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg("");
    setLoading(true);
    try {
      const res = await fetch("/api/auth/superadmin/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || "Autentikasi Super Admin gagal.");
        toast.error("Login Gagal", data.error);
        setLoading(false);
        return;
      }
      toast.success("Akses SUPPORTDEHAN Diterima");
      router.replace("/supportdehan");
    } catch {
      setErrorMsg("Terjadi kesalahan koneksi.");
      setLoading(false);
    }
  };

  if (checking) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#04060c]">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-indigo-500 border-t-transparent" />
      </div>
    );
  }

  return (
    <div className="relative min-h-screen flex items-center justify-center bg-[#04060c] px-4 py-12 overflow-hidden">
      <div className="pointer-events-none absolute -top-32 right-1/4 h-96 w-96 rounded-full bg-indigo-600/20 blur-[140px]" />
      <div className="pointer-events-none absolute -bottom-32 left-1/4 h-80 w-80 rounded-full bg-amber-500/10 blur-[130px]" />

      <div className="relative z-10 w-full max-w-md animate-fade-up">
        <div className="mb-8 text-center">
          <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-600 via-purple-600 to-amber-500 shadow-2xl shadow-indigo-600/30 ring-1 ring-white/20">
            <ShieldCheck className="h-8 w-8 text-white" />
          </div>
          <span className="inline-block rounded-full border border-amber-500/30 bg-amber-500/10 px-3 py-0.5 text-[10px] font-bold tracking-widest text-amber-300 uppercase">
            Super Admin Command
          </span>
          <h1 className="mt-2 text-2xl font-extrabold tracking-wider text-white">SUPPORTDEHAN</h1>
          <p className="mt-1 text-xs text-zinc-400">
            Pusat Kontrol Owner, Lisensi Akses, dan Keamanan Platform AutoOrder
          </p>
        </div>

        <div className="rounded-2xl border border-indigo-500/25 bg-[#090d18]/95 p-7 shadow-2xl backdrop-blur-xl">
          {errorMsg && (
            <div className="mb-5 flex items-start gap-2.5 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
              <span>{errorMsg}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-zinc-300">
                Username Super Admin
              </label>
              <div className="relative">
                <User className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-zinc-500" />
                <input
                  type="text"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="supportdehan"
                  className="w-full rounded-xl border border-white/10 bg-[#05070e] pl-10 pr-4 py-3 text-sm text-white focus:border-indigo-500 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-zinc-300">Password</label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-zinc-500" />
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••••••"
                  className="w-full rounded-xl border border-white/10 bg-[#05070e] pl-10 pr-4 py-3 text-sm text-white focus:border-indigo-500 focus:outline-none"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-purple-600 py-3 text-sm font-semibold text-white shadow-lg shadow-indigo-600/25 hover:brightness-110 disabled:opacity-50"
            >
              {loading ? "Memverifikasi..." : "Masuk ke SUPPORTDEHAN"}
              {!loading && <ArrowRight className="h-4 w-4" />}
            </button>
          </form>

          <div className="mt-6 border-t border-white/10 pt-4 text-center">
            <Link href="/login" className="text-xs text-zinc-400 hover:text-indigo-300 transition">
              ← Kembali ke Login Owner
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
