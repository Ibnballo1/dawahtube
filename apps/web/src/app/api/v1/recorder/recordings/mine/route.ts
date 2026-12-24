// src/app/api/v1/recorder/recordings/mine/route.ts
//
// GET /api/v1/recorder/recordings/mine[?page=1&limit=20]
//
// The caller's OWN submissions, newest first. Drives the app's status chips.
//
// Each item:
//   {
//     id, title, speaker, scholarId, language, recordedOn, durationSecs,
//     createdAt, reviewedAt,
//     status:         "pending" | "approved" | "rejected"   (raw review status)
//     state:          "pending" | "approved" | "published" | "rejected" | "removed"
//     rejectedReason: string | null                          (only when rejected)
//     lecture:        null | { id, status, url }             (url only once published)
//   }
//
// `state` is what the chip should show:
//   pending    waiting for an admin
//   approved   accepted; the draft lecture is still being edited / scheduled
//   published  the lecture is live (lecture.url is its public page)
//   rejected   see rejectedReason
//   removed    approved earlier, but the lecture was later deleted
//
// Requires `recording:view_own`. Only the caller's rows are ever returned.

import { NextResponse, type NextRequest } from "next/server";
import { count, desc, eq } from "drizzle-orm";
import { db } from "@core/database/client";
import { pendingRecordings } from "@core/database/schema";
import { PERMISSIONS } from "@core/auth/permissions";
import { env } from "@core/config/env";
import { rateLimit } from "@core/ratelimit/client";
import {
  err,
  paginated,
  parsePagination,
  requireApiPermission,
  withCors,
  OPTIONS,
} from "../../../_helpers";

export { OPTIONS };

type RecordingState =
  "pending" | "approved" | "published" | "rejected" | "removed";

function deriveState(
  status: string,
  lecture: { status: string; deletedAt: Date | null } | null,
): RecordingState {
  if (status === "rejected") return "rejected";

  if (status === "approved") {
    // A lecture that was hard-deleted leaves lecture_id null; we cannot tell,
    // so it stays "approved". A soft-deleted lecture is clearly "removed".
    if (lecture?.deletedAt) return "removed";
    if (lecture?.status === "published") return "published";
    return "approved";
  }

  return "pending";
}

export async function GET(req: NextRequest) {
  // Fail open: a limiter outage should not break the library screen
  try {
    const rl = await rateLimit("api", req);
    if (!rl.ok) return rl.response!;
  } catch (e) {
    console.warn("[recorder/recordings/mine] rate limit skipped:", e);
  }

  const session = await requireApiPermission(
    req,
    PERMISSIONS.RECORDING_VIEW_OWN,
  );
  if (session instanceof NextResponse) return withCors(session);

  const { page, limit, offset } = parsePagination(
    req.nextUrl.searchParams,
    20,
    50,
  );
  const mine = eq(pendingRecordings.recordedBy, session.userId);

  try {
    const [rows, totalRows] = await Promise.all([
      db.query.pendingRecordings.findMany({
        where: mine,
        orderBy: [desc(pendingRecordings.createdAt)],
        limit,
        offset,
        with: {
          scholar: { columns: { id: true, name: true, honorifics: true } },
          lecture: {
            columns: { id: true, slug: true, status: true, deletedAt: true },
          },
        },
      }),
      db.select({ total: count() }).from(pendingRecordings).where(mine),
    ]);

    const items = rows.map((r) => {
      const lecture = r.lecture && !r.lecture.deletedAt ? r.lecture : null;
      const state = deriveState(r.status, r.lecture ?? null);

      return {
        id: r.id,
        title: r.title ?? null,
        speaker: r.scholar
          ? [r.scholar.honorifics, r.scholar.name].filter(Boolean).join(" ")
          : (r.speakerName ?? null),
        scholarId: r.scholarId ?? null,
        language: r.language ?? null,
        recordedOn: r.recordedOn ?? null,
        durationSecs: r.durationSecs ?? null,
        createdAt: r.createdAt,
        reviewedAt: r.reviewedAt ?? null,
        status: r.status,
        state,
        rejectedReason:
          r.status === "rejected" ? (r.rejectedReason ?? null) : null,
        lecture: lecture
          ? {
              id: lecture.id,
              status: lecture.status,
              url:
                lecture.status === "published"
                  ? `${env.NEXT_PUBLIC_APP_URL}/lectures/${lecture.slug}`
                  : null,
            }
          : null,
      };
    });

    return withCors(
      paginated(items, Number(totalRows[0]?.total ?? 0), page, limit),
    );
  } catch (e) {
    console.error("[GET /api/v1/recorder/recordings/mine]", e);
    return withCors(err("Could not load your recordings", 500));
  }
}
