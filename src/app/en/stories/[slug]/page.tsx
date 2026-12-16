import { permanentRedirect } from "next/navigation";

/**
 * Stories are Arabic, so an English story URL redirects to the Arabic story rather than
 * answering in Arabic under an English address. Hand-written and listed in the generator's
 * HANDWRITTEN set; delete it together with its entry there when the stories are translated.
 */
export default async function EnglishStoryRedirect({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  permanentRedirect(`/stories/${slug}`);
}
