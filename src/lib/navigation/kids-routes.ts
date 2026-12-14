/**
 * A kids route that is a game or an activity being played owns the whole screen.
 * Every other kids page is a hub (home, games list, videos, progress, audio) and
 * carries the same bottom bar as the rest of the site.
 */
const KIDS_HUB_SEGMENTS = new Set([
  "achievements",
  "adventures",
  "audio",
  "games",
  "parent-dashboard",
  "progress",
  "videos",
]);

export function isKidsPlayRoute(pathname: string): boolean {
  const match = /^\/kids\/([^/]+)/.exec(pathname);
  if (!match) return false;
  return !KIDS_HUB_SEGMENTS.has(match[1]);
}
