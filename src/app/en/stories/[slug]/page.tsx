import { LocaleLink } from "@/components/layout/locale-link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { getStoryBySlug } from "@/features/stories/services/stories";
import { pageMetadata } from "@/lib/site";

/**
 * An English story URL answers on the English path.
 *
 * This file used to be `permanentRedirect(`/stories/${slug}`)`, on the reasoning that the story is
 * Arabic so an English address should hand over to the Arabic one. Two things were wrong with that.
 * An /en/ URL that leaves /en/ is not a translation problem, it is a broken promise: the reader
 * asked for English and the browser was sent somewhere they did not choose. And the redirect is
 * permanent - 308 - so a browser caches it and keeps going to the Arabic path even after an English
 * page exists.
 *
 * The story text is Arabic and there is no English body to serve, so the honest page is a short
 * English notice that says exactly that, quotes the Arabic title as a quotation rather than as the
 * page's own heading, and links to the Arabic story for the reader who wants it. That is the same
 * rule the library pages are held to: an English address may say "this is in Arabic", and may never
 * present Arabic as if it were the English page.
 *
 * It is hand-written and listed in scripts/generate-en-routes.mjs HANDWRITTEN, so the generator
 * neither rewrites it nor deletes it as stale.
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  return pageMetadata({
    title: "This story is in Arabic",
    description:
      "The stories on ZIKR are written in Arabic. This page explains that, and links to the story in its own language.",
    path: `/en/stories/${slug}`,
    noindex: true,
  });
}

export default async function EnglishStoryNotice({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;

  let title: string | null = null;
  let readFailed = false;
  try {
    const story = await getStoryBySlug(slug);
    title = story?.title ?? null;
    // A slug that does not exist is a 404 on the English path too. A slug that exists but could not
    // be read is not: the story is there, the database is not, and saying so beats a 404 that tells
    // the reader the story never existed.
    if (!story) notFound();
  } catch {
    readFailed = true;
  }

  return (
    <main className="mx-auto max-w-3xl px-4 py-16 sm:px-6">
      <p className="text-sm font-semibold uppercase tracking-wide text-brand-gold">ZIKR stories</p>
      <h1 className="mt-3 text-3xl font-bold text-brand-emeraldDeep sm:text-4xl">
        This story is written in Arabic
      </h1>

      {readFailed ? (
        <p className="mt-6 text-lg leading-8 text-brand-emeraldDeep/80">
          The story could not be read just now, so this page cannot show you its title. It has not
          been removed. Try again in a few minutes, or open the Arabic story below.
        </p>
      ) : (
        <p className="mt-6 text-lg leading-8 text-brand-emeraldDeep/80">
          We have not published an English translation of this story yet. Rather than show you
          Arabic under an English address, this page says so and points you at the story itself.
        </p>
      )}

      {title && (
        <blockquote
          lang="ar"
          dir="rtl"
          className="mt-8 rounded-2xl border border-brand-gold/25 bg-white/70 p-6 text-xl leading-9 text-brand-emeraldDeep shadow-[0_10px_28px_rgba(14,75,69,0.07)]"
        >
          {title}
        </blockquote>
      )}

      <p className="mt-8">
        <LocaleLink
          href={`/stories/${slug}`}
          className="inline-flex items-center rounded-full bg-brand-emeraldDeep px-6 py-3 text-base font-semibold text-brand-cream transition hover:bg-brand-emeraldDeep/90"
        >
          Read this story in Arabic
        </LocaleLink>
      </p>

      <p className="mt-8 text-sm leading-6 text-brand-emeraldDeep/60">
        Every story on ZIKR is published with its sources, in the language it was written in.
        Translating a narrative is not a substitution we make quietly.
      </p>
    </main>
  );
}
