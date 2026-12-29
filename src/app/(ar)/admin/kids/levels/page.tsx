import type { Metadata } from "next";
import { LocaleLink as Link } from "@/components/layout/locale-link";
import { Card } from "@/components/ui/card";
import { Container } from "@/components/ui/container";
import { AdminCard } from "@/features/admin/components/ui/admin-card";
import { AdminTable, type AdminColumn } from "@/features/admin/components/ui/admin-table";
import { requireAdminPermission } from "@/features/admin/services/admin";
import { supabaseServerAdminCount, supabaseServerAdminRequest } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

type LevelRow = {
  id: string;
  game_id: string;
  level_no: number;
  title_ar: string;
  title_en: string;
  mechanic: string;
  difficulty: string;
  reward_xp: number;
  published: boolean;
  updated_at: string;
};
type GameRow = { id: string; slug: string; title_ar: string };

const displayNumber = (value: number | null) =>
  value === null ? "غير متاح" : value.toLocaleString("ar-EG-u-nu-latn");

export const metadata: Metadata = { title: "المستويات | الأدمن" };

export default async function KidsLevelsPage() {
  await requireAdminPermission("kids.read");

  const [levelsCountResult, questionsCountResult, levelsResult, gamesResult, publishedLevelsResult, quizLevelsResult] = await Promise.allSettled([
    supabaseServerAdminCount("kids_game_levels"),
    supabaseServerAdminCount("kids_game_questions"),
    supabaseServerAdminRequest<LevelRow[]>(
      "/rest/v1/kids_game_levels?select=id,game_id,level_no,title_ar,title_en,mechanic,difficulty,reward_xp,published,updated_at&order=updated_at.desc&limit=100",
      { method: "GET" },
    ),
    supabaseServerAdminRequest<GameRow[]>(
      "/rest/v1/kids_games?select=id,slug,title_ar&limit=100",
      { method: "GET" },
    ),
    // Review finding P2: exact counters instead of sample tallies.
    supabaseServerAdminCount("kids_game_levels", { column: "published", value: "true" }),
    supabaseServerAdminCount("kids_game_levels", { column: "mechanic", value: "quiz" }),
  ]);

  const levelsCount = levelsCountResult.status === "fulfilled" ? levelsCountResult.value : null;
  const questionsCount = questionsCountResult.status === "fulfilled" ? questionsCountResult.value : null;
  const levels = levelsResult.status === "fulfilled" ? levelsResult.value : [];
  const games = gamesResult.status === "fulfilled" ? gamesResult.value : [];
  const gameNames = new Map(games.map((game) => [game.id, game.title_ar]));
  const publishedTotal = publishedLevelsResult.status === "fulfilled" ? publishedLevelsResult.value : null;
  const quizTotal = quizLevelsResult.status === "fulfilled" ? quizLevelsResult.value : null;
  const gamesReadable = gamesResult.status === "fulfilled";

  const columns: readonly AdminColumn<LevelRow>[] = [
    {
      key: "game",
      header: "اللعبة",
      className: "min-w-[7rem]",
      render: (level) =>
        gamesReadable ? (
          gameNames.get(level.game_id) ?? <span className="text-amber-300">لعبة غير معروفة</span>
        ) : (
          <span className="text-brand-cream/45">غير متاح</span>
        ),
    },
    {
      key: "level_no",
      header: "المستوى",
      className: "min-w-[3.5rem] text-brand-cream/65",
      render: (level) => <span dir="ltr">{displayNumber(level.level_no)}</span>,
    },
    {
      key: "title",
      header: "العنوان",
      className: "min-w-[11rem]",
      render: (level) => (
        <>
          <p className="font-semibold text-brand-cream/90">{level.title_ar}</p>
          {level.title_en ? (
            <p className="mt-1 text-[11px] text-ink-faint" dir="ltr">
              {level.title_en}
            </p>
          ) : null}
        </>
      ),
    },
    {
      key: "mechanic",
      header: "Mechanic",
      break: "keep",
      className: "text-brand-cream/65",
      render: (level) => <span dir="ltr">{level.mechanic}</span>,
    },
    { key: "difficulty", header: "الصعوبة", className: "min-w-[4rem] text-brand-cream/65", render: (level) => level.difficulty },
    {
      key: "xp",
      header: "XP",
      className: "min-w-[3rem] text-brand-cream/65",
      render: (level) => <span dir="ltr">{displayNumber(level.reward_xp)}</span>,
    },
    {
      key: "published",
      header: "الحالة",
      className: "min-w-[4.5rem]",
      render: (level) => (level.published ? <span className="text-emerald-300">منشور</span> : <span className="text-amber-300">مسودة</span>),
    },
  ];

  return (
    <Container className="space-y-8 py-10 text-right" dir="rtl">
      <header className="space-y-2">
        <Link href="/admin/kids/games" className="text-xs text-brand-gold/60 hover:text-brand-gold">← سجل الألعاب</Link>
        <p className="mt-4 text-xs tracking-[0.2em] text-ink-faint">KIDS / LEVEL GOVERNANCE</p>
        <h1 className="text-3xl font-bold text-brand-gold">مراقبة المستويات والمحتوى</h1>
        <p className="max-w-4xl text-sm leading-7 text-brand-cream/55">جرد مستويات الألعاب ومراجعة التغطية التعليمية. تعرض القائمة آخر 100 مستوى، بينما أعداد السجلات الإجمالية تُقرأ بصورة منفصلة من قاعدة البيانات.</p>
      </header>

      {(levelsResult.status === "rejected" || gamesResult.status === "rejected") && (
        <div role="alert" className="rounded-2xl border border-red-500/25 bg-red-500/10 p-4 text-sm text-brand-cream/60">تعذر تحميل تفاصيل المستويات أو الألعاب. لن يتم عرض فشل القراءة كقائمة فارغة سليمة.</div>
      )}

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card><p className="text-xs text-brand-cream/40">إجمالي المستويات</p><p className="mt-2 text-3xl font-bold text-brand-gold">{displayNumber(levelsCount)}</p></Card>
        <Card><p className="text-xs text-brand-cream/40">أسئلة مرتبطة بالمستويات</p><p className="mt-2 text-3xl font-bold text-sky-200">{displayNumber(questionsCount)}</p></Card>
        <Card><p className="text-xs text-brand-cream/40">مستويات منشورة (عدد دقيق)</p><p className="mt-2 text-3xl font-bold text-emerald-300">{publishedTotal !== null ? displayNumber(publishedTotal) : "غير متاح"}</p></Card>
        <Card><p className="text-xs text-brand-cream/40">مستويات Mechanic=Quiz (عدد دقيق)</p><p className="mt-2 text-3xl font-bold text-amber-200">{quizTotal !== null ? displayNumber(quizTotal) : "غير متاح"}</p></Card>
      </section>

      {questionsCount === 0 && (
        <div role="alert" className="rounded-2xl border border-amber-400/25 bg-amber-400/5 p-4 text-sm leading-7 text-brand-cream/60">
          جدول kids_game_questions فارغ حاليًا. يجب التأكد من أن ألعاب الاختبارات تقرأ محتواها من مصدر موثق آخر، أو ربط أسئلة المستويات بهذا الجدول قبل الاعتماد على هذه الطبقة.
        </div>
      )}

      <AdminCard
        padded={false}
        title="آخر 100 مستوى"
        description="العرض الأحدث حسب updated_at، وتظهر أسماء الألعاب من سجل kids_games."
      >
        <AdminTable
          rows={levels}
          unavailable={levelsResult.status !== "fulfilled"}
          getRowKey={(level) => level.id}
          emptyTitle="لا توجد مستويات في العينة."
          emptyDescription="تظهر المستويات هنا بعد تسجيلها في kids_game_levels."
          columns={columns}
        />
        <p className="border-t border-brand-gold/8 px-4 py-3 text-xs text-ink-faint">
          يعرض الجدول آخر 100 مستوى فقط؛ الأعداد في البطاقات أعلاه تُقرأ من قاعدة البيانات على كامل الجدول. لا
          تغيّر هذه الشاشة مستوى ولا تنشره.
        </p>
      </AdminCard>
    </Container>
  );
}
