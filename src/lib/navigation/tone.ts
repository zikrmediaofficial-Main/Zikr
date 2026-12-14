/**
 * Section tone palette.
 *
 * Every catalogue item carries a tone. It is the only place the platform decides
 * which colour family a section belongs to, so the home page, the section
 * directory and the drawer never drift into three different palettes.
 */

export type SectionTone =
  | 'quran'
  | 'sunnah'
  | 'worship'
  | 'history'
  | 'media'
  | 'kids'
  | 'tools'
  | 'learning';

/** Card shell: border and background that deepen on hover. */
export const CARD_TONE_CLASSES: Record<SectionTone, string> = {
  quran: 'border-emerald-400/20 bg-emerald-950/30 hover:border-emerald-300/45',
  sunnah: 'border-violet-300/20 bg-violet-950/20 hover:border-violet-200/45',
  worship: 'border-sky-300/20 bg-sky-950/20 hover:border-sky-200/45',
  history: 'border-amber-300/20 bg-amber-950/20 hover:border-amber-200/45',
  media: 'border-rose-300/20 bg-rose-950/20 hover:border-rose-200/45',
  kids: 'border-cyan-300/20 bg-cyan-950/20 hover:border-cyan-200/45',
  tools: 'border-slate-300/20 bg-slate-900/30 hover:border-slate-200/45',
  learning: 'border-teal-300/20 bg-teal-950/20 hover:border-teal-200/45',
};

/** Icon tile inside a card: tinted square that reads as part of the same family. */
export const ICON_TONE_CLASSES: Record<SectionTone, string> = {
  quran: 'border-emerald-300/25 bg-emerald-400/10 text-emerald-200',
  sunnah: 'border-violet-300/25 bg-violet-400/10 text-violet-200',
  worship: 'border-sky-300/25 bg-sky-400/10 text-sky-200',
  history: 'border-amber-300/25 bg-amber-400/10 text-amber-200',
  media: 'border-rose-300/25 bg-rose-400/10 text-rose-200',
  kids: 'border-cyan-300/25 bg-cyan-400/10 text-cyan-200',
  tools: 'border-slate-300/25 bg-slate-400/10 text-slate-200',
  learning: 'border-teal-300/25 bg-teal-400/10 text-teal-200',
};

/** The tone a whole section is drawn in, derived from its first item. */
export const GROUP_TONE: Record<string, SectionTone> = {
  read: 'quran',
  remember: 'sunnah',
  worship: 'worship',
  know: 'history',
  listen: 'media',
  kids: 'kids',
  mine: 'tools',
  community: 'tools',
};

export function toneForGroup(groupId: string, fallback: SectionTone = 'tools'): SectionTone {
  return GROUP_TONE[groupId] ?? fallback;
}
