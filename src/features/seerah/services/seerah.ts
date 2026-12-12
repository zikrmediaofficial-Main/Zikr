import type { Locale } from "@/lib/i18n";

import {
  SEERAH_ERAS,
  SEERAH_SOURCE,
  SEERAH_STAGES,
  type SeerahEra,
  type SeerahEraRow,
  type SeerahStage,
} from "../data";

/** The stages in order, which is the order the book follows. */
export function getSeerahStages(): SeerahStage[] {
  return [...SEERAH_STAGES].sort((a, b) => a.order - b.order);
}

export function getSeerahStage(slug: string): SeerahStage | null {
  return SEERAH_STAGES.find(stage => stage.slug === slug) ?? null;
}

export function getSeerahStagesByEra(era: SeerahEra): SeerahStage[] {
  return getSeerahStages().filter(stage => stage.era === era);
}

/** The stage before and after this one, so a reader can keep walking the timeline. */
export function getSeerahNeighbours(slug: string): {
  previous: SeerahStage | null;
  next: SeerahStage | null;
} {
  const stages = getSeerahStages();
  const index = stages.findIndex(stage => stage.slug === slug);
  if (index === -1) return { previous: null, next: null };
  return {
    previous: stages[index - 1] ?? null,
    next: stages[index + 1] ?? null,
  };
}

export type SeerahStageText = {
  title: string;
  period: string;
  summary: string;
  locator: string | null;
};

/**
 * The stage in the language of the page rendering it.
 *
 * The English copy sits beside the Arabic in the data rather than in the message
 * catalogue, because a stage is a record and not chrome: the two versions have to
 * be read together to stay faithful to each other. The type makes both required,
 * so a new stage cannot be added with only one language.
 */
export function seerahStageText(
  stage: SeerahStage,
  locale: Locale
): SeerahStageText {
  const english = locale === "en";
  return {
    title: english ? stage.titleEn : stage.title,
    period: english ? stage.periodEn : stage.period,
    summary: english ? stage.summaryEn : stage.summary,
    locator: stage.locator
      ? english
        ? (stage.locatorEn ?? stage.locator)
        : stage.locator
      : null,
  };
}

export function seerahEraText(
  era: SeerahEraRow,
  locale: Locale
): { title: string; subtitle: string } {
  const english = locale === "en";
  return {
    title: english ? era.titleEn : era.title,
    subtitle: english ? era.subtitleEn : era.subtitle,
  };
}

export function getSeerahEraTitle(
  era: SeerahEra,
  locale: Locale = "ar"
): string {
  const row = SEERAH_ERAS.find(candidate => candidate.id === era);
  if (!row) return "";
  return locale === "en" ? row.titleEn : row.title;
}

export function seerahAyahNote(
  note: string,
  noteEn: string,
  locale: Locale
): string {
  return locale === "en" ? noteEn : note;
}

export function seerahBattleName(
  battle: { name: string; nameEn: string },
  locale: Locale
): string {
  return locale === "en" ? battle.nameEn : battle.name;
}

export type SeerahSourceText = {
  work: string;
  author: string;
  license: string;
  note: string;
};

export function seerahSourceText(locale: Locale): SeerahSourceText {
  const english = locale === "en";
  return {
    work: english ? SEERAH_SOURCE.workEn : SEERAH_SOURCE.work,
    author: english ? SEERAH_SOURCE.authorEn : SEERAH_SOURCE.author,
    license: english ? SEERAH_SOURCE.licenseEn : SEERAH_SOURCE.license,
    note: english ? SEERAH_SOURCE.noteEn : SEERAH_SOURCE.note,
  };
}

const ARABIC_DIGITS = ["٠", "١", "٢", "٣", "٤", "٥", "٦", "٧", "٨", "٩"];

/** Stage numbers are Arabic-Indic on the Arabic page and Latin on the English one. */
export function seerahNumber(value: number, locale: Locale): string {
  const digits = String(value);
  if (locale === "en") return digits;
  return digits
    .split("")
    .map(digit => ARABIC_DIGITS[Number(digit)] ?? digit)
    .join("");
}

export { SEERAH_ERAS, SEERAH_SOURCE };
export type { SeerahEra, SeerahEraRow, SeerahStage };
