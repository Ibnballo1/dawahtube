// src/app/api/v1/recorder/reference/route.ts
//
// GET /api/v1/recorder/reference[?version=...][&updatedSince=...]
//
// Everything the recorder's metadata form needs offline: scholars (with Arabic
// names), published series, lecture categories and the supported languages.
// The whole payload is small, so a refresh replaces the app's cache.
//
// Response:
//   unchanged -> { ok, data: { changed: false, version, serverTime } }
//   changed   -> { ok, data: { changed: true, version, serverTime,
//                  scholars:   [{ id, slug, name, honorifics, arabicName, displayName }],
//                  series:     [{ id, slug, title, scholarId, itemCount }],
//                  categories: [{ id, slug, name }],
//                  languages:  [{ code, name, native, rtl }] } }
//
// Change detection (send ONE of these; `version` wins if both are sent):
//   version      Exact. A hash over every returned row's id and updated_at, so it
//                also notices removals, including hard-deleted categories. Store
//                the `version` from the last full response and send it back.
//   updatedSince Weaker fallback: ISO time, normally the last response's
//                `serverTime`. Compares against the newest updated_at across ALL
//                rows (including deactivated and soft-deleted ones, so those are
//                noticed). It cannot see a hard-deleted category, so the app
//                should still do a full refresh now and then.
// With neither, the full payload is returned.
//
// Requires an approved recorder (`recording:submit`).

import { createHash } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { and, asc, eq, isNull, sql } from "drizzle-orm";
import { db } from "@core/database/client";
import { lectureCategories, scholars, series } from "@core/database/schema";
import { rateLimit } from "@core/ratelimit/client";
import { ok, err, withCors, OPTIONS } from "../../_helpers";
import { requireRecorder } from "../_shared";

export { OPTIONS };

const LANGUAGES = [
  { code: "en", name: "English", native: "English", rtl: false },
  { code: "ar", name: "Arabic", native: "العربية", rtl: true },
  { code: "ha", name: "Hausa", native: "Hausa", rtl: false },
  { code: "yo", name: "Yoruba", native: "Yorùbá", rtl: false },
  { code: "fr", name: "French", native: "Français", rtl: false },
] as const;

// Clocks differ between the app server and the database; claim "unchanged"
// only when the newest change is clearly older than the client's timestamp.
const CLOCK_SKEW_MS = 60_000;

const ts = (d: Date | null | undefined) => (d ? d.getTime() : 0);

export async function GET(req: NextRequest) {
  // Fail open: a limiter outage should not take the recorder offline
  try {
    const rl = await rateLimit("api", req);
    if (!rl.ok) return rl.response!;
  } catch (e) {
    console.warn("[recorder/reference] rate limit skipped:", e);
  }

  const session = await requireRecorder(req);
  if (session instanceof NextResponse) return withCors(session);

  const sp = req.nextUrl.searchParams;
  const clientVersion = sp.get("version")?.trim().slice(0, 64) || null;

  let since: Date | null = null;
  const sinceRaw = sp.get("updatedSince");
  if (sinceRaw) {
    since = new Date(sinceRaw);
    if (Number.isNaN(since.getTime())) {
      return withCors(err("updatedSince must be an ISO date-time", 400));
    }
  }

  // Captured BEFORE reading, so anything changing during the read is newer
  const serverTime = new Date();

  try {
    const [scholarRows, seriesRows, categoryRows, latestRows] =
      await Promise.all([
        db
          .select({
            id: scholars.id,
            slug: scholars.slug,
            name: scholars.name,
            honorifics: scholars.honorifics,
            arabicName: scholars.arabicName,
            updatedAt: scholars.updatedAt,
          })
          .from(scholars)
          .where(and(eq(scholars.isActive, true), isNull(scholars.deletedAt)))
          .orderBy(asc(scholars.name)),

        db
          .select({
            id: series.id,
            slug: series.slug,
            title: series.title,
            scholarId: series.scholarId,
            itemCount: series.itemCount,
            updatedAt: series.updatedAt,
          })
          .from(series)
          .where(and(eq(series.status, "published"), isNull(series.deletedAt)))
          .orderBy(asc(series.title)),

        db
          .select({
            id: lectureCategories.id,
            slug: lectureCategories.slug,
            name: lectureCategories.name,
            updatedAt: lectureCategories.updatedAt,
          })
          .from(lectureCategories)
          .where(eq(lectureCategories.isActive, true))
          .orderBy(
            asc(lectureCategories.position),
            asc(lectureCategories.name),
          ),

        // Newest change across ALL rows, including inactive / soft-deleted ones
        db.execute(sql`
        select greatest(
          (select max(updated_at) from scholars),
          (select max(updated_at) from series),
          (select max(updated_at) from lecture_categories)
        ) as latest
      `),
      ]);

    const version = createHash("sha1")
      .update(
        JSON.stringify([
          scholarRows.map((r) => [r.id, ts(r.updatedAt)]),
          seriesRows.map((r) => [r.id, ts(r.updatedAt)]),
          categoryRows.map((r) => [r.id, ts(r.updatedAt)]),
        ]),
      )
      .digest("hex")
      .slice(0, 16);

    const latestRaw = (
      latestRows as unknown as Array<{ latest: Date | string | null }>
    )[0]?.latest;
    const latest = latestRaw ? new Date(latestRaw) : null;

    let unchanged = false;
    if (clientVersion) {
      unchanged = clientVersion === version;
    } else if (since) {
      unchanged =
        !latest || latest.getTime() <= since.getTime() - CLOCK_SKEW_MS;
    }

    const meta = { version, serverTime: serverTime.toISOString() };

    if (unchanged) {
      return withCors(ok({ changed: false, ...meta }));
    }

    return withCors(
      ok({
        changed: true,
        ...meta,
        scholars: scholarRows.map((s) => ({
          id: s.id,
          slug: s.slug,
          name: s.name,
          honorifics: s.honorifics ?? null,
          arabicName: s.arabicName ?? null,
          displayName: [s.honorifics, s.name].filter(Boolean).join(" "),
        })),
        series: seriesRows.map((s) => ({
          id: s.id,
          slug: s.slug,
          title: s.title,
          scholarId: s.scholarId ?? null,
          itemCount: s.itemCount ?? 0,
        })),
        categories: categoryRows.map((c) => ({
          id: c.id,
          slug: c.slug,
          name: c.name,
        })),
        languages: LANGUAGES,
      }),
    );
  } catch (e) {
    console.error("[GET /api/v1/recorder/reference]", e);
    return withCors(err("Could not load reference data", 500));
  }
}
