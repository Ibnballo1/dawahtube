import { Share } from "react-native";
import { lecturesApi } from "@/lib/api/endpoints";
import { queryClient, queryKeys } from "@/lib/query/queryClient";
import { buildLectureUrl, buildShareMessage } from "../utils/shareLinks";

export interface ShareLectureInput {
  lectureId: string;
  title: string;
  scholarName: string | null;
  slug?: string;
  atSecs?: number;
}

// The web URL is slug-based. Saved items and history don't store the slug,
// so look it up (cached after the first time).
async function resolveSlug(lectureId: string): Promise<string> {
  const detail = await queryClient.fetchQuery({
    queryKey: queryKeys.lectures.detail(lectureId),
    queryFn: ({ signal }) => lecturesApi.byId(lectureId, signal),
    staleTime: 5 * 60_000,
  });
  return detail.slug;
}

/** Resolves false only if the link could not be built or the share sheet failed. */
export async function shareLecture(input: ShareLectureInput): Promise<boolean> {
  try {
    const slug = input.slug ?? (await resolveSlug(input.lectureId));
    const url = buildLectureUrl(slug, input.atSecs);
    await Share.share({
      title: input.title,
      message: buildShareMessage({
        title: input.title,
        scholarName: input.scholarName,
        url,
        atSecs: input.atSecs,
      }),
    });
    return true;
  } catch {
    return false;
  }
}
