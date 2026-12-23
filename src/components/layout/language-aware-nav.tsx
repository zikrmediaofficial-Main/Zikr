'use client';

import { LocaleLink as Link } from "@/components/layout/locale-link";
import { usePathname } from 'next/navigation';
import { useLanguage } from './language-provider';

export type NavLink = { href: string; label: string; labelEn: string; icon?: string };

export function LanguageAwareNav({ links }: { links: NavLink[] }) {
  const { isEnglish } = useLanguage();
  const pathname = usePathname() ?? '/';
  const ariaLabel = isEnglish ? 'Primary navigation' : 'القائمة الرئيسية';

  return (
    <nav
      className="hidden min-w-0 flex-1 items-center overflow-x-auto whitespace-nowrap py-1 [scrollbar-width:none] lg:flex"
      aria-label={ariaLabel}
    >
      {/* The row is aligned by ms-auto on this inner container, not by justify-end on the nav.
          With flex-end a row wider than the box overflows towards the start side, where
          overflow-x-auto cannot reach it: scrollWidth == clientWidth and scrollLeft stays 0.
          Measured on 5b890abe at 1600px, the English row needed 904px inside a 659px box, so
          "The Stream" and "Read" were unreachable and "Remember" rendered as "emember"; the
          Arabic row lost the first two letters of «التيار». */}
      <div className="flex items-center gap-0.5 ms-auto">
        {links.map((link) => {
          const current =
            pathname === link.href ||
            (link.href !== '/' && pathname.startsWith(link.href + '/'));

          return (
            <Link
              key={link.href}
              href={link.href}
              aria-current={current ? 'page' : undefined}
              className={[
                'inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-xl px-1.5 py-2 text-xs font-medium transition-colors xl:gap-2 xl:px-2 xl:text-[13px]',
                'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-gold',
                current
                  ? 'bg-brand-gold/12 text-brand-gold'
                  : 'text-brand-cream/75 hover:bg-brand-gold/8 hover:text-brand-gold',
              ].join(' ')}
            >
              <span>{isEnglish ? link.labelEn : link.label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
