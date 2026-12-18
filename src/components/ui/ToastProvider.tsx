"use client";

import React, { createContext, useCallback, useContext, useState } from "react";
import { CheckCircle2, AlertCircle, Info, X } from "lucide-react";

type ToastType = "success" | "error" | "info";

interface ToastItem {
  id: string;
  type: ToastType;
  title: string;
  message?: string;
}

interface ToastContextValue {
  toast: (type: ToastType, title: string, message?: string) => void;
  success: (title: string, message?: string) => void;
  error: (title: string, message?: string) => void;
  info: (title: string, message?: string) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);

  const dismiss = useCallback((id: string) => {
    setItems((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const toast = useCallback(
    (type: ToastType, title: string, message?: string) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      setItems((prev) => [...prev.slice(-4), { id, type, title, message }]);
      setTimeout(() => dismiss(id), 4500);
    },
    [dismiss]
  );

  const value: ToastContextValue = {
    toast,
    success: (t, m) => toast("success", t, m),
    error: (t, m) => toast("error", t, m),
    info: (t, m) => toast("info", t, m),
  };

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="fixed bottom-4 right-4 z-[100] flex max-w-sm flex-col gap-2.5 pointer-events-none">
        {items.map((item) => {
          const border =
            item.type === "success"
              ? "border-emerald-500/40 bg-emerald-950/90"
              : item.type === "error"
              ? "border-rose-500/40 bg-rose-950/90"
              : "border-violet-500/40 bg-[#121629]/95";
          const Icon =
            item.type === "success"
              ? CheckCircle2
              : item.type === "error"
              ? AlertCircle
              : Info;
          const iconColor =
            item.type === "success"
              ? "text-emerald-400"
              : item.type === "error"
              ? "text-rose-400"
              : "text-violet-400";

          return (
            <div
              key={item.id}
              className={`pointer-events-auto animate-fade-up flex items-start gap-3 rounded-xl border px-4 py-3 shadow-2xl backdrop-blur-md ${border}`}
            >
              <Icon className={`mt-0.5 h-5 w-5 shrink-0 ${iconColor}`} />
              <div className="flex-1 text-sm">
                <p className="font-semibold text-white">{item.title}</p>
                {item.message && (
                  <p className="mt-0.5 text-xs text-zinc-300 leading-relaxed">{item.message}</p>
                )}
              </div>
              <button
                onClick={() => dismiss(item.id)}
                className="text-zinc-400 hover:text-white transition"
                aria-label="Tutup notifikasi"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToast must be used within ToastProvider");
  return ctx;
}
