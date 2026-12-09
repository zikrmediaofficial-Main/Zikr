'use client';

import dynamic from 'next/dynamic';
import { useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { InAppHidden } from '@/components/layout/in-app-hidden';
import type { Locale } from '@/lib/i18n';

/**
 * The below-the-fold editorial guide for the current path.
 *
 * These blocks are keyed by the request path, which a static layout cannot know.
 * Rendering them on the client keeps page content, headings and metadata in the
 * server HTML while letting the shell itself render statically.
 *
 * The copy for every route used to be imported statically here, which put the
 * whole editorial corpus (~340 KB) into the first load of every page. It is now
 * fetched as its own chunk, and only once the reader is near it: the sentinel
 * sits where the blocks render, so a visitor who never scrolls that far never
 * downloads the copy. An idle fallback covers browsers without
 * IntersectionObserver so the guide still appears.
 */
const EditorialDepth = dynamic(
  () => import('./editorial-depth').then((module) => module.EditorialDepth),
  { ssr: false },
);
const EditorialUtilityDepth = dynamic(
  () => import('./editorial-utility-depth').then((module) => module.EditorialUtilityDepth),
  { ssr: false },
);
const ContentExpansion = dynamic(
  () => import('./content-expansion').then((module) => module.ContentExpansion),
  { ssr: false },
);

export function EditorialBlocks({ locale }: { locale: Locale }) {
  const pathname = usePathname() ?? '';
  const sentinel = useRef<HTMLDivElement | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (ready) return;
    const node = sentinel.current;
    if (!node || typeof IntersectionObserver === 'undefined') {
      setReady(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setReady(true);
          observer.disconnect();
        }
      },
      { rootMargin: '600px 0px' },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [ready]);

  if (!pathname.trim()) return null;

  return (
    <div ref={sentinel}>
      {ready ? (
        <InAppHidden>
          <EditorialDepth pathname={pathname} locale={locale} />
          <EditorialUtilityDepth pathname={pathname} locale={locale} />
          <ContentExpansion pathname={pathname} locale={locale} />
        </InAppHidden>
      ) : null}
    </div>
  );
}
