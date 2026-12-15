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
}

