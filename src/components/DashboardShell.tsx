"use client";

import React, { useEffect, useState } from "react";
import { RealtimeProvider, useRealtime } from "./RealtimeProvider";
import { OwnerSidebar } from "./OwnerSidebar";
import type { OwnerAuthContext } from "@/lib/auth";

function InnerShell({
  owner,
  initialBotStatus,
  children,
}: {
  owner: OwnerAuthContext;
  initialBotStatus: string;
  children: React.ReactNode;
}) {
  const { subscribe } = useRealtime();
  const [botStatus, setBotStatus] = useState(initialBotStatus);

  useEffect(() => {
    return subscribe(["bot:status"], (msg) => {
      if (msg.data?.status) {
        setBotStatus(String(msg.data.status));
      }
    });
  }, [subscribe]);

  return (
    <div className="min-h-screen bg-[#06080f] text-zinc-100 flex flex-col lg:flex-row">
      <OwnerSidebar
        ownerUsername={owner.username}
        storeName={owner.storeName}
        botStatus={botStatus}
      />
      <main className="flex-1 min-w-0 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
        {children}
      </main>
    </div>
  );
}

export function DashboardShell({
  owner,
  initialBotStatus,
  children,
}: {
  owner: OwnerAuthContext;
  initialBotStatus: string;
  children: React.ReactNode;
}) {
  return (
    <RealtimeProvider channel="owner">
      <InnerShell owner={owner} initialBotStatus={initialBotStatus}>
        {children}
      </InnerShell>
    </RealtimeProvider>
  );
}
