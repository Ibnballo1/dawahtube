import { formatTime } from "@/lib/format/time";

const API_ORIGIN = process.env.EXPO_PUBLIC_API_URL!.replace(
  /\/api\/v1\/?$/,
  "",
);
const WEB_ORIGIN = (process.env.EXPO_PUBLIC_WEB_URL ?? API_ORIGIN).replace(
  /\/+$/,
  "",
);

export function buildLectureUrl(slug: string, atSecs?: number): string {
  const base = `${WEB_ORIGIN}/lectures/${encodeURIComponent(slug)}`;
  return atSecs && atSecs > 0 ? `${base}?t=${Math.floor(atSecs)}` : base;
}

export function buildShareMessage(params: {
  title: string;
  scholarName: string | null;
  url: string;
  atSecs?: number;
}): string {
  const lines = [params.title];
  if (params.scholarName) lines.push(params.scholarName);
  if (params.atSecs && params.atSecs > 0)
    lines.push(`Starts at ${formatTime(params.atSecs)}`);
  lines.push(params.url);
  return lines.join("\n");
}
