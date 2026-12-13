"use client";

import { LocaleLink as Link } from "@/components/layout/locale-link";
import { useLanguage } from "@/components/layout/language-provider";

const destinations = [
  { href: "/audio", ar: "الصوتيات", en: "Audio library" },
  { href: "/radio", ar: "البث المباشر", en: "Live radio" },
  { href: "/reciters", ar: "القراء والتلاوات", en: "Reciters and recitations" },
] as const;

export function ListeningLinks({ current }: { current: (typeof destinations)[number]["href"] }) {
  const { isEnglish } = useLanguage();
  return (
    <nav aria-label={isEnglish ? "More ways to listen" : "طرق أخرى للاستماع"} dir={isEnglish ? "ltr" : "rtl"} className="flex flex-wrap justify-center gap-2 py-2">
      {destinations.filter(({ href }) => href !== current).map(({ href, ar, en }) => (
        <Link key={href} href={href} prefetch={false} className="inline-flex min-h-11 items-center rounded-xl border border-[#a2b5ad] bg-[#fffdf8] px-4 text-sm font-semibold text-[#183e34] underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#183e34]">
          {isEnglish ? en : ar}
        </Link>
      ))}
    </nav>
  );
}
