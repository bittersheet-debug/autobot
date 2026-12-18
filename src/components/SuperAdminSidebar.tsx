"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  ShieldCheck,
  LayoutDashboard,
  UserPlus,
  Users,
  KeyRound,
  CheckCircle2,
  ClockAlert,
  CalendarClock,
  ScrollText,
  Settings,
  LogOut,
  Menu,
  X,
  Wifi,
} from "lucide-react";
import { useRealtime } from "./RealtimeProvider";
import { useToast } from "./ui/ToastProvider";

const ADMIN_NAV = [
  { href: "/supportdehan", label: "Overview", icon: LayoutDashboard },
  { href: "/supportdehan/owners/new", label: "Tambah Owner", icon: UserPlus },
  { href: "/supportdehan/owners", label: "Daftar Owner", icon: Users },
  { href: "/supportdehan/access", label: "Daftar Akses", icon: KeyRound },
  { href: "/supportdehan/access/active", label: "Akses Aktif", icon: CheckCircle2 },
  { href: "/supportdehan/access/expired", label: "Akses Kedaluwarsa", icon: ClockAlert },
  { href: "/supportdehan/durations", label: "Pengaturan Durasi", icon: CalendarClock },
  { href: "/supportdehan/logs", label: "Riwayat Aktivitas", icon: ScrollText },
  { href: "/supportdehan/settings", label: "Pengaturan Website", icon: Settings },
];

export function SuperAdminSidebar({ adminUsername }: { adminUsername: string }) {
  const pathname = usePathname();
  const router = useRouter();
  const { connected } = useRealtime();
  const toast = useToast();
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleLogout = async () => {
    await fetch("/api/auth/superadmin/logout", { method: "POST" });
    toast.success("Keluar dari SUPPORTDEHAN");
    router.replace("/supportdehan/login");
  };

  const navContent = (
    <div className="flex h-full flex-col bg-[#080a12] border-r border-indigo-500/20">
      <div className="flex items-center justify-between px-5 py-5 border-b border-indigo-500/20">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 via-purple-600 to-amber-500 shadow-lg shadow-indigo-500/25">
            <ShieldCheck className="h-5 w-5 text-white" />
          </div>
          <div>
            <p className="text-sm font-extrabold tracking-wider text-white">SUPPORTDEHAN</p>
            <p className="text-[11px] font-medium text-amber-300/90">Super Admin · @{adminUsername}</p>
          </div>
        </div>
        <button
          onClick={() => setMobileOpen(false)}
          className="lg:hidden rounded-lg p-1.5 text-zinc-400 hover:bg-white/10"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <div className="px-4 pt-3 pb-2">
        <span
          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium border ${
            connected
              ? "border-indigo-500/40 bg-indigo-500/10 text-indigo-300"
              : "border-zinc-700 bg-zinc-800/60 text-zinc-400"
          }`}
        >
          <Wifi className="h-3 w-3" />
          {connected ? "Command Center Live" : "Menghubungkan..."}
        </span>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-2 space-y-1">
        {ADMIN_NAV.map((item) => {
          const isActive =
            item.href === "/supportdehan"
              ? pathname === "/supportdehan"
              : item.href === "/supportdehan/owners"
              ? pathname === "/supportdehan/owners"
              : item.href === "/supportdehan/access"
              ? pathname === "/supportdehan/access"
              : pathname.startsWith(item.href);
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setMobileOpen(false)}
              className={`flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-all ${
                isActive
                  ? "bg-gradient-to-r from-indigo-600/90 to-purple-600/80 text-white shadow-lg shadow-indigo-600/20"
                  : "text-zinc-400 hover:bg-white/5 hover:text-zinc-100"
              }`}
            >
              <Icon className={`h-4 w-4 shrink-0 ${isActive ? "text-amber-300" : "text-zinc-500"}`} />
              <span className="truncate">{item.label}</span>
            </Link>
          );
        })}
      </nav>

      <div className="border-t border-white/10 p-3 space-y-2">
        <Link
          href="/login"
          className="flex w-full items-center justify-center rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs font-medium text-zinc-300 hover:bg-white/10 transition"
        >
          Buka Login Owner
        </Link>
        <button
          onClick={handleLogout}
          className="flex w-full items-center justify-center gap-2 rounded-xl border border-rose-500/25 bg-rose-500/10 px-4 py-2.5 text-sm font-medium text-rose-300 hover:bg-rose-500/20 transition"
        >
          <LogOut className="h-4 w-4" />
          Logout Admin
        </button>
      </div>
    </div>
  );

  return (
    <>
      <div className="lg:hidden sticky top-0 z-30 flex items-center justify-between border-b border-indigo-500/20 bg-[#080a12]/95 backdrop-blur-md px-4 py-3">
        <div className="flex items-center gap-2.5">
          <ShieldCheck className="h-6 w-6 text-indigo-400" />
          <span className="font-extrabold text-sm tracking-wider text-white">SUPPORTDEHAN</span>
        </div>
        <button
          onClick={() => setMobileOpen(true)}
          className="rounded-lg border border-white/10 p-2 text-zinc-300 hover:bg-white/10"
        >
          <Menu className="h-5 w-5" />
        </button>
      </div>
      <aside className="hidden lg:block w-64 shrink-0 h-screen sticky top-0">{navContent}</aside>
      {mobileOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div className="fixed inset-0 bg-black/75" onClick={() => setMobileOpen(false)} />
          <aside className="relative z-10 w-72 max-w-[85vw] h-full">{navContent}</aside>
        </div>
      )}
    </>
  );
}
