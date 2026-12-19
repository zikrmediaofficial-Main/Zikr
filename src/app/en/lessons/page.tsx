import type { Metadata } from "next";
import { LocaleLink as Link } from "@/components/layout/locale-link";
import { Container } from "@/components/ui/container";
import { pageMetadata } from "@/lib/site";

/**
 * HAND-WRITTEN ENGLISH PAGE: the lessons curriculum is Arabic, so this page is written by hand
 * rather than mirrored, and it declares its own English metadata. The marker is what
 * scripts/tests/en-route-tree.test.mjs reads to grant the exemption, and it is granted only to
 * a page that also exports metadata.
 *
 * This file used to be a permanent redirect to /lessons, and on production it was not a
 * redirect at all. A prerendered page that answers by throwing a redirect loses the status:
 * the prerendered document is a shell, it is served as a file with 200, and the body is the
 * error page Next renders for a render that threw. Measured 19 December 2026 (serving
 * d9222563): /en/lessons answered 200 in 26,419 bytes with `<html id="__next_error__">`.
 *
 * So it is a page. It says what the section holds, why it is not translated, and where the
 * Arabic lessons are. It reads nothing - no database, no file - so it costs one static asset
 * and cannot fail when the database is restricted.
 *
 * Delete this file and its entry in scripts/generate-en-routes.mjs HANDWRITTEN the day the
 * lessons are translated: at that point the generator's mirror is the right page.
 */
export const metadata: Metadata = pageMetadata({
  title: "Lessons",
  description:
    "The lessons on ZIKR are written in Arabic. This page explains that and links to the curriculum: tajweed and fiqh, ordered from the beginning.",
  path: "/en/lessons",
});

export default function EnglishLessonsNotice() {
  return (
    <Container className="py-12">
      <div className="mx-auto max-w-3xl">
        <h1 className="text-3xl font-bold text-ink">Lessons</h1>
        <div className="mt-4 space-y-3 text-ink-soft">
          <p>
            The lessons on ZIKR are written in Arabic. The curriculum is tajweed and fiqh, ordered
            from the beginning: a rule, an example from the Quran, and a short exercise after each
            lesson.
          </p>
          <p>
            This page does not translate them. A lesson about a ruling is an answer someone has to
            be able to stand behind, and a translation nobody here could check would put our name
            on a ruling we have not verified. So the English address says what the section holds
            and points you at it, instead of showing you Arabic and calling it English.
          </p>
        </div>

        <p className="mt-8">
          <Link
            href="/lessons"
            className="inline-flex items-center rounded-full bg-brand-emeraldDeep px-6 py-3 text-base font-semibold text-brand-cream transition hover:bg-brand-emeraldDeep/90"
          >
            Open the lessons in Arabic
          </Link>
        </p>

        <p className="mt-8 text-sm leading-6 text-ink-soft">
          If you are looking for material written in English, the articles in the library and the
          Quran pages with translation are the places to start.
        </p>
      </div>
    </Container>
  );
}
