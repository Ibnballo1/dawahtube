// src/app/(main)/scholars/[slug]/page.tsx
import { Suspense } from "react";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import {
  getScholarBySlug,
  getAllActiveScholarSlugs,
} from "@features/scholars/queries/scholar.queries";
import {
  getScholarArticles,
  getScholarLectures,
  parsePage,
} from "@features/scholars/queries/scholar-content.queries";
import { ScholarProfileHeader } from "@features/scholars/components/server/ScholarProfileHeader";
import { ScholarContentPanel } from "@features/scholars/components/server/ScholarContentPanel";
import { Skeleton } from "@shared/components/ui/skeleton";
import { env } from "@core/config/env";
import { formatScholarName } from "@shared/lib/format";

// ?tab=, ?lpage= and ?apage= make this page dynamic by nature
export const dynamic = "force-dynamic";

export async function generateStaticParams() {
  const slugs = await getAllActiveScholarSlugs();
  return slugs.map((slug) => ({ slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const scholar = await getScholarBySlug(slug);
  if (!scholar) return { title: "Scholar not found" };

  const displayName = formatScholarName(
    scholar.honorifics ?? null,
    scholar.name,
  );

  return {
    title: scholar.metaTitle ?? displayName,
    description:
      scholar.metaDescription ??
      `Lectures and articles by ${displayName} — upon the Qur'an and Sunnah.`,
    // Paginated URLs all point at the plain profile as the canonical page
    alternates: { canonical: `/scholars/${scholar.slug}` },
    openGraph: {
      title: displayName,
      description: scholar.metaDescription ?? undefined,
      type: "profile",
      url: `/scholars/${scholar.slug}`,
      images: scholar.avatarAsset?.publicUrl
        ? [{ url: scholar.avatarAsset.publicUrl, alt: displayName }]
        : undefined,
    },
  };
}

export default async function ScholarProfilePage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ tab?: string; lpage?: string; apage?: string }>;
}) {
  const { slug } = await params;
  const sp = await searchParams;

  const scholar = await getScholarBySlug(slug);
  if (!scholar) notFound();

  const [lectures, articles] = await Promise.all([
    getScholarLectures(scholar.id, parsePage(sp.lpage)),
    getScholarArticles(scholar.id, parsePage(sp.apage)),
  ]);

  const defaultTab =
    sp.tab === "articles" || sp.tab === "series" ? sp.tab : "lectures";

  const displayName = formatScholarName(
    scholar.honorifics ?? null,
    scholar.name,
  );

  const structuredData = {
    "@context": "https://schema.org",
    "@type": "Person",
    name: displayName,
    url: `${env.NEXT_PUBLIC_APP_URL}/scholars/${scholar.slug}`,
    image: scholar.avatarAsset?.publicUrl,
    nationality: scholar.nationality
      ? { "@type": "Country", name: scholar.nationality }
      : undefined,
    sameAs: [
      scholar.websiteUrl ?? null,
      scholar.twitterHandle
        ? `https://twitter.com/${scholar.twitterHandle}`
        : null,
    ].filter(Boolean),
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData) }}
      />

      <div className="min-h-screen bg-surface-base">
        <ScholarProfileHeader scholar={scholar} />

        <div className="container-site py-10">
          <Suspense
            fallback={
              <div className="flex flex-col gap-4">
                {Array.from({ length: 6 }).map((_, i) => (
                  <Skeleton key={i} className="h-20 rounded-xl" />
                ))}
              </div>
            }
          >
            <ScholarContentPanel
              scholarId={scholar.id}
              scholarSlug={slug}
              lectures={lectures}
              articles={articles}
              defaultTab={defaultTab}
            />
          </Suspense>
        </div>
      </div>
    </>
  );
}
