import { NextRequest, NextResponse } from "next/server";
import { publishScheduledContent } from "@core/jobs/publish-scheduled";
import {
  sendNewLectureDigest,
  type DigestResult,
} from "@core/notifications/new-lecture-digest";

export const runtime = "nodejs"; // needs DB access — can't run on edge
export const maxDuration = 60; // the digest makes outbound calls to Expo

export async function POST(req: NextRequest) {
  // ── Auth check ───────────────────────────────────────────────────────────
  const secret = req.headers.get("x-cron-secret");
  const expectedSecret = process.env.CRON_SECRET;

  if (!expectedSecret) {
    console.error("[cron] CRON_SECRET env var is not set");
    return NextResponse.json(
      { error: "Server misconfiguration" },
      { status: 500 },
    );
  }
  if (!secret || secret !== expectedSecret) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // ── Run publish job ───────────────────────────────────────────────────────
  try {
    const result = await publishScheduledContent();

    console.log(
      `[cron] Published ${result.published} items` +
        ((result.errors ?? 0) > 0 ? ` (${result.errors ?? 0} errors)` : ""),
    );

    // Announce anything newly published, whether by the job above or by an
    // admin since the last run. Runs every cycle, so it also flushes digests
    // held back by quiet hours or the daily cap.
    let digest: DigestResult | { error: string };
    try {
      digest = await sendNewLectureDigest();
    } catch (e) {
      console.error("[cron] new-lecture digest failed:", e);
      digest = { error: "digest-failed" };
    }

    return NextResponse.json({
      ok: true,
      published: result.published,
      errors: result.errors,
      digest,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    console.error("[cron] publishScheduledContent threw:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}

// Reject non-POST requests
export async function GET() {
  return NextResponse.json({ error: "Method not allowed" }, { status: 405 });
}
