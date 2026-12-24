// src/features/admin/queries/recording.queries.ts
//
// Read-side for the pending-recordings admin page.
// `server-only` (not "use server"): these functions must never be callable
// from the browser, and permission is checked by the page that imports them.

import "server-only";
import { count, desc, eq } from "drizzle-orm";
import { db } from "@core/database/client";
import { pendingRecordings } from "@core/database/schema";
import { createPresignedRead } from "@core/storage/presign";
import type { BucketName } from "@core/storage/r2-client";
import { inArray } from "drizzle-orm";
import { lectureCategories, series } from "@core/database/schema";

export type RecordingTab = "pending" | "approved" | "rejected";

export async function getRecordingCounts(): Promise<
  Record<RecordingTab, number>
> {
  const rows = await db
    .select({ status: pendingRecordings.status, n: count() })
    .from(pendingRecordings)
    .groupBy(pendingRecordings.status);

  const counts: Record<RecordingTab, number> = {
    pending: 0,
    approved: 0,
    rejected: 0,
  };
  for (const r of rows) {
    if (
      r.status === "pending" ||
      r.status === "approved" ||
      r.status === "rejected"
    ) {
      counts[r.status] = Number(r.n);
    }
  }
  return counts;
}

export async function listRecordings(tab: RecordingTab) {
  const rows = await db.query.pendingRecordings.findMany({
    where: eq(pendingRecordings.status, tab),
    orderBy: [desc(pendingRecordings.createdAt)],
    limit: 100,
    with: {
      scholar: {
        columns: { id: true, slug: true, name: true, honorifics: true },
      },
      recorder: { columns: { id: true, name: true, email: true } },
      audioAsset: {
        columns: {
          id: true,
          key: true,
          bucket: true,
          durationSecs: true,
          sizeBytes: true,
        },
      },
      lecture: { columns: { id: true, slug: true, status: true } },
    },
  });

  const seriesIds = [
    ...new Set(rows.map((r) => r.seriesId).filter((v): v is string => !!v)),
  ];
  const categoryIds = [
    ...new Set(rows.map((r) => r.categoryId).filter((v): v is string => !!v)),
  ];

  const [seriesRows, categoryRows] = await Promise.all([
    seriesIds.length
      ? db
          .select({ id: series.id, title: series.title })
          .from(series)
          .where(inArray(series.id, seriesIds))
      : Promise.resolve([] as Array<{ id: string; title: string }>),
    categoryIds.length
      ? db
          .select({ id: lectureCategories.id, name: lectureCategories.name })
          .from(lectureCategories)
          .where(inArray(lectureCategories.id, categoryIds))
      : Promise.resolve([] as Array<{ id: string; name: string }>),
  ]);
  const seriesTitle = new Map(seriesRows.map((s) => [s.id, s.title]));
  const categoryName = new Map(categoryRows.map((c) => [c.id, c.name]));

  // Short-lived signed URL so the reviewer can listen before approving.
  // Works whether the bucket is public or private.
  return Promise.all(
    rows.map(async (row) => {
      let previewUrl: string | null = null;
      if (row.audioAsset) {
        try {
          previewUrl = await createPresignedRead(
            row.audioAsset.bucket as BucketName,
            row.audioAsset.key,
            60 * 60,
          );
        } catch {
          previewUrl = null;
        }
      }
      return {
        ...row,
        previewUrl,
        seriesTitle: row.seriesId
          ? (seriesTitle.get(row.seriesId) ?? null)
          : null,
        categoryName: row.categoryId
          ? (categoryName.get(row.categoryId) ?? null)
          : null,
      };
    }),
  );
}

export type RecordingRow = Awaited<ReturnType<typeof listRecordings>>[number];
