import { LocaleLink as Link } from "@/components/layout/locale-link";
import { Container } from "@/components/ui/container";
import { getRequestLocale } from "@/lib/i18n/server";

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
export async function DetailShell({
  isEnglish,
  sectionHref,
  sectionLabel,
  groupId,
  title,
  subtitle,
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
  facts?: string[];
  children: React.ReactNode;
}) {
  const english = isEnglish ?? (await getRequestLocale()) === "en";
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
            <p className="text-[11px] font-semibold tracking-[0.16em] text-brand-gold/75">
              <Link href={sectionHrefResolved} className="hover:text-brand-gold">
                {sectionLabel}
              </Link>
            </p>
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

/** A body block on the detail paper: white card, gold hairline, deep green text. */
export function DetailCard({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return (
    <section
      className={`rounded-2xl border border-brand-gold/25 bg-white/70 p-5 shadow-[0_10px_28px_rgba(14,75,69,0.07)] sm:p-6 ${className}`.trim()}
    >
      {children}
    </section>
  );
}
