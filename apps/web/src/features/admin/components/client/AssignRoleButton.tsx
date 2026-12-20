"use client";
// src/features/admin/components/client/AssignRoleButton.tsx

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { assignUserRole } from "@/features/admin/actions/user.actions";
import { cn } from "@shared/lib/utils";

const ROLES = [
  { value: "reader", label: "Reader" },
  { value: "recorder", label: "Recorder" },
  { value: "editor", label: "Editor" },
  { value: "admin", label: "Admin" },
  { value: "super_admin", label: "Super Admin" },
] as const;

export type Role = (typeof ROLES)[number]["value"];

interface AssignRoleButtonProps {
  userId: string;
  currentRole: Role;
}

type Status = { kind: "saved" } | { kind: "error"; message: string } | null;

export function AssignRoleButton({
  userId,
  currentRole,
}: AssignRoleButtonProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  // savedRole = the role we know is stored. It moves when a save succeeds,
  // so the Save button hides and "Saved" shows without waiting for the page
  // data to refresh (the old version compared against a stale prop).
  const [savedRole, setSavedRole] = useState<Role>(currentRole);
  const [role, setRole] = useState<Role>(currentRole);
  const [status, setStatus] = useState<Status>(null);

  function handleChange(newRole: Role) {
    setRole(newRole);
    setStatus(null);
  }

  function handleSave() {
    // Roles that unlock the admin area deserve a second look
    if (
      (role === "admin" || role === "super_admin") &&
      !window.confirm(
        `Give this user the ${role === "admin" ? "Admin" : "Super Admin"} role? They will be able to manage site content${
          role === "super_admin" ? " and other users" : ""
        }.`,
      )
    ) {
      return;
    }

    startTransition(async () => {
      const result = await assignUserRole({ userId, role });

      if (!result.ok) {
        setStatus({ kind: "error", message: result.error });
        return;
      }

      setSavedRole(role);
      setStatus({ kind: "saved" });
      router.refresh(); // re-read the users list from the server
    });
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <div className="flex items-center gap-2 justify-end">
        <select
          value={role}
          onChange={(e) => handleChange(e.target.value as Role)}
          disabled={isPending}
          className={cn(
            "h-8 rounded-md px-2 pr-7 text-xs",
            "border border-border-emphasis bg-surface-card text-ink-primary",
            "focus:border-primary-700 outline-none appearance-none cursor-pointer",
            "transition-colors",
          )}
          aria-label="Change user role"
        >
          {ROLES.map((r) => (
            <option key={r.value} value={r.value}>
              {r.label}
            </option>
          ))}
        </select>

        {role !== savedRole && (
          <button
            type="button"
            onClick={handleSave}
            disabled={isPending}
            className="px-2.5 py-1 rounded-md text-xs font-semibold bg-primary-700 text-white hover:bg-primary-800 transition-colors disabled:opacity-40"
          >
            {isPending ? "…" : "Save"}
          </button>
        )}

        {status?.kind === "saved" && role === savedRole && (
          <span className="text-xs text-green-600 font-medium">Saved</span>
        )}
      </div>

      {status?.kind === "error" && (
        <p
          role="alert"
          className="text-xs text-red-600 max-w-[22rem] text-right"
        >
          {status.message}
        </p>
      )}
    </div>
  );
}
