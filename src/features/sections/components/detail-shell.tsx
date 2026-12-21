import { LocaleLink as Link } from "@/components/layout/locale-link";
import { Container } from "@/components/ui/container";
import { readRequestLocaleSlot } from "@/lib/i18n/locale-slot";

/**
 * One detail page, on the same system as the section pages.
 *
 * The plan's rule: every detail page carries a breadcrumb, and the pages read as
 * one site. The section pages already open with a deep green identity band; a
 * detail page opens with the same band, one level deeper in the trail:
 *
 *   الرئيسية › الأقسام › القسم › العنوان
 *
 * The band carries the title, an optional subtitle, and short facts about the
 * item (date, place, category). Everything else on the page is the caller's body,
 * on cream paper.
 */
export function DetailShell({
  isEnglish,
  sectionHref,
  sectionLabel,
  groupId,
  title,
  subtitle,
  eyebrow,
  facts = [],
  children,
}: {
  /**
   * Leave it out and the shell reads the language from the request.
   *
   * It used to default to Arabic, so a page that forgot the prop rendered an Arabic
   * breadcrumb on an English route: «الرئيسية › الأقسام» above an English title, with links
   * back into the Arabic tree. Seven detail pages had forgotten it. A default that is wrong
   * for half the site is not a default.
   */
  isEnglish?: boolean;
  sectionHref: string;
  sectionLabel: string;
  groupId?: string;
  title: string;
  subtitle?: string | null;
  /**
   * What kind of thing this is, above the title, when the title alone does not say.
   *
   * Deliberately optional and deliberately quiet: a page passes it only when the form would otherwise
   * be inferred wrongly, so its absence is the normal state rather than a missing badge. The video
   * cards are the first caller - a card about a surah reads like a recitation of it unless something
   * says otherwise.
   */
  eyebrow?: string | null;
  facts?: string[];
  children: React.ReactNode;
}) {
  // The locale comes from the per-request slot rather than the server-only reader: this shell is
  // rendered from client components too, and importing the reader into a client bundle fails the
  // build. The English tree sets the slot before rendering; a client page passes isEnglish itself.
  const english = isEnglish ?? readRequestLocaleSlot() === "en";
  const homeHref = english ? "/en" : "/";
  const sectionsHref = english ? "/en/sections" : "/sections";
  const sectionHrefResolved = english ? `/en${sectionHref}` : sectionHref;
  const sectionHubHref = groupId ? `${sectionsHref}/${groupId}` : sectionsHref;

  return (
    <div className="min-h-screen bg-[#fbf7ef] text-brand-emeraldDeep">
      <nav aria-label={english ? "Breadcrumb" : "مسار التنقل"} className="border-b border-brand-gold/15">
        <Container>
          <ol className="flex flex-wrap items-center gap-2 py-3 text-xs text-brand-emeraldDeep/55">
            <li>
              <Link href={homeHref} className="hover:text-[#8a6828]">
                {english ? "Home" : "الرئيسية"}
              </Link>
            </li>
            <li aria-hidden="true">›</li>
            <li>
              <Link href={sectionsHref} className="hover:text-[#8a6828]">
                {english ? "Sections" : "الأقسام"}
              </Link>
            </li>
            <li aria-hidden="true">›</li>
            <li>
              <Link href={sectionHubHref} className="hover:text-[#8a6828]">
                {sectionLabel}
              </Link>
            </li>
            <li aria-hidden="true">›</li>
            <li aria-current="page" className="min-w-0 truncate font-semibold text-brand-emeraldDeep">
              {title}
            </li>
          </ol>
        </Container>
      </nav>

      <header className="hero-dark border-b border-brand-gold/20 bg-[#0E4B45] text-[#f7f1e3]">
        <Container className="max-w-4xl">
          <div className="py-8 sm:py-10">
            <p className="text-[11px] font-semibold tracking-[0.16em] text-brand-gold">
              <Link href={sectionHrefResolved} className="hover:text-brand-gold">
                {sectionLabel}
              </Link>
            </p>
            {eyebrow ? (
              <span className="mt-3 inline-flex items-center rounded-full border border-brand-gold/40 bg-black/25 px-2.5 py-0.5 text-[11px] font-semibold tracking-[0.08em] text-brand-gold">
                {eyebrow}
              </span>
            ) : null}
            <h1
              className="mt-2 text-3xl font-bold leading-tight text-brand-gold sm:text-4xl"
              style={{ fontFamily: "var(--font-amiri), var(--font-noto-arabic)" }}
            >
              {title}
            </h1>
            {subtitle ? <p className="mt-3 max-w-2xl text-sm leading-7 text-[#f7f1e3]/75">{subtitle}</p> : null}
            {facts.length ? (
              <ul className="mt-4 flex flex-wrap gap-2 text-[11px] text-[#f7f1e3]/70">
                {facts.map((fact) => (
                  <li key={fact} className="rounded-full border border-brand-gold/30 bg-black/20 px-3 py-1 text-[#f7f1e3]">
                    {fact}
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        </Container>
      </header>

      <main className="py-8 sm:py-10">
        <Container className="max-w-4xl space-y-8">{children}</Container>
      </main>
    </div>
  );
}

// Re-exported so the pages that already import DetailCard from the shell keep working.
export { DetailCard } from "./detail-card";
