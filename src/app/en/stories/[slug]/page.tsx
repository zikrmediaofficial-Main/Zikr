import { LocaleLink } from "@/components/layout/locale-link";
import { Container } from "@/components/ui/container";
import { getStoryBySlug } from "@/features/stories/services/stories";
import { PUBLIC_CONTENT_THRESHOLDS } from "@/lib/content-quality";
import { pageMetadata } from "@/lib/site";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

/**
 * The English page for a single story.
 *
 * It used to be a permanentRedirect to /stories/<slug>. The redirect was honest about the
 * content - the story is Arabic - but it left the English address with no page of its own, so
 * an English reader following an English link was dropped onto an Arabic page with no
 * explanation of why. This page explains, in English, what the story is and where to read it,
 * and it invents nothing: no English title, no translated summary, no machine text presented
 * as the story.
 *
 * Delete this page and its sibling index, and their entries in scripts/generate-en-routes.mjs,
 * the day the stories are translated.
  *
 * HAND-WRITTEN ENGLISH PAGE: this file is not a mirror of the Arabic page, so it declares its
 * own English metadata here rather than inheriting it. The marker is what scripts/tests/
 * en-route-tree.test.mjs reads to grant the exemption, and it is granted only to a page that
 * also exports metadata.
*/

const MIN_PUBLIC_STORY_CHARS = PUBLIC_CONTENT_THRESHOLDS.story;

const CATEGORY_EN: Record<string, string> = {
  prophets: "Prophets",
  sahaba: "Companions",
  documentaries: "Documentaries",
  history: "History",
  historical: "History",
  quranic: "Quranic",
  prophetic: "Prophetic",
  moral: "Morals",
  family: "Family",
  children: "Children",
  psychological: "Character",
};

function categoryLabelEn(category: string | null | undefined): string {
  if (!category) return "Story";
  return CATEGORY_EN[category] ?? "Story";
}

function hasSubstantialStoryContent(story: { content?: string }): boolean {
  return (story.content?.trim().length ?? 0) >= MIN_PUBLIC_STORY_CHARS;
}

interface StoryPageProps {
  params: Promise<{ slug: string }>;
}

// No time-based revalidate: scripts/verify-free-tier-guards.mjs refuses one on a public read,
// because ISR on this deployment turns every view into a Worker invocation at ~12.6 ms p50 CPU
// against the 10 ms free ceiling. The route renders on demand and the deploy carries the change.

export async function generateMetadata({ params }: StoryPageProps): Promise<Metadata> {
  const { slug } = await params;
  let title = "Story";
  try {
    const story = await getStoryBySlug(slug);
    if (story?.title) title = story.title;
  } catch {
    // A read that fails here leaves the neutral title rather than an invented one.
  }
  return pageMetadata({
    title: `${title} - Stories`,
    description:
      "A story from the ZIKR stories section. The story is written in Arabic; this page explains what it is and links to it.",
    path: `/en/stories/${slug}`,
    noindex: true,
  });
}

export default async function EnglishStoryPage({ params }: StoryPageProps) {
  const { slug } = await params;

  let story: Awaited<ReturnType<typeof getStoryBySlug>> = null;
  try {
    story = await getStoryBySlug(slug);
  } catch {
    story = null;
  }

  if (!story || !hasSubstantialStoryContent(story)) notFound();

  return (
    <Container className="py-10">
      <p className="text-sm uppercase tracking-wide text-ink-soft">
        {categoryLabelEn(story.category)} &middot; Story
      </p>
      <h1 className="mt-2 text-3xl font-bold text-ink">
        <span lang="ar" dir="rtl">
          {story.title}
        </span>
      </h1>
      <div className="mt-4 max-w-3xl space-y-3 text-ink-soft">
        <p>
          This story is part of the ZIKR stories section, which collects accounts of the prophets
          and the companions and documentaries on Islamic history from the Quran, the hadith
          collections and published historical works.
        </p>
        <p>
          The story is written in Arabic and has not been translated, so this page does not
          reproduce it: the title above is the story&apos;s own name, and the text is on the
          Arabic page.
        </p>
      </div>
      <p className="mt-6">
        <LocaleLink
          href={`/stories/${story.slug}`}
          arabicTree
          className="inline-block rounded-lg bg-brand-gold px-5 py-3 font-semibold text-white"
        >
          Read the story in Arabic
        </LocaleLink>
      </p>
    </Container>
  );
}
