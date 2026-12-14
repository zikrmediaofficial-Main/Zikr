/**
 * Recovering from a chunk that cannot be fetched.
 *
 * A page whose HTML came from one build and whose chunks come from another - the shape of a
 * load that lands mid-deploy - throws when the router tries to import a module that no longer
 * exists. Next's error boundary catches it and offers a retry, but `reset()` re-renders the same
 * tree: the module is not refetched, so the retry does nothing and the reader is left on an error
 * page until they clear the site by hand.
 *
 * A reload does refetch, but only if the stale copy is not served again. So this clears the
 * caches and unregisters the service worker first, once per session, and reloads. Once per
 * session matters: if the failure is not a stale chunk, reloading in a loop is worse than the
 * error page.
 */

export const CHUNK_FAILURE_PATTERNS: RegExp[] = [
  /failed to fetch dynamically imported module/i,
  /error loading dynamically imported module/i,
  /loading chunk [\w-]+ failed/i,
  /chunkloaderror/i,
  /importing a module script failed/i,
  // The asset arrived, but not as JavaScript: a proxy, a block page or a captive portal answered
  // with an HTML interstitial and the module parser choked on the first "<" of it. This is the
  // one that turns into an error page with a retry button that re-runs the same failing path, so
  // it belongs in the same recovery as a chunk that 404s.
  /unexpected token ['\u2018\u2019"]?</i,
  /is not valid javascript/i,
  /mime type of ["'][^"']+["'] is not executable/i,
  /expected a javascript module script/i,
];

export function isChunkLoadFailure(message: unknown): boolean {
  const text = typeof message === 'string' ? message : '';
  if (!text) return false;
  return CHUNK_FAILURE_PATTERNS.some((pattern) => pattern.test(text));
}

/** The session key that keeps a failure from reloading more than once. */
export const CHUNK_RECOVERY_FLAG = 'zikr-chunk-recovery';

type RecoveryHost = {
  addEventListener: (type: string, listener: (event: Event) => void, options?: { capture?: boolean }) => void;
  removeEventListener: (type: string, listener: (event: Event) => void, options?: { capture?: boolean }) => void;
  sessionStorage: { getItem(key: string): string | null; setItem(key: string, value: string): void };
  caches?: { keys(): Promise<string[]>; delete(name: string): Promise<boolean> };
  serviceWorker?: { getRegistrations(): Promise<readonly { unregister(): Promise<boolean> }[]> };
  location: { reload(): void };
  console?: { warn: (...args: unknown[]) => void };
};

/**
 * True when the event is a resource that failed to load.
 *
 * A <script src> that 404s, or that comes back as an HTML interstitial the browser refuses to
 * execute, fires `error` on the element itself. That event does not bubble, so a listener added
 * on window in the bubble phase never sees it: it has to be added with capture. This is the case
 * the module exists for, and the first version of it missed exactly this.
 */
function isFailedResource(event: Event): boolean {
  const target = event.target as { tagName?: string } | null;
  if (!target || typeof target.tagName !== 'string') return false;
  const tag = target.tagName.toUpperCase();
  return tag === 'SCRIPT' || tag === 'LINK';
}

function messageFromEvent(event: Event): string {
  const candidate = event as Event & {
    message?: unknown;
    reason?: { message?: unknown; name?: unknown };
    error?: { message?: unknown };
  };
  if (typeof candidate.message === 'string') return candidate.message;
  const reason = candidate.reason;
  if (reason && typeof reason.message === 'string') return reason.message;
  if (reason && typeof reason.name === 'string') return reason.name;
  if (candidate.error && typeof candidate.error.message === 'string') return candidate.error.message;
  return '';
}

/**
 * Install the recovery. Returns a function that removes it, which is what the effect that calls
 * this needs on unmount.
 */
export function installChunkLoadRecovery(host: RecoveryHost): () => void {
  let recovering = false;

  const recover = async () => {
    if (recovering) return;
    try {
      if (host.sessionStorage.getItem(CHUNK_RECOVERY_FLAG)) return;
      host.sessionStorage.setItem(CHUNK_RECOVERY_FLAG, '1');
    } catch {
      // Storage can be unavailable (private mode, blocked cookies). Recovering once without the
      // flag risks a loop, so in that case do nothing at all.
      return;
    }
    recovering = true;
    try {
      if (host.caches) {
        const names = await host.caches.keys().catch(() => [] as string[]);
        await Promise.all(names.map((name) => host.caches!.delete(name).catch(() => false)));
      }
      if (host.serviceWorker) {
        const registrations = await host.serviceWorker.getRegistrations().catch(() => []);
        await Promise.all(registrations.map((registration) => registration.unregister().catch(() => false)));
      }
    } finally {
      host.location.reload();
    }
  };

  const onError = (event: Event) => {
    if (isFailedResource(event) || isChunkLoadFailure(messageFromEvent(event))) void recover();
  };
  const onRejection = (event: Event) => {
    if (isChunkLoadFailure(messageFromEvent(event))) void recover();
  };

  // capture: a resource error fires on the element and does not bubble to window.
  host.addEventListener('error', onError, { capture: true });
  host.addEventListener('unhandledrejection', onRejection);

  return () => {
    host.removeEventListener('error', onError, { capture: true });
    host.removeEventListener('unhandledrejection', onRejection);
  };
}
