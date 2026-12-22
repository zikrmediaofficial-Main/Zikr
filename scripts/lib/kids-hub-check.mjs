/**
 * The deploy smoke's kids check, as a function that can be driven without a deployment.
 *
 * The shape it measures: a hub that answers 200 while the item it offers does not. On 2026-12-22
 * /kids answered 200 (126 KB) and every kids content slug under it answered 404, because the
 * Supabase project was restricted and the detail layout turned the failed read into notFound().
 *
 * The route this replaced was a hardcoded slug - /kids/zikr-kids-07 - which is not one of the 53
 * bundled items. It answered 404 for that reason alone, so the step was red on every deploy from
 * 22 December for a reason that said nothing about the site, and a real regression in the same
 * step would have been indistinguishable from that noise. A hardcoded slug is a claim about
 * content nobody reading the check can see.
 *
 * So the slug comes from the hub a visitor is shown, at check time. If the hub names no item, the
 * check fails and says the catalogue is unreachable rather than falling back to any slug of its
 * own; there is no literal kids slug in this file and a test asserts that.
 */

/** Depth-1 kids routes that are screens, not content items. */
export const HUB_SECTIONS = new Set([
  "games",
  "videos",
  "audio",
  "adventures",
  "achievements",
  "progress",
  "parent-dashboard",
  "puzzle",
]);

/** The card the detail page renders instead of the item when its read failed. */
export const KIDS_UNAVAILABLE_SENTINELS = ["النشاط غير متاح", "This activity is unavailable"];

/** A real kids detail page is the shell plus the item; the not-found and card answers are far smaller. */
export const KIDS_DETAIL_MIN_BYTES = 40_000;

/** The user agent the checks send, so a datacenter runner is not served the bot challenge. */
export const SMOKE_USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

/** Every content slug the hub links to, in the order it offers them. */
export function slugsFromHub(html) {
  const slugs = [];
  for (const match of html.matchAll(/href="\/kids\/([a-z0-9][a-z0-9-]*)"/g)) {
    const slug = match[1];
    if (!HUB_SECTIONS.has(slug) && !slugs.includes(slug)) slugs.push(slug);
  }
  return slugs;
}

/**
 * @param {object} options
 * @param {string} options.base
 * @param {(url: string) => Promise<{status: number, body: string}>} options.fetchText
 * @param {() => Promise<string>} [options.cause] explains a failure when it can
 * @param {string} [options.forceSlug] a slug to check instead of the hub's first, so the check can
 *   be shown to fail without breaking a real page.
 * @returns {Promise<{ok: boolean, message: string}>}
 */
export async function checkKidsHub({ base, fetchText, cause, forceSlug }) {
  const explain = async () => (cause ? await cause() : "");

  const hub = await fetchText(`${base}/kids`);
  if (hub.status !== 200) {
    const hint =
      hub.status === 403 || hub.status === 429
        ? " (403/429 is the edge guard challenging this runner, not a broken hub)"
        : "";
    return { ok: false, message: `/kids answered ${hub.status} to a signed-out visitor, so there is no hub to take an item from${hint}` };
  }

  const slugs = slugsFromHub(hub.body);
  if (slugs.length === 0 && !forceSlug) {
    return {
      ok: false,
      message: `/kids answered 200 and named no item under it, so the hub is serving without a catalogue${await explain()}`,
    };
  }

  const slug = forceSlug ?? slugs[0];
  const route = `/kids/${slug}`;
  let status = 0;
  let body = "";
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      const res = await fetchText(base + route);
      status = res.status;
      body = res.body;
    } catch (error) {
      status = 0;
      body = "";
      if (attempt === 3) return { ok: false, message: `${route} did not answer: ${String(error).slice(0, 120)}` };
    }
    if (status === 200) break;
    if (attempt < 3) await new Promise((resolve) => setTimeout(resolve, 4000));
  }

  if (status !== 200) {
    const hint = status === 403 || status === 429 ? " (403/429 is the edge guard challenging this runner, not a broken route)" : "";
    const offered = forceSlug ? "asked for on purpose and" : "is the first item the hub offers and it";
    return {
      ok: false,
      message: `${route} ${offered} answered ${status || "nothing"} to a signed-out visitor while /kids answered 200${hint}${await explain()}`,
    };
  }

  if (body.length < KIDS_DETAIL_MIN_BYTES) {
    return {
      ok: false,
      message: `${route} answered 200 with ${body.length} bytes, too little to be the item: the hub offers ${slugs.length} item(s) and this one is not being served${await explain()}`,
    };
  }

  const unavailable = KIDS_UNAVAILABLE_SENTINELS.find((text) => body.includes(text));
  if (unavailable) {
    return {
      ok: false,
      message: `${route} answered 200 and rendered its unavailable card ("${unavailable}") instead of the item, so the hub offers a page the site cannot serve${await explain()}`,
    };
  }

  return { ok: true, message: `/kids offers ${slugs.length} item(s) and the first, ${route}, answers 200 with the item` };
}
