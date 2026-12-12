import { redirect } from 'next/navigation';
import { getRequestLocale } from '@/lib/i18n/server';
import { localizePath } from '@/lib/i18n/paths';

/**
 * The videos page took over this route. The redirect has to stay inside the reader's
 * tree: /en/youtube sent an English reader to /videos, an Arabic page.
 */
export default async function YoutubeRedirectPage() {
  const locale = await getRequestLocale();
  redirect(localizePath('/videos', locale));
}
