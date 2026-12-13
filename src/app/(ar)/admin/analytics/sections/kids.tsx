import { LocaleLink as Link } from "@/components/layout/locale-link";
import { supabaseServerAdminCount, supabaseServerAdminRequest } from "@/lib/supabase/server";
import { AdminCard, AdminCardGrid } from "@/features/admin/components/ui/admin-card";
import { countLabel } from "@/lib/i18n/arabic-count";
import { AdminEmptyState } from "@/features/admin/components/ui/admin-empty-state";
import { ADMIN_TYPE } from "@/features/admin/components/ui/admin-type";

type ResultRow = {
  game_id: string;
  score: number;
  duration_seconds: number | null;
  completed: boolean | null;
  xp_awarded: number;
  played_at: string;
};

const number = (value: number | null) => (value === null ? "غير متاح" : value.toLocaleString("ar-EG-u-nu-latn"));

function Metric({ label, value, tone = "gold" }: { label: string; value: string; tone?: "gold" | "sky" | "emerald" | "cream" }) {
  const color = tone === "sky" ? "text-sky-200" : tone === "emerald" ? "text-emerald-300" : tone === "cream" ? "text-brand-cream" : "text-brand-gold";
  return (
    <AdminCard>
      <p className={ADMIN_TYPE.meta}>{label}</p>
      <p className={`mt-2 ${ADMIN_TYPE.metric} ${color}`}>{value}</p>
    </AdminCard>
  );
}

/** تبويب «الأطفال»: إحصاءات مجمعة فقط، بلا أسماء أو معرّفات حسابات. */
export async function KidsAnalyticsSection() {
  const [resultsCountResult, playersCountResult, unlockedCountResult, recentResult] = await Promise.allSettled([
    supabaseServerAdminCount("kids_game_results"),
    supabaseServerAdminCount("kids_player_progress"),
    supabaseServerAdminCount("kids_user_achievements"),
    supabaseServerAdminRequest<ResultRow[]>(
      "/rest/v1/kids_game_results?select=game_id,score,duration_seconds,completed,xp_awarded,played_at&order=played_at.desc&limit=300",
      { method: "GET" },
    ),
  ]);

  const resultsCount = resultsCountResult.status === "fulfilled" ? resultsCountResult.value : null;
  const playersCount = playersCountResult.status === "fulfilled" ? playersCountResult.value : null;
  const unlockedCount = unlockedCountResult.status === "fulfilled" ? unlockedCountResult.value : null;
  const recent = recentResult.status === "fulfilled" ? recentResult.value : [];
  const sampleScore = recent.length ? Math.round(recent.reduce((sum, row) => sum + row.score, 0) / recent.length) : null;
  const sampleXp = recent.reduce((sum, row) => sum + row.xp_awarded, 0);
  const completed = recent.filter((row) => row.completed).length;
  const durations = recent.flatMap((row) => (row.duration_seconds === null ? [] : [row.duration_seconds]));
  const averageDuration = durations.length ? Math.round(durations.reduce((sum, value) => sum + value, 0) / durations.length) : null;
  const perGame = new Map<string, number>();
  for (const row of recent) perGame.set(row.game_id, (perGame.get(row.game_id) ?? 0) + 1);
  const games = [...perGame.entries()].sort((a, b) => b[1] - a[1]);

  return (
    <div className="space-y-6">
      <p className={ADMIN_TYPE.body}>
        إحصاءات مجمعة فقط دون عرض أسماء الأطفال أو معرّفات حساباتهم. متوسطات الأداء محسوبة على آخر 300 نتيجة كحد أقصى.{" "}
        <Link href="/admin/kids/games" className="text-brand-gold/70 underline hover:text-brand-gold">سجل الألعاب</Link>
      </p>

      {recentResult.status === "rejected" && (
        <AdminEmptyState
          tone="error"
          title="تعذر قراءة نتائج الألعاب."
          description="بيانات الأداء غير متاحة حاليًا؛ هذه ليست صفرًا."
        />
      )}

      <AdminCardGrid columns={4}>
        <Metric label="نتائج اللعب المسجلة" value={number(resultsCount)} />
        <Metric label="سجلات تقدم اللاعبين" value={number(playersCount)} tone="sky" />
        <Metric label="إنجازات مفتوحة" value={number(unlockedCount)} tone="emerald" />
        <Metric label="متوسط مدة الجولة بالعينة" value={averageDuration === null ? "غير متاح" : `${number(averageDuration)} ثانية`} tone="cream" />
      </AdminCardGrid>

      {resultsCount !== null && resultsCount < 30 && (
        <AdminEmptyState
          tone="unavailable"
          title={`حجم بيانات اللعب الحالي صغير (${countLabel(resultsCount, { one: "نتيجة واحدة", two: "نتيجتان", few: "نتائج", many: "نتيجة" })}).`}
          description="استخدم هذه الشاشة لمراقبة وصول البيانات وسلامة التسجيل، وليس لاستخلاص اتجاهات أو مقارنة أداء الألعاب إحصائيًا حتى تتجمع عينة أكبر."
        />
      )}

      <AdminCardGrid>
        <Metric label="متوسط النقاط في العينة" value={recentResult.status === "fulfilled" ? number(sampleScore) : "غير متاح"} />
        <Metric label="جولات مكتملة في العينة" value={recentResult.status === "fulfilled" ? number(completed) : "غير متاح"} tone="emerald" />
        <Metric label="XP مسجل في العينة" value={recentResult.status === "fulfilled" ? number(sampleXp) : "غير متاح"} tone="sky" />
      </AdminCardGrid>

      <AdminCard title="توزيع آخر النتائج حسب اللعبة" description={`آخر ${countLabel(recent.length, { one: "نتيجة واحدة", two: "نتيجتان", few: "نتائج", many: "نتيجة" })}`}>
        {recentResult.status === "fulfilled" && games.length > 0 ? (
          <div className="space-y-3">
            {games.map(([game, count]) => (
              <div key={game} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4">
                <p className="truncate text-sm text-brand-cream/70" dir="ltr">{game}</p>
                <p className="text-sm font-semibold text-brand-gold">{number(count)}</p>
              </div>
            ))}
          </div>
        ) : (
          <AdminEmptyState
            tone={recentResult.status === "fulfilled" ? "empty" : "unavailable"}
            title={recentResult.status === "fulfilled" ? "لا توجد نتائج مسجلة بعد." : "التوزيع غير متاح بسبب فشل القراءة."}
          />
        )}
      </AdminCard>
    </div>
  );
}
