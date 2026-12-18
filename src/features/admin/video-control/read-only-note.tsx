import { READ_ONLY_AR } from "./video-area-access";

/**
 * Said once, where a write control would have been. A greyed button with no explanation is the same
 * insult as a button that refuses, so where a control has no useful read-only state the caller
 * renders this instead of the control.
 */
export function ReadOnlyNote({ children }: { children?: React.ReactNode }) {
  return (
    <p className="rounded-xl border border-brand-gold/15 bg-black/15 px-3 py-2 text-xs leading-6 text-brand-cream/60">
      {children ?? READ_ONLY_AR}
    </p>
  );
}
