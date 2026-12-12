/**
 * A body block on the detail paper: white card, gold hairline, deep green text.
 *
 * It lives in its own module because a client component uses it (the lesson track list) and
 * the shell beside it reads the request locale from a server-only module. Importing the card
 * from the shell pulled that module into the client bundle and the build refused it.
 */
export function DetailCard({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return (
    <section
      className={`rounded-2xl border border-brand-gold/25 bg-white/70 p-5 shadow-[0_10px_28px_rgba(14,75,69,0.07)] sm:p-6 ${className}`.trim()}
    >
      {children}
    </section>
  );
}
