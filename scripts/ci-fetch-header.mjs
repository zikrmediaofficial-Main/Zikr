/**
 * Send the edge's CI header on every request the checks make to the site.
 *
 * The canonical hostname sits behind the zone's bot rules: a request from a
 * scripted client (curl, node, python, an empty user agent) is challenged with a
 * 403, which is why every deploy check used to run against workers.dev instead.
 * workers.dev is now off, so the checks run against the canonical host and carry
 * the header the custom ruleset skips on:
 *
 *   (http.request.headers["x-zikr-ci-smoke"][0] eq "<token>")
 *
 * Loaded with `node --import ./scripts/ci-fetch-header.mjs`, this wraps fetch once
 * so no check has to remember the header, and it only adds it for our own host:
 * Supabase, Cloudinary and every other origin are untouched.
 */
const SITE_HOSTS = new Set([
  "zikrmediaofficial.dpdns.org",
  // Extra hosts, for a test that has to watch the header being attached without reaching the
  // site. No workflow sets this, so production behaviour is the canonical host alone.
  ...(process.env.ZIKR_CI_HEADER_HOSTS ?? "")
    .split(",")
    .map((host) => host.trim())
    .filter(Boolean),
]);
const HEADER = "x-zikr-ci-smoke";
const TOKEN = process.env.ZIKR_CI_SMOKE_TOKEN ?? "";

if (TOKEN) {
  const original = globalThis.fetch;
  globalThis.fetch = function patchedFetch(input, init) {
    try {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input?.url;
      if (url) {
        const host = new URL(url).hostname;
        if (SITE_HOSTS.has(host)) {
          // `(typeof input === "object" && input?.headers)` evaluates to `false` for the
          // string and URL forms, and `false` is not nullish, so `?? {}` never replaced it:
          // `new Headers(false)` threw, the catch below swallowed it, and the request went out
          // without the header. Every check that called fetch(url) was therefore challenged by
          // the bot rules, which is what held the asset proof for seven minutes on 2026-12-12.
          const inherited = typeof input === "object" && input !== null ? input.headers : undefined;
          const headers = new Headers(init?.headers ?? inherited ?? {});
          if (!headers.has(HEADER)) headers.set(HEADER, TOKEN);
          return original(input, { ...(init ?? {}), headers });
        }
      }
    } catch {
      // A URL we cannot parse is not ours to annotate; let fetch report it.
    }
    return original(input, init);
  };
}
