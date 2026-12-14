export type StoryCategory = "prophets" | "sahaba" | "documentaries" | "history";

export interface StorySourceReference {
  label: string;
  url: string;
  type: "quran" | "hadith" | "history";
}
export interface Story {
  id: string;
  slug: string;
  title: string;
  summary?: string;
  content?: string;
  category: StoryCategory;
  metadata?: Record<string, unknown>;
  primarySources?: StorySourceReference[];
  published?: boolean;
  createdAt?: string;
  updatedAt?: string;
}

/**
 * The stored category is an English slug, and some rows carry values from the older
 * free-text vocabulary (`psychological`, `historical`, ...). An Arabic reader should not
 * meet the slug raw, so both the index and the story page read the label from here.
 */
export const STORY_CATEGORY_LABELS: Record<string, string> = {
  psychological: 'نفسي',
  historical: 'تاريخي',
  quranic: 'قرآني',
  prophetic: 'نبوي',
  moral: 'أخلاقي',
  family: 'أسري',
  children: 'للأطفال',
};

/** A label for any stored category: the mapped Arabic name, else a neutral word. */
export function storyCategoryLabel(category: string | null | undefined, fallback = 'قصة'): string {
  if (!category) return fallback;
  return STORY_CATEGORY_LABELS[category] ?? fallback;
}
