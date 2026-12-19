import { redirect } from 'next/navigation';
import { getRequestLocale } from '@/lib/i18n/server';
import { localizePath } from '@/lib/i18n/paths';

/**
 * The videos page took over this route. The redirect has to stay inside the reader's
 * tree: /en/youtube sent an English reader to /videos, an Arabic page.
 *
 * force-dynamic is load-bearing, not tidiness. A prerendered page that answers by throwing a
 * redirect loses the status: the prerendered document is a shell, it is served as a file with
 * 200, and the body is the error page Next renders for a render that threw. Measured on
 * production 19 December 2026 (serving d9222563): /en/youtube answered 200 in 27,146 bytes
 * with `<html id="__next_error__">` instead of the 308 to /en/videos this page asks for.
 * /en/duas, /en/lessons and /duas were the same, and every one of them was a no-parameter
 * page that the build prerendered.
 *
 * The English mirror under src/app/en/youtube is generated from this file, and the generator
 * copies `dynamic` across, so this export is what keeps /en/youtube a redirect too.
 * scripts/tests/redirect-pages-are-request-rendered.test.mjs holds the rule.
 */
export default async function YoutubeRedirectPage() {
  const locale = await getRequestLocale();
  redirect(localizePath('/videos', locale));
}

export const dynamic = 'force-dynamic';
