import {
  getStories,
  getStoryBySlug,
} from "@/features/stories/services/stories";
import { storyCategoryLabel } from "@/features/stories/types/stories";
import { DetailShell } from "@/features/sections/components/detail-shell";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { pageMetadata } from "@/lib/site";
import { PUBLIC_CONTENT_THRESHOLDS } from "@/lib/content-quality";
import { readFailureMark, skipPrerenderWhenReadFailed } from "@/lib/data/prerender-safety";


interface StoryPageProps {
  params: Promise<{ slug: string }>;
}

const MIN_PUBLIC_STORY_CHARS = PUBLIC_CONTENT_THRESHOLDS.story;

function hasSubstantialStoryContent(story: { content?: string }): boolean {
  return (story.content?.trim().length ?? 0) >= MIN_PUBLIC_STORY_CHARS;
}

async function generateStaticParamsUnsafe() {
  const stories = await getStories();
  return stories
    .filter((story) => story.slug)
    .map((story) => ({ slug: story.slug }));
}

export async function generateMetadata({ params }: StoryPageProps): Promise<Metadata> {
  const { slug } = await params;
  let title = "قصة";
  let description = "اقرأ القصة كاملة في منصة ZIKR للمحتوى الإسلامي.";
  let noindex = true;

  try {
    const story = await getStoryBySlug(slug);
    if (story) {
      title = story.title;
      if (story.summary) description = story.summary.slice(0, 160);
      noindex = !hasSubstantialStoryContent(story);
    }
  } catch {
    // Keep the unknown/incomplete page out of search.
  }

  return pageMetadata({
    title,
    description,
    path: `/stories/${slug}`,
    noindex,
  });
}

export default async function StoryPage({ params }: StoryPageProps) {
  const { slug } = await params;
  const story = await getStoryBySlug(slug);

  if (!story || !hasSubstantialStoryContent(story)) {
    notFound();
  }

  const youtubeId =
    typeof story.metadata?.youtubeId === "string"
      ? story.metadata.youtubeId
      : null;

  return (
    <DetailShell
      sectionHref="/stories"
      sectionLabel="القصص"
      groupId="know"
      title={story.title}
      subtitle={story.summary}
      facts={[storyCategoryLabel(story.category)]}
    >
      <div className="flex flex-col gap-8">

        {youtubeId && (
          <div className="aspect-video w-full overflow-hidden rounded-xl bg-muted shadow-lg">
            <iframe
              width="100%"
              height="100%"
              src={`https://www.youtube.com/embed/${youtubeId}`}
              title={story.title}
              frameBorder="0"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowFullScreen
              className="h-full w-full"
            ></iframe>
          </div>
        )}

        <div className="prose prose-lg max-w-none whitespace-pre-wrap leading-9 text-brand-emeraldDeep/85">
          {story.content}
        </div>

        {story.primarySources && story.primarySources.length > 0 && (
          <section aria-labelledby="story-sources" className="rounded-2xl border border-brand-gold/25 bg-white/70 p-5 shadow-[0_10px_28px_rgba(14,75,69,0.07)] sm:p-6">
            <h2 id="story-sources" className="mb-4 text-2xl font-semibold text-brand-gold">
              المصادر الأصلية والمراجع
            </h2>
            <p className="mb-4 leading-7 text-brand-emeraldDeep/70">
              هذه الروابط تساعدك على الرجوع إلى النص أو المصدر الأساسي. لم تُنشأ هذه المراجع بدل النص الأصلي، ولا تغني عن مراجعة الآيات والأحاديث في مواضعها.
            </p>
            <ul className="space-y-3">
              {story.primarySources.map((source) => (
                <li key={`${source.type}-${source.url}`}>
                  <a
                    href={source.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-11 items-center rounded-lg px-3 py-2 text-brand-gold underline underline-offset-4 hover:bg-brand-gold/10"
                  >
                    {source.label}
                  </a>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </DetailShell>
  );
}

/**
 * Pages whose published read failed are not prerendered.
 *
 * The build renders ~1,750 pages and each one reads published content. When that read fails, the
 * service falls back to repo data, and prerendering the page freezes that fallback into the static
 * output where no page check can tell it apart from the published record. On 2026-12-13 that
 * happened 384 times in one build. Returning no params instead makes the first request render the
 * page at the Worker, which reaches the database.
 */
export async function generateStaticParams() {
  const mark = readFailureMark();
  const params = await generateStaticParamsUnsafe();
  return skipPrerenderWhenReadFailed("/stories/[slug]", mark, params);
}
