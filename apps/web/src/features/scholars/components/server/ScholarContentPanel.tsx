// src/features/scholars/components/server/ScholarContentPanel.tsx
import Link from "next/link";
import Image from "next/image";
import { db } from "@core/database/client";
import { mediaAssets, series } from "@core/database/schema";
import { Badge } from "@shared/components/ui/badge";
import { ScholarContentTabs } from "../client/ScholarContentTabs";
import type { ScholarTabId } from "../client/ScholarContentTabs";
import {
  formatDate,
  formatDurationLong,
  formatRelativeDate,
  formatReadingTime,
  formatCount,
} from "@shared/lib/format";
import { eq, and, isNull, desc } from "drizzle-orm";
import type {
  PagedResult,
  ScholarArticleItem,
  ScholarLectureItem,
} from "../../queries/scholar-content.queries";

interface ScholarContentPanelProps {
  scholarId: string;
  scholarSlug: string;
  lectures: PagedResult<ScholarLectureItem>;
  articles: PagedResult<ScholarArticleItem>;
  defaultTab: ScholarTabId;
}

// Keeps the other list's page when you change this one, and drops params that
// are at their default so URLs stay clean. #scholar-content scrolls back to
// the top of the list after navigating.
function buildHref(
  slug: string,
  tab: "lectures" | "articles",
  lectPage: number,
  artPage: number,
): string {
  const p = new URLSearchParams();
  if (tab === "articles") p.set("tab", "articles");
  if (lectPage > 1) p.set("lpage", String(lectPage));
  if (artPage > 1) p.set("apage", String(artPage));
  const qs = p.toString();
  return `/scholars/${slug}${qs ? `?${qs}` : ""}#scholar-content`;
}

function rangeText(r: {
  page: number;
  pageSize: number;
  total: number;
  items: unknown[];
}) {
  const start = (r.page - 1) * r.pageSize + 1;
  const end = start + r.items.length - 1;
  return `${start.toLocaleString()}–${end.toLocaleString()} of ${r.total.toLocaleString()}`;
}

export async function ScholarContentPanel({
  scholarId,
  scholarSlug,
  lectures,
  articles,
  defaultTab,
}: ScholarContentPanelProps) {
  const scholarSeries = await db
    .select({
      id: series.id,
      slug: series.slug,
      title: series.title,
      description: series.description,
      itemCount: series.itemCount,
      coverAsset: {
        publicUrl: mediaAssets.publicUrl,
        altText: mediaAssets.altText,
      },
    })
    .from(series)
    .leftJoin(mediaAssets, eq(series.coverAssetId, mediaAssets.id))
    .where(
      and(
        eq(series.scholarId, scholarId),
        eq(series.status, "published"),
        isNull(series.deletedAt),
      ),
    )
    .orderBy(desc(series.createdAt));

  const hasLectures = lectures.total > 0;
  const hasArticles = articles.total > 0;
  const hasSeries = scholarSeries.length > 0;

  if (!hasLectures && !hasArticles && !hasSeries) {
    return (
      <div className="flex flex-col items-center py-16 gap-3 text-center">
        <p className="font-display font-semibold text-ink-primary text-lg">
          No content yet
        </p>
        <p className="text-ink-muted text-sm max-w-[36ch]">
          Content will appear here once published.
        </p>
      </div>
    );
  }

  return (
    <ScholarContentTabs
      totalLectures={lectures.total}
      totalArticles={articles.total}
      totalSeries={scholarSeries.length}
      defaultTab={defaultTab}
    >
      {/* ── Lectures panel ─────────────────────────────────────────────── */}
      <div
        id="tab-panel-lectures"
        role="tabpanel"
        aria-labelledby="tab-lectures"
      >
        {hasLectures ? (
          <div className="flex flex-col gap-6">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <p className="text-sm text-ink-muted" role="status">
                Showing {rangeText(lectures)} lectures
              </p>
              {/* The listing's ?scholar= filter takes the scholar's id */}
              <Link
                href={`/lectures?scholar=${scholarId}`}
                className="text-sm text-primary-700 hover:text-primary-800 font-medium transition-colors"
              >
                Search &amp; filter →
              </Link>
            </div>

            <div
              className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5"
              role="list"
            >
              {lectures.items.map((l) => {
                const duration =
                  l.durationSecs ?? l.audioAsset?.durationSecs ?? null;
                const displayDate = l.recordedAt ?? l.publishedAt;

                return (
                  <Link
                    key={l.id}
                    href={`/lectures/${l.slug}`}
                    role="listitem"
                    className="card card-interactive flex gap-4 p-4 group"
                  >
                    <div className="relative w-24 aspect-video rounded-lg overflow-hidden bg-surface-muted shrink-0">
                      {l.thumbnailAsset?.publicUrl ? (
                        <Image
                          src={l.thumbnailAsset.publicUrl}
                          alt={l.thumbnailAsset.altText ?? l.title}
                          fill
                          className="object-cover group-hover:scale-105 transition-transform duration-slow"
                          sizes="96px"
                        />
                      ) : (
                        <div className="absolute inset-0 bg-gradient-to-br from-primary-800 to-primary-950 flex items-center justify-center">
                          <svg
                            width="14"
                            height="14"
                            viewBox="0 0 24 24"
                            fill="rgba(255,255,255,0.3)"
                            aria-hidden="true"
                          >
                            <polygon points="5 3 19 12 5 21 5 3" />
                          </svg>
                        </div>
                      )}
                      {duration && (
                        <span className="duration-pill absolute bottom-1 right-1 text-[9px] px-1 py-0">
                          {formatDurationLong(duration)}
                        </span>
                      )}
                    </div>
                    <div className="flex flex-col gap-1.5 min-w-0 flex-1">
                      {l.category && (
                        <Badge
                          variant="primary"
                          size="sm"
                          className="w-fit text-[10px] px-2 py-0"
                        >
                          {l.category.name}
                        </Badge>
                      )}
                      <h3 className="font-display font-semibold text-sm text-ink-primary leading-snug line-clamp-2 group-hover:text-primary-700 transition-colors">
                        {l.title}
                      </h3>
                      {displayDate && (
                        <p className="text-xs text-ink-muted mt-auto">
                          {l.recordedAt
                            ? formatDate(l.recordedAt)
                            : formatRelativeDate(l.publishedAt!)}
                        </p>
                      )}
                    </div>
                  </Link>
                );
              })}
            </div>

            {lectures.totalPages > 1 && (
              <PaginationNav
                currentPage={lectures.page}
                totalPages={lectures.totalPages}
                buildHref={(p) =>
                  buildHref(scholarSlug, "lectures", p, articles.page)
                }
              />
            )}
          </div>
        ) : (
          <EmptyTab label="lectures" />
        )}
      </div>

      {/* ── Articles panel ─────────────────────────────────────────────── */}
      <div
        id="tab-panel-articles"
        role="tabpanel"
        aria-labelledby="tab-articles"
      >
        {hasArticles ? (
          <div className="flex flex-col gap-6">
            <p className="text-sm text-ink-muted" role="status">
              Showing {rangeText(articles)} articles
            </p>

            <div
              className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5"
              role="list"
            >
              {articles.items.map((a) => (
                <Link
                  key={a.id}
                  href={`/articles/${a.slug}`}
                  role="listitem"
                  className="card card-interactive flex gap-4 p-4 group"
                >
                  <div className="relative w-20 h-16 rounded-lg overflow-hidden bg-surface-muted shrink-0">
                    <Image
                      src={
                        a.coverAsset?.publicUrl ?? "/images/article-default.png"
                      }
                      alt={a.coverAsset?.altText ?? a.title}
                      fill
                      className="object-cover group-hover:scale-105 transition-transform duration-slow"
                      sizes="80px"
                    />
                  </div>
                  <div className="flex flex-col gap-1.5 min-w-0 flex-1">
                    {a.category && (
                      <Badge
                        variant="default"
                        size="sm"
                        className="w-fit text-[10px] px-2 py-0"
                      >
                        {a.category.name}
                      </Badge>
                    )}
                    <h3 className="font-display font-semibold text-sm text-ink-primary leading-snug line-clamp-2 group-hover:text-primary-700 transition-colors">
                      {a.title}
                    </h3>
                    <div className="flex items-center gap-2 mt-auto text-xs text-ink-muted">
                      <span>{formatReadingTime(a.readingTimeMins)}</span>
                      {a.publishedAt && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{formatRelativeDate(a.publishedAt)}</span>
                        </>
                      )}
                    </div>
                  </div>
                </Link>
              ))}
            </div>

            {articles.totalPages > 1 && (
              <PaginationNav
                currentPage={articles.page}
                totalPages={articles.totalPages}
                buildHref={(p) =>
                  buildHref(scholarSlug, "articles", lectures.page, p)
                }
              />
            )}
          </div>
        ) : (
          <EmptyTab label="articles" />
        )}
      </div>

      {/* ── Series panel (unchanged) ───────────────────────────────────── */}
      <div id="tab-panel-series" role="tabpanel" aria-labelledby="tab-series">
        {hasSeries ? (
          <div
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5"
            role="list"
          >
            {scholarSeries.map((s) => (
              <Link
                key={s.id}
                href={`/series/${s.slug}`}
                role="listitem"
                className="card card-interactive flex flex-col group"
              >
                <div className="relative aspect-video bg-gradient-to-br from-primary-800 to-primary-950 overflow-hidden">
                  {s.coverAsset?.publicUrl ? (
                    <Image
                      src={s.coverAsset.publicUrl}
                      alt={s.coverAsset.altText ?? s.title}
                      fill
                      className="object-cover group-hover:scale-105 transition-transform duration-slow"
                      sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
                    />
                  ) : (
                    <Image
                      src="/images/series-default.png"
                      alt={s.title}
                      fill
                      className="object-cover"
                      sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
                    />
                  )}
                  <span className="duration-pill absolute bottom-2 right-2">
                    {formatCount(s.itemCount ?? 0)} episodes
                  </span>
                </div>
                <div className="p-4 flex flex-col gap-1.5">
                  <h3 className="font-display font-semibold text-sm text-ink-primary leading-snug line-clamp-2 group-hover:text-primary-700 transition-colors">
                    {s.title}
                  </h3>
                  {s.description && (
                    <p className="text-xs text-ink-muted line-clamp-2 leading-relaxed">
                      {s.description}
                    </p>
                  )}
                </div>
              </Link>
            ))}
          </div>
        ) : (
          <EmptyTab label="series" />
        )}
      </div>
    </ScholarContentTabs>
  );
}

function EmptyTab({ label }: { label: string }) {
  return (
    <div className="flex flex-col items-center py-12 gap-2 text-center">
      <p className="text-ink-muted text-sm">No {label} published yet.</p>
    </div>
  );
}

// ─── Pagination ───────────────────────────────────────────────────────────────
// Same look and ellipsis logic as the lectures listing, but driven by a
// buildHref callback so it works for both lectures and articles.

function PaginationNav({
  currentPage,
  totalPages,
  buildHref: hrefFor,
}: {
  currentPage: number;
  totalPages: number;
  buildHref: (page: number) => string;
}) {
  const pages: (number | "ellipsis")[] = [];
  if (totalPages <= 7) {
    for (let i = 1; i <= totalPages; i++) pages.push(i);
  } else {
    pages.push(1);
    if (currentPage > 3) pages.push("ellipsis");
    for (
      let i = Math.max(2, currentPage - 1);
      i <= Math.min(totalPages - 1, currentPage + 1);
      i++
    ) {
      pages.push(i);
    }
    if (currentPage < totalPages - 2) pages.push("ellipsis");
    pages.push(totalPages);
  }

  const cls = (active: boolean) =>
    `inline-flex items-center justify-center min-w-[36px] h-9 px-3 rounded-lg text-sm font-medium transition-colors ${
      active
        ? "bg-primary-700 text-white"
        : "text-ink-tertiary hover:bg-surface-subtle hover:text-ink-primary"
    }`;

  const chevron = (d: string) => (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      aria-hidden="true"
    >
      <path d={d} />
    </svg>
  );

  return (
    <nav
      className="flex items-center justify-center gap-1"
      aria-label="Pagination"
    >
      {currentPage > 1 ? (
        <Link
          href={hrefFor(currentPage - 1)}
          aria-label="Previous page"
          className={cls(false)}
        >
          {chevron("M15 18l-6-6 6-6")}
          <span className="ml-1 hidden sm:inline">Prev</span>
        </Link>
      ) : (
        <span className={`${cls(false)} opacity-40 pointer-events-none`}>
          {chevron("M15 18l-6-6 6-6")}
          <span className="ml-1 hidden sm:inline">Prev</span>
        </span>
      )}

      {pages.map((p, i) =>
        p === "ellipsis" ? (
          <span key={`ellipsis-${i}`} className="px-2 text-ink-muted text-sm">
            …
          </span>
        ) : p === currentPage ? (
          <span key={p} className={cls(true)} aria-current="page">
            {p}
          </span>
        ) : (
          <Link
            key={p}
            href={hrefFor(p)}
            aria-label={`Page ${p}`}
            className={cls(false)}
          >
            {p}
          </Link>
        ),
      )}

      {currentPage < totalPages ? (
        <Link
          href={hrefFor(currentPage + 1)}
          aria-label="Next page"
          className={cls(false)}
        >
          <span className="mr-1 hidden sm:inline">Next</span>
          {chevron("M9 18l6-6-6-6")}
        </Link>
      ) : (
        <span className={`${cls(false)} opacity-40 pointer-events-none`}>
          <span className="mr-1 hidden sm:inline">Next</span>
          {chevron("M9 18l6-6-6-6")}
        </span>
      )}
    </nav>
  );
}
