/**
 * Which request hosts this Worker will answer.
 *
 * workers.dev and pages.dev are public mirrors of the whole site: no zone cache rule,
 * no rate limit and no WAF applies to them, and their robots file allows everything,
 * so a crawler that finds one walks every page there and bills a Worker invocation
 * for each. On 2026-12-12 roughly a third of the day's invocations arrived on a
 * workers.dev hostname rather than the canonical one.
 *
 * The canonical host and the preview host are answered as before. Everything else
 * gets a 404 from the Worker entry, before the app is invoked, so a request that is
 * going to be refused never costs a render.
 */

/** Hosts that must keep answering exactly as they do today. */
export const DEFAULT_ALLOWED_HOSTS = [
  "zikrmediaofficial.dpdns.org",
  "preview.zikrmediaofficial.dpdns.org",
] as const;

/**
 * Parse the configured list. Empty or missing means the defaults, never "allow all":
 * a misconfigured deployment must fail closed, not open.
 */
export function parseAllowedHosts(value: string | undefined | null): string[] {
  const configured = (value ?? "")
    .split(",")
    .map((entry) => entry.trim().toLowerCase())
    .filter(Boolean);
  return configured.length > 0 ? configured : [...DEFAULT_ALLOWED_HOSTS];
}

/** True when this request host may be answered. Comparison is on the hostname only. */
export function isAllowedHost(hostname: string, allowed: readonly string[]): boolean {
  const host = (hostname ?? "").trim().toLowerCase().replace(/:\d+$/, "");
  if (!host) return false;
  return allowed.includes(host);
}
