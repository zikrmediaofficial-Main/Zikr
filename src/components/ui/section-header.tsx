import type { ReactNode } from 'react';

/**
 * The one section header on the site.
 *
 * Every section used to describe its own: an eyebrow with its own letter-spacing,
 * an h2 at its own size, sometimes no eyebrow at all. The copies drifted because
 * nothing tied them together, so the drift was the evidence that this component
 * was never imported. Sections import it now and pass words, not classes.
 *
 * The eyebrow classes are exported too, because the homepage's h1 is not a
 * section header but its eyebrow has to match theirs, and one constant is the
 * only way that stays true.
 */
export const SECTION_EYEBROW =
  'text-[11px] font-semibold uppercase tracking-[0.24em] text-[#74551a]';

export const SECTION_EYEBROW_DARK =
  'text-[11px] font-semibold uppercase tracking-[0.24em] text-[#cbb98a]';

type Tone = 'light' | 'dark';

export function SectionHeader({
  eyebrow,
  title,
  subtitle,
  id,
  tone = 'light',
  action,
  spacing = 'normal',
  dir,
  className = '',
}: {
  eyebrow?: string;
  title: string;
  subtitle?: string;
  /** Set when the section uses aria-labelledby. */
  id?: string;
  /** 'dark' for the sections on a deep ground. */
  tone?: Tone;
  /** A link or control that sits at the end of the header row. */
  action?: ReactNode;
  /** 'tight' where the content below carries its own top margin. */
  spacing?: 'tight' | 'normal';
  dir?: 'rtl' | 'ltr';
  className?: string;
}) {
  const dark = tone === 'dark';
  return (
    <div
      dir={dir}
      className={`flex flex-wrap items-end justify-between gap-4 border-s-4 border-brand-gold ps-5 sm:ps-6 ${
        spacing === 'tight' ? 'mb-4' : 'mb-8'
      } ${className}`}
    >
      <div className="min-w-0">
        {eyebrow ? (
          <p className={dark ? SECTION_EYEBROW_DARK : SECTION_EYEBROW}>{eyebrow}</p>
        ) : null}
        <h2
          id={id}
          className={`mt-2 text-2xl font-bold tracking-tight sm:text-3xl ${
            dark ? 'text-[#e6d7b3]' : 'text-brand-gold'
          }`}
        >
          {title}
        </h2>
        {subtitle ? (
          <p className={`mt-2 max-w-2xl text-sm leading-7 ${dark ? 'text-[#c8c0af]' : 'text-[#3d4a45]'}`}>
            {subtitle}
          </p>
        ) : null}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}
