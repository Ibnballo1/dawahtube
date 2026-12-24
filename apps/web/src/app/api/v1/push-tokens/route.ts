import { type NextRequest } from "next/server";
import { z } from "zod";
import { nanoid } from "nanoid";
import { db } from "@core/database/client";
import { pushTokens } from "@core/database/schema";
import { ok, err, withCors, OPTIONS } from "../_helpers";
import { rateLimit } from "@/core/ratelimit/client";

export { OPTIONS };

const bodySchema = z.object({
  token: z.string().regex(/^Expo(nent)?PushToken\[[A-Za-z0-9_-]+\]$/),
  platform: z.enum(["android", "ios"]),
  appVersion: z.string().max(32).optional(),
  newLectures: z.boolean(),
});

export async function POST(req: NextRequest) {
  try {
    const rl = await rateLimit("api", req);
    if (!rl.ok) return rl.response!;
  } catch (e) {
    console.warn("[RateLimit] skipped:", e);
  }
  try {
    const body = bodySchema.safeParse(await req.json().catch(() => null));
    if (!body.success) return withCors(err("Invalid request body", 400));
    const { token, platform, appVersion, newLectures } = body.data;

    await db
      .insert(pushTokens)
      .values({
        id: `pt_${nanoid(16)}`,
        token,
        platform,
        appVersion,
        newLectures,
      })
      .onConflictDoUpdate({
        target: pushTokens.token,
        set: { platform, appVersion, newLectures, lastSeenAt: new Date() },
      });

    return withCors(ok({ registered: true }));
  } catch (e) {
    console.error("[POST /api/v1/push-tokens]", e);
    return withCors(err("Failed to register token", 500));
  }
}
