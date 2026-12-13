/**
 * The one loading line the kids room paints.
 *
 * The kids theme repaints dark panels as paper but leaves the type alone, so a
 * loading line written for the dark theme lands cream-on-white: cream at 70%
 * over the room's paper (#fbf7ef) measures 1.04:1, which is the "near-invisible
 * loading line" that prompted this. Picking an alpha per page is how that
 * happens again, so the colour lives in one class with a measured value for
 * each of the two surfaces the room actually paints (globals.css,
 * `.kids-loading-line`): ink at 0.82 on paper measures 8.9:1, cream at 0.9 on
 * the dark game stage measures 10.4:1.
 */
export function KidsLoadingLine({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <p
      role="status"
      aria-live="polite"
      className={"kids-loading-line text-center text-sm font-bold" + (className ? ` ${className}` : "")}
    >
      {children}
    </p>
  );
}
