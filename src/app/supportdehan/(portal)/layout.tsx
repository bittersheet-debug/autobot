import React from "react";
import { redirect } from "next/navigation";
import { getSuperAdminSession } from "@/lib/auth";
import { SuperAdminShell } from "@/components/SuperAdminShell";

export const dynamic = "force-dynamic";

export default async function SupportDehanPortalLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const admin = await getSuperAdminSession();
  if (!admin) {
    redirect("/supportdehan/login");
  }

  return (
    <SuperAdminShell adminUsername={admin.username}>{children}</SuperAdminShell>
  );
}
