"use client";
// src/features/scholars/components/client/ScholarContentTabs.tsx
//
// Tab switching is a CSS class toggle: every panel is in the DOM from the
// start, so all content stays indexable and switching is instant.
//
// defaultTab comes from ?tab= on the server so a pagination link or a shared
// URL lands on the right tab. If that tab is empty it falls back to the first
// tab that has content.

import { useState } from "react";

export type ScholarTabId = "lectures" | "articles" | "series";

interface ScholarContentTabsProps {
  totalLectures: number;
  totalArticles: number;
  totalSeries: number;
  defaultTab?: ScholarTabId;
  // [lectures panel, articles panel, series panel]
  children: [React.ReactNode, React.ReactNode, React.ReactNode];
}

const TAB_ORDER: ScholarTabId[] = ["lectures", "articles", "series"];

const LABELS: Record<ScholarTabId, string> = {
  lectures: "Lectures",
  articles: "Articles",
  series: "Series",
};

export function ScholarContentTabs({
  totalLectures,
  totalArticles,
  totalSeries,
  defaultTab = "lectures",
  children,
}: ScholarContentTabsProps) {
  const counts: Record<ScholarTabId, number> = {
    lectures: totalLectures,
    articles: totalArticles,
    series: totalSeries,
  };

  const firstVisible = TAB_ORDER.find((t) => counts[t] > 0) ?? "lectures";
  const [activeTab, setActiveTab] = useState<ScholarTabId>(
    counts[defaultTab] > 0 ? defaultTab : firstVisible,
  );

  return (
    // id is the target of the pagination links (#scholar-content), so changing
    // page scrolls back to the top of the list, not to the top of the profile
    <div id="scholar-content" className="flex flex-col gap-6 scroll-mt-28">
      <div
        role="tablist"
        aria-label="Scholar content"
        className="flex gap-1 border-b border-border-default"
      >
        {TAB_ORDER.map((id) => {
          if (counts[id] === 0) return null;
          const active = activeTab === id;

          return (
            <button
              key={id}
              type="button"
              role="tab"
              id={`tab-${id}`}
              aria-selected={active}
              aria-controls={`tab-panel-${id}`}
              onClick={() => setActiveTab(id)}
              className={`flex items-center gap-2 px-4 py-3 text-sm font-medium border-b-2 -mb-px transition-colors duration-fast focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-700 focus-visible:ring-offset-2 ${
                active
                  ? "border-primary-700 text-primary-700"
                  : "border-transparent text-ink-tertiary hover:text-ink-primary hover:border-border-emphasis"
              }`}
            >
              {LABELS[id]}
              <span
                className={`inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full text-xs font-semibold tabular-nums ${
                  active
                    ? "bg-primary-100 text-primary-700"
                    : "bg-surface-muted text-ink-muted"
                }`}
              >
                {counts[id].toLocaleString()}
              </span>
            </button>
          );
        })}
      </div>

      {TAB_ORDER.map((id, i) => (
        <div key={id} className={activeTab === id ? "block" : "hidden"}>
          {children[i]}
        </div>
      ))}
    </div>
  );
}
