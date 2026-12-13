// The app registers this same file with ?native=1 so its offline cache and
// notification handlers remain available without ad code.
const serviceWorkerLocation = new URL(self.location.href);
const isNativeCapacitorWorker =
  serviceWorkerLocation.searchParams.get("native") === "1";
const isCanonicalWebWorker =
  !isNativeCapacitorWorker &&
  serviceWorkerLocation.origin === "https://zikrmediaofficial.vercel.app";

// The helper rejects stale "today" responses when Cache Storage is used offline.
importScripts("/sw-prayer-times-cache.js");

// Service Worker for Zikr PWA
const CACHE_NAME = "zikr-v17";
const APP_SHELL_CACHE_PATTERN = /^zikr-v\d+$/;
const OFFLINE_CONTENT_PREFIX = "/offline-content/";
const MAX_OFFLINE_ROUTES = 400;
const ROUTE_CACHE_CONCURRENCY = 4;

const PUBLIC_CONTENT_API_PREFIXES = [
  "/api/content/articles",
  "/api/content/companions",
  "/api/content/prophets",
  "/api/content/stories",
  "/api/duas",
  "/api/hadith/books",
  "/api/quran/surahs",
  "/api/search",
  "/api/tawasheeh",
  "/api/kids/games/verse",
];

async function purgeDisabledAdvertisingMarkup() {
  if (isCanonicalWebWorker) return;

  const cache = await caches.open(CACHE_NAME);
  const requests = await cache.keys();
  await Promise.allSettled(
    requests.map(async request => {
      try {
        const response = await cache.match(request);
        if (!response?.headers.get("content-type")?.includes("text/html")) return;

        const html = await response.clone().text();
        if (/(?:al5sm\.com|5gvci\.com|uplcm\.com|name=["']monetag["']|fundingchoicesmessages\.google\.com|googletagmanager\.com\/gtm\.js|pagead2\.googlesyndication\.com|googleads\.g\.doubleclick\.net|tpc\.googlesyndication\.com|google-adsense-account|adsbygoogle)/i.test(html)) {
          await cache.delete(request);
        }
      } catch {
        // A damaged legacy cache entry must never block worker activation.
      }
    })
  );
}

function isPublicContentApi(url) {
  return PUBLIC_CONTENT_API_PREFIXES.some(
    prefix => url.pathname === prefix || url.pathname.startsWith(`${prefix}/`)
  );
}

function hasUnsafeEncodedPathSegment(route) {
  const rawPath = route.split(/[?#]/, 1)[0] || route;
  for (const rawSegment of rawPath.split("/")) {
    let segment = rawSegment;
    for (let depth = 0; depth < 8; depth += 1) {
      if (
        segment === "." ||
        segment === ".." ||
        segment.includes("/") ||
        segment.includes("\\")
      ) {
        return true;
      }
      if (!segment.includes("%")) break;
      try {
        const decoded = decodeURIComponent(segment);
        if (decoded === segment) break;
        segment = decoded;
      } catch {
        return true;
      }
    }
    if (
      segment.includes("%") ||
      segment === "." ||
      segment === ".." ||
      segment.includes("/") ||
      segment.includes("\\")
    ) {
      return true;
    }
  }
  return false;
}

function isSafeOfflineRoute(route) {
  if (
    typeof route !== "string" ||
    !route.startsWith("/") ||
    route.startsWith("//") ||
    route.includes("\\") ||
    /%(?:2f|5c)/i.test(route) ||
    hasUnsafeEncodedPathSegment(route)
  ) return false;
  let pathname;
  try {
    const url = new URL(route, self.location.origin);
    if (url.origin !== self.location.origin || url.search || url.hash) return false;
    pathname = url.pathname.replace(/\/+$/, "") || "/";
  } catch {
    return false;
  }
  const privatePrefixes = ["/api", "/auth", "/admin", "/profile", "/favorites", "/settings", "/account", "/dashboard"];
  if (privatePrefixes.some(prefix => pathname === prefix || pathname.startsWith(prefix + "/"))) return false;
  return true;
}

function absoluteSameOriginUrl(value) {
  try {
    const url = new URL(value, self.location.origin);
    return url.origin === self.location.origin ? url : null;
  } catch {
    return null;
  }
}

async function cacheReferencedStaticAssets(html, cache) {
  const refs = [];
  const pattern = /<(?:script|link|img)[^>]+(?:src|href)=["']([^"']+)["']/gi;
  for (const match of html.matchAll(pattern)) {
    const url = absoluteSameOriginUrl(match[1]);
    if (!url) continue;
    if (
      !(
        url.pathname.startsWith("/_next/static/") ||
        url.pathname.startsWith("/icons/") ||
        url.pathname.startsWith("/branding/") ||
        url.pathname.startsWith("/images/") ||
        url.pathname.startsWith("/audio/")
      )
    ) {
      continue;
    }
    refs.push(url.href);
  }

  const uniqueRefs = [...new Set(refs)].slice(0, 80);
  await Promise.allSettled(
    uniqueRefs.map(async href => {
      try {
        const request = new Request(href, { method: "GET" });
        if (await cache.match(request)) return;
        const response = await fetch(request);
        if (response.ok) await cache.put(request, response.clone());
      } catch {
        // A non-critical asset failure must not fail the route cache.
      }
    })
  );
}

async function cacheOfflineRoute(route, cache) {
  const url = absoluteSameOriginUrl(route);
  if (!url || !isSafeOfflineRoute(route)) return false;
  try {
    const fetchRequest = new Request(url.href, {
      method: "GET",
      credentials: "omit",
      headers: { Accept: "text/html" },
      cache: "no-store",
    });
    const cacheRequest = new Request(url.href, {
      method: "GET",
      headers: { Accept: "text/html" },
    });
    const response = await fetch(fetchRequest);
    if (
      !response.ok ||
      !response.headers.get("content-type")?.includes("text/html")
    )
      return false;
    const finalUrl = response.url ? new URL(response.url) : url;
    if (finalUrl.origin !== self.location.origin || !isSafeOfflineRoute(finalUrl.pathname)) {
      return false;
    }
    const html = await response.clone().text();
    const safeHeaders = new Headers(response.headers);
    safeHeaders.delete("content-encoding");
    safeHeaders.delete("content-length");
    safeHeaders.delete("set-cookie");
    await cache.put(
      cacheRequest,
      new Response(html, {
        status: response.status,
        statusText: response.statusText,
        headers: safeHeaders,
      })
    );
    await cacheReferencedStaticAssets(html, cache);
    return true;
  } catch {
    return false;
  }
}

async function cacheOfflineRoutes(routes, replyPort) {
  const uniqueRoutes = [
    ...new Set(
      (Array.isArray(routes) ? routes : []).filter(isSafeOfflineRoute)
    ),
  ].slice(0, MAX_OFFLINE_ROUTES);
  const cache = await caches.open(CACHE_NAME);
  const failedRoutes = [];
  let cursor = 0;
  let cachedRoutes = 0;

  async function worker() {
    while (cursor < uniqueRoutes.length) {
      const index = cursor++;
      const route = uniqueRoutes[index];
      const ok = await cacheOfflineRoute(route, cache);
      if (ok) cachedRoutes += 1;
      else failedRoutes.push(route);
    }
  }

  await Promise.all(
    Array.from(
      {
        length: Math.min(
          ROUTE_CACHE_CONCURRENCY,
          Math.max(uniqueRoutes.length, 1)
        ),
      },
      () => worker()
    )
  );

  replyPort?.postMessage({
    cachedRoutes,
    failedRoutes,
    requestedRoutes: uniqueRoutes.length,
  });
}

async function pruneOfflineRoutes(routes, replyPort) {
  if (!Array.isArray(routes)) throw new Error("The current offline route inventory is invalid.");

  const keep = new Set(
    routes
      .filter(isSafeOfflineRoute)
      .map(route => new URL(route, self.location.origin).href),
  );
  const cache = await caches.open(CACHE_NAME);
  const requests = await cache.keys();
  let removed = 0;

  for (const request of requests) {
    if (request.method !== "GET" || !request.headers.get("accept")?.includes("text/html")) continue;
    const url = new URL(request.url);
    if (url.origin !== self.location.origin || !isSafeOfflineRoute(url.pathname) || url.search || url.hash) continue;
    if (keep.has(url.href)) continue;
    if (await cache.delete(request)) removed += 1;
  }

  replyPort?.postMessage({ ok: true, removed });
}

// The complete offline pack is cached explicitly by the user from the Offline Library page.
// Only the tiny shell is installed automatically so first install stays lightweight.
const CORE_INSTALL_ASSETS = [
  "/offline.html",
  "/offline-library",
  "/sw.js",
  "/manifest.webmanifest",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
];

self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async cache => {
      await Promise.allSettled(
        CORE_INSTALL_ASSETS.map(async asset => {
          try {
            await cache.add(asset);
          } catch (error) {
            console.warn(`[SW] Failed to cache ${asset}:`, error);
          }
        })
      );
    })
  );
  // Take over as soon as this worker installs, and claim the open tabs in activate below.
  //
  // This was removed on 2026-12-12 because activating mid-session fired controllerchange on
  // every open tab and the page reloaded for a deploy nobody asked for. The reload is what was
  // wrong, and it is gone: service-worker-register.tsx no longer reloads on controllerchange,
  // it only logs that the new version is in control. What was left without skipWaiting is worse:
  // a waiting worker never activates until every tab closes, and a device stuck in a reload loop
  // never closes one, so the fix for that loop could not reach the device it was written for.
  self.skipWaiting();
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys().then(async cacheNames => {
      await Promise.all(
        cacheNames.map(cacheName => {
          if (APP_SHELL_CACHE_PATTERN.test(cacheName) && cacheName !== CACHE_NAME) {
            return caches.delete(cacheName);
          }
          return undefined;
        })
      );
      // Remove only previously cached HTML containing ad markup. Keep the
      // user's Quran/audio/offline data and the current cache intact.
      await purgeDisabledAdvertisingMarkup();
    })
  );
  self.clients.claim();
});

self.addEventListener("fetch", event => {
  const { request } = event;
  const url = new URL(request.url);

  if (request.method !== "GET") return;
  if (url.origin !== self.location.origin) return;

  // React Server Component payloads belong to one deploy: a cached copy keeps pointing at
  // a previous build's segments and chunks, and a client router that receives one can sit
  // on a route fallback forever. They are small, so they always go to the network.
  if (url.searchParams.has("_rsc") || request.headers.get("RSC") === "1") {
    event.respondWith(fetch(request));
    return;
  }

  // Local same-origin audio (adhan, salawat, kids themes) is bundled with the
  // app and small enough to serve fully offline. Cross-origin recitation
  // streams and video remain network-only because they are far too large to
  // persist and are served from external CDNs the service worker cannot cache.
  if (request.destination === "audio" || request.destination === "video") {
    if (
      request.destination === "audio" &&
      url.pathname.startsWith("/audio/")
    ) {
      event.respondWith(
        caches.match(request).then(cached => {
          if (cached) return cached;
          return fetch(request)
            .then(response => {
              if (response.ok) {
                const copy = response.clone();
                caches.open(CACHE_NAME).then(cache => cache.put(request, copy));
              }
              return response;
            })
            .catch(() =>
              caches
                .match(request)
                .then(
                  fallback =>
                    fallback ||
                    new Response("Audio unavailable offline", { status: 503 })
                )
            );
        })
      );
    }
    return;
  }

  if (
    request.destination === "script" &&
    (url.hostname.includes("google") ||
      url.hostname.includes("pagead") ||
      url.hostname.includes("doubleclick"))
  ) {
    return;
  }

  if (url.pathname === "/offline-content/v1/manifest.json") {
    event.respondWith(
      fetch(request)
        .then(response => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then(cache => cache.put(request, copy));
          }
          return response;
        })
        .catch(() =>
          caches
            .match(request)
            .then(
              cached =>
                cached ||
                new Response(
                  JSON.stringify({ error: "Offline manifest unavailable" }),
                  {
                    status: 503,
                    headers: { "Content-Type": "application/json" },
                  }
                )
            )
        )
    );
    return;
  }

  if (url.pathname.startsWith(OFFLINE_CONTENT_PREFIX)) {
    // The offline manifest changes when the validated public snapshot is
    // refreshed. Fetch datasets from the network first (bypassing the HTTP
    // cache), then replace the Cache Storage copy; use the cached copy only
    // when the device is actually offline.
    event.respondWith(
      fetch(new Request(request, { cache: "no-store" }))
        .then(response => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then(cache => cache.put(request, copy));
          }
          return response;
        })
        .catch(() =>
          caches.match(request).then(
            cached =>
              cached ||
              new Response(
                JSON.stringify({ error: "Offline snapshot unavailable" }),
                {
                  status: 503,
                  headers: { "Content-Type": "application/json" },
                }
              )
          )
        )
    );
    return;
  }

  if (url.pathname === "/api/prayer-times") {
    event.respondWith(
      fetch(request)
        .then(async response => {
          if (
            response.ok &&
            await self.isFreshPrayerTimesCacheEntry(response.clone(), url)
          ) {
            const copy = response.clone();
            caches.open(CACHE_NAME)
              .then(cache => cache.put(request, copy))
              .catch(error => console.warn("[SW] Prayer-time cache write failed:", error));
          }
          return response;
        })
        .catch(async () => {
          try {
            const cache = await caches.open(CACHE_NAME);
            const cached = await cache.match(request);
            if (
              cached &&
              await self.isFreshPrayerTimesCacheEntry(cached.clone(), url)
            ) {
              return cached;
            }
            if (cached) await cache.delete(request);
          } catch (error) {
            console.warn("[SW] Prayer-time offline cache read failed:", error);
          }

          return new Response(JSON.stringify({ error: "Offline prayer-times data is unavailable or expired." }), {
            status: 503,
            headers: {
              "Content-Type": "application/json",
              "Cache-Control": "no-store",
            },
          });
        })
    );
    return;
  }

  if (isPublicContentApi(url)) {
    event.respondWith(
      fetch(request)
        .then(response => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then(cache => cache.put(request, copy));
          }
          return response;
        })
        .catch(() =>
          caches
            .match(request)
            .then(
              cached =>
                cached ||
                new Response(
                  JSON.stringify({
                    error: "Offline content is not cached yet",
                  }),
                  {
                    status: 503,
                    headers: { "Content-Type": "application/json" },
                  }
                )
            )
        )
    );
    return;
  }

  // Authentication, session and API requests must always reach the server.
  if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/auth/")) {
    event.respondWith(
      fetch(request).catch(
        () =>
          new Response(JSON.stringify({ error: "Network error" }), {
            status: 503,
            headers: { "Content-Type": "application/json" },
          })
      )
    );
    return;
  }

  // Never cache arbitrary HTML. Authenticated SSR responses are personalized.
  if (request.headers.get("accept")?.includes("text/html")) {
    event.respondWith(
      fetch(request).catch(() =>
        caches.match(request).then(cached => {
          if (cached) return cached;
          return caches.match("/offline.html").then(
            offline =>
              offline ||
              new Response("Offline - Page not cached", { status: 503 })
          );
        })
      )
    );
    return;
  }

  event.respondWith(
    caches.match(request).then(cached => {
      if (cached) return cached;

      return fetch(request)
        .then(response => {
          if (response.status === 200) {
            caches
              .open(CACHE_NAME)
              .then(cache => cache.put(request, response.clone()));
          }
          return response;
        })
        .catch(() => {
          if (request.headers.get("accept")?.includes("image")) {
            return new Response(
              '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><rect fill="#072E2A" width="100" height="100"/></svg>',
              { headers: { "Content-Type": "image/svg+xml" } }
            );
          }
          return new Response("Asset unavailable", { status: 503 });
        });
    })
  );
});

self.addEventListener("message", event => {
  if (event.data && event.data.type === "CLEAR_OFFLINE_LIBRARY") {
    event.waitUntil(
      (async () => {
        const cache = await caches.open(CACHE_NAME);
        const keep = new Set(CORE_INSTALL_ASSETS);
        const keys = await cache.keys();
        await Promise.all(
          keys
            .filter(request => {
              const path = new URL(request.url).pathname;
              return !keep.has(path);
            })
            .map(request => cache.delete(request)),
        );
        if (event.ports?.[0]) event.ports[0].postMessage({ ok: true });
      })().catch(error => {
        event.ports?.[0]?.postMessage({
          ok: false,
          error: error instanceof Error ? error.message : "Offline cache clear failed",
        });
      }),
    );
    return;
  }

  if (event.data && event.data.type === "SKIP_WAITING") {
    self.skipWaiting();
    return;
  }

  if (event.data && event.data.type === "PRUNE_OFFLINE_ROUTES") {
    event.waitUntil(
      pruneOfflineRoutes(event.data.routes, event.ports?.[0]).catch(error => {
        event.ports?.[0]?.postMessage({
          ok: false,
          error: error instanceof Error ? error.message : "Offline route pruning failed",
        });
      }),
    );
    return;
  }

  if (event.data && event.data.type === "CACHE_OFFLINE_ROUTES") {
    event.waitUntil(
      cacheOfflineRoutes(event.data.routes, event.ports?.[0]).catch(error => {
        event.ports?.[0]?.postMessage({
          cachedRoutes: 0,
          failedRoutes: Array.isArray(event.data.routes)
            ? event.data.routes
            : [],
          error:
            error instanceof Error
              ? error.message
              : "Offline route cache failed",
        });
      })
    );
    return;
  }

  if (event.data && event.data.type === "SHOW_PRAYER_NOTIFICATION") {
    const { prayerName } = event.data;
    // "الصلاة خير من النوم" belongs to the Fajr call alone; the other four
    // prayers were being announced with the Fajr wording.
    event.waitUntil(
      self.registration.showNotification(`حان وقت صلاة ${prayerName}`, {
        body:
          prayerName === "الفجر"
            ? "الصلاة خير من النوم — حافظ على صلاتك"
            : "حافظ على صلاتك في وقتها",
        icon: "/icons/icon-192.png",
        badge: "/icons/icon-192.png",
        tag: `prayer-${prayerName}`,
        data: { url: "/prayer-times" },
        dir: "rtl",
        lang: "ar",
      })
    );
  }

  if (event.data && event.data.type === "SHOW_DHIKR_NOTIFICATION") {
    const { text, kind } = event.data;
    const isSalawat = kind === "salawat";
    event.waitUntil(
      self.registration.showNotification(
        isSalawat ? "تذكير بالصلاة على النبي" : "تذكير بالذكر",
        {
          body:
            text ??
            (isSalawat
              ? "اللهم صلِّ وسلم على نبينا محمد"
              : "سبحان الله وبحمده"),
          icon: "/icons/icon-192.png",
          badge: "/icons/icon-192.png",
          tag: isSalawat ? "salawat-reminder" : "dhikr-reminder",
          data: { url: "/adhkar" },
          dir: "rtl",
          lang: "ar",
        }
      )
    );
  }
});

self.addEventListener("push", event => {
  let data = {
    title: "تذكير ذِكر",
    body: "افتح التطبيق للاطلاع على الإشعار",
    url: "/",
    tag: "zikr-reminder",
  };
  try {
    if (event.data) data = { ...data, ...event.data.json() };
  } catch {
    // A malformed payload must not prevent the browser from showing a safe fallback.
  }

  const safeNotificationUrl = isSafeOfflineRoute(data.url) ? data.url : "/";
  event.waitUntil(
    self.registration.showNotification(data.title, {
      body: data.body,
      icon: "/icons/icon-192.png",
      badge: "/icons/icon-192.png",
      tag: data.tag,
      data: {
        url: safeNotificationUrl,
      },
      renotify: false,
      dir: "rtl",
      lang: "ar",
    })
  );
});

self.addEventListener("notificationclick", event => {
  event.notification.close();
  const rawTarget = event.notification.data?.url;
  const target = isSafeOfflineRoute(rawTarget) ? rawTarget : "/";
  event.waitUntil(
    clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then(clientList => {
        for (const client of clientList) {
          const url = new URL(client.url);
          if (url.origin === self.location.origin && "focus" in client) {
            if (url.pathname === target) return client.focus();
            return client
              .navigate(target)
              .then(navigated => navigated?.focus());
          }
        }
        if (clients.openWindow) return clients.openWindow(target);
      })
  );
});
