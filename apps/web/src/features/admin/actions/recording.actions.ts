// src/features/admin/actions/recording.actions.ts
"use server";
//
// Admin review actions for recorder submissions.
//
// Removed from the old file:
//   - submitRecording: had no permission check, so any signed-in user could
//     call it. Submissions now come only through POST /api/v1/recorder/*.
//   - getPendingRecordings: moved to queries/recording.queries.ts (server-only).
//
// Fixed:
//   - requires `recording:approve` (recorders and editors cannot review)
//   - approve/reject only act on rows still in 'pending' (no double approve)
//   - approve is one transaction: lecture insert + claim the submission
//   - slug comes from generateUniqueSlug (handles Arabic) and retries on conflict
//   - language, speaker name and recorded date carry over to the draft lecture
//   - reject requires a reason

import { and, eq } from "drizzle-orm";
import { headers } from "next/headers";
import { revalidatePath, revalidateTag } from "next/cache";
import { nanoid } from "nanoid";
import { z } from "zod";
import { db } from "@core/database/client";
import { lectures, pendingRecordings, scholars } from "@core/database/schema";
import auth from "@core/auth/config";
import { requirePermission } from "@core/auth/guard";
import { PERMISSIONS } from "@core/auth/permissions";
import { writeAuditLog } from "@core/audit/logger";
import { generateUniqueSlug } from "@shared/lib/slug";
import type { ActionResult } from "../types/admin.types";

// ─── Helpers ──────────────────────────────────────────────────────────────────

type LanguageCode = "en" | "ar" | "ha" | "yo" | "fr";
const LANGUAGES = new Set<string>(["en", "ar", "ha", "yo", "fr"]);

function toLanguage(value: string | null): LanguageCode {
  return value && LANGUAGES.has(value) ? (value as LanguageCode) : "en";
}

class ReviewError extends Error {}

function isSlugConflict(e: unknown): boolean {
  const cause = (e as { cause?: { code?: string; constraint_name?: string } })
    .cause;
  return cause?.code === "23505" && !!cause.constraint_name?.includes("slug");
}

// Returns the reviewer's id, or a ready-to-return failure. Never throws, so a
// missing permission shows a message in the UI instead of a 500.
async function authorize(): Promise<
  { ok: true; userId: string } | { ok: false; error: string }
> {
  try {
    await requirePermission(PERMISSIONS.RECORDING_APPROVE);
  } catch {
    return {
      ok: false,
      error: "You do not have permission to review recordings.",
    };
  }
  const session = await auth.api
    .getSession({ headers: await headers() })
    .catch(() => null);
  if (!session?.user) return { ok: false, error: "Not signed in." };
  return { ok: true, userId: session.user.id };
}

async function audit(
  entity: string,
  entityId: string,
  action: "create" | "update",
  after: Record<string, unknown>,
  actorId: string,
) {
  try {
    // actorId requires the small logger.ts change; remove it if you skip that
    await writeAuditLog({ action, entity, entityId, after, actorId });
  } catch (e) {
    console.error("[recording.actions] audit log failed:", e);
  }
}

function refreshViews() {
  revalidatePath("/admin/pending-recordings");
  revalidatePath("/admin/lectures");
  revalidateTag("admin-stats", "max");
}

// ─── Approve ──────────────────────────────────────────────────────────────────

const approveSchema = z.object({
  id: z.string().min(1).max(64),
  title: z
    .string()
    .trim()
    .min(2, "Enter a title (at least 2 characters)")
    .max(255, "Title is too long"),
});

export async function approveRecording(
  id: string,
  title: string,
): Promise<ActionResult<{ lectureId: string }>> {
  const who = await authorize();
  if (!who.ok) return who;

  const parsed = approveSchema.safeParse({ id, title });
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Invalid input",
    };
  }

  const rec = await db.query.pendingRecordings.findFirst({
    where: eq(pendingRecordings.id, parsed.data.id),
    with: { audioAsset: { columns: { id: true, durationSecs: true } } },
  });

  if (!rec) return { ok: false, error: "Recording not found." };
  if (rec.status !== "pending") {
    return { ok: false, error: `This recording was already ${rec.status}.` };
  }
  if (!rec.consentGiven) {
    return {
      ok: false,
      error:
        "No consent is recorded for this recording, so it cannot be approved. Reject it instead.",
    };
  }
  if (!rec.audioAssetId) {
    return { ok: false, error: "This recording has no audio file attached." };
  }

  const audioAssetId = rec.audioAssetId;
  const language = toLanguage(rec.language);
  const recordedAt = rec.recordedOn
    ? new Date(`${rec.recordedOn}T00:00:00Z`)
    : null;
  const durationSecs = rec.durationSecs ?? rec.audioAsset?.durationSecs ?? null;

  // Slug prefix: the scholar's name, else the free-text speaker name
  let prefix: string | null = rec.speakerName ?? null;
  if (rec.scholarId) {
    const scholar = await db.query.scholars.findFirst({
      where: eq(scholars.id, rec.scholarId),
      columns: { name: true },
    });
    if (scholar?.name) prefix = scholar.name;
  }

  const lectureId = `lec_${nanoid(16)}`;
  let slug = "";

  for (let attempt = 0; attempt < 3; attempt++) {
    slug = await generateUniqueSlug({
      table: "lectures",
      value: parsed.data.title,
      ...(prefix && { prefix }),
    });

    try {
      await db.transaction(async (tx) => {
        // Lecture first: pending_recordings.lecture_id references it.
        await tx.insert(lectures).values({
          id: lectureId,
          slug,
          canonicalSlug: slug,
          title: parsed.data.title,
          scholarId: rec.scholarId ?? null,
          speakerName: rec.speakerName ?? null,
          audioAssetId,
          categoryId: rec.categoryId ?? null,
          durationSecs,
          status: "draft", // never auto-publish
          allowDownload: true,
          defaultLanguage: language,
          originalLanguage: language,
          recordedAt,
        });

        // Claim the submission. If another reviewer got there first this
        // matches no rows, the throw rolls the lecture insert back.
        const claimed = await tx
          .update(pendingRecordings)
          .set({
            status: "approved",
            lectureId,
            reviewedBy: who.userId,
            reviewedAt: new Date(),
            updatedAt: new Date(),
          })
          .where(
            and(
              eq(pendingRecordings.id, rec.id),
              eq(pendingRecordings.status, "pending"),
            ),
          )
          .returning({ id: pendingRecordings.id });

        if (claimed.length === 0) {
          throw new ReviewError("This recording was already reviewed.");
        }
      });
      break; // committed
    } catch (e) {
      if (e instanceof ReviewError) return { ok: false, error: e.message };
      if (isSlugConflict(e) && attempt < 2) continue; // regenerate slug
      console.error("[approveRecording]", e);
      return {
        ok: false,
        error: "Could not approve the recording. Please try again.",
      };
    }
  }

  await audit(
    "lecture",
    lectureId,
    "create",
    { id: lectureId, slug, fromRecording: rec.id },
    who.userId,
  );
  await audit(
    "pending_recording",
    rec.id,
    "update",
    { status: "approved", lectureId },
    who.userId,
  );
  refreshViews();

  return { ok: true, data: { lectureId } };
}

// ─── Reject ───────────────────────────────────────────────────────────────────

const rejectSchema = z.object({
  id: z.string().min(1).max(64),
  reason: z
    .string()
    .trim()
    .min(3, "Please give a short reason")
    .max(500, "Reason is too long"),
});

export async function rejectRecording(
  id: string,
  reason: string,
): Promise<ActionResult> {
  const who = await authorize();
  if (!who.ok) return who;

  const parsed = rejectSchema.safeParse({ id, reason });
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Invalid input",
    };
  }

  const updated = await db
    .update(pendingRecordings)
    .set({
      status: "rejected",
      rejectedReason: parsed.data.reason,
      reviewedBy: who.userId,
      reviewedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(pendingRecordings.id, parsed.data.id),
        eq(pendingRecordings.status, "pending"),
      ),
    )
    .returning({ id: pendingRecordings.id });

  if (updated.length === 0) {
    return {
      ok: false,
      error: "This recording was already reviewed, or no longer exists.",
    };
  }

  await audit(
    "pending_recording",
    parsed.data.id,
    "update",
    { status: "rejected", reason: parsed.data.reason },
    who.userId,
  );
  refreshViews();

  return { ok: true };
}
