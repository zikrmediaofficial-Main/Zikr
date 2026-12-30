import { LocaleLink as Link } from "@/components/layout/locale-link";
import { Container } from "@/components/ui/container";
import { getStories } from "@/features/stories/services/stories";
import { PUBLIC_CONTENT_THRESHOLDS } from "@/lib/content-quality";
import { pageMetadata } from "@/lib/site";
import type { Metadata } from "next";

/**
 * The English index of the stories section.
 *
 * This page used to be a permanentRedirect to /stories, on the argument that the stories are
 * Arabic and an English address answering in Arabic tells the reader the wrong thing. The
 * argument was right about the content and wrong about the page: an English reader who lands
 * on an English story link was handed an Arabic page with no explanation, and an English
 * address that only redirects is a section that does not exist in English at all.
 *
 * So this is an index rather than a redirect, and it invents nothing. Each story is listed by
 * its own title, in Arabic, because that is its name - a title is not a field we can translate
 * without writing a new one. The category is given in English, the link goes to the Arabic
 * story, and the introduction says plainly what the reader will and will not find here. There
 * are no English titles to show because the stories have never been translated.
 *
 * Delete this page and src/app/en/stories/[slug]/page.tsx, and their entries in
 * scripts/generate-en-routes.mjs, the day the stories are translated: at that point the
 * generator's mirror is the right page and this one is in the way.
  *
 * HAND-WRITTEN ENGLISH PAGE: this file is not a mirror of the Arabic page, so it declares its
 * own English metadata here rather than inheriting it. The marker is what scripts/tests/
 * en-route-tree.test.mjs reads to grant the exemption, and it is granted only to a page that
 * also exports metadata.
*/

const MIN_PUBLIC_STORY_CHARS = PUBLIC_CONTENT_THRESHOLDS.story;

/** The stored category is an English slug; this is how an English reader should meet it. */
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

export const revalidate = 1800;

export const metadata: Metadata = pageMetadata({
  title: "Stories",
  description:
    "The stories section of ZIKR: narratives of the prophets and the companions, and documentaries on Islamic history. The stories are written in Arabic; this page indexes them in English.",
  path: "/en/stories",
});

export default async function EnglishStoriesPage() {
  let stories: Awaited<ReturnType<typeof getStories>> = [];
  try {
    stories = await getStories();
  } catch {
    // The Arabic section is prerendered from the same read. If the database cannot be
    // reached here the page still has its introduction and its explanation, which is a
    // better answer than an error and does not claim the section is empty.
    stories = [];
  }

  const listed = stories.filter(hasSubstantialStoryContent);

  return (
    <Container className="py-10">
      <h1 className="text-3xl font-bold text-ink">Stories</h1>
      <div className="mt-4 max-w-3xl space-y-3 text-ink-soft">
        <p>
          This is the stories section of ZIKR: accounts of the prophets and the companions, and
          documentaries on Islamic history, collected from the Quran, the hadith collections and
          published historical works.
        </p>
        <p>
          The stories themselves are written in Arabic. This page lists them in English so an
          English reader can see what the section holds and reach any story in one click; the
          titles are given in Arabic because they are the stories&apos; own names, and no English
          translation of them exists.
        </p>
        <p>
          If you are looking for material that is written in English, the articles in the library
          and the Quran pages with translation are the places to start.
        </p>
      </div>

      <p className="mt-6 max-w-3xl text-ink-soft">
        The Quranic stories are a separate section, and they are shaped differently: each entry
        is written on the stored tafsir of Ibn Kathir or al-Tabari, divided into ordered
        stations, and every station carries the page it came from.{" "}
        <Link href="/qisas" className="text-brand-gold underline">
          Read the Quranic stories
        </Link>
        .
      </p>

      {listed.length > 0 ? (
        <ul className="mt-8 divide-y divide-ink/10">
          {listed.map((story) => (
            <li key={story.id} className="py-4">
              <Link
                href={`/stories/${story.slug}`}
                className="text-lg font-semibold text-ink hover:text-brand-gold"
              >
                <span lang="ar" dir="rtl">
                  {story.title}
                </span>
              </Link>
              <p className="mt-1 text-sm text-ink-soft">
                {categoryLabelEn(story.category)} &middot; Read the story in Arabic
              </p>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-8 text-ink-soft">
          The list of stories could not be read just now. The stories themselves are still
          available on the Arabic section at{" "}
          <Link href="/stories" arabicTree className="text-brand-gold underline">
            /stories
          </Link>
          .
        </p>
      )}
    </Container>
  );
}
