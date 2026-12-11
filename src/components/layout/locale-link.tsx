"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ComponentProps, ReactNode } from "react";

import { hasEnglishMirror, isEnglishPath, localizePath } from "@/lib/i18n/paths";

type LocaleLinkProps = ComponentProps<typeof Link> & { children?: ReactNode };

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
export function LocaleLink({ href, ...rest }: LocaleLinkProps) {
  const pathname = usePathname();
  const target =
    typeof href === "string" && href.startsWith("/") && !href.startsWith("//")
      ? localizePath(href, isEnglishPath(pathname) && hasEnglishMirror(href) ? "en" : "ar")
      : href;
  return <Link href={target} {...rest} />;
}
