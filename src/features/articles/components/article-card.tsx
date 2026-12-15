import Image from "next/image";
import { Card } from "@/components/ui/card";
import { LocaleLink as Link } from "@/components/layout/locale-link";
import { articleCoverFor } from "@/features/articles/services/article-cover";
import type { Article } from "@/features/articles/types/articles";

/**
 * One article, as a card.
 *
 * Extracted so the library index and the shelf pages render the same card rather than two copies
 * that drift. The cover falls back to a derived clay scene because articles have no stored image,
 * and there is no view badge because nothing in the platform increments `views` - a badge that
 * always reads zero is worse than no badge.
 */
export function ArticleCard({ article }: { article: Article }) {
  return (
    <Link href={`/library/${article.slug}`}>
      <Card className="h-full flex flex-col hover:border-brand-gold/50 transition-colors">
        <div className="relative w-full h-40 bg-brand-gold/10 rounded-t-xl overflow-hidden">
          <Image
            src={article.featuredImageUrl || articleCoverFor({ slug: article.slug, tags: article.tags, titleAr: article.title })}
            alt={article.featuredImageUrl ? article.title : ""}
            fill
            sizes="(max-width: 768px) 100vw, (max-width: 1280px) 50vw, 33vw"
            className="object-cover"
          />
        </div>
        <div className="p-5 space-y-3 flex-1 flex flex-col">
          <h2 className="text-lg font-bold text-brand-gold leading-snug">{article.title}</h2>
          {article.summary && (
            <p className="text-brand-cream/70 text-sm leading-relaxed line-clamp-3 flex-1">{article.summary}</p>
          )}
          <div className="flex items-center justify-between text-xs text-brand-cream/50 pt-3 border-t border-brand-gold/10">
            {article.author && <span>{article.author}</span>}
          </div>
        </div>
      </Card>
    </Link>
  );
}
