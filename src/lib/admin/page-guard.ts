import { redirect } from "next/navigation";
import { getServerAuthContext } from "@/lib/supabase/server";
import type { UserProfileSummary } from "@/types/library";

/**
 * Server-side route guard for all /admin pages.
 * Unauthenticated visitors redirect to /auth/sign-in?next=/admin;
 * Authenticated non-admins redirect safely to / without receiving privileged payloads.
 */
export async function verifyAdminPageAccess(): Promise<{
  profile: UserProfileSummary;
}> {
  const ctx = await getServerAuthContext();
  if (!ctx.configured || !ctx.user) {
    redirect("/auth/sign-in?next=/admin");
  }
  if (!ctx.isAdmin || ctx.role !== "admin" || !ctx.profile) {
    redirect("/");
  }
  return { profile: ctx.profile };
}
