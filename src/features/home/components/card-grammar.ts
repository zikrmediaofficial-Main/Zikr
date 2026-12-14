/**
 * The homepage's card grammar, in one place.
 *
 * The page used to carry eight ad-hoc class strings; these three constants are
 * the whole vocabulary now: a paper card on cream, the same card on a deep
 * ground, and the chip that sits inside either. Sections import them instead of
 * writing the shadow by hand, so a change lands everywhere at once.
 */
export const CARD_PAPER =
  'group flex flex-col rounded-2xl border border-brand-gold/20 bg-white/75 p-4 text-start shadow-[0_1px_0_rgba(255,255,255,.7)_inset,0_12px_32px_-22px_rgba(7,46,42,.35)] transition duration-200 hover:-translate-y-0.5 hover:border-brand-gold/45 hover:shadow-[0_18px_40px_-22px_rgba(7,46,42,.45)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-gold motion-reduce:transform-none motion-reduce:transition-none';

export const CARD_DARK =
  'group flex flex-col rounded-2xl border border-white/10 bg-white/[.05] p-4 text-start transition duration-200 hover:-translate-y-0.5 hover:border-brand-gold/40 hover:bg-white/[.08] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-gold motion-reduce:transform-none motion-reduce:transition-none';

export const CHIP =
  'flex min-w-0 items-center gap-2 rounded-xl border border-brand-gold/18 bg-white/60 px-3 py-2.5 text-xs font-semibold text-[#3d4a45] transition duration-200 hover:border-brand-gold/45 hover:bg-white hover:text-brand-gold motion-reduce:transition-none';
