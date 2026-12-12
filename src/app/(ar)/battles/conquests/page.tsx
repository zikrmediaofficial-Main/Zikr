import type { Metadata } from "next";
import { LocaleLink as Link } from "@/components/layout/locale-link";
import { Container } from "@/components/ui/container";
import { pageMetadata } from "@/lib/site";
import { ConquestsIndex } from "@/features/conquests/components/conquests-index";

/**
 * The conquests shelf of the battles section.
 *
 * Conquests and battles were two sections with two indexes and two detail
 * routes. They are one section now: /battles lists the battles and this static
 * page lists the conquests. A query-parameter tab would have turned /battles
 * into a server-rendered page, which on the free plan costs a Worker request
 * for every visit.
 */
export const metadata: Metadata = pageMetadata({
  title: "الفتوحات الإسلامية",
  description:
    "فهرس الفتوحات والحملات التاريخية في مكتبة ذِكر مع التواريخ والمواقع والقادة والمحتوى التعليمي المتاح.",
  path: "/battles/conquests",
});

export const revalidate = 3600;

export default function ConquestsShelfPage() {
  return (
    <main className="min-h-screen" dir="rtl">
      <Container className="space-y-8 py-12">
        <nav aria-label="الغزوات والفتوحات" className="flex flex-wrap gap-2">
          <Link
            href="/battles"
            className="rounded-full border border-brand-cream/15 px-5 py-2 text-sm font-semibold text-brand-cream/70 transition-colors hover:border-brand-gold/40 hover:text-brand-gold"
          >
            الغزوات
          </Link>
          <span
            aria-current="page"
            className="rounded-full border border-brand-gold bg-brand-gold/15 px-5 py-2 text-sm font-semibold text-brand-gold"
          >
            الفتوحات
          </span>
        </nav>
        <ConquestsIndex />
      </Container>
    </main>
  );
}
