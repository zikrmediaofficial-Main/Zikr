'use client';

import { useEffect } from 'react';
import { Capacitor } from '@capacitor/core';
import { hydrateOfflineContent } from '@/lib/offline-pack';
import { getServiceWorkerScriptUrl } from '@/lib/ads/runtime-policy';
import { PRODUCTION_URL } from '@/lib/site';
import { installChunkLoadRecovery } from '@/lib/chunk-recovery';
import { toast } from 'sonner';

/**
 * How often an open tab asks whether a new deploy exists. Hourly, and it must stay hourly:
 * a minute was 1,440 fetches a day per open tab and, together with the hydration retry, it is
 * what put one Android reader at 12,769 requests in two hours. A test pins this floor.
 */
export const UPDATE_CHECK_INTERVAL_MS = 60 * 60 * 1000;

/**
 * Retry delays for the offline pack, in minutes: 1, 5, 15, 60. After the last one the pack is
 * only retried when the app comes back to the foreground, so a pack that cannot complete stops
 * asking on a metered connection.
 */
export const HYDRATION_BACKOFF_MINUTES = [1, 5, 15, 60] as const;

/** Said to the reader when the offline pack has failed its last retry. Once, not per attempt. */
const OFFLINE_PACK_FAILED_MESSAGE =
  'لم يكتمل تحميل المحتوى للاستخدام دون اتصال. القراءة دون اتصال قد تنقص بعض الصفحات.';

export function ServiceWorkerRegister() {
  useEffect(() => {
    if (typeof window === 'undefined') return;

    // Check if service workers are supported. Registering in preview as well
    // lets users verify notification behavior before deployment.

    if (!('serviceWorker' in navigator)) {
      return;
    }

    let updateInterval: NodeJS.Timeout | null = null;
    let hydrationTimeout: number | undefined;
    const hadController = Boolean(navigator.serviceWorker.controller);
    let hydrationIdleHandle: number | undefined;
    let registration: ServiceWorkerRegistration | null = null;
    let hydrationFinished = false;
    let hydrationStarted = false;
    let hydrationAttempts = 0;
    let hydrationExhausted = false;

    const checkForUpdate = async () => {
      if (!registration) return;
      // A failed update check must never become an unhandled rejection.
      await registration.update().catch((error: unknown) => {
        if (process.env.NODE_ENV === 'production') {
          console.warn('[PWA] Service Worker update check failed:', error);
        }
      });
    };

    const connection = (navigator as Navigator & {
      connection?: {
        saveData?: boolean;
        effectiveType?: string;
        addEventListener?: (type: string, listener: () => void) => void;
        removeEventListener?: (type: string, listener: () => void) => void;
      };
    }).connection;

    const canHydrate = () =>
      !connection?.saveData &&
      connection?.effectiveType !== 'slow-2g' &&
      connection?.effectiveType !== '2g';

    const hydrate = async () => {
      if (hydrationStarted || hydrationFinished || !canHydrate()) return;
      hydrationStarted = true;
      try {
        // Hydrate the public datasets and explicitly cache the complete route pack.
        // The hydration is complete only after both datasets and routes pass verification.
        const result = await hydrateOfflineContent({ cacheRoutes: true });
        hydrationFinished = result?.fullyComplete === true;
      } catch (error) {
        console.warn('[PWA] Offline content hydration failed:', error);
      } finally {
        hydrationStarted = false;
        if (hydrationFinished) {
          hydrationAttempts = 0;
        } else {
          hydrationAttempts += 1;
          const delayMinutes = HYDRATION_BACKOFF_MINUTES[Math.min(hydrationAttempts - 1, HYDRATION_BACKOFF_MINUTES.length - 1)];
          if (hydrationAttempts >= HYDRATION_BACKOFF_MINUTES.length) {
            hydrationExhausted = true;
            // Said once, quietly, and never on load: the pack could not be completed, so
            // offline reading may be missing pages. A stable id means a remount cannot
            // stack duplicates.
            toast.error(OFFLINE_PACK_FAILED_MESSAGE, { id: "offline-pack", duration: 6000 });
          }
          if (!hydrationExhausted) scheduleHydration(delayMinutes * 60 * 1000);
        }
      }
    };

    const scheduleHydration = (delayMs: number) => {
      if (hydrationFinished || hydrationStarted || hydrationExhausted) return;
      if (hydrationIdleHandle !== undefined) {
        window.cancelIdleCallback?.(hydrationIdleHandle);
        hydrationIdleHandle = undefined;
      }
      if (hydrationTimeout !== undefined) window.clearTimeout(hydrationTimeout);
      hydrationTimeout = window.setTimeout(() => {
        hydrationTimeout = undefined;
        if (!canHydrate()) return;
        const requestIdle = window.requestIdleCallback?.bind(window);
        if (requestIdle) {
          hydrationIdleHandle = requestIdle(() => {
            hydrationIdleHandle = undefined;
            void hydrate();
          }, { timeout: 5000 });
        } else {
          void hydrate();
        }
      }, delayMs);
    };

    const handleNetworkChange = () => {
      if (hydrationFinished) return;
      // Foreground is the one moment worth retrying an exhausted pack, and it is also when a
      // new deploy is most likely to have appeared.
      if (hydrationExhausted) {
        hydrationExhausted = false;
        hydrationAttempts = 0;
      }
      if (canHydrate()) scheduleHydration(3000);
      void checkForUpdate();
    };

    // A deploy must never reload a page the reader did not ask to reload. The new worker
    // takes control on the next cold start; nothing here forces a refresh.
    const handleControllerChange = () => {
      if (!hadController) return;
      console.info('[PWA] The new version is in control');
    };

    const registerServiceWorker = async () => {
      try {
        const serviceWorkerUrl = getServiceWorkerScriptUrl({
          isNative: Capacitor.isNativePlatform(),
          origin: window.location.origin,
          productionUrl: PRODUCTION_URL,
        });
        registration = await navigator.serviceWorker.register(serviceWorkerUrl, {
          scope: '/',
          updateViaCache: 'none'
        });

        // The offline pack contains the complete public datasets plus safe
        // public routes. Register the worker immediately, then hydrate only
        // after the critical page settles. Slow connections/data-saver are skipped.
        scheduleHydration(15000);

        window.addEventListener('online', handleNetworkChange, { passive: true });
        // App resume on a native build means the reader is back; that is when a stalled pack
        // gets its next attempt.
        document.addEventListener('resume', handleNetworkChange as EventListener, { passive: true });
        window.addEventListener('focus', handleNetworkChange, { passive: true });
        document.addEventListener('visibilitychange', handleNetworkChange, { passive: true });
        connection?.addEventListener?.('change', handleNetworkChange);

        // Check for a new deploy hourly, not every minute. A minute was 1,440 update
        // fetches a day per open tab and, with the hydration retry it used to carry, it is
        // what put one reader at 12,769 requests in two hours on a metered connection. An
        // open tab may now wait up to an hour for a new deploy, which is fine: a fresh
        // navigation always gets fresh HTML, and the foreground events below re-check sooner.
        updateInterval = setInterval(() => {
          void checkForUpdate();
        }, UPDATE_CHECK_INTERVAL_MS);

        // A new worker installs and waits. It takes control on the next cold start, so a
        // reader is never reloaded mid-page by a deploy. The old behaviour posted
        // SKIP_WAITING here, the worker activated, controllerchange fired and the page
        // reloaded; the guard against reloading again was per page load, so it reset on
        // every reload and the cycle could repeat. No reload is triggered from here.
        const handleUpdateFound = () => {
          const newWorker = registration?.installing;
          if (!newWorker) return;
          newWorker.addEventListener('statechange', () => {
            if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
              console.log('[PWA] A new version is ready; it applies on the next cold start');
            }
          });
        };

        registration.addEventListener('updatefound', handleUpdateFound);
      } catch (error) {
        // Silently fail in development; log only if needed for debugging
        if (process.env.NODE_ENV === 'production') {
          console.error('[PWA] Service Worker registration failed:', error);
        }
      }
    };

    // Register after page load. Keep a named handler so cleanup is complete
    // when React remounts this component in development Strict Mode.
    navigator.serviceWorker.addEventListener('controllerchange', handleControllerChange);

    const handleLoad = () => {
      void registerServiceWorker();
    };
    // A module that cannot be fetched (a page loaded mid-deploy) leaves the router on an error
    // boundary whose retry cannot refetch it. This clears the caches, drops the worker and
    // reloads once per session so the page recovers by itself.
    const removeChunkRecovery = installChunkLoadRecovery({
      addEventListener: (type, listener) => window.addEventListener(type, listener),
      removeEventListener: (type, listener) => window.removeEventListener(type, listener),
      sessionStorage: window.sessionStorage,
      caches: typeof caches === 'undefined' ? undefined : caches,
      serviceWorker: navigator.serviceWorker,
      location: window.location,
    });
    if (document.readyState === 'complete') {
      void registerServiceWorker();
    } else {
      window.addEventListener('load', handleLoad, { once: true });
    }

    return () => {
      removeChunkRecovery();
      window.removeEventListener('load', handleLoad);
      navigator.serviceWorker.removeEventListener('controllerchange', handleControllerChange);
      if (updateInterval) clearInterval(updateInterval);
      if (hydrationIdleHandle !== undefined) {
        window.cancelIdleCallback?.(hydrationIdleHandle);
      }
      if (hydrationTimeout !== undefined) window.clearTimeout(hydrationTimeout);
      window.removeEventListener('online', handleNetworkChange);
      window.removeEventListener('focus', handleNetworkChange);
      document.removeEventListener('visibilitychange', handleNetworkChange);
      document.removeEventListener('resume', handleNetworkChange as EventListener);
      connection?.removeEventListener?.('change', handleNetworkChange);
    };
  }, []);

  return null;
}
