import { stripLocalePrefix } from '@/lib/i18n/paths';
import { isKidsPlayRoute } from '@/lib/navigation/kids-routes';

export function showLaylShelf(pathname: string): boolean {
  const path = stripLocalePrefix(pathname);
  if (isKidsPlayRoute(path)) return false;
  if (/^\/(?:admin|auth|mushaf|spiritual-ai|tiyar)(?:\/|$)/.test(path)) return false;
  return !/^\/quran\/[^/]+\/[^/]+\/?$/.test(path);
}
