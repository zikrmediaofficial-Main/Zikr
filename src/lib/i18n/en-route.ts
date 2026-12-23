import { createElement, type ComponentType } from "react";
import type { Metadata } from "next";
import { localizePath } from "@/lib/i18n/paths";
import { setRequestLocale } from "@/lib/i18n/locale-slot";
import { englishTitleFor } from "@/lib/i18n/en-titles";

/**
 * English-tree metadata helpers.
 *
 * Every English page is a thin mirror of its Arabic page: the Arabic page already
 * renders English copy because `getRequestLocale()` resolves the locale from the
 * request path, so the mirror only has to correct the canonical URL and declare the
 * hreflang pair. Arabic pages and their canonicals are never touched.
 */

export type RouteModule = {
  // Any extra properties a page module exposes are irrelevant here; the index
  // signature keeps page modules with neither export assignable.
  [key: string]: unknown;
  generateMetadata?: (...args: never[]) => Metadata | Promise<Metadata>;
  metadata?: Metadata;
};

export type RouteProps = {
  params?: Promise<Record<string, string | string[]>>;
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
};

/** Turn a canonical value (relative path or absolute URL) into a bare path. */
function canonicalToPath(canonical: unknown): string | null {
  if (typeof canonical !== "string" || !canonical.trim()) return null;
  const value = canonical.trim();
  if (value.startsWith("/")) return value.split("?")[0]?.split("#")[0] ?? value;
  try {
    return new URL(value).pathname;
  } catch {
    return null;
  }
}

/**
 * Keep everything the Arabic page declared, but point canonical at the English
 * path and declare both locales plus x-default.
 */
export function withEnglishCanonical(base: Metadata, fallbackPath: string): Metadata {
  const arabicPath = canonicalToPath(base.alternates?.canonical) ?? fallbackPath;
  const englishPath = localizePath(arabicPath, "en");

  return {
    ...base,
    alternates: {
      ...base.alternates,
      canonical: englishPath,
      languages: {
        ...(base.alternates?.languages ?? {}),
        ar: arabicPath,
        en: englishPath,
        "x-default": arabicPath,
      },
    },
  };
}

/**
 * Build the English page's generateMetadata from the Arabic page module, so the
 * English tree inherits titles, descriptions, open graph and robots rules and only
 * rewrites the canonical/hreflang pair.
 */
import { resolveRouteTemplate } from "./route-template";

/** A route module may name its own English title, from the row it already read. */
type RouteModuleWithEnglishTitle = RouteModule & {
  englishTitle?: (props: RouteProps) => Promise<string | undefined> | string | undefined;
};

export function englishRouteMetadata(routeModule: RouteModule, fallbackPath: string) {
  return async function generateMetadata(props: RouteProps): Promise<Metadata> {
    setRequestLocale("en");
    const generate = routeModule.generateMetadata as
      | ((props: RouteProps) => Metadata | Promise<Metadata>)
      | undefined;
    const base = typeof generate === "function" ? await generate(props) : (routeModule.metadata ?? {});
    const resolvedPath = resolveRouteTemplate(fallbackPath, (await props.params) ?? {});
    const arabicPath = canonicalToPath(base.alternates?.canonical) ?? resolvedPath;
    // A page whose row carries its own English title says so, and that title wins. The
    // slug-derived name below is only for the pages that have none: on /videos/<slug> the slug is
    // opaque, so the derivation answered "Video" for every film until the row was asked.
    const rowTitle = await (routeModule as RouteModuleWithEnglishTitle).englishTitle?.(props);
    const titled = rowTitle && rowTitle.trim() ? { ...base, title: rowTitle.trim() } : base;
    return withEnglishCanonical(englishTitleFor(arabicPath, titled) as Metadata, resolvedPath);
  };
}

/**
 * Wrap an Arabic page so it renders English. The locale comes from the URL tree,
 * not from headers or cookies, which keeps the English page cacheable.
 */
export function withEnglishLocale<Props extends object>(
  Page: (props: Props) => unknown,
) {
  // Render the Arabic page as an element, not a direct call: some pages are client
  // components and cannot be invoked from the server. The locale is written before
  // React renders the child, so everything below sees "en".
  return function EnglishPage(props: Props) {
    setRequestLocale("en");
    return createElement(Page as unknown as ComponentType<Props>, props);
  };
}
