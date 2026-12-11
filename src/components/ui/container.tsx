import { cn } from '@/lib/utils';
// Rollback rehearsal 2026-12-11: this comment is the only change, so a rollback costs nothing.

export function Container({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('mx-auto w-full max-w-7xl px-4 md:px-6', className)} {...props} />;
}
