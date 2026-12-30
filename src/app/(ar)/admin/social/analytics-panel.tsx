"use client";

import { Card } from "@/components/ui/card";
import { AdminTable } from "@/features/admin/components/ui/admin-table";
import { formatAdminDate, formatAdminDateTime } from "@/features/admin/lib/format-date";
import type { SocialAnalytics } from "./social-client";

/**
 * The analytics panel, as its own component.
 *
 * It is separate for one reason: a panel boundary can only catch what a child throws. While these
 * reads lived in the screen's own JSX they were evaluated during the screen's render, above the
 * boundary, and a payload with a missing field blanked the whole page. Here the reads happen in a
 * component that renders below the boundary, so a bad value costs this panel and nothing else.
 */
export function SocialAnalyticsPanel({ socialAnalytics }: { socialAnalytics: SocialAnalytics | null }) {
  return (
        <section className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div><h2 className="text-xl font-bold text-brand-gold">تحليلات كل منصة على حدة</h2><p className="text-xs text-brand-cream/45">بيانات من مصادر المنصات الرسمية؛ الأرقام غير المتاحة لا تُعرض كأصفار.</p></div>
            <p className="text-xs text-brand-cream/40">آخر تجميع: {socialAnalytics?.capturedAt ? formatAdminDateTime(socialAnalytics.capturedAt, { locale: "ar-EG" }) : "غير متاح"}</p>
          </div>
          {socialAnalytics ? (
            <>
              <section className="grid gap-3 xl:grid-cols-3">
                {(["youtube","facebook","facebook_reels"] as const).map(platform => {
                  // A platform missing from the payload used to become a card of zeros: zero views,
                  // zero likes, zero comments, zero shares - an all-clear for a platform whose stats were
                  // never collected. The absence stays an absence.
                  const stats = socialAnalytics.platform[platform] ?? null;
                  const title = platform === "youtube" ? "YouTube" : platform === "facebook" ? "Facebook Page" : "Facebook Reels";
                  return <Card key={platform} className="space-y-4">
                    <div className="flex items-center justify-between"><h3 className="font-bold text-brand-gold">{title}</h3><span className="text-xs text-brand-cream/45">{stats ? `${stats.posts} منشور منشور` : "لم تُقرأ إحصاءات هذه المنصة"}</span></div>
                    {stats ? (
                      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                        {([["views","مشاهدات"],["likes","إعجابات"],["comments","تعليقات"],["shares","مشاركات"]] as const).map(([key,label]) => <div key={key} className="rounded-xl border border-brand-gold/10 p-3"><p className="text-[11px] text-brand-cream/45">{label}</p><p className="mt-1 text-lg font-bold tabular-nums text-brand-cream">{stats[key].toLocaleString("ar-EG")}</p></div>)}
                      </div>
                    ) : (
                      <p className="text-xs leading-6 text-amber-200/70">لم تُقرأ إحصاءات هذه المنصة في آخر تجميع، فلا تُعرض أصفارًا. أعد تحميل الصفحة، وإن تكرر تعذر القراءة فافحص اتصال واجهة المنصة.</p>
                    )}
                  </Card>;
                })}
              </section>
              <section className="grid gap-3 md:grid-cols-2">
                <Card className="space-y-3">
                  <h3 className="font-bold text-red-300">جمهور YouTube</h3>
                  <p className="text-sm text-brand-cream/60">{socialAnalytics.audience.youtube.channelName || "القناة"}</p>
                  <div className="grid grid-cols-2 gap-3">
                    {([["subscribers","إجمالي المشتركين"],["subscribersGained","مشتركون جدد · 28 يومًا"],["subscribersLost","مشتركون مفقودون · 28 يومًا"],["views28d","مشاهدات · 28 يومًا"],["likes28d","إعجابات · 28 يومًا"],["comments28d","تعليقات · 28 يومًا"],["shares28d","مشاركات · 28 يومًا"],["watchMinutes28d","دقائق المشاهدة · 28 يومًا"]] as const).map(([key,label]) => { const value = key === "subscribers" ? socialAnalytics.audience.youtube.subscribers : socialAnalytics.audience.youtube[key as keyof typeof socialAnalytics.audience.youtube]; return <div key={key} className="rounded-xl bg-black/15 p-3"><p className="text-[11px] text-brand-cream/45">{label}</p><p className="mt-1 font-bold tabular-nums">{typeof value === "number" ? value.toLocaleString("ar-EG") : "غير متاح"}</p></div>; })}
                  </div>
                </Card>
                <Card className="space-y-3">
                  <h3 className="font-bold text-blue-300">جمهور Facebook</h3>
                  <p className="text-sm text-brand-cream/60">{socialAnalytics.audience.facebook.pageName || "صفحة Facebook"}</p>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="rounded-xl bg-black/15 p-3"><p className="text-xs text-brand-cream/45">المتابعون</p><p className="mt-1 text-xl font-bold">{socialAnalytics.audience.facebook.followers?.toLocaleString("ar-EG") ?? "غير متاح"}</p></div>
                    <div className="rounded-xl bg-black/15 p-3"><p className="text-xs text-brand-cream/45">إعجابات الصفحة</p><p className="mt-1 text-xl font-bold">{socialAnalytics.audience.facebook.pageLikes?.toLocaleString("ar-EG") ?? "غير متاح"}</p></div>
                  </div>
                  <p className="text-xs leading-5 text-brand-cream/45">إحصاءات منشورات Facebook/Reels تظهر بحسب ما تسمح به صلاحيات Meta لكل منشور.</p>
                </Card>
              </section>
              <Card className="space-y-3">
                <div className="flex items-center justify-between gap-2"><h3 className="font-bold text-brand-gold">المنشورات المنشورة والتفاعل لكل منشور</h3><span className="text-xs text-brand-cream/40">آخر {socialAnalytics.posts.length} سجل</span></div>
                {/* An empty table here means no published posts came back, not an unread source: the
                    parent passes null for a failed fetch, and this whole block renders only when the
                    payload arrived. If social-client ever passes an empty object instead of null, the
                    empty state starts claiming a read that did not happen. */}
                <AdminTable
                  rows={socialAnalytics.posts}
                  getRowKey={(post) => `${post.id}-${post.platform}`}
                  emptyTitle="لا توجد منشورات منشورة مسجلة بعد."
                  emptyDescription="يظهر هنا كل منشور نُشر فعلًا، بمشاهداته وتفاعله."
                  columns={[
                    {
                      key: "title",
                      header: "المحتوى",
                      render: (post) => <span className="font-semibold text-brand-cream">{post.title}</span>,
                    },
                    {
                      key: "platform",
                      header: "المنصة",
                      break: "keep",
                      render: (post) => post.platform === "youtube" ? "YouTube" : post.platform === "facebook_reels" ? "Facebook Reels" : "Facebook",
                    },
                    {
                      key: "published",
                      header: "تاريخ النشر",
                      break: "keep",
                      render: (post) => <span className="text-xs text-brand-cream/70">{formatAdminDate(post.publishedAt, { locale: "ar-EG" })}</span>,
                    },
                    { key: "views", header: "مشاهدات", align: "end", render: (post) => <span className="tabular-nums">{post.views?.toLocaleString("ar-EG") ?? "—"}</span> },
                    { key: "likes", header: "إعجابات", align: "end", render: (post) => <span className="tabular-nums">{post.likes?.toLocaleString("ar-EG") ?? "—"}</span> },
                    { key: "comments", header: "تعليقات", align: "end", render: (post) => <span className="tabular-nums">{post.comments?.toLocaleString("ar-EG") ?? "—"}</span> },
                    { key: "shares", header: "مشاركات", align: "end", render: (post) => <span className="tabular-nums">{post.shares?.toLocaleString("ar-EG") ?? "—"}</span> },
                    {
                      key: "link",
                      header: "الرابط",
                      break: "keep",
                      render: (post) => post.url ? <a href={post.url} target="_blank" rel="noreferrer" className="text-brand-gold underline">فتح</a> : "—",
                    },
                  ]}
                />
              </Card>
            </>
          ) : <Card><p className="text-sm text-brand-cream/50">لم تُقرأ تحليلات المنصات في آخر تجميع، فلا تُعرض أصفارًا. أعد تحميل الصفحة، وإن تكرر تعذر القراءة فافحص اتصال واجهات المنصات من صفحة صحة النظام.</p></Card>}
        </section>
  );
}
