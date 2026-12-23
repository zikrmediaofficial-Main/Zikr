export interface ArticleCategory {
  id: string;
  nameAr: string;
  nameEn: string;
  slug: string;
  icon?: string;
  /** What the shelf covers. Stored on article_categories and rendered by the shelf page. */
  descriptionAr?: string;
  descriptionEn?: string;
}

export interface Article {
  id: string;
  title: string;
  slug: string;
  summary?: string;
  content?: string;
  author?: string;
  featuredImageUrl?: string;
  views: number;
  published: boolean;
  categoryId?: string;
  tags?: string[];
  metadata?: Record<string, unknown>;
  contentLocale?: "ar" | "en";
  createdAt: string;
  /** True when the English body is declared not to exist yet. */
  translationPending?: boolean;
  /**
   * Where this body came from, which decides whether the length floor applies.
   *
   * `committed` - written in this repository and merged through review - is approved by
   * construction and publishes without the floor. `row` came from the database and needs it.
   * See isPublishableEditorialBody in src/lib/content-quality.
   */
  bodyOrigin?: "committed" | "row";
}

