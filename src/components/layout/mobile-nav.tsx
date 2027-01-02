"use client";

import { t } from "@/lib/i18n/messages";
import { useEffect, useMemo, useRef, useState } from "react";
import { LocaleLink as Link } from "@/components/layout/locale-link";
import { usePathname } from "next/navigation";
import type { LucideIcon } from "lucide-react";
import { ICON_REGISTRY, resolveIcon as resolveCatalogIcon } from "@/components/ui/icon-registry";
import { SITE_CATALOG, getCatalogItemKey, isArabicOnlyHref } from "@/lib/navigation/catalog";
import { isKidsPlayRoute } from "@/lib/navigation/kids-routes";
import { useLanguage } from "./language-provider";
import { loginHrefFor } from "@/lib/auth/login-path";
import { useAuthState } from "./auth-state-provider";
import { navAuthView } from "./nav-auth-view";

type MobileNavProps = { hiddenHrefs?: string[]; sectionOrder?: string[]; labelOverrides?: Record<string, { ar?: string; en?: string }>; inApp?: boolean };

type IconName = string;

function resolveIcon(name?: IconName): LucideIcon {
  return resolveCatalogIcon(name);
}

const utilityLinks = [
  { href: "/api/download/android", ar: "تحميل تطبيق Android", en: "Download Android app", icon: "Download" },
  { href: "/platform#android-download", ar: "تفاصيل إصدار التطبيق", en: "Android app version", icon: "Smartphone" },
  { href: "/about", ar: "عن المنصة", en: "About ZIKR", icon: "Info" },
  { href: "/platform", ar: "دليل الاستخدام", en: "Platform guide", icon: "BookOpenCheck" },
  { href: "/faq", ar: "الأسئلة الشائعة", en: "Frequently asked questions", icon: "CircleHelp" },
  { href: "/contact", ar: "تواصل معنا", en: "Contact us", icon: "Mail" },
  { href: "/privacy", ar: "سياسة الخصوصية", en: "Privacy policy", icon: "ShieldCheck" },
  { href: "/editorial-policy", ar: "المصادر ومعايير التحرير", en: "Sources & editorial policy", icon: "FileCheck2" },
  { href: "/terms", ar: "الشروط والأحكام", en: "Terms", icon: "ClipboardList" },
];

// The bottom bar: three daily acts, Kids, and a way into everything else.
// It used to carry five of the seven sections, which left "اعرف" and "اسمع"
// with no slot at all; the fifth slot is the full menu now, so no section is
// silently missing from the bar. Kids keeps its slot because a parent needs it
// in one tap; "أدواتي" and "اسمع" are one tap away in the menu.
const bottomLinks = [
  { href: "/sections/read", group: "read", ar: "اقرأ", en: "Read", icon: "BookOpen" },
  { href: "/sections/remember", group: "remember", ar: "اذكر", en: "Remember", icon: "MoonStar" },
  { href: "/sections/worship", group: "worship", ar: "اعبد", en: "Worship", icon: "Clock3" },
  { href: "/kids", group: "kids", ar: "الأطفال", en: "Kids", icon: "Sparkle" },
];

function isCurrentPath(pathname: string, href: string) {
  return pathname === href || (href !== "/" && pathname.startsWith(href + "/"));
}

export function MobileNav({ hiddenHrefs = [], sectionOrder = [], labelOverrides, inApp = false }: MobileNavProps) {
  const pathname = usePathname() ?? "/";
  const { isEnglish, dir } = useLanguage();
  const [open, setOpen] = useState(false);
  const [expandedGroup, setExpandedGroup] = useState<string | null>(null);
  const [menuQuery, setMenuQuery] = useState("");
  const menuButtonRef = useRef<HTMLElement | null>(null);
  const navRef = useRef<HTMLElement | null>(null);

  // The tab bar publishes its own height on the root, so anything that has to sit above it reads
  // one number instead of searching the DOM for a sibling that may not have mounted yet. The
  // install banner used to look for this element for two seconds after it appeared and then
  // settle for zero, which is how it covered the bar on a cold load: the offer arrives before a
  // slow chunk finishes hydrating, and the offset it settled on was no offset at all.
  useEffect(() => {
    const element = navRef.current;
    if (!element) return;
    const root = document.documentElement;
    const publish = () => {
      root.style.setProperty("--zikr-mobile-nav-h", `${Math.round(element.getBoundingClientRect().height)}px`);
    };
    publish();
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(publish) : null;
    observer?.observe(element);
    window.addEventListener("resize", publish);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", publish);
      // The bar is route-dependent, so the number must not outlive it.
      root.style.removeProperty("--zikr-mobile-nav-h");
    };
  }, []);
  const drawerRef = useRef<HTMLElement | null>(null);
  const detailsRef = useRef<HTMLDetailsElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const hiddenHrefSet = useMemo(() => new Set(hiddenHrefs), [hiddenHrefs]);
  const sectionOrderIndex = useMemo(() => new Map(sectionOrder.map((key, index) => [key, index])), [sectionOrder]);
  const visibleBottomLinks = bottomLinks.filter((item) => !hiddenHrefSet.has(item.href));
  const catalogGroups = useMemo(() => SITE_CATALOG.map((group) => ({
    ...group,
    items: group.items
      .filter((item) => !hiddenHrefSet.has(item.href) && !(isEnglish && isArabicOnlyHref(item.href)))
      .map((item) => labelOverrides?.[item.href] ? { ...item, ar: labelOverrides[item.href].ar ?? item.ar, en: labelOverrides[item.href].en ?? item.en } : item)
      .sort((a, b) => (sectionOrderIndex.get(getCatalogItemKey(a.href)) ?? Number.MAX_SAFE_INTEGER) - (sectionOrderIndex.get(getCatalogItemKey(b.href)) ?? Number.MAX_SAFE_INTEGER)),
  })).filter((group) => group.items.length > 0).sort((a, b) => {
    const aOrder = Math.min(...a.items.map((item) => sectionOrderIndex.get(getCatalogItemKey(item.href)) ?? Number.MAX_SAFE_INTEGER));
    const bOrder = Math.min(...b.items.map((item) => sectionOrderIndex.get(getCatalogItemKey(item.href)) ?? Number.MAX_SAFE_INTEGER));
    return aOrder - bOrder;
  }), [hiddenHrefSet, sectionOrderIndex, labelOverrides]);
  const activeGroupId = useMemo(
    () =>
      catalogGroups.find((group) =>
        group.items.some((item) => isCurrentPath(pathname, item.href)),
      )?.id ?? null,
    [catalogGroups, pathname],
  );

  const searchNeedle = menuQuery.trim().toLocaleLowerCase(isEnglish ? "en" : "ar");
  const filteredGroups = useMemo(
    () =>
      catalogGroups.map((group) => {
        const groupMatches = [
          group.ar,
          group.en,
          group.descriptionAr,
          group.descriptionEn,
        ].some((value) => value.toLocaleLowerCase(isEnglish ? "en" : "ar").includes(searchNeedle));
        const visibleItems = groupMatches
          ? group.items
          : group.items.filter((item) =>
              [item.ar, item.en, item.descriptionAr, item.descriptionEn]
                .some((value) => value.toLocaleLowerCase(isEnglish ? "en" : "ar").includes(searchNeedle)),
            );
        return { ...group, visibleItems };
      }).filter((group) => !searchNeedle || group.visibleItems.length > 0),
    [catalogGroups, isEnglish, searchNeedle],
  );
  const filteredUtilityLinks = useMemo(
    () => utilityLinks.filter((item) => !(inApp && /android/i.test(item.href + item.en))).filter((item) =>
      [item.ar, item.en].some((value) =>
        value.toLocaleLowerCase(isEnglish ? "en" : "ar").includes(searchNeedle),
      ),
    ),
    [isEnglish, searchNeedle],
  );

  // Auto-expand the active group only once the drawer is actually open. Doing
  // it unconditionally changed aria-expanded (and the rendered children)
  // right after the first client paint, which mismatched the server HTML and
  // threw React hydration error #418 on every page whose path sits inside a
  // catalog group (e.g. /dua). The drawer content is not interactive until
  // it is open, so gating on `open` loses nothing for the reader.
  useEffect(() => {
    if (open && activeGroupId) setExpandedGroup(activeGroupId);
  }, [activeGroupId, open]);

  useEffect(() => {
    setOpen(false);
    setMenuQuery("");
  }, [pathname]);
  useEffect(() => {
    const desktopQuery = window.matchMedia("(min-width: 1024px)");
    const closeOnDesktop = (event: MediaQueryListEvent) => {
      if (event.matches) setOpen(false);
    };
    desktopQuery.addEventListener("change", closeOnDesktop);
    return () => desktopQuery.removeEventListener("change", closeOnDesktop);
  }, []);

  // The <details> owns its open attribute so it can open before hydration. React never renders
  // `open` itself; when state changes (Escape, the overlay, a link) the DOM is told directly. Without
  // this a drawer opened with no JavaScript would be closed again by the first render after hydration.
  useEffect(() => {
    const element = detailsRef.current;
    if (element && element.open !== open) element.open = open;
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    const menuButton = menuButtonRef.current;
    document.body.style.overflow = "hidden";
    searchInputRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setOpen(false);
        return;
      }
      if (event.key !== "Tab") return;

      const focusable = drawerRef.current?.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])',
      );
      if (!focusable?.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];

      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
      if (menuButton && menuButton.offsetParent !== null) menuButton.focus();
    };
  }, [open]);

  // Opening the menu must never wait for a Supabase session request. The drawer
  // reads the same AuthStateProvider value as the header, so a signed-in visitor
  // can never see "sign in" here while the header shows the account.
  const { user, resolution, signOut } = useAuthState();
  // The same rule as the header: only a live wait is "unknown", and the bound ends it.
  const view = navAuthView({ user, resolution });
  const showAuthenticated = view === "account";
  const isNavigationExcluded =
    pathname.startsWith("/admin") ||
    pathname.startsWith("/auth") ||
    isKidsPlayRoute(pathname);

  if (isNavigationExcluded) return null;

  return (
    <>
      {/* A <details> element, so the menu opens with no JavaScript at all.
          It used to be a button and a portal: the portal existed because the header's backdrop-filter
          made the header the containing block for fixed children, so the panel pinned to the header
          strip. That filter now lives on an inner layer (see navbar.tsx) precisely so the header is
          not a containing block, which is what lets the panel sit here as a plain fixed element.
          On a cold phone load the button used to be dead until React hydrated; a <details> opens
          immediately, and React takes over the open state on hydration without a visible change.
          The cost is that the drawer's markup is in the HTML of every page. It is the same section
          list the footer already renders, and a menu that works before the app is alive is worth it. */}
      <details
        ref={detailsRef}
        onToggle={(event) => {
          const next = event.currentTarget.open;
          if (next !== open) setOpen(next);
        }}
        className="lg:hidden"
      >
        <summary
          ref={menuButtonRef}
          aria-label={t(isEnglish ? "en" : "ar", ".components.layout.mobile-nav.open-the-menu")}
          aria-haspopup="dialog"
          aria-controls="mobile-navigation-dialog"
          className="cursor-pointer list-none rounded-xl p-2 text-brand-cream/75 transition-colors hover:bg-brand-gold/8 hover:text-brand-gold focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-gold lg:hidden [&::-webkit-details-marker]:hidden"
        >
          <ICON_REGISTRY.Menu className="h-5 w-5" aria-hidden="true" />
        </summary>

        <button
          type="button"
          aria-label={t(isEnglish ? "en" : "ar", ".components.layout.mobile-nav.close-navigation-menu")}
          className="fixed inset-0 z-[55] bg-black/70 backdrop-blur-sm lg:hidden"
          onClick={() => setOpen(false)}
        />
          <nav
            id="mobile-navigation-dialog"
            ref={drawerRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="mobile-navigation-dialog-title"
            dir={dir}
            className="fixed inset-y-0 end-0 z-[60] flex h-[100dvh] max-h-[100dvh] w-[min(23rem,92vw)] flex-col overflow-hidden border-s border-brand-gold/20 bg-brand-emeraldDeep shadow-2xl outline-none lg:hidden"
          >
            <div className="flex shrink-0 items-center justify-between border-b border-brand-gold/15 px-5 py-4">
              <div>
                <p id="mobile-navigation-dialog-title" className="text-xl font-bold text-brand-gold">ذِكرٌ</p>
                <p className="mt-1 text-xs text-brand-cream/60">
                  {t(isEnglish ? "en" : "ar", ".components.layout.mobile-nav.explore-the-platform")}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-brand-gold/15 text-brand-gold hover:bg-brand-gold/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-gold"
                aria-label={t(isEnglish ? "en" : "ar", ".components.layout.mobile-nav.close")}
              >
                <ICON_REGISTRY.X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-4">
              <div className="mb-4 rounded-2xl border border-brand-gold/15 bg-black/20 p-3">
                <label htmlFor="mobile-platform-menu-search" className="mb-2 block text-xs font-semibold text-brand-gold">
                  {t(isEnglish ? "en" : "ar", ".components.layout.mobile-nav.find-a-section-or-tool")}
                </label>
                <div className="flex items-center gap-2">
                  <ICON_REGISTRY.Search className="h-4 w-4 shrink-0 text-brand-cream/45" aria-hidden="true" />
                  <input
                    ref={searchInputRef}
                    id="mobile-platform-menu-search"
                    type="search"
                    value={menuQuery}
                    onChange={(event) => setMenuQuery(event.target.value)}
                    placeholder={t(isEnglish ? "en" : "ar", ".components.layout.mobile-nav.quran-prayer-stories")}
                    autoComplete="off"
                    className="min-w-0 min-h-11 flex-1 bg-transparent text-sm text-brand-cream outline-none placeholder:text-brand-cream/35"
                  />
                  {menuQuery ? (
                    <button
                      type="button"
                      onClick={() => {
                        setMenuQuery("");
                        searchInputRef.current?.focus();
                      }}
                      className="min-h-9 rounded-lg px-2 text-xs text-brand-gold hover:bg-brand-gold/10"
                    >
                      {t(isEnglish ? "en" : "ar", ".components.layout.mobile-nav.clear")}
                    </button>
                  ) : null}
                </div>
              </div>
              <Link
                href="/sections"
                onClick={() => setOpen(false)}
                className="mb-4 flex min-h-12 items-center gap-3 rounded-2xl border border-brand-gold/30 bg-brand-gold/10 px-3 text-sm font-bold text-brand-gold hover:bg-brand-gold/15"
              >
                <ICON_REGISTRY.Grid3X3 className="h-5 w-5 shrink-0" aria-hidden="true" />
                <span className="min-w-0 flex-1">{t(isEnglish ? "en" : "ar", ".components.layout.mobile-nav.all-sections-and-tools")}</span>
                <ICON_REGISTRY.ChevronLeft className={["h-4 w-4 shrink-0", dir === "rtl" ? "rotate-180" : ""].join(" ")} aria-hidden="true" />
              </Link>
              <div className="mb-4 rounded-2xl border border-brand-gold/15 bg-brand-gold/5 p-3">
                {/* No skeleton here either: the drawer's markup is served, and a pulse box is a
                    control that only exists after hydration. An unknown read renders the sign-in
                    row - the right answer for most visitors - and the client upgrades it. */}
                {showAuthenticated ? (
                  <div className="flex items-center gap-2">
                    <ICON_REGISTRY.UserCircle2 className="h-5 w-5 text-brand-gold" aria-hidden="true" />
                    <Link href="/profile" onClick={() => setOpen(false)} className="min-h-10 flex-1 content-center text-sm font-semibold text-brand-gold">
                      {t(isEnglish ? "en" : "ar", ".components.layout.mobile-nav.my-profile")}
                    </Link>
                    <button
                      type="button"
                      onClick={() => {
                        setOpen(false);
                        void signOut().then(() => window.location.assign('/'));
                      }}
                      className="rounded-lg px-3 py-2 text-xs text-brand-cream/70 hover:bg-white/5 hover:text-brand-gold"
                    >
                      {t(isEnglish ? "en" : "ar", ".components.layout.mobile-nav.sign-out")}
                    </button>
                  </div>
                ) : (
                  <Link href={loginHrefFor(pathname, isEnglish ? 'en' : 'ar')} prefetch={false} onClick={() => setOpen(false)} className="flex min-h-10 items-center gap-2 text-sm font-bold text-brand-gold">
                    <ICON_REGISTRY.LogIn className="h-5 w-5" aria-hidden="true" />
                    {t(isEnglish ? "en" : "ar", ".components.layout.mobile-nav.sign-in")}
                  </Link>
                )}
              </div>

              <div className="space-y-2">
                {filteredGroups.map((group) => {
                  const GroupIcon = resolveIcon(group.icon);
                  /*
                   * A group with one visible item has nothing to expand: the panel would hold the
                   * single item and the row would cost a tap to open it. The row becomes the link
                   * instead, the same rule the desktop top bar follows, applied to the surface most
                   * readers actually use. It switches back by itself when the group grows a second
                   * item, because the test is the visible count rather than the group's name.
                   */
                  const onlyItem = group.visibleItems.length === 1 ? group.visibleItems[0] : null;
                  const expanded = !onlyItem && (searchNeedle.length > 0 || expandedGroup === group.id);
                  const active = group.id === activeGroupId;

                  const rowContent = (
                    <>
                      <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-brand-gold/15 bg-brand-gold/5 text-brand-gold">
                        <GroupIcon className="h-5 w-5" aria-hidden="true" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-bold">{isEnglish ? group.en : group.ar}</span>
                        <span className="mt-0.5 block text-[11px] text-brand-cream/50">
                          {isEnglish ? group.descriptionEn : group.descriptionAr}
                        </span>
                      </span>
                      <span className="inline-flex min-w-7 items-center justify-center rounded-full border border-brand-cream/10 px-2 py-1 text-[10px] tabular-nums text-brand-cream/65">
                        {group.visibleItems.length}
                      </span>
                      <ICON_REGISTRY.ChevronDown
                        className={[
                          "h-4 w-4 shrink-0 transition-transform",
                          onlyItem ? "-rotate-90 text-brand-cream/50" : expanded ? "rotate-180 text-brand-gold" : "text-brand-cream/50",
                        ].join(" ")}
                        aria-hidden="true"
                      />
                    </>
                  );

                  const rowClass = [
                    "flex min-h-14 w-full items-center gap-3 px-3 py-3 text-start transition-colors",
                    active ? "bg-brand-gold/10 text-brand-gold" : "text-brand-cream hover:bg-white/[.03]",
                  ].join(" ");

                  return (
                    <section key={group.id} className="overflow-hidden rounded-2xl border border-brand-cream/10 bg-black/15">
                      {onlyItem ? (
                        <Link
                          href={onlyItem.href}
                          prefetch={onlyItem.href.startsWith("/api/") ? false : undefined}
                          onClick={() => setOpen(false)}
                          aria-current={isCurrentPath(pathname, onlyItem.href) ? "page" : undefined}
                          className={rowClass}
                        >
                          {rowContent}
                        </Link>
                      ) : (
                        <button
                          type="button"
                          aria-expanded={expanded}
                          onClick={() => setExpandedGroup(expanded ? null : group.id)}
                          className={rowClass}
                        >
                          {rowContent}
                        </button>
                      )}

                      {expanded ? (
                        <div className="space-y-1 border-t border-brand-cream/10 p-2">
                          {group.visibleItems.map((item) => {
                            const ItemIcon = resolveIcon(item.icon);
                            const current = isCurrentPath(pathname, item.href);
                            return (
                              <Link
                                key={item.href}
                                href={item.href}
                                prefetch={item.href.startsWith("/api/") ? false : undefined}
                                onClick={() => setOpen(false)}
                                aria-current={current ? "page" : undefined}
                                className={[
                                  "flex min-h-11 items-center gap-3 rounded-xl px-3 py-2 text-sm transition-colors",
                                  current ? "bg-brand-gold/12 font-bold text-brand-gold" : "text-brand-cream/75 hover:bg-white/[.04] hover:text-brand-gold",
                                ].join(" ")}
                              >
                                <ItemIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
                                <span className="min-w-0 flex-1">{isEnglish ? item.en : item.ar}</span>
                                <span className="text-[10px] text-brand-cream/40">{t(isEnglish ? "en" : "ar", ".components.layout.mobile-nav.open")}</span>
                              </Link>
                            );
                          })}
                        </div>
                      ) : null}
                    </section>
                  );
                })}
              </div>

              <section className="mt-5 rounded-2xl border border-brand-gold/15 bg-brand-gold/[.04] p-3">
                <h2 className="mb-2 px-2 text-xs font-bold tracking-wide text-brand-gold">
                  {t(isEnglish ? "en" : "ar", ".components.layout.mobile-nav.platform-information")}
                </h2>
                <div className="grid grid-cols-1 gap-1">
                  {filteredUtilityLinks.map((item) => {
                    const Icon = resolveIcon(item.icon);
                    const current = isCurrentPath(pathname, item.href);
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        prefetch={item.href.startsWith("/api/") ? false : undefined}
                        onClick={() => setOpen(false)}
                        aria-current={current ? "page" : undefined}
                        className="flex min-h-10 items-center gap-3 rounded-lg px-2 text-sm text-brand-cream/75 hover:bg-white/[.04] hover:text-brand-gold"
                      >
                        <Icon className="h-4 w-4 text-brand-gold/80" aria-hidden="true" />
                        {isEnglish ? item.en : item.ar}
                      </Link>
                    );
                  })}
                </div>
              </section>
              {filteredGroups.length === 0 && filteredUtilityLinks.length === 0 ? (
                <p role="status" className="mt-5 rounded-xl border border-brand-cream/10 p-4 text-center text-sm text-brand-cream/55">
                  {t(isEnglish ? "en" : "ar", ".components.layout.mobile-nav.no-matching-sections-were-found")}
                </p>
              ) : null}
            </div>
          </nav>
      </details>

      <nav
        ref={navRef}
        data-mobile-nav
        aria-label={t(isEnglish ? "en" : "ar", ".components.layout.mobile-nav.primary-mobile-navigation")}
        dir={dir}
        className="fixed inset-x-0 bottom-0 z-40 border-t border-brand-gold/20 bg-brand-emeraldDeep/95 shadow-[0_-8px_30px_rgba(0,0,0,0.25)] backdrop-blur-xl lg:hidden"
      >
        <div className="mx-auto grid max-w-xl grid-cols-5 gap-1 px-2 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
          {visibleBottomLinks.map((item) => {
            const Icon = resolveIcon(item.icon);
            const bottomGroup = SITE_CATALOG.find((group) => group.id === item.group);
            const current =
              isCurrentPath(pathname, item.href) ||
              Boolean(bottomGroup?.items.some((entry) => isCurrentPath(pathname, entry.href)));
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={current ? "page" : undefined}
                className={[
                  "flex min-h-12 flex-col items-center justify-center gap-1 rounded-xl px-1 py-1 text-[10px] font-semibold transition-colors",
                  current ? "bg-brand-gold/10 text-brand-gold" : "text-brand-cream/65 hover:text-brand-gold",
                ].join(" ")}
              >
                <Icon className="h-5 w-5" aria-hidden="true" />
                <span>{isEnglish ? item.en : item.ar}</span>
              </Link>
            );
          })}
          <button
            type="button"
            onClick={() => setOpen(true)}
            aria-haspopup="dialog"
            aria-controls="mobile-navigation-dialog"
            className="flex min-h-12 flex-col items-center justify-center gap-1 rounded-xl px-1 py-1 text-[10px] font-semibold text-brand-cream/65 transition-colors hover:text-brand-gold"
          >
            <ICON_REGISTRY.Menu className="h-5 w-5" aria-hidden="true" />
            <span>{t(isEnglish ? "en" : "ar", ".components.layout.mobile-nav.more")}</span>
          </button>
        </div>
      </nav>
    </>
  );
}
