// NOT USED YET

import { NextResponse, type NextRequest } from "next/server";
import { sendNewLectureDigest } from "@core/notifications/new-lecture-digest";

export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }
  try {
    return NextResponse.json({
      ok: true,
      result: await sendNewLectureDigest(),
    });
  } catch (e) {
    console.error("[cron send-new-lecture-digest]", e);
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
