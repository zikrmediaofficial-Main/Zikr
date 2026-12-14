export type FeedFamily = "word" | "tale" | "voice" | "question";

export type FeedKind =
  | "ayah"
  | "hadith"
  | "dua"
  | "story"
  | "battle"
  | "recitation"
  | "question"
  | "teaser"
  | "seerah"
  | "prophet";

type Base = {
  id: string;
  kind: FeedKind;
  family: FeedFamily;
  title: string;
  text?: string;
  /** Present when the record has a substantive English field of its own. */
  textEn?: string;
  titleEn?: string;
  sourceEn?: string;
  source: string;
  href?: string;
  external?: boolean;
  scene?: string;
  /** True when the card shows the stored record whole, chain included. */
  isnadKept?: boolean;
  /** The Prophet's words, shown at poster scale. */
  matn?: string;
  /** The chain of transmission, shown whole behind a disclosure. */
  isnad?: string;
  /**
   * The ayah's number within its surah, taken from the record the text came from, never
   * parsed out of the id. The rosette prints it, and a rosette with the wrong number in it
   * is a reference error of exactly the kind this card was fixed for.
   */
  ayahNumber?: number;
};

export type FeedItem =
  | (Base & { kind: "ayah" | "hadith" | "dua" })
  | (Base & { kind: "story" | "battle" | "seerah" | "prophet"; scene: string; period?: string })
  | (Base & { kind: "recitation"; audio: string; pose: string })
  | (Base & {
      kind: "question";
      options: string[];
      correctAnswer: number;
      reason: string;
      sourceUrl?: string;
    })
  | (Base & {
      kind: "teaser";
      poster: string;
      teaserSeconds: number;
      episodeSeconds: number;
    });
