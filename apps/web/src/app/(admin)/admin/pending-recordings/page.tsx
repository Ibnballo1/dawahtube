// src/app/(admin)/admin/pending-recordings/page.tsx
import Link from "next/link";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { requirePermission } from "@core/auth/guard";
import { PERMISSIONS } from "@core/auth/permissions";
import {
  getRecordingCounts,
  listRecordings,
  type RecordingRow,
  type RecordingTab,
} from "@features/admin/queries/recording.queries";
import {
  formatDate,
  formatDurationLong,
  formatFileSize,
  formatRelativeDate,
} from "@shared/lib/format";
import {
  ApproveRecordingButton,
  RejectRecordingButton,
} from "@features/admin/components/client/ApproveRecordingButton";

export const metadata: Metadata = { title: "Recordings" };
export const dynamic = "force-dynamic";

const TABS: Array<{ id: RecordingTab; label: string }> = [
  { id: "pending", label: "Pending review" },
  { id: "approved", label: "Approved" },
  { id: "rejected", label: "Rejected" },
];

const LANGUAGE_LABELS: Record<string, string> = {
  en: "English",
  ar: "Arabic",
  ha: "Hausa",
  yo: "Yoruba",
  fr: "French",
};

function formatMs(ms: number): string {
  const s = Math.floor(ms / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${pad(m)}:${pad(sec)}` : `${m}:${pad(sec)}`;
}

export default async function RecordingsPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  // Redirect instead of throwing, so a missing permission is not a 500
  const allowed = await requirePermission(PERMISSIONS.RECORDING_REVIEW)
    .then(() => true)
    .catch(() => false);
  if (!allowed) redirect("/403");

  const { tab: rawTab } = await searchParams;
  const tab: RecordingTab =
    rawTab === "approved" || rawTab === "rejected" ? rawTab : "pending";

  const [recordings, counts] = await Promise.all([
    listRecordings(tab),
    getRecordingCounts(),
  ]);

  return (
    <div className="flex flex-col gap-6 max-w-5xl">
      <div>
        <h1 className="font-display font-bold text-2xl text-ink-primary">
          Recordings
        </h1>
        <p className="text-ink-muted text-sm mt-1">
          Listen, check the details, then approve into a draft lecture or reject
          with a reason.
        </p>
      </div>

      {/* Tabs */}
      <div className="flex gap-1 border-b border-border-default" role="tablist">
        {TABS.map((t) => (
          <Link
            key={t.id}
            href={
              t.id === "pending"
                ? "/admin/pending-recordings"
                : `/admin/pending-recordings?tab=${t.id}`
            }
            role="tab"
            aria-selected={tab === t.id}
            className={`flex items-center gap-2 px-4 py-3 text-sm font-medium border-b-2 -mb-px transition-colors ${
              tab === t.id
                ? "border-primary-700 text-primary-700"
                : "border-transparent text-ink-tertiary hover:text-ink-primary"
            }`}
          >
            {t.label}
            <span
              className={`inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full text-xs font-semibold tabular-nums ${
                tab === t.id
                  ? "bg-primary-100 text-primary-700"
                  : "bg-surface-muted text-ink-muted"
              }`}
            >
              {counts[t.id]}
            </span>
          </Link>
        ))}
      </div>

      {recordings.length === 0 ? (
        <div className="flex flex-col items-center py-20 gap-2 text-center bg-surface-card border border-border-default rounded-2xl">
          <p className="font-display font-semibold text-lg text-ink-primary">
            Nothing here
          </p>
          <p className="text-ink-muted text-sm">
            {tab === "pending"
              ? "No recordings are waiting for review."
              : `No ${tab} recordings yet.`}
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          {recordings.map((r) => (
            <RecordingCard key={r.id} recording={r} tab={tab} />
          ))}
        </div>
      )}
    </div>
  );
}

// ─── Card ─────────────────────────────────────────────────────────────────────

function RecordingCard({
  recording: r,
  tab,
}: {
  recording: RecordingRow;
  tab: RecordingTab;
}) {
  const scholarName = r.scholar
    ? [r.scholar.honorifics, r.scholar.name].filter(Boolean).join(" ")
    : null;
  const speaker = scholarName ?? r.speakerName ?? null;
  const duration = r.durationSecs ?? r.audioAsset?.durationSecs ?? null;
  const size = r.audioAsset?.sizeBytes ?? null;
  const hasTrim = r.trimStartMs != null || r.trimEndMs != null;

  return (
    <div className="bg-surface-card border border-border-default rounded-2xl overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between gap-4 px-6 py-4 border-b border-border-subtle bg-surface-subtle">
        <div className="min-w-0">
          <p className="font-display font-semibold text-sm text-ink-primary truncate">
            {r.title ?? "Untitled recording"}
          </p>
          <p className="text-xs text-ink-muted">
            Submitted {formatRelativeDate(r.createdAt)}
            {r.recorder && (
              <>
                {" "}
                by <span className="text-ink-secondary">{r.recorder.name}</span>
              </>
            )}
          </p>
        </div>
        <StatusPill status={r.status} />
      </div>

      {/* Audio preview */}
      {r.previewUrl ? (
        <div className="px-6 pt-5">
          <audio controls preload="none" src={r.previewUrl} className="w-full">
            Your browser does not support audio playback.
          </audio>
        </div>
      ) : (
        <p className="px-6 pt-5 text-sm text-amber-700">
          Audio preview unavailable for this recording.
        </p>
      )}

      {/* Consent warning */}
      {!r.consentGiven && (
        <div className="mx-6 mt-4 rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-800">
          No consent is recorded for this recording. It cannot be approved.
        </div>
      )}

      {/* Details */}
      <dl className="px-6 py-5 grid grid-cols-2 md:grid-cols-4 gap-x-6 gap-y-4 text-sm">
        <Field label="Speaker">
          {speaker ?? <span className="text-ink-muted">Not specified</span>}
          {!r.scholar && r.speakerName && (
            <span className="block text-xs text-amber-700">
              Not in scholar directory
            </span>
          )}
        </Field>
        <Field label="Language">
          {r.language ? (LANGUAGE_LABELS[r.language] ?? r.language) : "—"}
        </Field>
        <Field label="Duration">
          {duration ? formatDurationLong(duration) : "—"}
        </Field>
        <Field label="File size">{size ? formatFileSize(size) : "—"}</Field>
        <Field label="Recorded on">
          {r.recordedOn ? formatDate(r.recordedOn) : "—"}
        </Field>
        <Field label="Series">
          {r.seriesTitle ?? "—"}
          {r.seriesTitle && r.episodeNumber
            ? ` · Episode ${r.episodeNumber}`
            : ""}
        </Field>
        <Field label="Category">{r.categoryName ?? "—"}</Field>
        <Field label="Venue">{r.venue ?? "—"}</Field>
        <Field label="Device">
          {[r.deviceModel, r.appVersion && `app ${r.appVersion}`]
            .filter(Boolean)
            .join(" · ") || "—"}
        </Field>
        <Field label="Consent">
          {r.consentGiven ? (
            <span className="text-green-700">Given</span>
          ) : (
            <span className="text-red-700">Not recorded</span>
          )}
        </Field>
      </dl>

      {/* Markers + trim */}
      {(r.markers.length > 0 || hasTrim) && (
        <div className="px-6 pb-5 flex flex-col gap-3">
          {hasTrim && (
            <p className="text-xs text-ink-muted">
              Suggested trim:{" "}
              <span className="text-ink-secondary">
                {r.trimStartMs != null ? formatMs(r.trimStartMs) : "start"} to{" "}
                {r.trimEndMs != null ? formatMs(r.trimEndMs) : "end"}
              </span>
            </p>
          )}
          {r.markers.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {r.markers.map((m, i) => (
                <span
                  key={`${m.atMs}-${i}`}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-surface-subtle border border-border-default text-xs text-ink-secondary"
                >
                  <span className="font-mono text-ink-muted">
                    {formatMs(m.atMs)}
                  </span>
                  {m.label}
                </span>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Recorder note */}
      {r.notes && (
        <div className="px-6 pb-5">
          <div className="bg-surface-subtle rounded-xl px-4 py-3">
            <p className="text-xs font-medium text-ink-muted mb-1">
              Note from recorder
            </p>
            <p className="text-sm text-ink-secondary leading-relaxed">
              {r.notes}
            </p>
          </div>
        </div>
      )}

      {/* Footer by tab */}
      <div className="px-6 py-4 border-t border-border-subtle flex items-center justify-between gap-4 flex-wrap">
        {tab === "pending" && (
          <>
            <p className="text-xs text-ink-muted">
              Approving creates a draft lecture and opens it in the editor.
            </p>
            <div className="flex items-center gap-3">
              <RejectRecordingButton recordingId={r.id} />
              {r.consentGiven && (
                <ApproveRecordingButton
                  recordingId={r.id}
                  defaultTitle={r.title ?? ""}
                  scholarName={speaker}
                />
              )}
            </div>
          </>
        )}

        {tab === "approved" && r.lecture && (
          <>
            <p className="text-xs text-ink-muted">
              Lecture status:{" "}
              <span className="text-ink-secondary capitalize">
                {r.lecture.status}
              </span>
              {r.reviewedAt && (
                <> · approved {formatRelativeDate(r.reviewedAt)}</>
              )}
            </p>
            <Link
              href={`/admin/lectures/${r.lecture.id}`}
              className="text-sm font-medium text-primary-700 hover:text-primary-800 transition-colors"
            >
              Open lecture →
            </Link>
          </>
        )}

        {tab === "rejected" && (
          <p className="text-sm text-ink-secondary">
            <span className="text-ink-muted">Reason: </span>
            {r.rejectedReason ?? "No reason recorded"}
          </p>
        )}
      </div>
    </div>
  );
}

function Field({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-0.5 min-w-0">
      <dt className="text-xs font-medium text-ink-muted uppercase tracking-wide">
        {label}
      </dt>
      <dd className="text-ink-primary break-words">{children}</dd>
    </div>
  );
}

function StatusPill({ status }: { status: string }) {
  const styles: Record<string, string> = {
    pending: "bg-amber-50 text-amber-700",
    approved: "bg-green-50 text-green-700",
    rejected: "bg-red-50 text-red-700",
  };
  return (
    <span
      className={`shrink-0 inline-flex px-2.5 py-1 rounded-full text-xs font-medium capitalize ${
        styles[status] ?? "bg-surface-muted text-ink-muted"
      }`}
    >
      {status}
    </span>
  );
}
