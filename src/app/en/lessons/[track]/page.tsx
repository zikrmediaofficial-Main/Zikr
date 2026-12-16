import { permanentRedirect } from "next/navigation";

/**
 * The lessons tree is Arabic, so an English track URL redirects to the Arabic track.
 * Hand-written and listed in the generator's HANDWRITTEN set.
 */
export default async function EnglishLessonTrackRedirect({
  params,
}: {
  params: Promise<{ track: string }>;
}) {
  const { track } = await params;
  permanentRedirect(`/lessons/${track}`);
}
