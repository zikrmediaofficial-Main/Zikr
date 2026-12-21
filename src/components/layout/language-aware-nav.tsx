'use client';

import { LocaleLink as Link } from "@/components/layout/locale-link";
import { usePathname } from 'next/navigation';
import type { LucideIcon } from 'lucide-react';
import { Circle, ICON_REGISTRY } from '@/components/ui/icon-registry';
import { useLanguage } from './language-provider';

export type NavLink = { href: string; label: string; labelEn: string; icon?: string };

function resolveIcon(name?: string): LucideIcon | null {
  if (!name) return null;
  return ICON_REGISTRY[name] ?? Circle;
}

export function LanguageAwareNav({ links }: { links: NavLink[] }) {
  const { isEnglish } = useLanguage();
  const pathname = usePathname() ?? '/';
  const ariaLabel = isEnglish ? 'Primary navigation' : 'القائمة الرئيسية';

  return (
    <nav
      // justify-start, not justify-end: this is an RTL page, so the flex end is the LEFT edge and
      // overflow there is the scrollable side. With justify-end the content is laid out from the
      // left edge backwards and spills out of the nav's right edge - which in RTL is the start
      // side, the one a scroll container cannot reach - so the links painted outside their own box,
      // on top of the logo. Measured on production at 1590: the nav box ended at x=1243 and its
      // links ran to x=1464, with the logo at 1255-1406; the three rightmost links (التيار, اقرأ,
      // اذكر) were drawn under the logo and elementFromPoint returned the logo for them.
      className="hidden min-w-0 flex-1 items-center justify-start gap-0.5 overflow-x-auto whitespace-nowrap py-1 [scrollbar-width:none] lg:flex"
      aria-label={ariaLabel}
    >
      {links.map((link) => {
        const Icon = resolveIcon(link.icon);
        const current =
          pathname === link.href ||
          (link.href !== '/' && pathname.startsWith(link.href + '/'));

        return (
          <Link
            key={link.href}
            href={link.href}
            aria-current={current ? 'page' : undefined}
            className={[
              // No 2xl step. The header sits in a max-w-7xl container, so above 1280 the row
              // stops growing while these items kept growing: at 1536+ the nine links needed 679px
              // inside a 458px nav and the row overflowed under the logo. The sizes now stop where
              // the container does, which is what keeps nine links inside the row at 1590 as well
              // as at 1280. Measured: nine self-hits at both widths, no overflow.
              'inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-xl px-1.5 py-2 text-xs font-medium transition-colors xl:gap-2 xl:px-2 xl:text-[13px]',
              'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-gold',
              current
                ? 'bg-brand-gold/12 text-brand-gold'
                : 'text-brand-cream/75 hover:bg-brand-gold/8 hover:text-brand-gold',
            ].join(' ')}
          >
            {Icon ? <Icon className="hidden h-4 w-4 shrink-0 xl:block" aria-hidden="true" /> : null}
            <span>{isEnglish ? link.labelEn : link.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
