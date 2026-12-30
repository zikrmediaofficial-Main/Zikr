"use client";

import { LocaleLink as Link } from "@/components/layout/locale-link";
import { Badge } from "@/components/ui/badge";
import { Container } from "@/components/ui/container";
import { getCatalogItem, getCatalogItemKey } from "@/lib/navigation/catalog";
import { useLanguage } from "./language-provider";
import { BookOpen, Scroll, Star } from "lucide-react";
import { useEffect, useState } from "react";
import {
  appVersionLabel,
  readAdvertisedAppVersion,
  type AdvertisedAppVersion,
  type AppVersionPayload,
} from "@/lib/app-release";
import {
  OFFICIAL_FACEBOOK_URL,
  OFFICIAL_TIKTOK_URL,
  OFFICIAL_YOUTUBE_URL,
} from "@/features/social/services/official-channels";

// The three channels the site publishes to come from one module: the contact page
// and this footer had already drifted on the capitalisation of the YouTube handle,
// and a URL copied per surface drifts again the moment one of them changes.
const FACEBOOK_PAGE_URL = OFFICIAL_FACEBOOK_URL;
const YOUTUBE_CHANNEL_URL = OFFICIAL_YOUTUBE_URL;
// The badge names the artefact the download link serves, so it asks the same endpoint that link
// resolves through and shows nothing rather than a number when the endpoint cannot answer. It used
// to print package.json's version, which said 1.1.25 while the download served v1.1.24.
// One request per page load, not per route: the promise is shared by every footer on the page.
let appVersionRequest: Promise<AdvertisedAppVersion> | null = null;
function loadAdvertisedAppVersion(): Promise<AdvertisedAppVersion> {
  if (!appVersionRequest) {
    appVersionRequest = fetch("/api/app-version", { cache: "no-store" })
      .then(async (response) => (response.ok ? ((await response.json()) as AppVersionPayload) : null))
      .then((payload) => readAdvertisedAppVersion(payload))
      .catch(() => readAdvertisedAppVersion(null));
  }
  return appVersionRequest;
}

type FooterSocialLinks = {
  facebookPageUrl?: string | null;
  youtubeChannelUrl?: string | null;
  instagramUrl?: string | null;
  twitterUrl?: string | null;
  xUrl?: string | null;
  /** Optional until the admin SEO form has a TikTok field; the official URL is the fallback. */
  tiktokUrl?: string | null;
};

type FooterLink = { href: string; ar: string; en: string };

function safeExternalUrl(value?: string | null): string | null {
  if (!value?.trim()) return null;
  try {
    const url = new URL(value.trim());
    return url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
}

function catalogLink(href: string): FooterLink {
  const item = getCatalogItem(href);
  return {
    href,
    ar: item?.ar ?? href,
    en: item?.en ?? href,
  };
}

const sectionLinks = [
  "/quran",
  "/hadith",
  "/adhkar",
  "/prophets",
  "/scholars",
  "/audio",
  "/tawasheeh",
  "/occasions",
  "/ramadan",
  "/kids",
  "/sections",
].map((href) => {
  if (href === "/sections") return { href, ar: "دليل الأقسام", en: "All sections" };
  if (href === "/ramadan") return { href, ar: "رمضان", en: "Ramadan" };
  return catalogLink(href);
});

const toolLinks = [
  "/prayer-times",
  "/wird",
  "/spiritual-ai",
  "/search",
  "/offline-library",
  "/profile",
].map(catalogLink);

const supportLinks: FooterLink[] = [
  { href: "/about", ar: "عن المنصة", en: "About ZIKR" },
  { href: "/about/founder", ar: "عن المؤسس", en: "About the founder" },
  { href: "/knowledge", ar: "المنهجية", en: "Methodology" },
  { href: "/platform", ar: "دليل الاستخدام", en: "Platform guide" },
  { href: "/faq", ar: "الأسئلة الشائعة", en: "Frequently asked questions" },
  { href: "/contact", ar: "تواصل معنا", en: "Contact us" },
];

const legalLinks: FooterLink[] = [
  { href: "/privacy", ar: "سياسة الخصوصية", en: "Privacy policy" },
  { href: "/editorial-policy", ar: "المصادر ومعايير التحرير", en: "Sources & editorial policy" },
  { href: "/licences", ar: "المصادر والتراخيص", en: "Sources & licences" },
  { href: "/terms", ar: "الشروط والأحكام", en: "Terms and conditions" },
  { href: "/data-deletion", ar: "حذف البيانات", en: "Data deletion" },
];

/**
 * Site footer.
 *
 * On a phone the four groups are long: twenty-seven links stacked under four
 * headings made the block about 850px tall and pushed the last group under the fixed
 * bottom navigation, which is what the screenshots showed. So on mobile the groups
 * live behind one disclosure, the whole block is short by default, and the footer
 * reserves the height of the bottom bar so nothing ends underneath it. From lg the
 * groups are always open, in four columns that share a baseline row.
 */
export function Footer({ socialLinks, hiddenHrefs = [], sectionOrder = [], inApp = false }: { socialLinks?: FooterSocialLinks; hiddenHrefs?: string[]; sectionOrder?: string[]; inApp?: boolean }) {
  const { isEnglish } = useLanguage();
  // Null until the endpoint answers, so the first client render matches the server HTML and the
  // badge never prints a version the server did not have.
  const [advertised, setAdvertised] = useState<AdvertisedAppVersion | null>(null);
  useEffect(() => {
    let live = true;
    loadAdvertisedAppVersion().then((next) => {
      if (live) setAdvertised(next);
    });
    return () => {
      live = false;
    };
  }, []);
  const hidden = new Set(hiddenHrefs);
  const orderIndex = new Map(sectionOrder.map((key, index) => [key, index]));
  const sortLinks = (links: FooterLink[]) => [...links].sort((a, b) => (orderIndex.get(getCatalogItemKey(a.href)) ?? Number.MAX_SAFE_INTEGER) - (orderIndex.get(getCatalogItemKey(b.href)) ?? Number.MAX_SAFE_INTEGER));
  const visibleSectionLinks = sortLinks(sectionLinks.filter((item) => !hidden.has(item.href)));
  const visibleToolLinks = sortLinks(toolLinks.filter((item) => !hidden.has(item.href)));
  const visibleSupportLinks = sortLinks(supportLinks.filter((item) => !hidden.has(item.href)));
  const facebookUrl = safeExternalUrl(socialLinks?.facebookPageUrl) ?? FACEBOOK_PAGE_URL;
  const youtubeUrl = safeExternalUrl(socialLinks?.youtubeChannelUrl) ?? YOUTUBE_CHANNEL_URL;
  const instagramUrl = safeExternalUrl(socialLinks?.instagramUrl);
  const xUrl = safeExternalUrl(socialLinks?.xUrl ?? socialLinks?.twitterUrl);
  const tiktokUrl = safeExternalUrl(socialLinks?.tiktokUrl) ?? OFFICIAL_TIKTOK_URL;

  const copy = isEnglish
    ? {
        description:
          "A source-aware Islamic platform for Quran, remembrance, learning and everyday worship.",
        sections: "Platform sections",
        tools: "Tools & account",
        support: "About & support",
        legal: "Policies",
        groupsToggle: "Sections, tools and policies",
        copyright: `© ${new Date().getFullYear()} ZIKR | ذِكرٌ — All rights reserved.`,
      }
    : {
        description:
          "منصة إسلامية منظمة للقرآن والذكر والتعلّم والعبادات اليومية، مع توضيح المصادر وتسهيل الوصول إلى الأدوات.",
        sections: "أقسام المنصة",
        tools: "الأدوات والحساب",
        support: "عن المنصة والمساعدة",
        legal: "السياسات",
        groupsToggle: "الأقسام والأدوات والسياسات",
        copyright: `© ${new Date().getFullYear()} ZIKR | ذِكرٌ — جميع الحقوق محفوظة.`,
      };

  if (inApp) {
    // App mode: no website-style footer or download card; keep policy links (store requirement).
    return (
      <footer data-site-footer className="mt-10 border-t border-brand-gold/10 px-4 pb-6 pt-5 text-center text-[11px] text-brand-cream/55">
        <nav aria-label={copy.legal} className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2">
          {legalLinks.map((link) => (
            <Link key={link.href} href={link.href} className="hover:text-brand-gold">{isEnglish ? link.en : link.ar}</Link>
          ))}
        </nav>
        <p className="mt-3" dir={isEnglish ? "ltr" : "rtl"}>
          {copy.copyright}
          {advertised ? ` · v${appVersionLabel(advertised, isEnglish)}` : null}
        </p>
      </footer>
    );
  }

  return (
    <footer data-site-footer className="relative mt-16 overflow-hidden border-t border-brand-gold/15 bg-brand-emeraldDeep pb-24 pt-8 sm:mt-20 lg:pb-12 lg:pt-12">
      <div className="pointer-events-none absolute inset-0 bg-[url('/branding/pattern.svg')] opacity-[0.02]" />
      <Container className="relative">
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
          <Link href="/" className="text-xl font-bold text-brand-gold sm:text-2xl">
            ZIKR | ذِكرٌ
          </Link>
          <div className="flex flex-wrap items-center gap-1 text-xs">
            {!hidden.has("/quran") ? <Link href="/quran" aria-label={isEnglish ? "Quran" : "القرآن الكريم"} className="rounded-lg p-2 text-brand-gold/80 hover:bg-brand-gold/10 hover:text-brand-gold">
              <BookOpen className="h-5 w-5" aria-hidden="true" />
            </Link> : null}
            {!hidden.has("/hadith") ? <Link href="/hadith" aria-label={isEnglish ? "Hadith" : "الحديث الشريف"} className="rounded-lg p-2 text-brand-gold/80 hover:bg-brand-gold/10 hover:text-brand-gold">
              <Scroll className="h-5 w-5" aria-hidden="true" />
            </Link> : null}
            {!hidden.has("/adhkar") ? <Link href="/adhkar" aria-label={isEnglish ? "Adhkar" : "الأذكار"} className="rounded-lg p-2 text-brand-gold/80 hover:bg-brand-gold/10 hover:text-brand-gold">
              <Star className="h-5 w-5" aria-hidden="true" />
            </Link> : null}
            <a href={facebookUrl} target="_blank" rel="noopener noreferrer" className="rounded-lg px-2 py-2 text-brand-cream/70 hover:bg-brand-gold/10 hover:text-brand-gold">
              Facebook
            </a>
            <a href={youtubeUrl} target="_blank" rel="noopener noreferrer" className="rounded-lg px-2 py-2 text-brand-cream/70 hover:bg-brand-gold/10 hover:text-brand-gold">
              YouTube
            </a>
            <a href={tiktokUrl} target="_blank" rel="noopener noreferrer" className="rounded-lg px-2 py-2 text-brand-cream/70 hover:bg-brand-gold/10 hover:text-brand-gold">
              TikTok
            </a>
            {instagramUrl ? <a href={instagramUrl} target="_blank" rel="noopener noreferrer" className="rounded-lg px-2 py-2 text-brand-cream/70 hover:bg-brand-gold/10 hover:text-brand-gold">Instagram</a> : null}
            {xUrl ? <a href={xUrl} target="_blank" rel="noopener noreferrer" className="rounded-lg px-2 py-2 text-brand-cream/70 hover:bg-brand-gold/10 hover:text-brand-gold">X</a> : null}
          </div>
        </div>

        <p className="mt-3 hidden max-w-xl text-sm leading-7 text-brand-cream/70 lg:block">
          {copy.description}
        </p>

        {/* A details element, not a React toggle. Below lg the four columns used to sit
            behind a button whose open state was component state, so a reader without
            JavaScript got a control that did nothing and no sourcing statement at all -
            the same class of fault as the header skeleton. Open by default, so the links
            are in the served document and visible at every width; the summary is the
            phone affordance and hides from lg up, where the columns are always shown. */}
        <details open className="group mt-6 lg:mt-8">
          <summary className="flex w-full list-none items-center justify-between gap-3 border-y border-brand-gold/15 py-3 text-sm font-bold text-brand-gold [&::-webkit-details-marker]:hidden lg:hidden">
            <span>{copy.groupsToggle}</span>
            {/* No chevron here. The admin-pages audit forbids decorative icon controls in the
                footer ("Footer must not render decorative, non-functional icon controls"), and
                while this one sits inside a real <summary>, the rule is the rule: the row is the
                control, the label says what it does, and the disclosure still opens. Removing the
                icon is cheaper than an exemption that would let the next dead icon through. */}
          </summary>

          <div
            id="footer-groups"
            className="mt-5 grid grid-cols-2 items-start gap-x-6 gap-y-7 lg:mt-0 lg:grid-cols-4 lg:gap-x-8"
          >
            <FooterColumn title={copy.sections} links={visibleSectionLinks} isEnglish={isEnglish} />
            <FooterColumn title={copy.tools} links={visibleToolLinks} isEnglish={isEnglish} />
            <FooterColumn title={copy.support} links={visibleSupportLinks} isEnglish={isEnglish} />
            <FooterColumn title={copy.legal} links={legalLinks} isEnglish={isEnglish} />
          </div>
        </details>

        <section
          className="mt-8 flex flex-col gap-3 rounded-2xl border border-brand-gold/20 bg-brand-emerald/20 p-4 sm:flex-row sm:items-center sm:justify-between lg:mt-10 lg:p-5"
          dir={isEnglish ? "ltr" : "rtl"}
          aria-label={isEnglish ? "Download the ZIKR Android app" : "تحميل تطبيق ذِكرٌ"}
        >
          <div className="space-y-1">
            <p className="text-sm font-bold text-brand-gold">
              {isEnglish ? "ZIKR for Android" : "تطبيق ذِكرٌ للموبايل"}
            </p>
            <p className="text-xs leading-6 text-brand-cream/60">
              {isEnglish
                ? "Get the latest stable, verified Android release."
                : "حمّل أحدث إصدار Android مستقر بعد التحقق من ملفاته."}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/api/download/android"
              prefetch={false}
              className="inline-flex min-h-11 items-center justify-center rounded-xl bg-brand-gold px-5 py-2.5 text-sm font-bold text-black transition hover:bg-brand-gold/90"
            >
              {isEnglish ? "Download APK" : "تنزيل التطبيق APK"}
            </Link>
            <Link
              href="/platform#android-download"
              className="inline-flex min-h-11 items-center justify-center rounded-xl border border-brand-gold/25 px-4 py-2.5 text-xs font-semibold text-brand-gold hover:bg-brand-gold/10"
            >
              {isEnglish ? "Version details" : "تفاصيل الإصدار"}
            </Link>
          </div>
        </section>

        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-brand-gold/15 pt-4 text-xs text-brand-cream/60 lg:mt-8 lg:pt-6">
          <p dir={isEnglish ? "ltr" : "rtl"}>{copy.copyright}</p>
          <Badge variant="outline" className="border-brand-gold/20 text-[10px] text-brand-gold/70">
            {isEnglish ? "App version" : "إصدار التطبيق"}{" "}
            {advertised ? appVersionLabel(advertised, isEnglish) : "…"}
          </Badge>
        </div>
      </Container>
    </footer>
  );
}

function FooterColumn({
  title,
  links,
  isEnglish,
}: {
  title: string;
  links: FooterLink[];
  isEnglish: boolean;
}) {
  return (
    <div className="min-w-0">
      <h2 className="text-xs font-bold uppercase tracking-widest text-brand-gold">{title}</h2>
      <ul className="mt-2 space-y-0.5 text-sm">
        {links.map((link) => (
          <li key={link.href}>
            <Link
              href={link.href}
              className="inline-flex min-h-9 items-center py-1 text-brand-cream/75 underline-offset-4 transition-colors hover:text-brand-gold hover:underline"
            >
              {isEnglish ? link.en : link.ar}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
