import { cn } from '@/lib/utils';
// Rollback rehearsal 2026-12-11: this comment is the only change, so a rollback costs nothing.
// Second rehearsal line 2026-12-11 21:30: the first attempt proved the net could not fail (challenge page on the
// public domain, rollback step ordered above the sweep), so this commit fixes the net and keeps it armed.

export function Container({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('mx-auto w-full max-w-7xl px-4 md:px-6', className)} {...props} />;
}
