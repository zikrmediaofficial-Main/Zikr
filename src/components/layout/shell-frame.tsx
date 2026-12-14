'use client';

import { usePathname } from 'next/navigation';
import { isKidsPlayRoute } from '@/lib/navigation/kids-routes';

/**
 * Outer frame of the site chrome.
 *
 * The bottom padding depends on the route (admin, auth and kids screens manage
 * their own spacing), so it is decided on the client. Keeping this here means the
 * server shell does not have to read the request path.
 */
export function ShellFrame({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() ?? '';
  const standalone =
    pathname.startsWith('/admin') || pathname.startsWith('/auth') || isKidsPlayRoute(pathname);

  return (
    <div className={standalone ? 'min-h-screen' : 'min-h-screen pb-[calc(5rem+env(safe-area-inset-bottom))] lg:pb-0'}>
      {children}
    </div>
  );
}
