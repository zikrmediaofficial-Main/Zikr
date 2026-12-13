import { LocaleLink as Link } from "@/components/layout/locale-link";
import Image from "next/image";
import { Download, Settings } from "lucide-react";
import { Container } from "@/components/ui/container";
import { MobileNav } from "./mobile-nav";
import { AuthNavActions } from "./auth-nav-actions";
import { AuthStateProvider } from "./auth-state-provider";
import { LanguageToggle } from "./language-toggle";
import { LanguageAwareNav, type NavLink } from "./language-aware-nav";
import { SITE_CATALOG, getCatalogItemKey } from "@/lib/navigation/catalog";

// The top bar shows the seven sections, in catalogue order, plus the directory.
// It used to show five items taken from inside five different sections plus one
// section, which read as a category row but was a sample of it.
const links: (NavLink & { groupId?: string })[] = [
  ...SITE_CATALOG.map((group) => ({
    href: `/sections/${group.id}`,
    label: group.ar,
    labelEn: group.en,
    icon: group.icon as string,
    groupId: group.id,
  })),
  { href: "/sections", label: "كل الأقسام", labelEn: "All sections", icon: "Grid3X3" },
];

export function Navbar({ hiddenHrefs = [], sectionOrder = [], labelOverrides = {}, inApp = false, locale = "ar", authUser }: { inApp?: boolean; hiddenHrefs?: string[]; sectionOrder?: string[]; labelOverrides?: Record<string, { ar?: string; en?: string }>; locale?: "ar" | "en"; authUser?: { id: string; email: string | null } | null }) {
  const isEnglish = locale === "en";
  const hidden = new Set(hiddenHrefs);
  const orderIndex = new Map(sectionOrder.map((key, index) => [key, index]));
  const visibleLinks = links.filter((link) => link.groupId ? SITE_CATALOG.find((group) => group.id === link.groupId)?.items.some((item) => !hidden.has(item.href)) : !hidden.has(link.href)).map((link) => ({ ...link, label: labelOverrides[link.href]?.ar ?? link.label, labelEn: labelOverrides[link.href]?.en ?? link.labelEn })).sort((a, b) => (orderIndex.get(getCatalogItemKey(a.href)) ?? Number.MAX_SAFE_INTEGER) - (orderIndex.get(getCatalogItemKey(b.href)) ?? Number.MAX_SAFE_INTEGER));
  // The shell is static (no cookie read), so the account state is not known at
  // render time: undefined means "still unknown" and the auth controls show a
  // skeleton until AuthNavActions resolves the session in the browser. Showing
  // "sign in" for an unknown state would flash the wrong label at signed-in users.
  const user = authUser;

  return (
    <AuthStateProvider initialUser={user}>
    <header className="sticky top-0 z-40 border-b border-brand-gold/15">
      {/* The blur lives on an inner layer: a backdrop-filter on the header itself would make it the
          containing block for the fixed mobile drawer and bottom bar, pinning them to the header
          instead of the viewport (the menu then opened behind the header strip). */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 bg-brand-emeraldDeep/95 backdrop-blur-md" />
      {/* The English labels in the action cluster are wider than the Arabic ones, and at 390px
          the row used to push the Sign in button 18px past the right edge, where it was cut off
          rather than scrollable: the page has no horizontal scroll, so the button simply was not
          there. The brand now yields width first (min-w-0 + max-w-full on the lockup) and the
          action cluster keeps its own, because a sliced primary action is worse than a slightly
          smaller wordmark. */}
      <Container className="flex min-h-16 items-center justify-between gap-2 py-2 sm:gap-3">
        {/* The header mark is the Shamsa lockup itself, not a word set in the site font: the
            star and the Kufi wordmark are the brand, and setting the name as text left the mark
            out of the one place it is seen most. Sized by width inside the same min-h-16 row, so
            the header keeps its height and nothing below it moves. */}
        <Link
          href="/"
          className="group flex min-w-0 shrink items-center gap-2"
          aria-label={isEnglish ? "ZIKR - Home" : "ذِكرٌ - الرئيسية"}
        >
          <Image
            src="/branding/zikr-logo-lockup-reversed.png"
            unoptimized
            alt={isEnglish ? "ZIKR" : "ذِكرٌ"}
            width={150}
            height={40}
            priority
            className="h-9 w-auto max-w-full object-contain transition-opacity group-hover:opacity-80 sm:h-10"
          />
        </Link>

        <LanguageAwareNav links={visibleLinks} />

        {inApp ? null : (
        <Link
          href="/api/download/android"
          prefetch={false}
          className="hidden shrink-0 items-center gap-2 rounded-xl bg-brand-gold px-3 py-2 text-xs font-bold text-black transition hover:bg-brand-gold/90 lg:inline-flex"
        >
          <Download className="h-4 w-4" aria-hidden="true" />
          {isEnglish ? "Download app" : "تحميل التطبيق"}
        </Link>
        )}

        <div className="flex shrink-0 items-center gap-1 sm:gap-2">
          <LanguageToggle />
          <Link
            href="/settings"
            aria-label={isEnglish ? "Settings" : "الإعدادات"}
            className="hidden rounded-xl p-2 text-brand-cream/75 transition-colors hover:bg-brand-gold/8 hover:text-brand-gold focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-gold lg:block"
          >
            <Settings className="h-5 w-5" aria-hidden="true" />
          </Link>
          <MobileNav hiddenHrefs={hiddenHrefs} sectionOrder={sectionOrder} labelOverrides={labelOverrides} inApp={inApp} />
          <AuthNavActions />
        </div>
      </Container>
    </header>
    </AuthStateProvider>
  );
}
