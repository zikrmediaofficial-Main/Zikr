import * as React from "react";
import type { Locale } from "@/lib/i18n";

/**
 * Per-request locale slot, kept free of server-only imports so route helpers and
 * their tests can use it. React.cache scopes it to one render of one request; where
 * React.cache is unavailable (plain Node tests) it degrades to a fresh slot per call.
 */
type Slot = { locale: Locale | null };

const reactCache = (React as unknown as { cache?: <T>(fn: () => T) => () => T }).cache;
const createSlot = (): Slot => ({ locale: null });
const localeSlot: () => Slot = typeof reactCache === "function" ? reactCache(createSlot) : createSlot;

export function setRequestLocale(locale: Locale): void {
  localeSlot().locale = locale;
}

export function readRequestLocaleSlot(): Locale | null {
  return localeSlot().locale;
}
