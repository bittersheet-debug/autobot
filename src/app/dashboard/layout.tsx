import React from "react";
import { redirect } from "next/navigation";
import { getOwnerSession } from "@/lib/auth";
import { getDb } from "@/db";
import { DashboardShell } from "@/components/DashboardShell";

export const dynamic = "force-dynamic";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const owner = await getOwnerSession();
  if (!owner) {
    redirect("/login");
  }

  const db = await getDb();
  const botRes = await db.query<{ status: string }>(
    "SELECT status FROM telegram_bots WHERE owner_id = $1",
    [owner.ownerId]
  );
  const botStatus = botRes.rows[0]?.status || "OFFLINE";

  return (
    <DashboardShell owner={owner} initialBotStatus={botStatus}>
      {children}
    </DashboardShell>
  );
}
