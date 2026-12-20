// src/features/admin/actions/user.actions.ts
"use server";
//
// Changes a user's role. user.role + DEFAULT_ROLES (permissions.ts) is the
// source of truth for what a user can do.
//
// Rules enforced HERE, on the server (the UI hiding a button is not security):
//   - caller needs `user:manage`
//   - you cannot change your own role
//   - only a super_admin can grant or remove super_admin
//   - the last super_admin cannot be demoted
//   - leftover user_roles rows are cleared, because getUserPermissions would
//     otherwise prefer them over the new role's defaults and the change
//     would silently do nothing
//
// The caller's role is read from the DATABASE, not the cookie-cached session,
// so a freshly demoted admin cannot keep acting on a stale role.

import { count, eq } from "drizzle-orm";
import { headers } from "next/headers";
import { revalidatePath, revalidateTag } from "next/cache";
import { z } from "zod";
import { db } from "@core/database/client";
import { user, userRoles } from "@core/database/schema";
import auth from "@core/auth/config";
import { requirePermission } from "@core/auth/guard";
import { PERMISSIONS } from "@core/auth/permissions";
import { writeAuditLog } from "@core/audit/logger";
import type { ActionResult } from "../types/admin.types";

const ASSIGNABLE_ROLES = [
  "reader",
  "recorder",
  "editor",
  "admin",
  "super_admin",
] as const;

const assignRoleSchema = z.object({
  userId: z.string().min(1),
  role: z.enum(ASSIGNABLE_ROLES),
});

export async function assignUserRole(
  input: z.infer<typeof assignRoleSchema>,
): Promise<ActionResult> {
  // Return a message instead of throwing, so the UI can show it
  try {
    await requirePermission(PERMISSIONS.USER_MANAGE);
  } catch {
    return { ok: false, error: "You do not have permission to manage users." };
  }

  const data = assignRoleSchema.safeParse(input);
  if (!data.success) return { ok: false, error: "Invalid input" };
  const { userId, role: newRole } = data.data;

  const session = await auth.api
    .getSession({ headers: await headers() })
    .catch(() => null);
  if (!session?.user) return { ok: false, error: "Not signed in." };

  const callerId = session.user.id;
  if (callerId === userId) {
    return { ok: false, error: "You cannot change your own role." };
  }

  const [caller] = await db
    .select({ role: user.role })
    .from(user)
    .where(eq(user.id, callerId))
    .limit(1);
  const callerRole = caller?.role ?? "reader";

  const [target] = await db
    .select({ id: user.id, role: user.role })
    .from(user)
    .where(eq(user.id, userId))
    .limit(1);
  if (!target) return { ok: false, error: "User not found." };

  const oldRole = target.role ?? "reader";
  if (oldRole === newRole) return { ok: true };

  if (
    (newRole === "super_admin" || oldRole === "super_admin") &&
    callerRole !== "super_admin"
  ) {
    return {
      ok: false,
      error: "Only a super admin can grant or remove the super admin role.",
    };
  }

  if (oldRole === "super_admin") {
    const [row] = await db
      .select({ n: count() })
      .from(user)
      .where(eq(user.role, "super_admin"));
    if (Number(row?.n ?? 0) <= 1) {
      return {
        ok: false,
        error: "This is the only super admin. Promote another one first.",
      };
    }
  }

  await db.transaction(async (tx) => {
    await tx
      .update(user)
      .set({ role: newRole, updatedAt: new Date() })
      .where(eq(user.id, userId));
    await tx.delete(userRoles).where(eq(userRoles.userId, userId));
  });

  try {
    await writeAuditLog({
      action: "permission_change",
      entity: "user",
      entityId: userId,
      before: { role: oldRole },
      after: { role: newRole },
    });
  } catch (e) {
    console.error("[assignUserRole] audit log failed:", e);
  }

  revalidatePath("/admin/users");
  revalidateTag("admin-stats", "max");

  return { ok: true };
}
