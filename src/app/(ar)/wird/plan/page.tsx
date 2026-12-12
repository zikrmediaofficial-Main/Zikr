import { LocaleLink as Link } from "@/components/layout/locale-link";

import { Container } from "@/components/ui/container";
import { CARRY_LIMIT_OPTIONS } from "@/lib/plans/carry";
import { generatePlan } from "@/lib/plans/generate";
import { getActivePlan } from "@/features/plans/services/plan-store";
import { pageMetadata } from "@/lib/site";
import { getRequestLocale } from "@/lib/i18n/server";
import { loginHrefFor } from "@/lib/auth/login-path";
import type { Locale } from "@/lib/i18n";

import { completeDayAction, createPlanAction, setCarryLimitAction, setReminderAction } from "./actions";

export const dynamic = "force-dynamic";

/**
 * Plans is our own copy in both languages. The forms are the part that matters: a field
 * whose label was translated but whose option values changed would post something different
 * to the same action, so every value below is untouched and only the text around it follows
 * the page language.
 */
const copy = {
  ar: {
    metaTitle: "خطط الحفظ والورد والختام | ذِكرٌ",
    metaDescription: "خطة واحدة تحدد هدفك وسرعتك، وتطلع لك ورد كل يوم: حفظ جزء أو سورة، ورد يومي، أو ختمة كاملة.",
    heading: "خطط الحفظ والورد والختام",
    intro: "اختار هدفك وسرعتك، والموقع يطلّع لك ورد كل يوم، ويتابع اللي خلص، ويرحّل اللي فات.",
    samples: [
      { title: "ختمة المصحف", body: "٦٠٤ صفحة موزّعة على الأيام اللي تختارها، والورد بيتظبط لوحده كل يوم.", badge: "٦٠٤ صفحة" },
      { title: "حفظ جزء", body: "جزء واحد على مدة تحددها، بمراجعة للأجزاء اللي فاتت كل أسبوع.", badge: "٢٠ صفحة" },
      { title: "حفظ سورة", body: "سورة واحدة بالآيات، مع تثبيت اللي حفظته قبل ما تزيد جديد.", badge: "آيات" },
      { title: "ورد يومي", body: "مقدار ثابت كل يوم من المصحف: صفحة أو ربع أو حزب، وبيقفل الدورة لوحده بعد ٦٠٤ صفحة.", badge: "يومي" },
      { title: "خطط الأطفال", body: "آيات قليلة كل يوم بنفس المحرك، والمتابعة من لوحة الوالدين من غير مقارنة ولا عقاب.", badge: "للأطفال" },
    ],
    shapeTitle: "شكل الخطة جوّه الحساب",
    shapeIntro: "مثال: ختمة كاملة في ٦٠ يوم. كل يوم بيفتح على صفحته في المصحف.",
    dayPrefix: "اليوم",
    pagePrefix: "صفحة",
    savedTitle: "الخطة بتتحفظ على حسابك، عشان تفتحها من أي جهاز وتلاقي ورد اليوم مستني.",
    signInCta: "سجّل الدخول وابدأ خطة",
    progress: (done: string, total: string) => `${done} من ${total} يوم`,
    streak: (value: string) => `سلسلة الأيام: ${value}`,
    backlog: (days: string, limit: string) => `متأخر ${days} يوم · الحد ${limit}`,
    milestone: (remaining: string, unit: string, label: string) => `باقي ${remaining} ${unit} على ${label}`,
    unitPage: "صفحة",
    unitAyah: "آية",
    todayTitle: (date: string) => `ورد اليوم · ${date}`,
    amount: (value: string, unit: string) => `المقدار: ${value} ${unit}`,
    openToday: (page: string) => `افتح ورد اليوم في المصحف ← صفحة ${page}`,
    markDone: "تم الورد",
    reminderTitle: "تذكير الورد",
    reminderBody:
      "اختار الساعة اللي تحب تفتكر فيها وردك. الساعة بتتحفظ على خطتك، والإشعار نفسه بيوصل مع إصدار التطبيق اللي فيه الإرسال.",
    saveHour: "احفظ الساعة",
    savedHour: (hour: string) => `المحفوظ حاليًا: ${hour}:٠٠`,
    carryTitle: "حد التأخير",
    carryBody:
      "اليوم اللي ميتعملش بيتجمّع على اللي بعده. لو التأخير زاد عن الحد اللي تختاره، الخطة بتتقفل لوحدها بدل ما تتحوّل لورد مش قادر تخلصه، وتقدر تبدأ خطة جديدة على طول.",
    saveLimit: "احفظ الحد",
    savedLimit: (days: string) => `المحفوظ حاليًا: ${days} أيام`,
    daysOption: (days: string) => `${days} أيام`,
    closedTitle: "الخطة اتقفلت",
    closedBody: (title: string, backlog: string, limit: string, done: string, total: string) =>
      `«${title}» وقفت بعد ما التأخير وصل ${backlog} يوم، والحد اللي حطيته ${limit} يوم. خلّصت ${done} من ${total} يوم قبل ما تقف. ابدأ خطة جديدة بمقدار تقدر عليه.`,
    startTitle: "ابدأ خطة",
    startBody: "خطط الحفظ (جزء أو سورة أو أطفال) بتحط يوم مراجعة بعد كل ٥ أيام، بيعيد نفس المقدار اللي حفظته.",
    fieldGoal: "الهدف",
    goalKhatm: "ختمة المصحف كاملة",
    goalJuz: "حفظ جزء",
    goalSurah: "حفظ سورة",
    goalWird: "ورد يومي",
    goalKids: "خطة أطفال",
    fieldNumber: "رقم الجزء أو السورة (لو اخترت جزء أو سورة)",
    fieldWird: "المقدار اليومي (لو اخترت ورد يومي)",
    wirdPage: "صفحة",
    wirdQuarter: "ربع (٥ صفحات)",
    wirdHizb: "حزب (١٠ صفحات)",
    fieldKids: "آيات الطفل في اليوم (لو اخترت خطة أطفال)",
    kidsAyahs: (count: string) => `${count} آيات`,
    fieldPace: "السرعة",
    paceDays: "عدد أيام الخطة",
    pacePages: "صفحات في اليوم",
    fieldValue: "القيمة",
    fieldStart: "تاريخ البداية",
    startPlan: "ابدأ الخطة",
  },
  en: {
    metaTitle: "Memorisation, Daily Portion and Completion Plans",
    metaDescription:
      "One plan sets your goal and your pace, and gives you each day's portion: memorising a juz or a surah, a daily portion, or a full reading.",
    heading: "Memorisation, daily portion and completion plans",
    intro: "Choose your goal and your pace. The site sets each day's portion, tracks what you finish, and carries over what you miss.",
    samples: [
      { title: "A full reading of the Quran", body: "604 pages spread over the days you choose, with each day's portion worked out for you.", badge: "604 pages" },
      { title: "Memorise a juz", body: "One juz over a period you set, revising the juz you finished the week before.", badge: "20 pages" },
      { title: "Memorise a surah", body: "One surah verse by verse, settling what you have memorised before adding more.", badge: "verses" },
      { title: "A daily portion", body: "A fixed amount each day: a page, a quarter, or a hizb, closing the cycle on its own after 604 pages.", badge: "daily" },
      { title: "Plans for children", body: "A few verses a day on the same engine, followed from the parent dashboard, with no comparison and no punishment.", badge: "for children" },
    ],
    shapeTitle: "What a plan looks like inside an account",
    shapeIntro: "For example: a full reading in 60 days. Each day opens on its own page in the mushaf.",
    dayPrefix: "Day",
    pagePrefix: "page",
    savedTitle: "The plan is kept on your account, so you can open it from any device and find today's portion waiting.",
    signInCta: "Sign in and start a plan",
    progress: (done: string, total: string) => `${done} of ${total} days`,
    streak: (value: string) => `Day streak: ${value}`,
    backlog: (days: string, limit: string) => `${days} days behind · limit ${limit}`,
    milestone: (remaining: string, unit: string, label: string) => `${remaining} ${unit} left to ${label}`,
    unitPage: "pages",
    unitAyah: "verses",
    todayTitle: (date: string) => `Today's portion · ${date}`,
    amount: (value: string, unit: string) => `Amount: ${value} ${unit}`,
    openToday: (page: string) => `Open today's portion in the mushaf → page ${page}`,
    markDone: "Mark as done",
    reminderTitle: "Portion reminder",
    reminderBody:
      "Choose the hour you want to be reminded of your portion. The hour is saved on your plan; the notification itself arrives with the app release that carries sending.",
    saveHour: "Save the hour",
    savedHour: (hour: string) => `Currently saved: ${hour}:00`,
    carryTitle: "Limit on falling behind",
    carryBody:
      "A day you do not finish is carried onto the next one. If the delay passes the limit you choose, the plan closes itself instead of turning into a portion you cannot finish, and you can start a new plan straight away.",
    saveLimit: "Save the limit",
    savedLimit: (days: string) => `Currently saved: ${days} days`,
    daysOption: (days: string) => `${days} days`,
    closedTitle: "The plan was closed",
    closedBody: (title: string, backlog: string, limit: string, done: string, total: string) =>
      `"${title}" stopped once the delay reached ${backlog} days, with your limit at ${limit} days. You finished ${done} of ${total} days before it stopped. Start a new plan with an amount you can keep to.`,
    startTitle: "Start a plan",
    startBody: "A memorisation plan (juz, surah or children) sets a revision day after every five days, repeating the amount you have memorised.",
    fieldGoal: "Goal",
    goalKhatm: "A full reading of the Quran",
    goalJuz: "Memorise a juz",
    goalSurah: "Memorise a surah",
    goalWird: "A daily portion",
    goalKids: "A plan for children",
    fieldNumber: "Juz or surah number (if you chose a juz or a surah)",
    fieldWird: "Daily amount (if you chose a daily portion)",
    wirdPage: "A page",
    wirdQuarter: "A quarter (5 pages)",
    wirdHizb: "A hizb (10 pages)",
    fieldKids: "Verses for the child each day (if you chose a plan for children)",
    kidsAyahs: (count: string) => `${count} verses`,
    fieldPace: "Pace",
    paceDays: "Number of days in the plan",
    pacePages: "Pages per day",
    fieldValue: "Value",
    fieldStart: "Start date",
    startPlan: "Start the plan",
  },
} as const satisfies Record<Locale, unknown>;

const AR_DIGITS = ["٠", "١", "٢", "٣", "٤", "٥", "٦", "٧", "٨", "٩"];
const arabicNumber = (value: number) =>
  String(value).split("").map((digit) => AR_DIGITS[Number(digit)] ?? digit).join("");

export async function generateMetadata() {
  const locale = await getRequestLocale();
  return pageMetadata({
    title: copy[locale].metaTitle,
    description: copy[locale].metaDescription,
    path: "/wird/plan",
    noindex: true,
  });
}

/** A plan date in the page's language, matching the digits the rest of the page uses. */
function formatPlanDate(value: string, locale: Locale): string {
  const date = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat(locale === "en" ? "en-GB" : "ar-EG", {
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  }).format(date);
}

export default async function PlansPage() {
  const locale = await getRequestLocale();
  const text = copy[locale];
  const dir = locale === "en" ? "ltr" : "rtl";
  const digit = locale === "en" ? (value: number) => String(value) : arabicNumber;

  const { plan, today, progress, reminderHour, backlog, carryLimit, closedPlan, loggedIn } = await getActivePlan();
  const done = plan?.days.filter((day) => day.status === "done").length ?? 0;
  const total = plan?.days.length ?? 0;
  // A logged-out visitor cannot open a stored plan, so the page shows the
  // shape of one: the first three days of a sixty-day khatm, each linked to
  // its mushaf page exactly as it would be inside an account.
  const sample = generatePlan({ kind: "khatm" }, { kind: "days", days: 60 }, new Date().toISOString().slice(0, 10)).slice(0, 3);
  const arrow = locale === "en" ? "→" : "←";

  return (
    <main dir={dir}>
      <Container className="space-y-8 py-10">
        <header className="space-y-3 text-center">
          <h1 className="text-3xl font-bold text-brand-gold">{text.heading}</h1>
          <p className="mx-auto max-w-2xl leading-8 text-brand-cream/70">
            {text.intro}
          </p>
        </header>

        {!loggedIn ? (
          <section className="space-y-5">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {text.samples.map((item) => (
                <article key={item.title} className="rounded-2xl border border-brand-gold/25 bg-white p-5 text-start">
                  <span className="rounded-full bg-brand-gold/10 px-3 py-1 text-xs font-bold text-brand-gold">{item.badge}</span>
                  <h2 className="mt-3 text-lg font-bold text-brand-gold">{item.title}</h2>
                  <p className="mt-2 text-sm leading-7 text-brand-cream/70">{item.body}</p>
                </article>
              ))}
            </div>
            <div className="rounded-2xl border border-brand-gold/25 bg-white p-5">
              <h2 className="text-lg font-bold text-brand-gold">{text.shapeTitle}</h2>
              <p className="mt-1 text-sm text-brand-cream/60">
                {text.shapeIntro}
              </p>
              <ol className="mt-4 space-y-2">
                {sample.map((day) => (
                  <li key={day.index} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-brand-cream/10 px-4 py-3">
                    <span className="text-sm text-brand-cream/70">
                      {text.dayPrefix} {digit(day.index)} · {day.label}
                    </span>
                    <Link
                      href={`/mushaf/${day.page}`}
                      className="inline-flex min-h-9 items-center rounded-full border border-brand-gold/30 px-3 text-xs text-brand-gold transition-colors hover:border-brand-gold hover:bg-brand-gold/10"
                    >
                      {text.pagePrefix} {digit(day.page ?? 1)} {arrow}
                    </Link>
                  </li>
                ))}
              </ol>
            </div>
            <div className="rounded-2xl border border-[#0e4b45]/15 bg-white p-5 text-center">
              <p className="text-sm leading-7 text-brand-cream/70">
                {text.savedTitle}
              </p>
              <a href={loginHrefFor("/wird/plan", locale)} className="mt-3 inline-flex min-h-11 items-center justify-center rounded-full bg-brand-gold px-6 py-3 text-sm font-bold text-black transition hover:bg-[#e1c27d]">
                {text.signInCta}
              </a>
            </div>
          </section>
        ) : plan && today ? (
          <section className="space-y-4 rounded-2xl border border-brand-gold/25 bg-white p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-xl font-bold text-brand-gold">{plan.title}</h2>
              <span className="text-sm text-brand-cream/60">
                {text.progress(digit(done), digit(total))}
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-brand-cream/10">
              <div className="h-full rounded-full bg-brand-gold" style={{ width: `${total ? Math.round((done / total) * 100) : 0}%` }} />
            </div>
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className="rounded-full bg-brand-gold/10 px-3 py-1 text-brand-gold">
                {text.streak(digit(progress?.streak ?? 0))}
              </span>
              {backlog && backlog.days > 0 ? (
                <span className="rounded-full border border-[#c98b2e]/40 px-3 py-1 text-[#8a5a12]">
                  {text.backlog(digit(backlog.days), digit(carryLimit ?? 0))}
                </span>
              ) : null}
              {progress?.milestone ? (
                <span className="rounded-full border border-brand-cream/15 px-3 py-1 text-brand-cream/70">
                  {text.milestone(
                    digit(progress.milestone.remaining),
                    today.unit === "page" ? text.unitPage : text.unitAyah,
                    progress.milestone.label,
                  )}
                </span>
              ) : null}
            </div>
            <div className="rounded-xl border border-brand-cream/10 p-4">
              <p className="text-sm text-brand-cream/50">{text.todayTitle(formatPlanDate(today.date, locale))}</p>
              <p className="mt-1 text-lg text-brand-gold">{today.label}</p>
              <p className="text-sm text-brand-cream/60">
                {text.amount(digit(today.amount), today.unit === "page" ? text.unitPage : text.unitAyah)}
              </p>
              {today.page ? (
                <Link
                  href={`/mushaf/${today.page}`}
                  className="mt-3 inline-flex min-h-10 items-center rounded-full border border-brand-gold/30 px-4 text-sm text-brand-gold transition-colors hover:border-brand-gold hover:bg-brand-gold/10"
                >
                  {text.openToday(digit(today.page))}
                </Link>
              ) : null}
              <form action={completeDayAction} className="mt-3">
                <input type="hidden" name="planId" value={plan.id} />
                <input type="hidden" name="dayIndex" value={today.index} />
                <button type="submit" className="rounded-full bg-brand-gold/15 px-4 py-2 text-sm text-brand-gold hover:bg-brand-gold/25">
                  {text.markDone}
                </button>
              </form>
            </div>
            <div className="rounded-xl border border-brand-cream/10 p-4">
              <p className="text-sm font-bold text-brand-gold">{text.reminderTitle}</p>
              <p className="mt-1 text-sm leading-7 text-brand-cream/60">
                {text.reminderBody}
              </p>
              <form action={setReminderAction} className="mt-3 flex flex-wrap items-center gap-2">
                <input type="hidden" name="planId" value={plan.id} />
                <select
                  name="hour"
                  defaultValue={String(reminderHour ?? 20)}
                  className="min-h-10 rounded-lg border border-brand-cream/15 bg-transparent px-3 py-2 text-sm text-brand-cream"
                >
                  {Array.from({ length: 24 }, (_, hour) => (
                    <option key={hour} value={hour} className="bg-white">
                      {digit(hour)}:00
                    </option>
                  ))}
                </select>
                <button type="submit" className="min-h-10 rounded-full bg-brand-gold/15 px-4 text-sm text-brand-gold hover:bg-brand-gold/25">
                  {text.saveHour}
                </button>
                {reminderHour !== null ? (
                  <span className="text-sm text-brand-cream/60">{text.savedHour(digit(reminderHour))}</span>
                ) : null}
              </form>
            </div>
            <div className="rounded-xl border border-brand-cream/10 p-4">
              <p className="text-sm font-bold text-brand-gold">{text.carryTitle}</p>
              <p className="mt-1 text-sm leading-7 text-brand-cream/60">
                {text.carryBody}
              </p>
              <form action={setCarryLimitAction} className="mt-3 flex flex-wrap items-center gap-2">
                <input type="hidden" name="planId" value={plan.id} />
                <select
                  name="limit"
                  defaultValue={String(carryLimit ?? 7)}
                  className="min-h-10 rounded-lg border border-brand-cream/15 bg-transparent px-3 py-2 text-sm text-brand-cream"
                >
                  {CARRY_LIMIT_OPTIONS.map((option) => (
                    <option key={option} value={option} className="bg-white">
                      {text.daysOption(digit(option))}
                    </option>
                  ))}
                </select>
                <button type="submit" className="min-h-10 rounded-full bg-brand-gold/15 px-4 text-sm text-brand-gold hover:bg-brand-gold/25">
                  {text.saveLimit}
                </button>
                <span className="text-sm text-brand-cream/60">{text.savedLimit(digit(carryLimit ?? 7))}</span>
              </form>
            </div>
          </section>
        ) : (
          <section className="rounded-2xl border border-brand-gold/25 bg-white p-6">
            {closedPlan ? (
              <div className="mb-5 rounded-xl border border-[#c98b2e]/40 bg-[#c98b2e]/5 p-4">
                <p className="text-sm font-bold text-[#8a5a12]">{text.closedTitle}</p>
                <p className="mt-1 text-sm leading-7 text-brand-cream/70">
                  {text.closedBody(
                    closedPlan.title,
                    digit(closedPlan.backlogDays),
                    digit(closedPlan.limit),
                    digit(closedPlan.doneDays),
                    digit(closedPlan.totalDays),
                  )}
                </p>
              </div>
            ) : null}
            <h2 className="mb-3 text-lg font-bold text-brand-gold">{text.startTitle}</h2>
            <p className="mb-3 text-sm leading-7 text-brand-cream/60">
              {text.startBody}
            </p>
            <form action={createPlanAction} className="grid gap-3 sm:grid-cols-2">
              <label className="text-sm text-brand-cream/70">
                {text.fieldGoal}
                <select name="kind" className="mt-1 w-full rounded-lg border border-brand-cream/15 bg-transparent px-3 py-2 text-brand-cream">
                  <option value="khatm" className="bg-white">{text.goalKhatm}</option>
                  <option value="juz" className="bg-white">{text.goalJuz}</option>
                  <option value="surah" className="bg-white">{text.goalSurah}</option>
                  <option value="wird" className="bg-white">{text.goalWird}</option>
                  <option value="kids" className="bg-white">{text.goalKids}</option>
                </select>
              </label>
              <label className="text-sm text-brand-cream/70">
                {text.fieldNumber}
                <input name="number" type="number" min="1" max="114" defaultValue="1" className="mt-1 w-full rounded-lg border border-brand-cream/15 bg-transparent px-3 py-2 text-brand-cream" />
              </label>
              <label className="text-sm text-brand-cream/70">
                {text.fieldWird}
                <select name="wird" className="mt-1 w-full rounded-lg border border-brand-cream/15 bg-transparent px-3 py-2 text-brand-cream">
                  <option value="1" className="bg-white">{text.wirdPage}</option>
                  <option value="5" className="bg-white">{text.wirdQuarter}</option>
                  <option value="10" className="bg-white">{text.wirdHizb}</option>
                </select>
              </label>
              <label className="text-sm text-brand-cream/70">
                {text.fieldKids}
                <select name="kidsAyahs" className="mt-1 w-full rounded-lg border border-brand-cream/15 bg-transparent px-3 py-2 text-brand-cream">
                  <option value="3" className="bg-white">{text.kidsAyahs(digit(3))}</option>
                  <option value="5" className="bg-white">{text.kidsAyahs(digit(5))}</option>
                  <option value="10" className="bg-white">{text.kidsAyahs(digit(10))}</option>
                </select>
              </label>
              <label className="text-sm text-brand-cream/70">
                {text.fieldPace}
                <select name="pace" className="mt-1 w-full rounded-lg border border-brand-cream/15 bg-transparent px-3 py-2 text-brand-cream">
                  <option value="days" className="bg-white">{text.paceDays}</option>
                  <option value="pages" className="bg-white">{text.pacePages}</option>
                </select>
              </label>
              <label className="text-sm text-brand-cream/70">
                {text.fieldValue}
                <input name="value" type="number" min="1" defaultValue="30" className="mt-1 w-full rounded-lg border border-brand-cream/15 bg-transparent px-3 py-2 text-brand-cream" />
              </label>
              <label className="text-sm text-brand-cream/70">
                {text.fieldStart}
                <input name="startDate" type="date" defaultValue={new Date().toISOString().slice(0, 10)} className="mt-1 w-full rounded-lg border border-brand-cream/15 bg-transparent px-3 py-2 text-brand-cream" />
              </label>
              <button type="submit" className="mt-6 h-10 rounded-full bg-brand-gold/20 px-4 text-sm font-bold text-brand-gold hover:bg-brand-gold/30">
                {text.startPlan}
              </button>
            </form>
          </section>
        )}
      </Container>
    </main>
  );
}
