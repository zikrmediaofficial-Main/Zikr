import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { pageMetadata } from '@/lib/site';
import { getKidsContentBySlug } from '@/features/kids/services/kids-content';
import { GAME_REGISTRY, isRegisteredGameId } from '@/lib/games/registry';

/**
 * A registered game is answered from the bundle, not from the database.
 *
 * This layout used to read the content row for every kids detail page just to
 * decide whether to 404, and `generateMetadata` read it again - two database
 * reads per game page, on top of the render. That is the cost that put every game
 * route over the Worker's 10 ms CPU allowance, and it is also why a game page
 * could not paint until the database answered.
 *
 * The registry already knows every game's title, description and existence, so a
 * game skips both reads. Unpublishing still works: the page withdraws itself
 * after paint when the row says it is not published. Content slugs, whose text is
 * only in the database, keep the reads and stay on demand.
 */
function registryGame(slug: string) {
  return isRegisteredGameId(slug) ? GAME_REGISTRY[slug] : null;
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const game = registryGame(slug);
  if (game) {
    return pageMetadata({
      title: game.titleAr,
      description: game.descriptionAr,
      path: `/kids/${slug}`,
    });
  }
  const item = await getKidsContentBySlug(slug, "ar").catch(() => null);
  if (!item) {
    return {
      ...pageMetadata({
        title: 'محتوى الأطفال',
        description: 'قصص وأنشطة إسلامية تعليمية ممتعة للأطفال.',
        path: `/kids/${slug}`,
      }),
      robots: { index: false, follow: false },
    };
  }

  const description = item.content_ar
    ? item.content_ar.replace(/\s+/g, " ").slice(0, 160)
    : 'قصص وأنشطة إسلامية تعليمية ممتعة للأطفال.';
  return pageMetadata({
    title: item.title_ar || item.title_en,
    description,
    path: `/kids/${slug}`,
  });
}

export default async function KidsSlugLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  if (registryGame(slug)) return <>{children}</>;
  const item = await getKidsContentBySlug(slug, "ar").catch(() => null);
  if (!item) notFound();
  return <>{children}</>;
}
