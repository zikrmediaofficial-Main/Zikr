import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { pageMetadata } from '@/lib/site';
import { getKidsContentBySlug } from '@/features/kids/services/kids-content';
import { GAME_REGISTRY, isRegisteredGameId } from '@/lib/games/registry';
import {
  KidsContentUnavailableError,
  classifyKidsDetailRead,
} from '@/features/kids/services/kids-content-visibility';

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
  // This route prerenders the registry games, so a content slug is rendered on demand inside
  // a static generation context. A no-store read there does not make the render dynamic - it
  // throws "Page changed from static to dynamic at runtime" (DYNAMIC_SERVER_USAGE), which is
  // what answered /kids/<content-slug> with the error boundary on 2026-12-17. The read is
  // cacheable instead, so the context stays valid and the deploy and the cache tags carry a
  // change. noStore() was the bailout, not the cure: it is the dynamic API being called inside
  // a static context.
  const item = await getKidsContentBySlug(slug, "ar", { cacheable: true }).catch(() => null);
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
  // Same reason as generateMetadata: this renders inside a static context (the route has
  // generateStaticParams for the registry games), so the read is cacheable and there is no
  // noStore() here - that call was the DYNAMIC_SERVER_USAGE bailout itself. The client
  // withdraws an unpublished page after paint in any case.
  //
  // The catch is kept, but it no longer decides the status. It used to be `.catch(() => null)`
  // followed by notFound(), which made a database this code could not reach look exactly like a
  // page that does not exist: on 2026-12-22 the Supabase project was restricted for egress and
  // every kids content slug - bundled ones included - answered 404 under a hub that served 200.
  // A missing row is a 404; a read that failed is a 5xx, and only one of those is true at a time.
  const read = await getKidsContentBySlug(slug, "ar", { cacheable: true })
    .then((item) => ({ ok: true as const, item }))
    .catch((error: unknown) => ({ ok: false as const, error }));
  const outcome = classifyKidsDetailRead(read);
  if (outcome === "unavailable") throw new KidsContentUnavailableError();
  if (outcome === "missing") notFound();
  return <>{children}</>;
}
