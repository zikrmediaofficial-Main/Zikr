import { FavoritesView } from '@/features/favorites/components/favorites-view';
import { pageMetadata } from '@/lib/site';

// Per-user page: the shell is prerendered and the session is resolved in the
// browser, so nothing here reads the request.
export const dynamic = 'force-static';

export const metadata = pageMetadata({
  title: 'المفضلة',
  description: 'قائمة المحتوى المفضل لديك في منصة ZIKR.',
  path: '/favorites',
  noindex: true,
});

export default function FavoritesPage() {
  return <FavoritesView />;
}
