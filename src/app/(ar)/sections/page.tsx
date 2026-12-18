import { t } from "@/lib/i18n/messages";
import { LocaleLink as Link } from "@/components/layout/locale-link";
import { Container } from "@/components/ui/container";
import { ChevronLeft, type LucideIcon } from "lucide-react";
import { resolveIcon as resolveCatalogIcon } from "@/components/ui/icon-registry";
import { SITE_CATALOG, getCatalogItemKey, isArabicOnlyHref } from "@/lib/navigation/catalog";
import { getChromeSettings, sectionOrderFrom, sectionVisibilityFrom } from "@/features/site-content/services/site-content";
import { getRequestLocale } from "@/lib/i18n/server";

type SearchParams = Record<string, string | string[] | undefined>;

function firstParam(value: string | string[] | undefined): string {
  return Array.isArray(value) ? value[0] ?? "" : value ?? "";
}

function resolveIcon(name: string): LucideIcon {
  return resolveCatalogIcon(name);
}

export const metadata = {
  // The root layout's title template appends "| ZIKR", so a literal that carries it too
  // rendered as "دليل أقسام ذِكر | ZIKR | ZIKR" — the brand twice in the one string a
  // search result shows. The page names itself; the template names the site.
  title: "دليل أقسام ذِكر",
  description: "خريطة منظمة وقابلة للبحث لجميع أقسام منصة ذِكر.",
};

export default async function SectionsPage({
  searchParams,
}: {
  searchParams?: Promise<SearchParams>;
}) {
  const [params, locale, chrome] = await Promise.all([
    searchParams ?? Promise.resolve<SearchParams>({}),
    getRequestLocale(),
    // The chrome read the shell already made for this render: visibility and order are two
    // views of the same row, so asking for them separately cost two statements per render.
    getChromeSettings(),
  ]);
  const visibility = sectionVisibilityFrom(chrome.section_visibility ?? null);
  const sectionOrder = sectionOrderFrom(chrome.section_visibility ?? null);
  const isEnglish = locale === "en";
  const dir = isEnglish ? "ltr" : "rtl";
  const query = firstParam(params.q).trim();
  const selectedGroup = firstParam(params.group);
  const normalizedQuery = query.toLocaleLowerCase(isEnglish ? "en" : "ar");
  const orderIndex = new Map(sectionOrder.map((key, index) => [key, index]));

  const visibleGroups = SITE_CATALOG
    .map((group) => ({
      ...group,
      items: group.items
        .filter((item) =>
          visibility[getCatalogItemKey(item.href)] !== false &&
          !(isEnglish && isArabicOnlyHref(item.href)) &&
          (!normalizedQuery || [
            item.ar,
            item.en,
            item.descriptionAr,
            item.descriptionEn,
            group.ar,
            group.en,
          ].some((value) => value.toLocaleLowerCase(isEnglish ? "en" : "ar").includes(normalizedQuery))),
        )
        .sort((a, b) => (orderIndex.get(getCatalogItemKey(a.href)) ?? Number.MAX_SAFE_INTEGER) - (orderIndex.get(getCatalogItemKey(b.href)) ?? Number.MAX_SAFE_INTEGER)),
    }))
    .filter((group) => group.items.length > 0 && (!selectedGroup || group.id === selectedGroup))
    .sort((a, b) => {
      const aOrder = Math.min(...a.items.map((item) => orderIndex.get(getCatalogItemKey(item.href)) ?? Number.MAX_SAFE_INTEGER));
      const bOrder = Math.min(...b.items.map((item) => orderIndex.get(getCatalogItemKey(item.href)) ?? Number.MAX_SAFE_INTEGER));
      return aOrder - bOrder;
    });

  const totalVisibleItems = visibleGroups.reduce((sum, group) => sum + group.items.length, 0);
  const totalVisibleGroups = visibleGroups.length;
  const searchSuffix = query ? "&q=" + encodeURIComponent(query) : "";

  return (
    <div className="min-h-screen bg-[#fbf7ef] text-brand-emeraldDeep">
    <Container className="py-8 sm:py-12" dir={dir}>
      <section className="on-dark relative overflow-hidden rounded-[2rem] border border-brand-gold/20 bg-[radial-gradient(circle_at_80%_0%,rgba(199,168,107,0.16),transparent_34%),linear-gradient(135deg,#0b3329,#061b15)] p-6 sm:p-10">
        <div className="relative max-w-5xl">
          <span className="inline-flex items-center rounded-full border border-brand-gold/20 bg-black/25 px-3 py-1 text-xs text-brand-gold">
            {t(isEnglish ? "en" : "ar", "sections.page.explore-zikr")}
          </span>
          <h1 className="mt-4 text-3xl font-bold text-brand-gold sm:text-5xl">
            {t(isEnglish ? "en" : "ar", "sections.page.find-the-right-place-to-start")}
          </h1>
          <p className="mt-4 max-w-4xl text-sm leading-8 text-[#f7f1e3]/80 sm:text-base">
            {t(isEnglish ? "en" : "ar", "sections.page.browse-the-platform-by-topic-search-by-tit")}
          </p>
          <div className="mt-5 flex flex-wrap gap-3 text-xs text-[#f7f1e3]/70">
            <span className="rounded-full border border-brand-gold/30 bg-brand-goldSoft px-3 py-1.5 font-semibold text-brand-emeraldDeep">
              {totalVisibleGroups} {t(isEnglish ? "en" : "ar", "sections.page.groups")}
            </span>
            <span className="rounded-full border border-brand-gold/30 bg-brand-goldSoft px-3 py-1.5 font-semibold text-brand-emeraldDeep">
              {totalVisibleItems} {t(isEnglish ? "en" : "ar", "sections.page.available-paths")}
            </span>
          </div>
        </div>
      </section>

      <section className="mt-6 rounded-2xl border border-brand-gold/15 bg-white/60 p-4 sm:p-5" aria-label={t(isEnglish ? "en" : "ar", "sections.page.search-sections")}>
        <form action="/sections" method="get" className="flex flex-col gap-2 sm:flex-row">
          {selectedGroup ? <input type="hidden" name="group" value={selectedGroup} /> : null}
          <label htmlFor="sections-search" className="sr-only">{t(isEnglish ? "en" : "ar", "sections.page.search-sections")}</label>
          <input
            id="sections-search"
            type="search"
            name="q"
            defaultValue={query}
            placeholder={t(isEnglish ? "en" : "ar", "sections.page.search-quran-hadith-audio-stories")}
            className="min-h-12 min-w-0 flex-1 rounded-xl border border-brand-gold/15 bg-white/70 px-4 text-sm text-brand-emeraldDeep outline-none placeholder:text-brand-emeraldDeep/30 focus:border-brand-gold/45"
          />
          <button type="submit" className="min-h-12 rounded-xl bg-brand-gold px-6 py-3 text-sm font-bold text-brand-emeraldDeep transition hover:bg-brand-goldSoft">
            {t(isEnglish ? "en" : "ar", "sections.page.search")}
          </button>
          {query || selectedGroup ? (
            <Link href="/sections" className="inline-flex min-h-12 items-center justify-center rounded-xl border border-brand-gold/20 px-4 text-sm text-brand-emeraldDeep/70 hover:border-brand-gold/40 hover:text-brand-gold">
              {t(isEnglish ? "en" : "ar", "sections.page.clear-filters")}
            </Link>
          ) : null}
        </form>
        <div className="mt-4 flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" role="group" aria-label={t(isEnglish ? "en" : "ar", "sections.page.filter-by-group")}>
          <Link href={"/sections?q=" + encodeURIComponent(query)} aria-current={!selectedGroup ? "true" : undefined} className={"shrink-0 rounded-full border px-3 py-2 text-xs transition " + (!selectedGroup ? "border-brand-gold/40 bg-brand-gold/10 text-brand-gold" : "border-brand-gold/10 text-brand-emeraldDeep/70 hover:border-brand-gold/30")}>
            {t(isEnglish ? "en" : "ar", "sections.page.all-groups")}
          </Link>
          {SITE_CATALOG.filter((group) => group.items.some((item) => visibility[getCatalogItemKey(item.href)] !== false)).map((group) => (
            <Link
              key={group.id}
              href={"/sections?group=" + encodeURIComponent(group.id) + searchSuffix}
              aria-current={selectedGroup === group.id ? "true" : undefined}
              className={"shrink-0 rounded-full border px-3 py-2 text-xs transition " + (selectedGroup === group.id ? "border-brand-gold/40 bg-brand-gold/10 text-brand-gold" : "border-brand-gold/10 text-brand-emeraldDeep/70 hover:border-brand-gold/30")}
            >
              {isEnglish ? group.en : group.ar}
            </Link>
          ))}
        </div>
      </section>

      {visibleGroups.length ? (
        <div className="mt-9 space-y-10">
          {visibleGroups.map((group) => {
            const GroupIcon = resolveIcon(group.icon);
            return (
              <section id={group.id} key={group.id} aria-labelledby={group.id + "-heading"} className="scroll-mt-24">
                <div className="mb-5 flex items-start gap-3">
                  <span className="mt-0.5 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-brand-gold/30 bg-brand-gold/10 text-[#8a6828]">
                    <GroupIcon className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <h2 id={group.id + "-heading"} className="text-2xl font-bold text-brand-gold">
                        {isEnglish ? group.en : group.ar}
                      </h2>
                      <span className="rounded-full border border-brand-cream/10 px-2.5 py-0.5 text-[11px] text-brand-emeraldDeep/70">
                        {group.items.length} {t(isEnglish ? "en" : "ar", "sections.page.paths")}
                      </span>
                    </div>
                    {isEnglish ? null : (
                      <p className="mt-1 text-xs font-medium uppercase tracking-[0.16em] text-brand-emeraldDeep/70">
                        {group.en}
                      </p>
                    )}
                    <p className="mt-2 max-w-3xl text-sm leading-7 text-brand-emeraldDeep/70">
                      {isEnglish ? group.descriptionEn : group.descriptionAr}
                    </p>
                  </div>
                </div>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {group.items.map((item) => {
                    const ItemIcon = resolveIcon(item.icon);
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        className="group rounded-2xl border border-brand-gold/25 bg-white/70 p-4 shadow-[0_10px_28px_rgba(14,75,69,0.07)] transition duration-200 hover:-translate-y-0.5 hover:border-brand-gold/55 hover:bg-white/90"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-brand-gold/30 bg-brand-gold/10 text-[#8a6828]">
                            <ItemIcon className="h-5 w-5" aria-hidden="true" />
                          </span>
                          <ChevronLeft className="mt-1 h-4 w-4 text-brand-emeraldDeep/30 transition-transform group-hover:-translate-x-1 group-hover:text-[#8a6828]" aria-hidden="true" />
                        </div>
                        <h3 className="mt-4 text-lg font-bold text-brand-emeraldDeep group-hover:text-[#8a6828]">{isEnglish ? item.en : item.ar}</h3>
                        <p className="mt-2 text-sm leading-7 text-brand-emeraldDeep/70">{isEnglish ? item.descriptionEn : item.descriptionAr}</p>
                      </Link>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      ) : (
        <div className="mt-8 rounded-2xl border border-brand-gold/15 bg-white/60 p-8 text-center">
          <h2 className="text-lg font-bold text-brand-gold">{t(isEnglish ? "en" : "ar", "sections.page.no-matching-sections")}</h2>
          <p className="mt-2 text-sm leading-7 text-brand-emeraldDeep/70">
            {t(isEnglish ? "en" : "ar", "sections.page.try-a-different-search-or-clear-the-group")}
          </p>
          <Link href="/sections" className="mt-4 inline-flex min-h-10 items-center rounded-lg border border-brand-gold/25 px-4 text-sm text-brand-gold hover:bg-brand-gold/10">
            {t(isEnglish ? "en" : "ar", "sections.page.show-all-sections")}
          </Link>
        </div>
      )}

      <section className="mt-12 rounded-2xl border border-brand-gold/15 bg-brand-gold/5 p-5 sm:p-7">
        <h2 className="text-xl font-bold text-brand-gold">{t(isEnglish ? "en" : "ar", "sections.page.one-clear-home-for-every-feature")}</h2>
        <p className="mt-3 max-w-4xl text-sm leading-7 text-brand-emeraldDeep/70">
          {t(isEnglish ? "en" : "ar", "sections.page.related-features-stay-together-in-one-plac")}
        </p>
      </section>
    </Container>
    </div>
  );
}
