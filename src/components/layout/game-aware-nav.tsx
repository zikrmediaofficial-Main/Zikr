"use client";

import { usePathname } from "next/navigation";
import { isKidsPlayRoute } from "@/lib/navigation/kids-routes";
import { LanguageAwareNav, type NavLink } from "./language-aware-nav";

/**
 * The top bar's section links, except on a game route.
 *
 * A child on a game route is not navigating the site, and seven thumb-sized targets sitting
 * where the thumb rests is a trap rather than a menu. The predicate is the same one the
 * mobile nav uses to hide itself on those routes, so this is one rule in a second place
 * rather than a second idea.
 *
 * It is a client component because the route is only known in the browser; the navbar itself
 * is a server component and stays one.
 */
export function GameAwareNav({ links }: { links: NavLink[] }) {
  const pathname = usePathname() ?? "";
  if (isKidsPlayRoute(pathname)) return null;
  return <LanguageAwareNav links={links} />;
}
