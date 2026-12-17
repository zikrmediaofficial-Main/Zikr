'use client';

import { useEffect, useRef, useState, useCallback } from 'react';
import { usePathname } from 'next/navigation';
import { useLanguage } from './language-provider';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const DISMISS_KEY = 'zikr_install_dismissed';

/**
 * InstallPrompt
 * - Captures the `beforeinstallprompt` event and shows a themed banner
 *   inviting the user to install Zikr as an app on their device.
 * - Respects a persisted dismissal so it does not nag the user.
 */
export function InstallPrompt() {
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null);
  const [visible, setVisible] = useState(false);
  // The phone layout keeps a fixed tab bar at the bottom edge, and a banner pinned to the same
  // edge covered it. The bar publishes its own height as --zikr-mobile-nav-h (mobile-nav.tsx),
  // so the offset is a CSS read rather than a DOM search: the search this used to do ran for two
  // seconds after the banner appeared and then settled for zero, which is exactly what happened
  // on a cold load where the offer arrives before the bar has mounted.
  const { isEnglish, dir } = useLanguage();
  const pathname = usePathname() ?? '';
  // Kids game pages: a fixed banner would cover the controls children are tapping.
  const onKidsPlayRoute = /^\/kids\/[^/]+/.test(pathname) && !/^\/kids\/(achievements|progress|parent-dashboard|audio|videos)/.test(pathname);
  // The Mushaf page keeps its recitation bar and page buttons at the bottom;
  // a fixed install banner sits on top of them on a phone.
  const onMushafRoute = pathname === '/mushaf' || pathname.startsWith('/mushaf/');
  // The admin panel scrolls inside its own container, not the body, so the padding this
  // banner reserves on document.body never moves its content: on a phone it covered the
  // last card on the dashboard (seen in a screenshot from the owner, 2026-12-12). The panel
  // is not the place to invite someone to install the consumer app either.
  const onAdminRoute = pathname === '/admin' || pathname.startsWith('/admin/');

  useEffect(() => {
    if (typeof window === 'undefined') return;

    // Already installed (standalone) — never show
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      // iOS Safari
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    if (isStandalone) return;

    // Respect prior dismissal
    if (localStorage.getItem(DISMISS_KEY) === '1') return;

    const handler = (e: Event) => {
      e.preventDefault();
      setDeferred(e as BeforeInstallPromptEvent);
      setVisible(true);
    };

    window.addEventListener('beforeinstallprompt', handler);
    const onInstalled = () => {
      setVisible(false);
      setDeferred(null);
      localStorage.setItem(DISMISS_KEY, '1');
    };
    window.addEventListener('appinstalled', onInstalled);

    return () => {
      window.removeEventListener('beforeinstallprompt', handler);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  const handleInstall = useCallback(async () => {
    if (!deferred) return;
    await deferred.prompt();
    const choice = await deferred.userChoice;
    if (choice.outcome === 'accepted' || choice.outcome === 'dismissed') {
      setVisible(false);
      setDeferred(null);
      if (choice.outcome === 'dismissed') {
        localStorage.setItem(DISMISS_KEY, '1');
      }
    }
  }, [deferred]);

  const handleDismiss = useCallback(() => {
    setVisible(false);
    setDeferred(null);
    try { localStorage.setItem(DISMISS_KEY, '1'); } catch { /* storage unavailable */ }
  }, []);

  const shown = visible && !onKidsPlayRoute && !onMushafRoute && !onAdminRoute;


  // The banner is fixed to the bottom edge, so without reserved space it covers the last row
  // of every page. The reservation used to be a guess - 5.5rem - and at 390px the Arabic
  // sentence wraps to three lines and the banner is taller than that, so the difference was
  // covered: the owner saw it over the last card of a page on 2026-12-17. Measure the banner
  // instead of guessing its height, and re-measure when it changes size (a rotate, a font
  // that lands late, a language switch).
  const bannerRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!shown) return;
    const previous = document.body.style.paddingBottom;
    const reserve = () => {
      const height = bannerRef.current?.getBoundingClientRect().height ?? 0;
      // A height of zero means it has not laid out yet; keep whatever is reserved rather than
      // un-reserving and flashing the last row under the banner.
      if (height > 0) {
        document.body.style.paddingBottom = `calc(${Math.ceil(height)}px + var(--zikr-mobile-nav-h, 0px) + env(safe-area-inset-bottom) + 0.75rem)`;
      }
    };
    reserve();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(reserve);
    if (observer && bannerRef.current) observer.observe(bannerRef.current);
    return () => {
      observer?.disconnect();
      document.body.style.paddingBottom = previous;
    };
  }, [shown]);

  if (!shown) return null;

  return (
    <div
      ref={bannerRef}
      role="region"
      data-install-prompt
      aria-label={isEnglish ? 'Install app' : 'تثبيت التطبيق'}
      className="fixed left-1/2 z-50 w-[calc(100%-1rem)] max-w-md -translate-x-1/2 sm:w-[calc(100%-2rem)]"
      style={{ bottom: "calc(var(--zikr-mobile-nav-h, 0px) + max(0.75rem, env(safe-area-inset-bottom)))" }}
    >
      <div
        className="flex items-center gap-2.5 rounded-xl border border-brand-gold/40 bg-brand-emeraldDeep/95 px-3 py-2.5 shadow-2xl backdrop-blur-md sm:gap-3 sm:px-4 sm:py-3"
      >
        <svg
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          className="h-7 w-7 shrink-0 text-brand-gold sm:h-8 sm:w-8"
          aria-hidden="true"
        >
          <rect x="5" y="2" width="14" height="20" rx="2" />
          <path strokeLinecap="round" d="M12 18h.01" />
        </svg>
        <div className="min-w-0 flex-1" dir={dir}>
          <p className="text-xs font-bold text-brand-gold sm:text-sm">{isEnglish ? 'Install ZIKR' : 'ثبّت تطبيق ذِكر'}</p>
          <p className="text-[11px] leading-snug text-brand-cream/60 sm:text-xs">
            {isEnglish ? 'Add it to your home screen and use it offline.' : 'أضِفه إلى شاشتك الرئيسية واستخدمه بالكامل بدون إنترنت'}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <button
            onClick={handleInstall}
            className="rounded-lg bg-brand-gold px-2.5 py-1.5 text-[11px] font-bold text-brand-emeraldDeep transition-opacity hover:opacity-90 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-gold sm:px-3 sm:text-xs"
          >
            {isEnglish ? 'Install' : 'تثبيت'}
          </button>
          <button
            onClick={handleDismiss}
            className="flex h-10 w-10 items-center justify-center rounded-md text-brand-cream/70 transition-colors hover:text-brand-cream focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-gold"
            aria-label={isEnglish ? 'Close' : 'إغلاق'}
          >
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-4 w-4" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
      </div>
    </div>
  );
}
