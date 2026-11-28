"use client";

import React, { useCallback, useEffect, useState } from "react";
import { AlertTriangle, Loader2, Search, Shield, ShieldOff, UserCheck, UserX } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/ToastProvider";
import type { AdminUserRecord } from "@/types/admin";

interface PendingConfirmation {
  user: AdminUserRecord;
  type: "set_role" | "set_ban";
  nextRole?: "user" | "admin";
  nextBanned?: boolean;
}

export default function AdminUsersPage() {
  const { toast } = useToast();
  const [users, setUsers] = useState<AdminUserRecord[]>([]);
  const [currentAdminId, setCurrentAdminId] = useState<string | null>(null);
  const [schemaPending, setSchemaPending] = useState(false);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState("");
  const [roleFilter, setRoleFilter] = useState<"all" | "user" | "admin">("all");
  const [pendingAction, setPendingAction] =
    useState<PendingConfirmation | null>(null);
  const [mutating, setMutating] = useState(false);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (q.trim()) qs.set("q", q.trim());
      if (roleFilter !== "all") qs.set("role", roleFilter);
      const res = await fetch(`/api/admin/users?${qs.toString()}`, {
        cache: "no-store",
      });
      const json = (await res.json()) as {
        users?: AdminUserRecord[];
        currentAdminId?: string;
        schemaPending?: boolean;
        error?: string;
      };
      if (!res.ok) throw new Error(json.error || "Failed to load users");
      setUsers(json.users ?? []);
      setCurrentAdminId(json.currentAdminId ?? null);
      setSchemaPending(Boolean(json.schemaPending));
    } catch (e) {
      toast({
        title: "Unable to load users",
        description: e instanceof Error ? e.message : undefined,
        tone: "error",
      });
    } finally {
      setLoading(false);
    }
  }, [q, roleFilter, toast]);

  useEffect(() => {
    void loadUsers();
  }, [loadUsers]);

  const executeConfirmedAction = async () => {
    if (!pendingAction) return;
    setMutating(true);
    try {
      const body =
        pendingAction.type === "set_role"
          ? {
              action: "set_role",
              targetUserId: pendingAction.user.id,
              role: pendingAction.nextRole,
            }
          : {
              action: "set_ban",
              targetUserId: pendingAction.user.id,
              banned: pendingAction.nextBanned,
            };

      const res = await fetch("/api/admin/users", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || "Action failed");

      toast({
        title: "Account updated & audit logged",
        tone: "success",
      });
      setPendingAction(null);
      await loadUsers();
    } catch (e) {
      toast({
        title: "Action rejected",
        description: e instanceof Error ? e.message : undefined,
        tone: "error",
      });
    } finally {
      setMutating(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-warm-white">Users & Roles</h1>
          <p className="text-xs text-muted">
            Inspect registered members, assign admin access with confirmation, or suspend accounts. All actions are audited.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-2" />
            <input
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search name, email, id..."
              aria-label="Search users"
              className="h-9 w-56 rounded-full border border-border bg-charcoal pl-9 pr-3 text-xs text-warm-white focus:border-cinema-red focus:outline-none"
            />
          </div>
          <select
            value={roleFilter}
            onChange={(e) =>
              setRoleFilter(e.target.value as "all" | "user" | "admin")
            }
            aria-label="Filter by role"
            className="h-9 rounded-full border border-border bg-charcoal px-3 text-xs text-warm-white"
          >
            <option value="all">All Roles</option>
            <option value="admin">Admins</option>
            <option value="user">Members</option>
          </select>
        </div>
      </div>

      {schemaPending && (
        <div className="flex items-start gap-2.5 rounded-xl border border-gold/40 bg-gold/10 p-4 text-xs text-warm-white">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-gold" />
          <span>
            `user_roles` / `profiles` tables are not migrated yet — role assignments require applying M8 SQL migrations first.
          </span>
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center gap-2 rounded-2xl border border-border bg-charcoal p-10 text-xs text-muted">
          <Loader2 className="h-4 w-4 animate-spin text-cinema-red" />
          Loading user accounts...
        </div>
      ) : users.length === 0 ? (
        <div className="rounded-2xl border border-border bg-charcoal p-8 text-center text-sm text-muted">
          No users match your search filter.
        </div>
      ) : (
        <div className="space-y-3">
          {users.map((u) => {
            const isSelf = u.id === currentAdminId;
            const isBanned = Boolean(u.bannedUntil);
            return (
              <div
                key={u.id}
                className="flex flex-col gap-4 rounded-2xl border border-border bg-charcoal p-4 md:flex-row md:items-center md:justify-between"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-sm text-warm-white">
                      {u.displayName}
                    </span>
                    <Badge variant={u.role === "admin" ? "gold" : "neutral"}>
                      {u.role}
                    </Badge>
                    {u.emailConfirmed ? (
                      <Badge variant="success">Verified</Badge>
                    ) : (
                      <Badge variant="outline">Unverified</Badge>
                    )}
                    {isBanned && <Badge variant="red">Suspended</Badge>}
                    {isSelf && <Badge variant="outline">You</Badge>}
                  </div>
                  <p className="truncate text-xs text-muted">{u.email}</p>
                  <p className="truncate font-mono text-[10px] text-muted-2">
                    {u.id}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {u.role === "user" ? (
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={schemaPending}
                      onClick={() =>
                        setPendingAction({
                          user: u,
                          type: "set_role",
                          nextRole: "admin",
                        })
                      }
                    >
                      <Shield className="h-3.5 w-3.5 text-gold" />
                      Promote to Admin
                    </Button>
                  ) : (
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={isSelf || schemaPending}
                      onClick={() =>
                        setPendingAction({
                          user: u,
                          type: "set_role",
                          nextRole: "user",
                        })
                      }
                    >
                      <ShieldOff className="h-3.5 w-3.5" />
                      Demote to Member
                    </Button>
                  )}

                  <Button
                    variant={isBanned ? "secondary" : "danger"}
                    size="sm"
                    disabled={isSelf}
                    onClick={() =>
                      setPendingAction({
                        user: u,
                        type: "set_ban",
                        nextBanned: !isBanned,
                      })
                    }
                  >
                    {isBanned ? (
                      <>
                        <UserCheck className="h-3.5 w-3.5" />
                        Restore Access
                      </>
                    ) : (
                      <>
                        <UserX className="h-3.5 w-3.5" />
                        Suspend
                      </>
                    )}
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Confirmation Modal */}
      {pendingAction && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Confirm admin user action"
          className="fixed inset-0 z-[80] flex items-center justify-center bg-midnight/85 p-4 backdrop-blur-md"
        >
          <div className="w-full max-w-md rounded-2xl border border-border-strong bg-charcoal p-6 space-y-4 shadow-2xl">
            <h2 className="text-lg font-bold text-warm-white">
              Confirm Privileged Action
            </h2>
            <p className="text-xs leading-relaxed text-muted">
              {pendingAction.type === "set_role"
                ? `Change role for ${pendingAction.user.email || pendingAction.user.displayName} to "${pendingAction.nextRole}"?`
                : pendingAction.nextBanned
                ? `Suspend platform access for ${pendingAction.user.email || pendingAction.user.displayName}?`
                : `Restore platform access for ${pendingAction.user.email || pendingAction.user.displayName}?`}{" "}
              This action will be recorded permanently in `admin_audit_log`.
            </p>
            <div className="flex justify-end gap-2">
              <Button
                variant="ghost"
                size="sm"
                disabled={mutating}
                onClick={() => setPendingAction(null)}
              >
                Cancel
              </Button>
              <Button
                variant="primary"
                size="sm"
                disabled={mutating}
                onClick={() => void executeConfirmedAction()}
              >
                {mutating ? "Applying..." : "Confirm & Audit"}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
