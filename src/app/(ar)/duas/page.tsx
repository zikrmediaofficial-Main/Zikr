import { permanentRedirect } from 'next/navigation';

/**
 * /duas is an alias for /dua, and it has to answer with a real redirect.
 *
 * That is why it renders on the request instead of being prerendered. A page that is
 * prerendered and answers by throwing a redirect loses the status: the prerendered document
 * is a shell, the asset layer serves it as a file with 200, and the body is the error page
 * Next renders for a render that threw. Measured on production 19 December 2026 (serving
 * d9222563): /duas answered 200 in 28,627 bytes with `<html id="__next_error__">`, and its
 * flight payload carried `NEXT_REDIRECT;replace;/dua;308;`. The redirect was computed and
 * then thrown away with the status. /en/duas, /en/lessons and /en/youtube did the same, and
 * a status-code sweep called all four healthy.
 *
 * Rendering on the request is what makes the status survive: the Worker runs the page, Next
 * turns the throw into a 308, and the reader lands on /dua. It costs one invocation per hit
 * on a legacy path, which is the price of an answer that is true.
 *
 * scripts/tests/redirect-pages-are-request-rendered.test.mjs holds this: a page whose only
 * answer is a redirect must not be prerendered.
 */
export default function DuasAliasPage() {
  permanentRedirect('/dua');
}

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'الأدعية الإسلامية | ذِكر',
  description: 'الانتقال إلى مجموعة الأدعية الإسلامية المأثورة في منصة ذِكر.',
};
