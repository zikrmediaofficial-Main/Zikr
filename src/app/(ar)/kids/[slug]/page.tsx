import { GAME_REGISTRY } from "@/lib/games/registry";
import KidsDetailClient from "./kids-detail-client";

/**
 * A game page is a file, not a render.
 *
 * Every one of the fourteen game routes was rendered on the Worker for each visit
 * and cost 10.4 to 28.0 ms of CPU against a 10 ms allowance, which is why they
 * failed intermittently while the kids index pages, at 4.4 ms, never did. Nothing
 * about a game's content changes between visits: the page builds itself from
 * GAME_REGISTRY and reconciles visibility after paint, so there is nothing to
 * render per request.
 *
 * Prerendering these slugs at build time means a visit is answered from the
 * prerendered output instead of a render, and the CPU line stops being in reach.
 * Content slugs (stories, activities) keep rendering on demand: they are not in
 * the registry and their text is not known at build time.
 */
export function generateStaticParams() {
  return Object.keys(GAME_REGISTRY).map((slug) => ({ slug }));
}

/** A slug that is not in the registry still renders, as it did before. */
export const dynamicParams = true;

export default function KidsDetailPage() {
  return <KidsDetailClient />;
}
