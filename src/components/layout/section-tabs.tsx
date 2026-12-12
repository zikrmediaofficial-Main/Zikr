"use client";

import { usePathname } from "next/navigation";
import { LocaleLink as Link } from "@/components/layout/locale-link";
import { Container } from "@/components/ui/container";

export type SectionTab = { href: string; ar: string; en: string };

/**
 * The shelf strip for a section that holds more than one shelf.
 *
 * Sections used to be single pages, so a merged section needs a way to show
 * which shelf the reader is on. The strip lives in each section's layout, so a
 * new shelf only has to add its route and its label here.
 */
export function SectionTabs({ tabs, label }: { tabs: SectionTab[]; label: string }) {
  const pathname = usePathname() ?? "";
  return (
    <div className="border-b border-brand-gold/15 bg-brand-emeraldDeep/60">
      <Container>
        <nav aria-label={label} className="flex flex-wrap gap-2 py-4" dir="rtl">
          {tabs.map((tab) => {
            const current = pathname === tab.href || (tab.href !== "/" && pathname.startsWith(tab.href + "/"));
            return (
              <Link
                key={tab.href}
                href={tab.href}
                aria-current={current ? "page" : undefined}
                className={[
                  "rounded-full border px-5 py-2 text-sm font-semibold transition-colors",
                  current
                    ? "border-[var(--gold)] bg-paper-sunk text-[var(--gold-strong)]"
                    : "border-[#a2b5ad] bg-[#fffdf8] text-[#183e34] hover:border-[#98763a] hover:bg-[#f7f0e2]",
                ].join(" ")}
              >
                {tab.ar}
              </Link>
            );
          })}
        </nav>
      </Container>
    </div>
  );
}
