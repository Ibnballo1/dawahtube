// src/app/api/v1/recorder/me/route.ts   (replaces the stub that returned only { userId })
//
// GET /api/v1/recorder/me
// Tells the recorder app who is signed in and whether this account may record.
//   401  no valid session                      -> the app asks the user to sign in
//   200  { user, canRecord: false }            -> the app shows "Waiting for approval"
//   200  { user, canRecord: true }             -> the app opens the recorder
// A signed-in but not-yet-approved user MUST get 200 with canRecord:false, never 403.

import { NextResponse, type NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@core/database/client";
import { user } from "@core/database/schema";
import { getUserPermissions } from "@core/auth/guard";
import { PERMISSIONS } from "@core/auth/permissions";
import { rateLimit } from "@core/ratelimit/client";
import { ok, err, requireAuth, withCors, OPTIONS } from "../../_helpers";

export { OPTIONS };

export async function GET(req: NextRequest) {
  // Fail open: if the rate limiter is down, still answer.
  try {
    const rl = await rateLimit("api", req);
    if (!rl.ok) return rl.response!;
  } catch (e) {
    console.warn("[recorder/me] rate limit skipped:", e);
  }

  const session = await requireAuth(req);
  if (session instanceof NextResponse) return withCors(session);

  try {
    const [row, permissions] = await Promise.all([
      db.query.user.findFirst({
        where: eq(user.id, session.userId),
        columns: { id: true, name: true, email: true, emailVerified: true },
      }),
      getUserPermissions(session.userId),
    ]);

    if (!row) return withCors(err("Authentication required", 401));

    return withCors(
      ok({
        user: {
          id: row.id,
          name: row.name ?? null,
          email: row.email,
          emailVerified: row.emailVerified === true,
        },
        canRecord: permissions.includes(PERMISSIONS.RECORDING_SUBMIT),
      }),
    );
  } catch (e) {
    console.error("[GET /api/v1/recorder/me]", e);
    return withCors(err("Could not load your account", 500));
  }
}
