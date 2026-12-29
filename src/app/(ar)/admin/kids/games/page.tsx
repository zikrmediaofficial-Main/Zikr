import type { Metadata } from "next";
import { LocaleLink as Link } from "@/components/layout/locale-link";
import { Card } from "@/components/ui/card";
import { Container } from "@/components/ui/container";
import { AdminCard } from "@/features/admin/components/ui/admin-card";
import { AdminTable, type AdminColumn } from "@/features/admin/components/ui/admin-table";
import { requireAdminPermission } from "@/features/admin/services/admin";
import { GAME_REGISTRY } from "@/lib/games/registry";
import { supabaseServerAdminCount, supabaseServerAdminRequest } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

type GameRow = {
  id: string;
  slug: string;
  title_ar: string;
  title_en: string | null;
  genre: string;
  age_min: number;
  age_max: number;
  difficulty: string;
  engine: string;
  published: boolean;
  featured: boolean;
  order_index: number;
  reward_xp: number;
};

const number = (value: number | null) =>
  value === null ? "غير متاح" : value.toLocaleString("ar-EG-u-nu-latn");

export const metadata: Metadata = { title: "الألعاب | الأدمن" };

export default async function KidsGamesPage() {
  await requireAdminPermission("kids.read");

  const [gamesResult, gamesCountResult, levelsResult, publishedCountResult, featuredCountResult] = await Promise.allSettled([
    supabaseServerAdminRequest<GameRow[]>(
      "/rest/v1/kids_games?select=id,slug,title_ar,title_en,genre,age_min,age_max,difficulty,engine,published,featured,order_index,reward_xp&order=order_index.asc&limit=100",
      { method: "GET" },
    ),
    supabaseServerAdminCount("kids_games"),
    supabaseServerAdminCount("kids_game_levels"),
    // Review finding P2: exact counters instead of sample tallies.
    supabaseServerAdminCount("kids_games", { column: "published", value: "true" }),
    supabaseServerAdminCount("kids_games", { column: "featured", value: "true" }),
  ]);

  const games = gamesResult.status === "fulfilled" ? gamesResult.value : [];
  const gamesCount = gamesCountResult.status === "fulfilled" ? gamesCountResult.value : null;
  const levelsCount = levelsResult.status === "fulfilled" ? levelsResult.value : null;
  const runtimeIds = new Set(Object.keys(GAME_REGISTRY));
  const databaseIds = new Set(games.map((game) => game.slug));
  const missingRuntime = games.filter((game) => !runtimeIds.has(game.slug));
  const missingDatabase = [...runtimeIds].filter((id) => !databaseIds.has(id));
  const publishedCount = publishedCountResult.status === "fulfilled" ? publishedCountResult.value : null;
  const featuredCount = featuredCountResult.status === "fulfilled" ? featuredCountResult.value : null;

  const columns: readonly AdminColumn<(typeof games)[number]>[] = [
    {
      key: "title",
      header: "اللعبة",
      className: "min-w-[12rem]",
      render: (game) => (
        <>
          <p className="font-semibold text-brand-cream/90">{game.title_ar}</p>
          <p className="mt-1 text-[11px] text-ink-faint" dir="ltr">
            {game.slug}
          </p>
        </>
      ),
    },
    {
      key: "runtime",
      header: "Runtime",
      break: "keep",
      render: (game) => {
        const runtime = GAME_REGISTRY[game.slug as keyof typeof GAME_REGISTRY];
        return runtime ? (
          <span className="text-emerald-300">
            {runtime.runtimeKind} · v{runtime.version}
          </span>
        ) : (
          <span className="text-amber-300">غير مربوط</span>
        );
      },
    },
    { key: "engine", header: "المحرك", break: "keep", className: "min-w-[7rem] text-brand-cream/65", render: (game) => <span dir="ltr">{game.engine}</span> },
    { key: "age", header: "الفئة العمرية", break: "keep", className: "min-w-[6rem] text-brand-cream/65", render: (game) => <span dir="ltr">{game.age_min}–{game.age_max}</span> },
    { key: "difficulty", header: "الصعوبة", break: "keep", className: "min-w-[6rem] text-brand-cream/65", render: (game) => game.difficulty },
    {
      key: "published",
      header: "النشر",
      break: "keep",
      render: (game) => (game.published ? <span className="text-emerald-300">منشورة</span> : <span className="text-amber-300">مسودة</span>),
    },
    { key: "featured", header: "التمييز", break: "keep", render: (game) => (game.featured ? "مميزة" : "عادية") },
  ];

  return (
    <Container className="space-y-8 py-10 text-right" dir="rtl">
      <header className="space-y-2">
        <Link href="/admin/kids" className="text-xs text-brand-gold/60 hover:text-brand-gold">← مركز الأطفال</Link>
        <p className="mt-4 text-xs tracking-[0.2em] text-ink-faint">KIDS / GAME CATALOGUE</p>
        <h1 className="text-3xl font-bold text-brand-gold">سجل الألعاب وربط التشغيل</h1>
        <p className="max-w-4xl text-sm leading-7 text-brand-cream/55">
          مقارنة سجل الألعاب في قاعدة البيانات بسجل التشغيل الفعلي في التطبيق. هذه الصفحة للرقابة على الاتساق ولا تغيّر الألعاب أو تنشرها.
        </p>
      </header>

      {gamesResult.status === "rejected" && (
        <div role="alert" className="rounded-2xl border border-red-500/25 bg-red-500/10 p-4 text-sm text-brand-cream/60">
          تعذر قراءة سجل الألعاب من Supabase. الأرقام التالية غير متاحة وليست أصفارًا.
        </div>
      )}

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card><p className="text-xs text-brand-cream/40">إجمالي ألعاب قاعدة البيانات</p><p className="mt-2 text-3xl font-bold text-brand-gold">{number(gamesCount)}</p></Card>
        <Card><p className="text-xs text-brand-cream/40">مسارات التشغيل في الكود</p><p className="mt-2 text-3xl font-bold text-sky-200">{number(runtimeIds.size)}</p></Card>
        <Card><p className="text-xs text-brand-cream/40">المستويات المسجلة</p><p className="mt-2 text-3xl font-bold text-emerald-300">{number(levelsCount)}</p></Card>
        <Card><p className="text-xs text-brand-cream/40">منشور / مميز (عدد دقيق)</p><p className="mt-2 text-3xl font-bold text-brand-cream">{publishedCount !== null && featuredCount !== null ? `${number(publishedCount)} / ${number(featuredCount)}` : "غير متاح"}</p></Card>
      </section>

      {gamesResult.status === "fulfilled" && missingRuntime.length > 0 && (
        <div role="alert" className="rounded-2xl border border-amber-400/25 bg-amber-400/5 p-4 text-sm leading-7 text-brand-cream/60">
          <strong>تعارض يحتاج قرارًا:</strong> توجد ألعاب منشورة في قاعدة البيانات بلا Runtime مطابق في GAME_REGISTRY:
          {" "}{missingRuntime.map((game) => `${game.title_ar} (${game.slug})`).join("، ")}.
          لم يتم حذفها أو إخفاؤها.
        </div>
      )}
      {gamesResult.status === "fulfilled" && missingDatabase.length > 0 && (
        <div role="alert" className="rounded-2xl border border-amber-400/25 bg-amber-400/5 p-4 text-sm leading-7 text-brand-cream/60">
          توجد مسارات تشغيل في الكود بلا سجل مقابل في kids_games: {missingDatabase.join("، ")}.
        </div>
      )}

      <section className="flex flex-wrap gap-3">
        <Link href="/admin/kids/levels" className="rounded-xl border border-brand-gold/25 bg-brand-gold/10 px-4 py-2 text-sm font-semibold text-brand-gold">مراجعة المستويات</Link>
        <Link href="/admin/analytics?tab=kids" className="rounded-xl border border-brand-gold/15 px-4 py-2 text-sm text-brand-cream/70">تحليلات الألعاب</Link>
        <Link href="/admin/kids/assets" className="rounded-xl border border-brand-gold/15 px-4 py-2 text-sm text-brand-cream/70">أصول الألعاب</Link>
      </section>

      <AdminCard padded={false}>
        <AdminTable
          rows={games}
          unavailable={gamesResult.status !== "fulfilled"}
          getRowKey={(game) => game.id}
          emptyTitle="لا توجد سجلات ألعاب."
          emptyDescription="تظهر الألعاب هنا بعد تسجيلها في kids_games."
          columns={columns}
        />
        <p className="border-t border-brand-gold/8 px-4 py-3 text-xs text-ink-faint">
          يعرض الجدول آخر 100 سجل مرتبًا حسب order_index؛ المقارنات والتنبيهات تخص هذه العينة. لا يتم تغيير ترتيب
          المستخدم أو حالة النشر من هذه الشاشة.
        </p>
      </AdminCard>
    </Container>
  );
}
