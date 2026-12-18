"use client";

import React from "react";
import { RealtimeProvider } from "./RealtimeProvider";
import { SuperAdminSidebar } from "./SuperAdminSidebar";

export function SuperAdminShell({
  adminUsername,
  children,
}: {
  adminUsername: string;
  children: React.ReactNode;
}) {
  return (
    <RealtimeProvider channel="superadmin">
      <div className="min-h-screen bg-[#04060c] text-zinc-100 flex flex-col lg:flex-row">
        <SuperAdminSidebar adminUsername={adminUsername} />
        <main className="flex-1 min-w-0 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
          {children}
        </main>
      </div>
    </RealtimeProvider>
  );
}
