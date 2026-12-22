"use client";

import { offlineDb } from "@/lib/offline-db";
import {
  filterOfflineSupplementalKidsRoutes,
  getPublishedKidsOfflineRoutes,
  isOfflineRouteInventoryComplete,
  resolveSafeOfflineRoute,
} from "@/lib/offline-route-safety";

type OfflineManifest = {
  version: string;
  generatedAt: string;
  source: string;
  licenseNote: string;
  datasets: Record<string, { path: string; count: number }>;
  routes: string[];
};

const STORE_BY_DATASET: Record<string, string> = {
  surahs: "surahs",
  ayahs: "ayahs",
  tafsir: "tafsir",
  hadith_books: "hadithBooks",
  hadith: "hadith",
  prophets: "prophets",
  prophet_sections: "prophetSections",
  battles: "battles",
  battle_events: "battleEvents",
  conquests: "conquests",
  conquest_events: "conquestEvents",
  articles: "articles",
  duas: "duas",
  kids: "kids",
  companions: "companions",
  companion_stories: "companionStories",
  scholars: "scholars",
  stories: "stories",
  article_categories: "articleCategories",
  tawasheeh: "tawasheeh",
  quran_reciters: "quranReciters",
  quran_audio: "quranAudio",
  kids_games: "kidsGames",
  kids_game_levels: "kidsGameLevels",
  dua_categories: "duaCategories",
};

/**
 * The pack ships the hadith corpus one file per book (`hadith_bukhari`, `hadith_muslim`, ...), all
 * of them into the one `hadith` store. Every other dataset keeps its own store. A dataset name with
 * no store is a manifest this client cannot read, and the callers treat that as a failed pack
 * rather than guessing - so the rule is here, once, instead of in three places.
 */
const HADITH_DATASET_PREFIX = "hadith_";
function storeForDataset(dataset: string): string | undefined {
  const direct = STORE_BY_DATASET[dataset];
  if (direct) return direct;
  return dataset.startsWith(HADITH_DATASET_PREFIX) ? "hadith" : undefined;
}

/** How many rows a store should end up holding: the sum of every dataset that maps to it. */
function expectedCountsByStore(manifest: OfflineManifest): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const [dataset, definition] of Object.entries(manifest.datasets)) {
    const storeName = storeForDataset(dataset);
    if (!storeName) continue;
    counts[storeName] = (counts[storeName] ?? 0) + (Number(definition?.count) || 0);
  }
  return counts;
}

import { planHadithHydration } from "@/lib/offline-hadith-plan";

const MANIFEST_URL = "/offline-content/v1/manifest.json";
const MANIFEST_DB_KEY = "offline_manifest";
const COMPLETION_DB_KEY = "offline_completion_v1";
// v7 adds the complete public audio, scholars, and kids-games catalog.
const VERSION_KEY = "offline-content-version-v7";
const OFFLINE_CACHE_NAME = "zikr-v17";
const ROUTE_SNAPSHOT_URL = "/offline-content/v2/routes.json";
// Keep the client verifier, offline pack, and Service Worker on one cache name.
const ROUTE_CACHE_REQUEST = "CACHE_OFFLINE_ROUTES";
const ROUTE_PRUNE_REQUEST = "PRUNE_OFFLINE_ROUTES";
const CLEAR_OFFLINE_REQUEST = "CLEAR_OFFLINE_LIBRARY";

const OFFLINE_CONTENT_STORES = [
  "surahs",
  "ayahs",
  "tafsir",
  "hadith_books",
  "hadith",
  "prophets",
  "prophet_sections",
  "battles",
  "battle_events",
  "conquests",
  "conquest_events",
  "articles",
  "duas",
  "kids",
  "companions",
  "companion_stories",
  "scholars",
  "stories",
  "article_categories",
  "tawasheeh",
  "quran_reciters",
  "quran_audio",
  "kids_games",
  "kids_game_levels",
  "dua_categories",
] as const;

export function isCacheableOfflinePageRoute(route: string): boolean {
  const origin = typeof window === "undefined" ? "https://zikr.invalid" : window.location.origin;
  const url = resolveSafeOfflineRoute(route, origin);
  if (!url) return false;

  let pathname = url.pathname;
  pathname = pathname.replace(/\/+$/, "") || "/";

  const excludedFiles = new Set([
    "/manifest.webmanifest",
    "/sw.js",
    "/robots.txt",
    "/sitemap.xml",
    "/sitemap-index.xml",
  ]);
  if (excludedFiles.has(pathname)) return false;

  const privatePrefixes = [
    "/api",
    "/auth",
    "/admin",
    "/profile",
    "/favorites",
    "/settings",
    "/account",
    "/dashboard",
    "/kids/parent-dashboard",
    "/kids/progress",
    "/kids/achievements",
  ];
  if (privatePrefixes.some(prefix => pathname === prefix || pathname.startsWith(prefix + "/"))) {
    return false;
  }

  return !/\.(?:json|js|css|xml|txt|map|svg|png|jpe?g|gif|webp|ico|woff2?|mp3|wav|mp4|webm)$/i.test(pathname);
}

const ESSENTIAL_ROUTES = [
  "/", "/mushaf", "/quran", "/hadith", "/stories", "/library", "/duas", "/adhkar",
  "/dua", "/prayer-times", "/audio", "/library", "/knowledge", "/sections",
  "/prophets", "/companions", "/scholars", "/battles", "/battles/conquests", "/kids", "/videos",
  "/youtube", "/tawasheeh", "/tafsir", "/reciters", "/radio", "/qibla", "/tasbeeh",
  "/wird", "/zakat", "/tawasheeh/poetry", "/competitions", "/faq", "/platform", "/about", "/contact",
  // No authenticated pages in the public pack: /settings, /profile, /dashboard and /admin
  // can never be cached for a signed-out device, so listing them made the pack's completion
  // condition unsatisfiable and the hydration re-ran forever.
  "/privacy", "/terms", "/editorial-policy", "/offline-library",
  // The published scholars, by their slugs in public.scholars. This list used to name twelve
  // routes taken from the hand-written fallback list - albani, ibn-baz, ibn-qayyim, saadi,
  // shaarawi, uthaymin and two spelling variants - so the pack cached eight pages that are not
  // published and left out four that are. The published slugs are the only ones a reader can open.
  "/scholars/abu-hanifa", "/scholars/ahmad-ibn-hanbal", "/scholars/al-nawawi", "/scholars/bukhari",
  "/scholars/ibn-kathir", "/scholars/ibn-taymiyya", "/scholars/malik-ibn-anas", "/scholars/shafii",
  "/videos/importance-of-prayer", "/videos/lecture-tawakkul", "/videos/morning-evening-adhkar",
  "/videos/quran-duas-collection", "/videos/story-of-musa-full", "/videos/story-of-yusuf-full",
  "/videos/tafsir-al-baqarah-uthaymin", "/videos/tafsir-al-fatihah-shaarawi", "/videos/tafsir-ya-sin-shaarawi",
];

type OfflineCompletion = {
  version: string;
  datasetCounts: Record<string, number>;
  cachedRoutes: string[];
};

export type OfflineHydrationResult = {
  manifest: OfflineManifest;
  complete: boolean;
  routesComplete: boolean;
  fullyComplete: boolean;
  failedDatasets: string[];
  cachedRoutes: number;
  totalRoutes: number;
  failedRoutes: string[];
};

function mergedRoutes(
  manifest: OfflineManifest,
  supplementalRoutes: string[] = [],
  additionalRoutes: string[] = [],
  extraRoutes: string[] = [],
): string[] {
  const currentKidsRoutes = extraRoutes;
  const safeManifestRoutes = filterOfflineSupplementalKidsRoutes(manifest.routes ?? [], currentKidsRoutes);
  const safeSupplementalRoutes = filterOfflineSupplementalKidsRoutes(supplementalRoutes, currentKidsRoutes);
  const safeAdditionalRoutes = filterOfflineSupplementalKidsRoutes(additionalRoutes, currentKidsRoutes);
  return Array.from(
    new Set([
      ...ESSENTIAL_ROUTES,
      ...safeManifestRoutes,
      ...safeSupplementalRoutes,
      ...safeAdditionalRoutes,
      ...currentKidsRoutes,
    ])
  ).filter(isCacheableOfflinePageRoute);
}

async function fetchSupplementalRouteInventory(): Promise<string[]> {
  if (typeof window === "undefined") return [];
  try {
    const response = await fetch(ROUTE_SNAPSHOT_URL, { cache: "no-store" });
    if (response.ok) {
      const routes: unknown = await response.json();
      if (Array.isArray(routes)) {
        return routes.filter((route): route is string => typeof route === "string" && isCacheableOfflinePageRoute(route));
      }
    }
  } catch {
    // Offline: use the service-worker or browser cache copy when available.
  }
  try {
    const cached = await caches.match(ROUTE_SNAPSHOT_URL);
    if (!cached?.ok) return [];
    const routes: unknown = await cached.json();
    return Array.isArray(routes)
      ? routes.filter((route): route is string => typeof route === "string" && isCacheableOfflinePageRoute(route))
      : [];
  } catch {
    return [];
  }
}

async function persistManifest(manifest: OfflineManifest): Promise<boolean> {
  let persisted = false;
  try {
    await offlineDb.initialize();
    await offlineDb.saveSetting(MANIFEST_DB_KEY, manifest);
    persisted = true;
  } catch (error) {
    console.warn(
      "[OfflinePack] Failed to persist manifest in IndexedDB",
      error
    );
  }

  try {
    if ("caches" in window) {
      const cache = await caches.open(OFFLINE_CACHE_NAME);
      await cache.put(
        new Request(MANIFEST_URL, { headers: { Accept: "application/json" } }),
        new Response(JSON.stringify(manifest), {
          headers: {
            "Content-Type": "application/json",
            "Cache-Control": "no-store",
          },
        })
      );
      persisted = true;
    }
  } catch (error) {
    console.warn(
      "[OfflinePack] Failed to persist manifest in Cache Storage",
      error
    );
  }
  return persisted;
}

async function persistCompletion(completion: OfflineCompletion): Promise<void> {
  // A full-pack success marker is part of the verification contract. Never
  // report success when IndexedDB could not persist it.
  await offlineDb.saveSetting(COMPLETION_DB_KEY, completion);
}

async function readPersistedManifest(): Promise<OfflineManifest | null> {
  try {
    await offlineDb.initialize();
    const manifest =
      await offlineDb.getSetting<OfflineManifest>(MANIFEST_DB_KEY);
    if (manifest?.datasets && manifest?.routes) return manifest;
  } catch {
    // Continue to Cache Storage fallback.
  }

  try {
    const cached = await caches.match(MANIFEST_URL);
    if (cached?.ok) return (await cached.json()) as OfflineManifest;
  } catch {
    // Continue to network fallback.
  }

  return null;
}

async function verifyCompletedDatasets(
  manifest: OfflineManifest
): Promise<OfflineCompletion | null> {
  // A pack is only judged against the stores it actually carries. Requiring every store on every
  // pack is how "downloaded three books" would read as "broken" once hadith is split.
  if (Object.keys(manifest.datasets).some(dataset => !storeForDataset(dataset))) return null;
  const expectedByStore = expectedCountsByStore(manifest);
  try {
    const completion = await offlineDb.getSetting<OfflineCompletion>(COMPLETION_DB_KEY);
    if (!completion || completion.version !== manifest.version || !Array.isArray(completion.cachedRoutes)) return null;

    for (const [storeName, expected] of Object.entries(expectedByStore)) {
      if (completion.datasetCounts?.[storeName] !== expected) return null;
      if ((await offlineDb.count(storeName)) !== expected) return null;
    }
    if (!(await verifyCompletedRoutes(completion.cachedRoutes))) return null;
    return completion;
  } catch {
    return null;
  }
}

async function verifyCompletedRoutes(routes: string[]): Promise<boolean> {
  if (!("caches" in window)) return false;
  try {
    const cache = await caches.open(OFFLINE_CACHE_NAME);
    const results = await Promise.all(
      routes.map(route => cache.match(new Request(new URL(route, window.location.origin).href, { headers: { Accept: "text/html" } })))
    );
    return results.every(Boolean);
  } catch {
    return false;
  }
}

export async function fetchOfflineManifest(): Promise<OfflineManifest | null> {
  if (typeof window === "undefined") return null;

  try {
    const response = await fetch(MANIFEST_URL, { cache: "no-store" });
    if (response.ok) {
      return (await response.json()) as OfflineManifest;
    }
  } catch {
    // Offline: fall through to persistent local copies.
  }

  return readPersistedManifest();
}

export async function requestOfflineRouteCache(
  routes: string[]
): Promise<{ cachedRoutes: number; failedRoutes: string[] }> {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) {
    return { cachedRoutes: 0, failedRoutes: routes };
  }

  try {
    const registration = await navigator.serviceWorker.ready;
    const worker =
      registration.active ?? registration.waiting ?? registration.installing;
    if (!worker) return { cachedRoutes: 0, failedRoutes: routes };

    return await new Promise(resolve => {
      const channel = new MessageChannel();
      const timeoutId = window.setTimeout(() => {
        channel.port1.onmessage = null;
        resolve({ cachedRoutes: 0, failedRoutes: routes });
      }, 180_000);

      channel.port1.onmessage = event => {
        window.clearTimeout(timeoutId);
        const data = (event.data ?? {}) as {
          cachedRoutes?: number;
          failedRoutes?: string[];
        };
        resolve({
          cachedRoutes: Number(data.cachedRoutes ?? 0),
          failedRoutes: Array.isArray(data.failedRoutes)
            ? data.failedRoutes
            : routes,
        });
      };

      worker.postMessage({ type: ROUTE_CACHE_REQUEST, routes }, [
        channel.port2,
      ]);
    });
  } catch {
    return { cachedRoutes: 0, failedRoutes: routes };
  }
}

async function requestOfflineRoutePrune(routes: string[]): Promise<number> {
  if (!("serviceWorker" in navigator)) {
    throw new Error("A service worker is required to reconcile the offline route cache.");
  }

  const registration = await navigator.serviceWorker.ready;
  const worker = registration.active ?? registration.waiting ?? registration.installing;
  if (!worker) throw new Error("No service worker is available to reconcile the offline route cache.");

  return new Promise((resolve, reject) => {
    const channel = new MessageChannel();
    const timeoutId = window.setTimeout(() => {
      channel.port1.onmessage = null;
      reject(new Error("Timed out waiting for stale offline routes to be pruned."));
    }, 30_000);

    channel.port1.onmessage = event => {
      window.clearTimeout(timeoutId);
      const result = (event.data ?? {}) as { ok?: boolean; removed?: number; error?: string };
      if (result.ok === true) resolve(Number(result.removed ?? 0));
      else reject(new Error(result.error || "The service worker could not prune stale offline routes."));
    };

    worker.postMessage({ type: ROUTE_PRUNE_REQUEST, routes }, [channel.port2]);
  });
}

export async function clearOfflineLibrary(): Promise<void> {
  await offlineDb.initialize();

  for (const storeName of OFFLINE_CONTENT_STORES) {
    await offlineDb.clear(
      ({
        surahs: "surahs",
        ayahs: "ayahs",
        tafsir: "tafsir",
        hadith_books: "hadithBooks",
        hadith: "hadith",
        prophets: "prophets",
        prophet_sections: "prophetSections",
        battles: "battles",
        battle_events: "battleEvents",
        conquests: "conquests",
        conquest_events: "conquestEvents",
        articles: "articles",
        duas: "duas",
        kids: "kids",
        companions: "companions",
        companion_stories: "companionStories",
        scholars: "scholars",
        stories: "stories",
        article_categories: "articleCategories",
        tawasheeh: "tawasheeh",
        quran_reciters: "quranReciters",
        quran_audio: "quranAudio",
        kids_games: "kidsGames",
        kids_game_levels: "kidsGameLevels",
        dua_categories: "duaCategories",
      } as const)[storeName],
    );
  }

  await offlineDb.clear("cache");
  await offlineDb.delete("settings", MANIFEST_DB_KEY).catch(() => undefined);
  await offlineDb.delete("settings", COMPLETION_DB_KEY);

  try {
    window.localStorage.removeItem(VERSION_KEY);
  } catch {
    // Ignore restricted localStorage.
  }

  if ("serviceWorker" in navigator) {
    const registration = await navigator.serviceWorker.ready;
    const worker =
      registration.active ?? registration.waiting ?? registration.installing;

    if (worker) {
      await new Promise<void>((resolve, reject) => {
        const channel = new MessageChannel();
        const timeoutId = window.setTimeout(() => {
          channel.port1.onmessage = null;
          reject(new Error("Timed out waiting for the service worker to confirm the offline cache clear."));
        }, 30_000);

        channel.port1.onmessage = event => {
          window.clearTimeout(timeoutId);
          const result = (event.data ?? {}) as { ok?: boolean; error?: string };
          if (result.ok === true) resolve();
          else reject(new Error(result.error || "Service worker did not confirm the offline cache was cleared."));
        };

        worker.postMessage({ type: CLEAR_OFFLINE_REQUEST }, [channel.port2]);
      });
    }
  }
}

export type OfflineRouteProgress = {
  cachedRoutes: number;
  failedRoutes: string[];
  totalRoutes: number;
};

export async function hydrateOfflineContent(
  options: {
    force?: boolean;
    cacheRoutes?: boolean;
    additionalRoutes?: string[];
    onRouteProgress?: (progress: OfflineRouteProgress) => void;
  } = {}
): Promise<OfflineHydrationResult | null> {
  if (typeof window === "undefined") return null;

  const manifest = await fetchOfflineManifest();
  if (!manifest) return null;

  try {
    await offlineDb.initialize();
  } catch (error) {
    console.warn("[OfflinePack] Failed to initialize IndexedDB", error);
    const routeInventory = mergedRoutes(manifest, await fetchSupplementalRouteInventory(), options.additionalRoutes);
    return {
      manifest,
      complete: false,
      routesComplete: false,
      fullyComplete: false,
      failedDatasets: ["indexeddb"],
      cachedRoutes: 0,
      totalRoutes: routeInventory.length,
      failedRoutes: routeInventory,
    };
  }

  const supplementalRouteInventory = await fetchSupplementalRouteInventory();
  const existingKidsRows = await offlineDb.getAll<unknown>("kids").catch(() => []);
  const existingKidsRoutes = getPublishedKidsOfflineRoutes(existingKidsRows);
  let routeInventory = mergedRoutes(
    manifest,
    filterOfflineSupplementalKidsRoutes(supplementalRouteInventory, existingKidsRoutes),
    options.additionalRoutes,
    existingKidsRoutes,
  );

  if (!options.force) {
    const completion = await verifyCompletedDatasets(manifest);
    if (
      completion &&
      isOfflineRouteInventoryComplete(routeInventory, completion.cachedRoutes) &&
      (await verifyCompletedRoutes(completion.cachedRoutes))
    ) {
      return {
        manifest,
        complete: true,
        routesComplete: true,
        fullyComplete: true,
        failedDatasets: [],
        cachedRoutes: completion.cachedRoutes.length,
        totalRoutes: completion.cachedRoutes.length,
        failedRoutes: [],
      };
    }
  }

  const failedDatasets: string[] = [];
  // Named separately from failedDatasets so a store-level count check can tell a book that failed
  // from a store that is short for some other reason.
  const failedBooks = new Set<string>();
  const datasetCounts: Record<string, number> = {};
  const pendingDatasets: Record<string, unknown[]> = {};
  // A pack is judged against the datasets it carries, not against a fixed list of stores. This is
  // the same rule verifyCompletedDatasets applies, and it has to be the same rule here: after the
  // hadith split the manifest has nine hadith_* entries and no bare "hadith", and requiring the
  // bare entry would push it into failedDatasets on every hydrate - the pack would download
  // correctly and report itself broken forever.

  // The hadith books are written in their own pass below, one at a time, so a download of nine
  // books never holds nine parsed corpora in memory before the first write. That was the whole
  // point of splitting them.
  // A bare "hadith" entry is the legacy whole-corpus file, from a manifest written before the
  // split. It is handled separately below and deliberately: it replaces the store whole, it does
  // not join keptBookIds, and no sweep runs after it - a bare entry carries every book, so sweeping
  // against it would delete the corpus it just wrote. The plan is a pure function so the decision
  // can be tested without an IndexedDB.
  const hadithPlan = planHadithHydration(manifest);
  const hadithBookDatasets = hadithPlan.books;
  const legacyHadithDataset = hadithPlan.legacy;

  for (const [dataset, definition] of Object.entries(manifest.datasets)) {
    const storeName = storeForDataset(dataset);
    if (!storeName || !definition?.path || !Number.isInteger(definition.count) || definition.count < 0) {
      failedDatasets.push(dataset);
      continue;
    }
    if (dataset === "hadith" || dataset.startsWith(HADITH_DATASET_PREFIX)) continue;

    try {
      const response = await fetch(definition.path, {
        cache: "no-store",
      });
      if (!response.ok) {
        failedDatasets.push(dataset);
        continue;
      }

      const rows: unknown = await response.json();
      if (!Array.isArray(rows) || rows.length !== definition.count) {
        failedDatasets.push(dataset);
        continue;
      }
      pendingDatasets[storeName] = rows;
    } catch (error) {
      failedDatasets.push(dataset);
      console.warn(`[OfflinePack] Failed to hydrate ${dataset}`, error);
    }
  }

  const refreshedKidsRows = pendingDatasets.kids ?? existingKidsRows;
  const refreshedKidsRoutes = getPublishedKidsOfflineRoutes(refreshedKidsRows);
  routeInventory = mergedRoutes(
    manifest,
    filterOfflineSupplementalKidsRoutes(supplementalRouteInventory, refreshedKidsRoutes),
    options.additionalRoutes,
    refreshedKidsRoutes,
  );

  if (failedDatasets.length === 0) {
    try {
      const committedCounts = await offlineDb.replaceAllMany(pendingDatasets);
      Object.assign(datasetCounts, committedCounts);

      // Hadith books: clear once, then fetch, write and release each book in turn. A book that
      // fails leaves the pack incomplete and named, rather than silently missing from the corpus.
      if (legacyHadithDataset?.path) {
        const response = await fetch(legacyHadithDataset.path, { cache: "no-store" });
        if (!response.ok) {
          failedDatasets.push("hadith");
        } else {
          const rows: unknown = await response.json();
          if (!Array.isArray(rows) || rows.length !== legacyHadithDataset.count) {
            failedDatasets.push("hadith");
          } else {
            datasetCounts.hadith = await offlineDb.replaceAll("hadith", rows);
          }
        }
      }

      if (hadithBookDatasets.length > 0) {
        // Each book replaces its own rows and nothing else. Clearing the store first would mean a
        // download that fails on book four has already destroyed books one to three, which is the
        // wrong way to degrade: a failure should cost the book that failed, not the corpus.
        const keptBookIds = new Set<string>();
        for (const [dataset, definition] of hadithBookDatasets) {
          try {
            const response = await fetch(definition.path, { cache: "no-store" });
            if (!response.ok) {
              failedBooks.add(dataset);
              failedDatasets.push(dataset);
              continue;
            }
            const rows: unknown = await response.json();
            if (!Array.isArray(rows) || rows.length !== definition.count) {
              failedBooks.add(dataset);
              failedDatasets.push(dataset);
              continue;
            }
            const bookId = (rows[0] as { book_id?: unknown } | undefined)?.book_id;
            // Every row must belong to the book the file is named for. A file carrying two books
            // would write rows the sweep then removes, so it is refused rather than half-written.
            const mixedBook = rows.some(
              row => (row as { book_id?: unknown } | undefined)?.book_id !== bookId,
            );
            if (typeof bookId !== "string" || mixedBook) {
              failedBooks.add(dataset);
              failedDatasets.push(dataset);
              continue;
            }
            await offlineDb.replaceByIndex("hadith", "bookId", bookId, rows);
            keptBookIds.add(bookId);
          } catch (error) {
            failedBooks.add(dataset);
            failedDatasets.push(dataset);
            console.warn(`[OfflinePack] Failed to hydrate ${dataset}`, error);
          }
        }
        // A book the pack no longer carries must not linger as rows nothing serves. Only swept when
        // every book arrived: a partial download must not delete the books it did not replace.
        if (failedBooks.size === 0) {
          await offlineDb.deleteWhereIndexNotIn("hadith", "bookId", keptBookIds);
        }
        datasetCounts.hadith = await offlineDb.count("hadith");
      }

      // A store-level shortfall is only news when no per-book failure already explains it.
      // Otherwise one bad book would name all nine as failed and hide the one a reader can act on.
      const expectedByStore = expectedCountsByStore(manifest);
      for (const [storeName, expected] of Object.entries(expectedByStore)) {
        if (datasetCounts[storeName] === expected) continue;
        const explainedByBook = Object.keys(manifest.datasets).some(
          dataset => storeForDataset(dataset) === storeName && failedBooks.has(dataset),
        );
        if (explainedByBook) continue;
        for (const dataset of Object.keys(manifest.datasets)) {
          if (storeForDataset(dataset) === storeName && !failedDatasets.includes(dataset)) {
            failedDatasets.push(dataset);
          }
        }
      }
      if (failedDatasets.length === 0) {
        await offlineDb.delete("settings", COMPLETION_DB_KEY);
        try { window.localStorage.removeItem(VERSION_KEY); } catch { /* IndexedDB remains authoritative. */ }
      }
    } catch (error) {
      failedDatasets.push("indexeddb");
      console.warn("[OfflinePack] Atomic dataset pack replacement failed", error);
    }
  }
  const complete = failedDatasets.length === 0;
  let cachedRoutes: string[] = [];
  let failedRoutes: string[] = [];

  if (complete && options.cacheRoutes) {
    const ROUTE_CACHE_BATCH_SIZE = 120;
    const failures = new Set<string>();
    let cachedCount = 0;

    for (let index = 0; index < routeInventory.length; index += ROUTE_CACHE_BATCH_SIZE) {
      const batch = routeInventory.slice(index, index + ROUTE_CACHE_BATCH_SIZE);
      const result = await requestOfflineRouteCache(batch);
      cachedCount += result.cachedRoutes;
      for (const route of result.failedRoutes) failures.add(route);

      options.onRouteProgress?.({
        cachedRoutes: cachedCount,
        failedRoutes: Array.from(failures),
        totalRoutes: routeInventory.length,
      });
    }

    failedRoutes = Array.from(failures);
    cachedRoutes = routeInventory.filter(route => !failures.has(route));

    // The current route inventory is authoritative. Remove cached HTML for
    // unpublished/deleted routes while preserving current routes and assets.
    await requestOfflineRoutePrune(routeInventory);
  }

  const routesComplete =
    Boolean(options.cacheRoutes) &&
    failedRoutes.length === 0 &&
    cachedRoutes.length === routeInventory.length &&
    (await verifyCompletedRoutes(cachedRoutes));
  const fullyComplete = complete && routesComplete;

  if (fullyComplete) {
    const manifestPersisted = await persistManifest(manifest);
    if (!manifestPersisted) throw new Error("Offline manifest could not be persisted.");
    await persistCompletion({
      version: manifest.version,
      datasetCounts,
      cachedRoutes,
    });
    try {
      window.localStorage.setItem(VERSION_KEY, manifest.version);
    } catch {
      // IndexedDB completion is authoritative when Web Storage is restricted.
    }
  } else {
    await offlineDb.delete("settings", COMPLETION_DB_KEY).catch(() => undefined);
    try {
      window.localStorage.removeItem(VERSION_KEY);
    } catch {
      // Preserve partial datasets but do not retain a stale full-pack marker.
    }
  }

  return {
    manifest,
    complete,
    routesComplete,
    fullyComplete,
    failedDatasets,
    cachedRoutes: cachedRoutes.length,
    totalRoutes: routeInventory.length,
    failedRoutes,
  };
}


export async function getOfflineLibraryStatus(expectedRoutes: string[] = []): Promise<{ complete: boolean; cachedRoutes: number }> {
  const manifest = await fetchOfflineManifest();
  if (!manifest) return { complete: false, cachedRoutes: 0 };
  try {
    await offlineDb.initialize();
    const completion = await verifyCompletedDatasets(manifest);
    if (!completion) return { complete: false, cachedRoutes: 0 };
    const existingKidsRows = await offlineDb.getAll<unknown>("kids");
    const existingKidsRoutes = getPublishedKidsOfflineRoutes(existingKidsRows);
    const requiredRoutes = mergedRoutes(
      manifest,
      await fetchSupplementalRouteInventory(),
      expectedRoutes,
      existingKidsRoutes,
    );
    const complete =
      isOfflineRouteInventoryComplete(requiredRoutes, completion.cachedRoutes) &&
      await verifyCompletedRoutes(completion.cachedRoutes);
    return complete
      ? { complete: true, cachedRoutes: completion.cachedRoutes.length }
      : { complete: false, cachedRoutes: 0 };
  } catch {
    return { complete: false, cachedRoutes: 0 };
  }
}

/**
 * One book, read from IndexedDB by its book_id index.
 *
 * `getOfflineDataset("hadith")` reads the whole store, which after the split is the whole corpus -
 * the exact thing the split exists to avoid. This reads the book the reader opened and nothing else.
 */
export async function getOfflineHadithBook<T>(bookId: string): Promise<T[]> {
  await offlineDb.initialize();
  return offlineDb.query<T>("hadith", "bookId", bookId);
}

export async function getOfflineDataset<T>(dataset: string): Promise<T[]> {
  const storeName = STORE_BY_DATASET[dataset];
  if (!storeName) return [];
  await offlineDb.initialize();
  return offlineDb.getAll<T>(storeName);
}
