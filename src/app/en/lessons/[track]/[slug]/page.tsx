import { permanentRedirect } from "next/navigation";

/**
 * The lessons tree is Arabic, so an English lesson URL redirects to the Arabic lesson.
 * Hand-written and listed in the generator's HANDWRITTEN set.
 */
export default async function EnglishLessonRedirect({
  params,
}: {
  params: Promise<{ track: string; slug: string }>;
}) {
  const { track, slug } = await params;
  permanentRedirect(`/lessons/${track}/${slug}`);
}
