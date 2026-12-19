/**
 * Which cacheable paths a deploy warms after the purge.
 *
 * The deploy purges the whole zone and then warms a handful of landing routes, so every page the
 * Worker's own cache held is gone and the site refills it from reader traffic. Measured on
 * 2026-12-19 over 07:45:00Z-08:18:00Z, the thirty-three minutes after that purge: 174 requests to
 * the edge cache came back 504, every one of them `requestSource: edgeWorkerCacheAPI` with
 * `cacheStatus: miss` - our own `caches.default.match()` - and not one of them a reader's request.
 * In the twelve hours around that window no request with `requestSource: eyeball` returned a 504
 * at any hour. The purge is right: it is what stops a reader seeing yesterday's page after a fix.
 * The warm is the half that does not follow it.
 *
 * So the list to warm is the Worker's own allowlist in src/lib/worker-cache-policy.ts, resolved
 * against the build's prerender manifest, rather than the seven fixed landing routes.
 *
 * HOW MANY, MEASURED. The sitemap on 2026-12-19 held 3,143 URLs and 2,992 of them pass
 * `cacheablePublicPath`: 1,010 hadith in each language, 313 library in each, 98 mushaf in each,
 * 34 dua, 26 prophets, 13 companions, plus the hubs. Three thousand is too many to warm on every
 * deploy. A 3,701-route warm took fifteen minutes, and the hours it ran carried the 504 peaks
 * (2,764 in the 06:00Z hour on 18 December against a baseline of one to six hundred): our own
 * warming was making the site time out for readers.
 *
 * So the order below is hubs first, then detail pages round-robin across the families. The
 * selector's route cap decides where the list stops. What is left cold is left cold on purpose:
 * a cold detail page costs one render the first time a reader opens it, and the pages that cost
 * more than that - the hubs, which nearly every visit passes through - are the ones warmed first.
 * Round-robin rather than family-by-family so the cap cannot spend the whole budget on hadith and
 * leave every other family cold; each family gets the same depth, which is roughly the depth the
 * hub links to first.
 *
 * Usage:
 *   node --import tsx scripts/ci/warm-cache-paths.ts --manifest .next/prerender-manifest.json
 *   node --import tsx scripts/ci/warm-cache-paths.ts --routes-file /tmp/routes.txt
 *
 * stdout is the ordered path list, one per line. stderr is the count, because stdout is a file the
 * selector reads back.
 */
import { readFileSync } from "node:fs";

import { CACHEABLE_HUBS, cacheablePublicPath } from "../../src/lib/worker-cache-policy";

/** The family a path belongs to: the first segment, or `en/<second>` under the English tree. */
export function familyOf(path: string): string {
  const segments = path.split("/").filter(Boolean);
  if (segments.length === 0) return "/";
  if (segments[0] === "en") return `/en/${segments[1] ?? ""}`;
  return `/${segments[0]}`;
}

/**
 * The cacheable paths in the order they should be warmed: hubs in the policy's own order, then the
 * detail pages one per family in turn. Paths outside the allowlist are dropped, not reordered.
 */
export function orderCacheableRoutes(routes: readonly string[]): string[] {
  const seen = new Set<string>();
  const hubs: string[] = [];
  const byFamily = new Map<string, string[]>();

  for (const route of [...routes].sort()) {
    if (seen.has(route)) continue;
    seen.add(route);
    if (!cacheablePublicPath(route)) continue;
    if (CACHEABLE_HUBS.includes(route)) {
      hubs.push(route);
      continue;
    }
    const family = familyOf(route);
    const bucket = byFamily.get(family);
    if (bucket) bucket.push(route);
    else byFamily.set(family, [route]);
  }

  const orderedHubs = CACHEABLE_HUBS.filter((hub) => hubs.includes(hub));
  const families = [...byFamily.keys()].sort();
  const ordered: string[] = [...orderedHubs];
  const longest = Math.max(0, ...families.map((family) => byFamily.get(family)!.length));
  for (let depth = 0; depth < longest; depth += 1) {
    for (const family of families) {
      const bucket = byFamily.get(family)!;
      if (depth < bucket.length) ordered.push(bucket[depth]);
    }
  }
  return ordered;
}

/** Every path the policy admits, from whichever list the caller has. */
export function cacheablePathsFrom(routes: readonly string[]): {
  ordered: string[];
  hubs: number;
  detail: number;
  families: number;
} {
  const ordered = orderCacheableRoutes(routes);
  const hubs = ordered.filter((route) => CACHEABLE_HUBS.includes(route)).length;
  const detail = ordered.length - hubs;
  const families = new Set(ordered.filter((route) => !CACHEABLE_HUBS.includes(route)).map(familyOf)).size;
  return { ordered, hubs, detail, families };
}

function arg(name: string, fallback = ""): string {
  const index = process.argv.indexOf(`--${name}`);
  return index > -1 && process.argv[index + 1] ? process.argv[index + 1] : fallback;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const manifestPath = arg("manifest");
  const routesFile = arg("routes-file");
  let routes: string[] = [];
  if (routesFile) {
    routes = readFileSync(routesFile, "utf8").split("\n").map((line) => line.trim()).filter(Boolean);
  } else {
    const path = manifestPath || ".next/prerender-manifest.json";
    try {
      routes = Object.keys(JSON.parse(readFileSync(path, "utf8")).routes ?? {});
    } catch {
      // No manifest means no evidence for which detail pages exist. The selector still warms the
      // landing routes and says so; inventing a list here would warm URLs that may not be pages.
      console.error(`[warm] no prerender manifest at ${path}; no cacheable paths to add`);
      process.exit(0);
    }
  }
  const { ordered, hubs, detail, families } = cacheablePathsFrom(routes);
  console.error(
    `[warm] cacheable: ${ordered.length} of ${routes.length} routes (${hubs} hubs, ${detail} detail across ${families} families)`,
  );
  process.stdout.write(ordered.join("\n") + "\n");
}
