"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity,
  ArrowLeft,
  ClipboardList,
  FolderKanban,
  LayoutDashboard,
  Megaphone,
  Settings,
  Shield,
  Users,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { cn } from "@/lib/utils";
import type { UserProfileSummary } from "@/types/library";

const ADMIN_NAV = [
  { href: "/admin", label: "Overview", icon: LayoutDashboard },
  { href: "/admin/users", label: "Users & Roles", icon: Users },
  { href: "/admin/collections", label: "Collections", icon: FolderKanban },
  { href: "/admin/content", label: "Notices", icon: Megaphone },
  { href: "/admin/settings", label: "Site Settings", icon: Settings },
  { href: "/admin/providers", label: "Providers", icon: Activity },
  { href: "/admin/audit", label: "Audit Log", icon: ClipboardList },
] as const;

export function AdminShell({
  profile,
  children,
}: {
  profile: UserProfileSummary;
  children: React.ReactNode;
}) {
  const pathname = usePathname();

  return (
    <div className="mx-auto max-w-[1380px] px-4 py-6 md:px-8 md:py-8">
      <div className="flex flex-col gap-6 lg:flex-row">
        {/* Sidebar (desktop) & horizontal tabs (mobile/tablet) */}
        <aside className="w-full shrink-0 lg:w-64">
          <div className="rounded-2xl border border-border-strong bg-charcoal p-4 space-y-4">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <div className="flex items-center gap-2">
                <Shield className="h-5 w-5 text-gold" />
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-gold">
                    Admin Console
                  </p>
                  <p className="truncate max-w-[150px] text-xs text-muted">
                    {profile.displayName}
                  </p>
                </div>
              </div>
              <Badge variant="gold">Admin</Badge>
            </div>

            <nav
              aria-label="Admin sections"
              className="flex gap-1.5 overflow-x-auto pb-1 no-scrollbar lg:flex-col lg:pb-0"
            >
              {ADMIN_NAV.map((item) => {
                const Icon = item.icon;
                const active =
                  item.href === "/admin"
                    ? pathname === "/admin"
                    : pathname.startsWith(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={cn(
                      "inline-flex shrink-0 items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-xs font-medium transition-colors",
                      active
                        ? "bg-cinema-red text-warm-white"
                        : "text-muted hover:bg-midnight hover:text-warm-white"
                    )}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </nav>

            <div className="border-t border-border pt-3">
              <Link
                href="/"
                className="inline-flex items-center gap-2 text-xs text-muted hover:text-warm-white"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Return to ChinnuVerse
              </Link>
            </div>
          </div>
        </aside>

        {/* Main Content */}
        <section className="min-w-0 flex-1 space-y-6">{children}</section>
      </div>
    </div>
  );
}
