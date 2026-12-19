"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ComponentProps, ReactNode } from "react";

import { hasEnglishMirror, isEnglishPath, localizeHref } from "@/lib/i18n/paths";

type LocaleLinkProps = ComponentProps<typeof Link> & {
  children?: ReactNode;
  /**
   * Send the reader into the Arabic tree whatever the page's language.
   *
   * The English stories pages exist to explain what the Arabic content is, so their link to a
   * story has to land on the Arabic story rather than on the English page about it. Without this
   * the wrapper would localise /stories/<slug> to /en/stories/<slug> - the English page about the
   * same story - and the reader would go round in a circle.
   */
  arabicTree?: boolean;
};

/**
 * A link that stays in the language of the page it is on.
 *
 * The URL owns the language: `/en/...` is English, everything else is Arabic. A link
 * written as `/quran` inside an English page used to send the reader back to Arabic on
 * their next tap, which made English usable for exactly one page. This keeps the reader in
 * the tree they are already in without every call site knowing about locales.
 *
 * Absolute URLs, mailto, tel and hash links pass through untouched.
 */
export function LocaleLink({ href, arabicTree, ...rest }: LocaleLinkProps) {
  const pathname = usePathname();
  const target =
    typeof href === "string" && href.startsWith("/") && !href.startsWith("//")
      ? localizeHref(href, arabicTree ? "ar" : isEnglishPath(pathname) && hasEnglishMirror(href) ? "en" : "ar")
      : href;
  return <Link href={target} {...rest} />;
}
