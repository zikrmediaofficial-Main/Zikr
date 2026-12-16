"use client";

import { useEffect, useState } from "react";
import type { AuthChangeEvent, Session } from "@supabase/supabase-js";
import { LocaleLink as Link } from "@/components/layout/locale-link";
import { useLanguage } from "@/components/layout/language-provider";
import { t } from "@/lib/i18n/messages";
import { usePathname, useRouter } from "next/navigation";
import { loginHrefFor } from "@/lib/auth/login-path";
import { createClient } from "@/lib/supabase/client";
import {
  getFavoriteHref,
  type FavoriteItemType,
} from "@/features/favorites/services/favorite-links";
import { Container } from "@/components/ui/container";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { SectionHeader } from "@/components/ui/section-header";

type Favorite = {
  id: string;
  item_type: FavoriteItemType;
  item_ref: string;
  created_at: string;
};

const TYPE_LABELS: Record<FavoriteItemType, { ar: string; en: string }> = {
  quran: { ar: "القرآن الكريم", en: "Quran" },
  hadith: { ar: "الحديث الشريف", en: "Hadith" },
  story: { ar: "القصص", en: "Stories" },
  scholar: { ar: "العلماء", en: "Scholars" },
  dua: { ar: "الأدعية", en: "Supplications" },
};

function formatRef(type: string, ref: string, isEnglish: boolean) {
  if (type === "quran") {
    const clean = ref.replace("quran:", "");
    const [surah, ayah] = clean.split(":");
    if (isEnglish) return ayah ? `Surah ${surah}, ayah ${ayah}` : `Surah ${surah}`;
    return ayah ? `سورة ${surah} — آية ${ayah}` : `سورة ${surah}`;
  }
  return ref.replace(/^\w+:/, "");
}

function Heading() {
  const { locale } = useLanguage();
  return (
    <section className="text-center space-y-4">
      <h1 className="text-4xl font-bold text-brand-gold">{t(locale, "favorites.page.title")}</h1>
      <p className="max-w-2xl mx-auto text-lg leading-8 arabic-muted">
        {t(locale, "favorites.page.intro")}
      </p>
    </section>
  );
}

/**
 * Favorites are per-user, so the page cannot be rendered on the server: the
 * prerendered shell knows nothing about the visitor. This renders the same
 * markup the server component used to, and holds a skeleton until the session
 * resolves so a signed-in visitor never sees the signed-out view first.
 */
export function FavoritesView() {
  const { locale } = useLanguage();
  const router = useRouter();
  const pathname = usePathname() ?? "/favorites";
  // undefined = session not read yet. The shell's AuthStateProvider wraps only the
  // header and drawer, so this view reads the session itself.
  const [userId, setUserId] = useState<string | null | undefined>(undefined);
  const [favorites, setFavorites] = useState<Favorite[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const supabase = createClient();
    let cancelled = false;
    void supabase.auth
      .getSession()
      .then(({ data }: { data: { session: Session | null } }) => {
        if (!cancelled) setUserId(data.session?.user.id ?? null);
      })
      .catch(() => {
        if (!cancelled) setUserId(null);
      });
    const { data: subscription } = supabase.auth.onAuthStateChange((_event: AuthChangeEvent, session: Session | null) => {
      if (!cancelled) setUserId(session?.user.id ?? null);
    });
    return () => {
      cancelled = true;
      subscription.subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (userId === null) {
      // `next` carries the reader's own path, so an English visitor comes back to
      // /en/favorites, and the English tree signs in at /en/auth/login.
      router.replace(loginHrefFor(pathname));
    }
  }, [userId, pathname, router]);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;

    void (async () => {
      try {
        const { data, error } = await createClient()
          .from("favorites")
          .select("id, item_type, item_ref, created_at")
          .eq("user_id", userId)
          .order("created_at", { ascending: false })
          .limit(500);
        if (cancelled) return;
        if (error) throw error;
        setFavorites((data ?? []) as Favorite[]);
      } catch {
        if (!cancelled) setFailed(true);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [userId]);

  if (!userId || favorites === null) {
    return (
      <Container className="py-12 space-y-10" aria-busy="true">
        <Heading />
        <Card className="py-12">
          <div className="mx-auto max-w-md space-y-3" aria-hidden>
            <div className="h-4 w-2/3 mx-auto rounded bg-brand-cream/10 animate-pulse" />
            <div className="h-4 w-1/2 mx-auto rounded bg-brand-cream/10 animate-pulse" />
          </div>
        </Card>
      </Container>
    );
  }

  if (failed) {
    return (
      <Container className="py-12 space-y-10">
        <Heading />
        <Card className="text-center py-12 space-y-4">
          <h2 className="text-2xl text-brand-gold">{locale === "en" ? "Your favourites could not be loaded" : "تعذّر تحميل المفضلة"}</h2>
          <p className="arabic-muted max-w-md mx-auto leading-7">
            {locale === "en"
              ? "Something went wrong while fetching your saved items. Reload the page to try again."
              : "حدث خطأ أثناء جلب العناصر المحفوظة. أعد تحميل الصفحة للمحاولة مرة أخرى."}
          </p>
          <div className="flex justify-center">
            <Button onClick={() => window.location.reload()}>{locale === "en" ? "Try again" : "إعادة المحاولة"}</Button>
          </div>
        </Card>
      </Container>
    );
  }

  const quranFavorites = favorites.filter((f) => f.item_type === "quran");
  const hadithFavorites = favorites.filter((f) => f.item_type === "hadith");
  const storyFavorites = favorites.filter((f) => f.item_type === "story");
  const otherFavorites = favorites.filter(
    (f) => !["quran", "hadith", "story"].includes(f.item_type),
  );

  const getLink = getFavoriteHref;

  const renderGroup = (title: string, subtitle: string, badge: string, items: Favorite[]) => (
    <section className="space-y-4">
      <SectionHeader title={title} subtitle={subtitle} />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {items.map((fav) => (
          <Link href={getLink(fav.item_type, fav.item_ref)} key={fav.id}>
            <Card className="hover:border-brand-gold/50 transition-colors space-y-2">
              <Badge variant="secondary">{badge}</Badge>
              <p className="text-brand-cream text-sm">{formatRef(fav.item_type, fav.item_ref, locale === "en")}</p>
              <p className="text-xs arabic-muted">
                {new Date(fav.created_at).toLocaleDateString(locale === "en" ? "en-GB" : "ar-EG")}
              </p>
            </Card>
          </Link>
        ))}
      </div>
    </section>
  );

  return (
    <Container className="py-12 space-y-10">
      <section className="text-center space-y-4">
        <h1 className="text-4xl font-bold text-brand-gold">{t(locale, "favorites.page.title")}</h1>
        <p className="max-w-2xl mx-auto text-lg leading-8 arabic-muted">
          {t(locale, "favorites.page.intro")}
        </p>
        {favorites.length > 0 && (
          <Badge variant="outline" className="text-lg px-4 py-2">
            {locale === "en" ? `${favorites.length} saved` : `${favorites.length} عنصر محفوظ`}
          </Badge>
        )}
      </section>

      {favorites.length === 0 ? (
        <Card className="text-center py-12 space-y-4">
          <p className="text-5xl text-brand-gold/30" aria-hidden>
            &#9733;
          </p>
          <h2 className="text-2xl text-brand-gold">{locale === "en" ? "Nothing saved yet" : "لا توجد عناصر محفوظة بعد"}</h2>
          <p className="arabic-muted max-w-md mx-auto leading-7">
            {locale === "en"
              ? "Add verses, hadith and stories to your favourites as you browse, and come back to them later."
              : "أضف الآيات والأحاديث والقصص إلى مفضلتك أثناء التصفح للرجوع إليها لاحقاً."}
          </p>
          <div className="flex justify-center gap-3 flex-wrap">
            <Button href="/quran">{locale === "en" ? "Browse the Quran" : "تصفح القرآن"}</Button>
            <Button href="/hadith" variant="secondary">{locale === "en" ? "Browse hadith" : "تصفح الأحاديث"}</Button>
            <Button href="/stories" variant="ghost">{locale === "en" ? "Browse the stories" : "تصفح القصص"}</Button>
          </div>
        </Card>
      ) : (
        <div className="space-y-10">
          {quranFavorites.length > 0 &&
            renderGroup(locale === "en" ? "Quran verses" : "آيات قرآنية", locale === "en" ? `${quranFavorites.length} verses` : `${quranFavorites.length} آية`, locale === "en" ? "Quran" : "القرآن", quranFavorites)}
          {hadithFavorites.length > 0 &&
            renderGroup(locale === "en" ? "Hadith" : "أحاديث", locale === "en" ? `${hadithFavorites.length} hadith` : `${hadithFavorites.length} حديث`, locale === "en" ? "Hadith" : "الحديث", hadithFavorites)}
          {storyFavorites.length > 0 &&
            renderGroup(locale === "en" ? "Stories" : "قصص", locale === "en" ? `${storyFavorites.length} stories` : `${storyFavorites.length} قصة`, locale === "en" ? "Stories" : "القصص", storyFavorites)}
          {otherFavorites.length > 0 && (
            <section className="space-y-4">
              <SectionHeader title={locale === "en" ? "Other items" : "عناصر أخرى"} subtitle={locale === "en" ? `${otherFavorites.length} items` : `${otherFavorites.length} عنصر`} />
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {otherFavorites.map((fav) => (
                  <Link href={getLink(fav.item_type, fav.item_ref)} key={fav.id}>
                    <Card className="hover:border-brand-gold/50 transition-colors space-y-2">
                      <Badge variant="outline">
                        {(TYPE_LABELS[fav.item_type] ? TYPE_LABELS[fav.item_type][locale === "en" ? "en" : "ar"] : undefined) ?? fav.item_type}
                      </Badge>
                      <p className="text-brand-cream text-sm">
                        {formatRef(fav.item_type, fav.item_ref, locale === "en")}
                      </p>
                      <p className="text-xs arabic-muted">
                        {new Date(fav.created_at).toLocaleDateString(locale === "en" ? "en-GB" : "ar-EG")}
                      </p>
                    </Card>
                  </Link>
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </Container>
  );
}
