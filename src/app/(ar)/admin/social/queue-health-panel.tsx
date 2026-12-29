"use client";

import { Card } from "@/components/ui/card";

/**
 * The per-platform publishing cards, as their own component so a bad payload costs this panel.
 *
 * This is the block that blanked the screen: the API answered platformStats with the analytics shape,
 * the cards read `stats.queued` and called toLocaleString on undefined, and the throw happened during
 * the screen's own render, above the panel boundary. Two things changed here. The reads now happen in
 * a child, below the boundary. And a count that is not a number renders as "—" instead of throwing,
 * because a boundary that fires is still a crash.
 */
type PlatformStats = Record<string, { queued: number; published: number; failed: number }>;

function count(value: unknown, loading: boolean): string {
  if (loading) return "…";
  return typeof value === "number" && Number.isFinite(value) ? value.toLocaleString("ar-EG-u-nu-latn") : "—";
}

export function QueueHealthPanel({
  platformStats,
  loading,
  tiktokLinked,
  lastTikTokPost,
}: {
  platformStats: PlatformStats | null;
  loading: boolean;
  /** true or false only once a payload has said so; null while nothing has been read. */
  tiktokLinked: boolean | null;
  lastTikTokPost: string | null;
}) {
  return (
      <section className="grid gap-3 md:grid-cols-3">
        {(["youtube", "facebook_reels", "facebook"] as const).map(platform => {
          // A missing object is "not read", which is not the same as "nothing published": the first
          // renders as a dash and says unavailable, the second legitimately renders a zero.
          const stats = platformStats?.[platform] ?? null;
          const total = stats ? stats.published + stats.failed : null;
          const successRate = stats && total ? Math.round((stats.published / total) * 100) : null;
          return (
            <Card key={platform}>
              <div className="flex items-center justify-between gap-3">
                <span className="text-sm font-semibold text-brand-gold">
                  {platform === "youtube"
                    ? "YouTube"
                    : platform === "facebook_reels"
                      ? "Facebook Reels"
                      : "Facebook"}
                </span>
                <span className="text-xs text-brand-cream/40">
                  {loading
                    ? "…"
                    : !stats
                      ? "غير متاح"
                      : successRate === null
                        ? "لا توجد نتائج"
                        : `${successRate}% نجاح`}
                </span>
              </div>
              <div className="mt-3 grid grid-cols-3 gap-2 text-center text-xs">
                <div>
                  <b className="block text-lg text-emerald-300">
                    {count(stats?.published, loading)}
                  </b>
                  نُشر
                </div>
                <div>
                  <b className="block text-lg text-sky-300">{count(stats?.queued, loading)}</b>
                  قيد الانتظار
                </div>
                <div>
                  <b className="block text-lg text-red-300">{count(stats?.failed, loading)}</b>
                  فشل
                </div>
              </div>
            </Card>
          );
        })}
        <Card key="tiktok">
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm font-semibold text-brand-gold">TikTok</span>
            {/* Three states, not two. "Not connected" and "not read yet" are different
                sentences, and the second must never borrow the first: it sends the owner to
                re-link an account that was never unlinked. One word for that state, here and
                on the connection card and on the publish line below: جارٍ التحقق. */}
            <span
              className={`rounded-full border px-2 py-0.5 text-[11px] ${
                loading || tiktokLinked === null
                  ? "border-brand-gold/15 bg-black/20 text-brand-cream/45"
                  : tiktokLinked
                    ? "border-emerald-400/20 bg-emerald-400/10 text-emerald-300"
                    : "border-brand-gold/15 bg-brand-gold/10 text-brand-gold"
              }`}
            >
              {loading || tiktokLinked === null
                ? "جارٍ التحقق"
                : tiktokLinked
                  ? "الحساب مربوط"
                  : "الحساب غير مربوط"}
            </span>
          </div>
          <p className="mt-3 text-xs leading-5 text-brand-cream/55">
            ما سيُنشر: نفس الفيديو المعتمد الذي يذهب إلى YouTube وFacebook، بالعنوان والوصف نفسهما.
          </p>
          {/* Scoped to TikTok, and honest about what it knows. It used to read "آخر نشر: لا يوجد
              نشر بعد" before the queue had loaded and after, so a card about one platform told the
              owner that nothing had ever been published anywhere. */}
          <p className="mt-1 text-xs leading-5 text-brand-cream/45">
            {loading
              ? "آخر نشر إلى TikTok: جارٍ التحقق"
              : lastTikTokPost
                ? "آخر نشر إلى TikTok: " + lastTikTokPost
                : "آخر نشر إلى TikTok: لا يوجد بعد"}
          </p>
          <p className="mt-1 text-xs leading-5 text-brand-cream/40">الربط من بطاقة TikTok في قسم الاتصالات أعلاه.</p>
        </Card>
      </section>
  );
}
