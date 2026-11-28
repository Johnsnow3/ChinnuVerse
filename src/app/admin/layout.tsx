import React from "react";
import { verifyAdminPageAccess } from "@/lib/admin/page-guard";
import { AdminShell } from "@/components/admin/AdminShell";

export const dynamic = "force-dynamic";

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { profile } = await verifyAdminPageAccess();
  return <AdminShell profile={profile}>{children}</AdminShell>;
}
