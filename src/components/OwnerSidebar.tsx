"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  LayoutDashboard,
  FolderTree,
  PlusSquare,
  Package,
  Layers,
  QrCode,
  Sparkles,
  Bot,
  Megaphone,
  ShoppingBag,
  CreditCard,
  UserCog,
  LogOut,
  Menu,
  X,
  Wifi,
  WifiOff,
} from "lucide-react";
import { useRealtime } from "./RealtimeProvider";
import { useToast } from "./ui/ToastProvider";

const OWNER_NAV = [
  { href: "/dashboard", label: "Overview", icon: LayoutDashboard },
  { href: "/dashboard/categories", label: "Kategori Produk", icon: FolderTree },
  { href: "/dashboard/products/new", label: "Tambah Barang", icon: PlusSquare },
  { href: "/dashboard/products", label: "Daftar Barang", icon: Package },
  { href: "/dashboard/stock", label: "Manajemen Stok", icon: Layers },
  { href: "/dashboard/qris", label: "Pembayaran QRIS", icon: QrCode },
  { href: "/dashboard/bot-appearance", label: "Pengaturan Tampilan Bot", icon: Sparkles },
  { href: "/dashboard/bot-token", label: "Bot API Token", icon: Bot },
  { href: "/dashboard/broadcast", label: "Broadcast", icon: Megaphone },
  { href: "/dashboard/orders", label: "Riwayat Pesanan", icon: ShoppingBag },
  { href: "/dashboard/payments", label: "Riwayat Pembayaran", icon: CreditCard },
  { href: "/dashboard/account", label: "Pengaturan Akun", icon: UserCog },
];

export function OwnerSidebar({
  ownerUsername,
  storeName,
  botStatus,
}: {
  ownerUsername: string;
  storeName: string;
  botStatus?: string;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { connected } = useRealtime();
  const toast = useToast();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const handleLogout = async () => {
    setLoggingOut(true);
    try {
      await fetch("/api/auth/owner/logout", { method: "POST" });
      toast.success("Logout berhasil");
      router.replace("/login");
    } catch {
      toast.error("Gagal logout");
      setLoggingOut(false);
    }
  };

  const navContent = (
    <div className="flex h-full flex-col bg-[#0a0d18] border-r border-white/10">
      <div className="flex items-center justify-between px-5 py-5 border-b border-white/10">
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-violet-600 to-blue-600 shadow-lg shadow-violet-600/25">
            <Bot className="h-5 w-5 text-white" />
          </div>
          <div className="min-w-0">
            <p className="truncate text-sm font-bold text-white tracking-tight">{storeName}</p>
            <p className="truncate text-xs text-violet-300/80">@{ownerUsername}</p>
          </div>
        </div>
        <button
          onClick={() => setMobileOpen(false)}
          className="lg:hidden rounded-lg p-1.5 text-zinc-400 hover:bg-white/10 hover:text-white"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Live Connection Status */}
      <div className="px-4 pt-3 pb-2 flex items-center justify-between gap-2 text-[11px]">
        <span
          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-medium border ${
            connected
              ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
              : "border-zinc-700 bg-zinc-800/60 text-zinc-400"
          }`}
        >
          {connected ? <Wifi className="h-3 w-3" /> : <WifiOff className="h-3 w-3" />}
          {connected ? "Realtime Sync" : "Menghubungkan..."}
        </span>
        {botStatus && (
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-semibold border ${
              botStatus === "ONLINE"
                ? "border-blue-500/30 bg-blue-500/15 text-blue-300"
                : "border-rose-500/30 bg-rose-500/10 text-rose-300"
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                botStatus === "ONLINE" ? "bg-blue-400 animate-pulse" : "bg-rose-400"
              }`}
            />
            Bot {botStatus}
          </span>
        )}
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-2 space-y-1">
        {OWNER_NAV.map((item) => {
          const isActive =
            item.href === "/dashboard"
              ? pathname === "/dashboard"
              : item.href === "/dashboard/products"
              ? pathname === "/dashboard/products"
              : pathname.startsWith(item.href);
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setMobileOpen(false)}
              className={`flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-all ${
                isActive
                  ? "bg-gradient-to-r from-violet-600/90 to-blue-600/80 text-white shadow-lg shadow-violet-600/20"
                  : "text-zinc-400 hover:bg-white/5 hover:text-zinc-100"
              }`}
            >
              <Icon className={`h-4 w-4 shrink-0 ${isActive ? "text-white" : "text-zinc-500"}`} />
              <span className="truncate">{item.label}</span>
            </Link>
          );
        })}
      </nav>

      <div className="border-t border-white/10 p-3">
        <button
          onClick={handleLogout}
          disabled={loggingOut}
          className="flex w-full items-center justify-center gap-2 rounded-xl border border-rose-500/25 bg-rose-500/10 px-4 py-2.5 text-sm font-medium text-rose-300 hover:bg-rose-500/20 transition disabled:opacity-50"
        >
          <LogOut className="h-4 w-4" />
          {loggingOut ? "Keluar..." : "Logout"}
        </button>
      </div>
    </div>
  );

  return (
    <>
      {/* Mobile Header Bar */}
      <div className="lg:hidden sticky top-0 z-30 flex items-center justify-between border-b border-white/10 bg-[#0a0d18]/95 backdrop-blur-md px-4 py-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-violet-600 to-blue-600">
            <Bot className="h-4 w-4 text-white" />
          </div>
          <span className="font-bold text-sm text-white truncate max-w-[180px]">{storeName}</span>
        </div>
        <button
          onClick={() => setMobileOpen(true)}
          className="rounded-lg border border-white/10 p-2 text-zinc-300 hover:bg-white/10"
          aria-label="Buka menu navigasi"
        >
          <Menu className="h-5 w-5" />
        </button>
      </div>

      {/* Desktop Fixed Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 h-screen sticky top-0">{navContent}</aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-black/75 backdrop-blur-sm"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 w-72 max-w-[85vw] h-full">{navContent}</aside>
        </div>
      )}
    </>
  );
}
