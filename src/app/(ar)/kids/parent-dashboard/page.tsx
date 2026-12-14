"use client";
import { LocaleLink as Link } from "@/components/layout/locale-link";
import { useEffect, useMemo, useState } from "react";
import { Container } from "@/components/ui/container";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/components/layout/language-provider";

type Progress = { xp: number; level: number; total_games: number; total_score: number; total_collectibles: number };
type GameProgress = { gameId: string; bestScore: number; playCount: number };
type KidPlan = {
  id: string;
  kind: string;
  title: string;
  done: number;
  total: number;
  today: { index: number; date: string; amount: number; unit: string; label: string; page?: number } | null;
};
const CONTENT_OPTIONS = [
  { id: "games", label: "الألعاب التعليمية", labelEn: "Learning games", description: "ألعاب آمنة بلا مقارنة عامة.", descriptionEn: "Safe games with no public ranking." },
  { id: "stories", label: "القصص والفيديوهات", labelEn: "Stories and videos", description: "قصص خيالية تربوية ومقاطع مناسبة للعمر.", descriptionEn: "Gentle teaching stories and clips that suit the age." },
  { id: "memorization", label: "الحفظ والتسميع", labelEn: "Memorisation and recitation", description: "خطة قصيرة قابلة للتعديل مع مراجعة.", descriptionEn: "A short plan you can adjust, with review." },
] as const;
const WEEK_PLAN = ["لعبة حروف أو ذاكرة — 10 دقائق", "قراءة قصة قصيرة مع سؤال واحد", "مراجعة دعاء أو سورة محفوظة", "نشاط خير صغير مع الأسرة"];
const WEEK_PLAN_EN = ["A letters or memory game, ten minutes", "Read a short story together and ask one question", "Review a dua or a surah the child has memorised", "One small act of good as a family"];

export default function ParentDashboardPage() {
  const [progress, setProgress] = useState<Progress | null>(null);
  const [games, setGames] = useState<GameProgress[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedAge, setSelectedAge] = useState("6-8");
  const [dailyMinutes, setDailyMinutes] = useState(15);
  const [breakReminderMinutes, setBreakReminderMinutes] = useState(0);
  const [allowed, setAllowed] = useState<Record<string, boolean>>({ games: true, stories: true, memorization: true });
  const [kidPlan, setKidPlan] = useState<KidPlan | null>(null);
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem("zikr-parent-settings") || "{}") as { selectedAge?: string; dailyMinutes?: number; breakReminderMinutes?: number; allowed?: Record<string, boolean> };
      if (saved.selectedAge) setSelectedAge(saved.selectedAge); if (saved.dailyMinutes) setDailyMinutes(saved.dailyMinutes);
      if ([0, 15, 20, 30].includes(saved.breakReminderMinutes ?? -1)) setBreakReminderMinutes(saved.breakReminderMinutes ?? 0); if (saved.allowed) setAllowed(value => ({ ...value, ...saved.allowed }));
    } catch { /* use safe defaults */ }
    Promise.all([fetch("/api/kids/games/progress", { credentials: "include" }), fetch("/api/kids/games/achievements", { credentials: "include" })]).then(async ([response]) => {
      if (response.ok) { const data = await response.json() as { player: Progress; games: GameProgress[] }; setProgress(data.player); setGames(data.games); }
    }).catch(() => undefined).finally(() => setLoading(false));
    fetch("/api/plans/active?audience=kids", { credentials: "include" }).then(async response => {
      if (!response.ok) return;
      const data = await response.json() as { plan: KidPlan | null };
      setKidPlan(data.plan);
    }).catch(() => undefined);
  }, []);
  const save = () => { localStorage.setItem("zikr-parent-settings", JSON.stringify({ selectedAge, dailyMinutes, breakReminderMinutes, allowed })); };
  const totalPlays = useMemo(() => games.reduce((sum, game) => sum + game.playCount, 0), [games]);
  const { isEnglish } = useLanguage();
  const t = (ar: string, en: string) => (isEnglish ? en : ar);
  return <Container className="space-y-6 py-8 sm:py-12" dir={isEnglish ? "ltr" : "rtl"}>
    <header className="space-y-3"><Link href="/kids" className="text-sm text-brand-gold underline underline-offset-4">{t("العودة إلى عالم الأطفال", "Back to ZIKR Kids")}</Link><p className="text-xs font-black tracking-[.2em] text-brand-emerald">{t("للوالدين فقط", "For parents")}</p><h1 className="text-3xl font-black text-brand-gold sm:text-5xl">{t("لوحة متابعة الطفل", "The child progress board")}</h1><p className="max-w-3xl leading-8 text-brand-cream/70">{t("مساحة هادئة لمتابعة التقدم وتنظيم وقت التعلم. لا توجد لوحة ترتيب عامة ولا مقارنة بين الأطفال.", "A calm space to follow progress and plan learning time. There is no public ranking and no comparison between children.")}</p></header>
    <section className="grid gap-3 sm:grid-cols-4"><Stat label={t("المستوى", "Level")} value={progress?.level ?? 1} /><Stat label="XP" value={progress?.xp ?? 0} /><Stat label={t("الجولات", "Rounds")} value={progress?.total_games ?? totalPlays} /><Stat label={t("النجوم", "Stars")} value={progress?.total_collectibles ?? 0} /></section>
    <div className="grid gap-5 lg:grid-cols-[1.1fr_.9fr]">
      <Card className="space-y-5 border-brand-gold/25 bg-brand-gold/[.04] p-5 sm:p-6"><div><h2 className="text-2xl font-black text-brand-gold">{t("خطة هذا الأسبوع", "This week plan")}</h2><p className="mt-2 text-sm leading-7 text-brand-cream/60">{t("اقتراحات قصيرة؛ اختر ما يناسب وقت أسرتكم ولا تجعل الخطة ضغطًا على الطفل.", "Short suggestions. Choose what fits your family time, and do not let the plan become pressure on the child.")}</p></div><ol className="space-y-3">{(isEnglish ? WEEK_PLAN_EN : WEEK_PLAN).map((item, index) => <li key={item} className="flex items-center gap-3 rounded-xl border border-white/10 bg-black/10 p-3"><span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-brand-emerald/20 font-bold text-brand-emerald">{index + 1}</span><span className="text-sm text-brand-cream/80">{item}</span></li>)}</ol><div className="rounded-xl border border-brand-emerald/20 bg-brand-emerald/[.06] p-3 text-sm leading-7 text-brand-cream/70">{t("تذكير: اسأل الطفل ماذا استمتع به، واحتفل بالمحاولة لا بالنتيجة فقط.", "A reminder: ask the child what they enjoyed, and celebrate the attempt, not only the result.")}</div></Card>
      <Card className="space-y-5 p-5 sm:p-6"><h2 className="text-2xl font-black text-brand-gold">{t("إعدادات الطفل", "The child settings")}</h2><label className="block text-sm text-brand-cream/75">{t("الفئة العمرية", "Age group")}<select value={selectedAge} onChange={event => setSelectedAge(event.target.value)} className="mt-2 min-h-11 w-full rounded-xl border border-white/10 bg-black/20 px-3 text-brand-cream"><option value="3-5">{t("3–5 سنوات", "3 to 5 years")}</option><option value="6-8">{t("6–8 سنوات", "6 to 8 years")}</option><option value="9-12">{t("9–12 سنة", "9 to 12 years")}</option><option value="13-15">{t("13–15 سنة", "13 to 15 years")}</option></select></label><label className="block text-sm text-brand-cream/75">{t("الوقت اليومي: ", "Daily time: ")}<strong className="text-brand-gold">{t(`${dailyMinutes} دقيقة`, `${dailyMinutes} minutes`)}</strong><input type="range" min="5" max="45" step="5" value={dailyMinutes} onChange={event => setDailyMinutes(Number(event.target.value))} className="mt-3 w-full accent-brand-gold" /></label><label className="block text-sm text-brand-cream/75">{t("تذكير الاستراحة أثناء اللعب", "Break reminder during play")}<select value={breakReminderMinutes} onChange={event => setBreakReminderMinutes(Number(event.target.value))} className="mt-2 min-h-11 w-full rounded-xl border border-white/10 bg-black/20 px-3 text-brand-cream"><option value={0}>{t("إيقاف التذكير", "No reminder")}</option><option value={15}>{t("كل 15 دقيقة", "Every 15 minutes")}</option><option value={20}>{t("كل 20 دقيقة", "Every 20 minutes")}</option><option value={30}>{t("كل 30 دقيقة", "Every 30 minutes")}</option></select><span className="mt-1 block text-xs leading-5 text-brand-cream/50">{t("يُحفظ هذا الاختيار على الجهاز فقط، ولا يُرسل كبيانات عن الطفل.", "This choice is stored on the device only, and is not sent as data about the child.")}</span></label><Button type="button" onClick={save}>{t("حفظ إعدادات الأسرة", "Save the family settings")}</Button><p className="text-xs leading-6 text-brand-cream/50">{t("تُحفظ هذه التفضيلات على هذا الجهاز، بينما تظهر النتائج المسجلة عند تسجيل الدخول.", "These preferences are stored on this device, while saved results appear once you sign in.")}</p></Card>
    </div>
    <Card className="space-y-4 p-5 sm:p-6"><div><h2 className="text-2xl font-black text-brand-gold">{t("التحكم بالمحتوى", "Content controls")}</h2><p className="mt-2 text-sm text-brand-cream/60">{t("أوقف أي نوع من المحتوى مؤقتًا، ثم احفظ الإعدادات.", "Pause any kind of content, then save the settings.")}</p></div><div className="grid gap-3 md:grid-cols-3">{CONTENT_OPTIONS.map(option => <label key={option.id} className="flex cursor-pointer gap-3 rounded-xl border border-white/10 p-4"><input type="checkbox" checked={allowed[option.id] ?? true} onChange={event => setAllowed(value => ({ ...value, [option.id]: event.target.checked }))} className="mt-1 h-5 w-5 accent-brand-gold" /><span><strong className="block text-brand-cream">{isEnglish ? option.labelEn : option.label}</strong><small className="mt-1 block leading-6 text-brand-cream/55">{isEnglish ? option.descriptionEn : option.description}</small></span></label>)}</div></Card>
    <Card className="p-5"><h2 className="text-2xl font-black text-brand-gold">{t("خطة الحفظ والتسميع", "The memorisation plan")}</h2>{kidPlan ? <div className="mt-4 grid gap-3 sm:grid-cols-3"><Plan title={t("الخطة", "Plan")} value={kidPlan.title} /><Plan title={t("ورد اليوم", "Today portion")} value={kidPlan.today ? kidPlan.today.label : t("خلصت الخطة", "Plan finished")} /><Plan title={t("التقدم", "Progress")} value={`${kidPlan.done} من ${kidPlan.total}`} /></div> : <div className="mt-4 grid gap-3 sm:grid-cols-3"><Plan title={t("هدف اليوم", "Today goal")} value={t("مراجعة 5 دقائق", "Five minutes of review")} /><Plan title={t("التسميع", "Recitation")} value={t("مرّة مع أحد الوالدين", "Once with a parent")} /><Plan title={t("المراجعة", "Review")} value={t("كل 3 أيام", "Every three days")} /></div>}{kidPlan?.today?.page ? <Link href={`/mushaf/${kidPlan.today.page}`} className="mt-4 inline-flex min-h-10 items-center rounded-full border border-brand-gold/30 px-4 text-sm text-brand-gold">{t("افتح ورد الطفل في المصحف، صفحة ", "Open the child portion in the mushaf, page ")}{kidPlan.today.page}</Link> : null}<p className="mt-4 text-sm leading-7 text-brand-cream/60">{kidPlan ? t("الخطة محفوظة على حساب الأسرة، والورد بيتحدّث كل يوم لوحده.", "The plan is saved on the family account, and the portion updates each day by itself.") : t("ابدأ خطة أطفال من صفحة الخطط، وهتلاقي ورد الطفل هنا أول ما تدخل بحساب الأسرة.", "Start a kids plan from the plans page, and the child portion appears here as soon as you sign in to the family account.")}</p></Card>
    <Card className="p-5"><h2 className="text-2xl font-black text-brand-gold">{t("أكثر الألعاب نشاطًا", "Most played games")}</h2>{loading ? <p className="mt-3 text-sm text-brand-cream/60">{t("جاري تحميل التقدم...", "Loading progress...")}</p> : games.length === 0 ? <p className="mt-3 text-sm text-brand-cream/60">{t("سيظهر النشاط هنا بعد أول جولة.", "Activity appears here after the first round.")}</p> : <div className="mt-3 grid gap-2 sm:grid-cols-2">{games.slice(0, 6).map(game => <div key={game.gameId} className="flex justify-between rounded-xl border border-white/10 p-3 text-sm"><span className="text-brand-cream/80">{game.gameId}</span><span className="text-brand-gold">{t(`${game.playCount} جولة`, `${game.playCount} rounds`)}</span></div>)}</div>}</Card>
  </Container>;
}
function Stat({ label, value }: { label: string; value: number }) { return <Card className="p-4 text-center"><p className="text-sm text-brand-cream/55">{label}</p><p className="mt-1 text-3xl font-black text-brand-gold">{value.toLocaleString("ar-SA")}</p></Card>; }
function Plan({ title, value }: { title: string; value: string }) { return <div className="rounded-xl border border-brand-emerald/20 bg-brand-emerald/[.05] p-4"><p className="text-xs text-brand-cream/50">{title}</p><p className="mt-2 font-bold text-brand-cream">{value}</p></div>; }
