// src/features/scholars/queries/scholar-content.queries.ts
//
// Paginated lectures and articles for the scholar profile page.
//
// Totals come from COUNT(*) over the same filter as the list itself
// (published, not soft-deleted, this scholar), so they cannot drift from what
// the page shows. They do NOT use scholars.lecture_count / article_count,
// which are stored counters that nothing keeps up to date.

import { and, count, desc, eq, isNull, sql } from "drizzle-orm";
import { db } from "@core/database/client";
import { articles, lectures } from "@core/database/schema";

export const SCHOLAR_PAGE_SIZE = 12;

export interface PagedResult<T> {
  items: T[];
  total: number;
  page: number; // already clamped to a valid page
  pageSize: number;
  totalPages: number;
}

/** Parses ?lpage= / ?apage= into a positive integer (defaults to 1). */
export function parsePage(value: string | undefined): number {
  const n = parseInt(value ?? "1", 10);
  return Number.isFinite(n) && n > 0 ? n : 1;
}

async function paged<T>(
  countRows: () => Promise<number>,
  fetchPage: (limit: number, offset: number) => Promise<T[]>,
  requestedPage: number,
): Promise<PagedResult<T>> {
  const pageSize = SCHOLAR_PAGE_SIZE;
  const total = await countRows();
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  // A stale link to page 9 after lectures were removed lands on the last page
  const page = Math.min(requestedPage, totalPages);
  const items =
    total === 0 ? [] : await fetchPage(pageSize, (page - 1) * pageSize);
  return { items, total, page, pageSize, totalPages };
}

// ─── Lectures ─────────────────────────────────────────────────────────────────

const lectureWhere = (scholarId: string) =>
  and(
    eq(lectures.scholarId, scholarId),
    eq(lectures.status, "published"),
    isNull(lectures.deletedAt),
  );

async function queryLectures(scholarId: string, limit: number, offset: number) {
  return db.query.lectures.findMany({
    where: lectureWhere(scholarId),
    // Same date the lecture pages display: recorded date first, then published
    orderBy: [
      sql`coalesce(${lectures.recordedAt}, ${lectures.publishedAt}) desc nulls last`,
      desc(lectures.createdAt),
    ],
    limit,
    offset,
    with: {
      category: { columns: { id: true, name: true } },
      thumbnailAsset: { columns: { publicUrl: true, altText: true } },
      audioAsset: { columns: { durationSecs: true } },
    },
  });
}

export type ScholarLectureItem = Awaited<
  ReturnType<typeof queryLectures>
>[number];

export async function getScholarLectures(
  scholarId: string,
  page: number,
): Promise<PagedResult<ScholarLectureItem>> {
  return paged(
    async () => {
      const [row] = await db
        .select({ total: count() })
        .from(lectures)
        .where(lectureWhere(scholarId));
      return Number(row?.total ?? 0);
    },
    (limit, offset) => queryLectures(scholarId, limit, offset),
    page,
  );
}

// ─── Articles ─────────────────────────────────────────────────────────────────

const articleWhere = (scholarId: string) =>
  and(
    eq(articles.scholarId, scholarId),
    eq(articles.status, "published"),
    isNull(articles.deletedAt),
  );

async function queryArticles(scholarId: string, limit: number, offset: number) {
  return db.query.articles.findMany({
    where: articleWhere(scholarId),
    orderBy: [
      sql`${articles.publishedAt} desc nulls last`,
      desc(articles.createdAt),
    ],
    limit,
    offset,
    with: {
      category: { columns: { id: true, name: true } },
      coverAsset: { columns: { publicUrl: true, altText: true } },
    },
  });
}

export type ScholarArticleItem = Awaited<
  ReturnType<typeof queryArticles>
>[number];

export async function getScholarArticles(
  scholarId: string,
  page: number,
): Promise<PagedResult<ScholarArticleItem>> {
  return paged(
    async () => {
      const [row] = await db
        .select({ total: count() })
        .from(articles)
        .where(articleWhere(scholarId));
      return Number(row?.total ?? 0);
    },
    (limit, offset) => queryArticles(scholarId, limit, offset),
    page,
  );
}
