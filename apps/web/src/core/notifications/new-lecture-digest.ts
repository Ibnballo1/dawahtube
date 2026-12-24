import { nanoid } from "nanoid";
import {
  and,
  asc,
  count,
  desc,
  eq,
  gt,
  inArray,
  isNotNull,
  isNull,
  notInArray,
  sql,
} from "drizzle-orm";
import { db } from "@core/database/client";
import {
  lectures,
  scholars,
  pushTokens,
  lectureNotifications,
} from "@core/database/schema";

const EXPO_PUSH_URL = "https://exp.host/--/api/v2/push/send";
const MAX_DIGESTS_PER_DAY = 3;
const QUIET_START_UTC = 21; // 22:00 in Nigeria (UTC+1, no daylight saving)
const QUIET_END_UTC = 5; // 06:00
// Batches that never reached anyone, so they don't count against the daily cap.
const NON_SENDING_BATCHES = ["backfill", "no-subscribers"];

function inQuietHours(now = new Date()): boolean {
  if (process.env.PUSH_IGNORE_QUIET_HOURS === "1") return false; // for testing at night
  const h = now.getUTCHours();
  return h >= QUIET_START_UTC || h < QUIET_END_UTC;
}

interface PushPayload {
  title: string;
  body: string;
  data: Record<string, unknown>;
}

/** Returns the tokens Expo says are dead, so the caller can delete them. */
async function sendToTokens(
  tokens: string[],
  payload: PushPayload,
): Promise<string[]> {
  const dead: string[] = [];
  for (let i = 0; i < tokens.length; i += 100) {
    const chunk = tokens.slice(i, i + 100);
    const res = await fetch(EXPO_PUSH_URL, {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        ...(process.env.EXPO_ACCESS_TOKEN
          ? { Authorization: `Bearer ${process.env.EXPO_ACCESS_TOKEN}` }
          : {}),
      },
      body: JSON.stringify(
        chunk.map((to) => ({
          to,
          sound: "default",
          channelId: "new-lectures",
          ttl: 60 * 60 * 24,
          ...payload,
        })),
      ),
    });
    if (!res.ok) throw new Error(`Expo push responded ${res.status}`);
    const json = (await res.json()) as {
      data: Array<{ status: "ok" | "error"; details?: { error?: string } }>;
    };
    json.data.forEach((ticket, idx) => {
      if (
        ticket.status === "error" &&
        ticket.details?.error === "DeviceNotRegistered"
      ) {
        dead.push(chunk[idx]!);
      }
    });
  }
  return dead;
}

export type DigestResult =
  | {
      skipped:
        | "quiet-hours"
        | "daily-cap"
        | "nothing-pending"
        | "no-subscribers"
        | "claimed-elsewhere";
    }
  | { lectures: number; recipients: number };

export async function sendNewLectureDigest(): Promise<DigestResult> {
  if (inQuietHours()) return { skipped: "quiet-hours" };

  // Spam cap: real digests sent in the last 24 hours.
  const [capRow] = await db
    .select({
      n: sql<number>`count(distinct ${lectureNotifications.batchId})::int`,
    })
    .from(lectureNotifications)
    .where(
      and(
        gt(lectureNotifications.sentAt, sql`now() - interval '24 hours'`),
        notInArray(lectureNotifications.batchId, NON_SENDING_BATCHES),
      ),
    );
  if ((capRow?.n ?? 0) >= MAX_DIGESTS_PER_DAY) return { skipped: "daily-cap" };

  // Published, playable lectures nobody has been told about yet.
  const pending = await db
    .select({
      id: lectures.id,
      title: lectures.title,
      scholarName: scholars.name,
      honorifics: scholars.honorifics,
    })
    .from(lectures)
    .leftJoin(scholars, eq(scholars.id, lectures.scholarId))
    .leftJoin(
      lectureNotifications,
      eq(lectureNotifications.lectureId, lectures.id),
    )
    .where(
      and(
        eq(lectures.status, "published"),
        isNull(lectures.deletedAt),
        isNotNull(lectures.audioAssetId), // never announce a lecture that can't be played
        isNull(lectureNotifications.lectureId),
      ),
    )
    .orderBy(
      desc(sql`coalesce(${lectures.publishedAt}, ${lectures.createdAt})`),
    )
    .limit(50);
  if (!pending.length) return { skipped: "nothing-pending" };

  // Nobody to tell: mark these as handled so the first person to opt in
  // doesn't receive an announcement about old lectures.
  const [subs] = await db
    .select({ n: count() })
    .from(pushTokens)
    .where(eq(pushTokens.newLectures, true));
  if (!subs || subs.n === 0) {
    await db
      .insert(lectureNotifications)
      .values(
        pending.map((p) => ({ lectureId: p.id, batchId: "no-subscribers" })),
      )
      .onConflictDoNothing();
    return { skipped: "no-subscribers" };
  }

  // Claim them first, so two overlapping runs can never both send.
  const batchId = `nb_${nanoid(12)}`;
  const claimed = await db
    .insert(lectureNotifications)
    .values(pending.map((p) => ({ lectureId: p.id, batchId })))
    .onConflictDoNothing()
    .returning({ lectureId: lectureNotifications.lectureId });
  const claimedIds = new Set(claimed.map((c) => c.lectureId));
  const mine = pending.filter((p) => claimedIds.has(p.id));
  if (!mine.length) return { skipped: "claimed-elsewhere" };

  const first = mine[0]!;
  const scholar = [first.honorifics, first.scholarName]
    .filter(Boolean)
    .join(" ");
  const payload: PushPayload =
    mine.length === 1
      ? {
          title: "New lecture",
          body: scholar ? `${first.title} (${scholar})` : first.title,
          data: { type: "new-lecture", lectureId: first.id },
        }
      : {
          title: "New lectures",
          body: `${mine.length} new lectures, including "${first.title}"`,
          data: { type: "new-lectures" },
        };

  let recipients = 0;
  let lastId = "";
  try {
    while (true) {
      const rows = await db
        .select({ id: pushTokens.id, token: pushTokens.token })
        .from(pushTokens)
        .where(and(eq(pushTokens.newLectures, true), gt(pushTokens.id, lastId)))
        .orderBy(asc(pushTokens.id))
        .limit(500);
      if (!rows.length) break;
      lastId = rows[rows.length - 1]!.id;

      const dead = await sendToTokens(
        rows.map((r) => r.token),
        payload,
      );
      if (dead.length)
        await db.delete(pushTokens).where(inArray(pushTokens.token, dead));
      recipients += rows.length - dead.length;
    }
  } catch (e) {
    // Nothing went out at all: release the claim so the next run retries.
    if (recipients === 0) {
      await db
        .delete(lectureNotifications)
        .where(eq(lectureNotifications.batchId, batchId));
    }
    throw e;
  }

  return { lectures: mine.length, recipients };
}
