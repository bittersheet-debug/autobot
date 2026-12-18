import type { Metadata } from "next";
import "./globals.css";
import { ToastProvider } from "@/components/ui/ToastProvider";

export const metadata: Metadata = {
  title: "AutoOrder Portal — Telegram AutoOrder Bot & Owner Management",
  description:
    "Platform otomatisasi penjualan produk digital Telegram Bot 24 jam terintegrasi dengan Dashboard Owner & Super Admin SUPPORTDEHAN.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="id" className="dark">
      <body className="min-h-screen bg-[#06080f] text-zinc-100 antialiased selection:bg-violet-500/30 selection:text-white">
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}
