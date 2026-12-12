import { LocaleLink as Link } from "@/components/layout/locale-link";

import { Container } from "@/components/ui/container";
import { CARRY_LIMIT_OPTIONS } from "@/lib/plans/carry";
import { generatePlan } from "@/lib/plans/generate";
import { getActivePlan } from "@/features/plans/services/plan-store";
import { pageMetadata } from "@/lib/site";

import { completeDayAction, createPlanAction, setCarryLimitAction, setReminderAction } from "./actions";

export const dynamic = "force-dynamic";

export const metadata = pageMetadata({
  title: "خطط الحفظ والورد والختام | ذِكرٌ",
  description: "خطة واحدة تحدد هدفك وسرعتك، وتطلع لك ورد كل يوم: حفظ جزء أو سورة، ورد يومي، أو ختمة كاملة.",
  path: "/wird/plan",
  noindex: true,
});

const AR = ["٠", "١", "٢", "٣", "٤", "٥", "٦", "٧", "٨", "٩"];
const ar = (value: number) => String(value).split("").map((d) => AR[Number(d)] ?? d).join("");

/** A plan date as «٧ ديسمبر», matching the digits the rest of the page uses. */
function formatArabicDate(value: string): string {
  const date = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("ar-EG", { day: "numeric", month: "long", timeZone: "UTC" }).format(date);
}

export default async function PlansPage() {
  const { plan, today, progress, reminderHour, backlog, carryLimit, closedPlan, loggedIn } = await getActivePlan();
  const done = plan?.days.filter((day) => day.status === "done").length ?? 0;
  const total = plan?.days.length ?? 0;
  // A logged-out visitor cannot open a stored plan, so the page shows the
  // shape of one: the first three days of a sixty-day khatm, each linked to
  // its mushaf page exactly as it would be inside an account.
  const sample = generatePlan({ kind: "khatm" }, { kind: "days", days: 60 }, new Date().toISOString().slice(0, 10)).slice(0, 3);

  return (
    <main dir="rtl">
      <Container className="space-y-8 py-10">
        <header className="space-y-3 text-center">
          <h1 className="text-3xl font-bold text-brand-gold">خطط الحفظ والورد والختام</h1>
          <p className="mx-auto max-w-2xl leading-8 text-brand-cream/70">
            اختار هدفك وسرعتك، والموقع يطلّع لك ورد كل يوم، ويتابع اللي خلص، ويرحّل اللي فات.
          </p>
        </header>

        {!loggedIn ? (
          <section className="space-y-5">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {[
                { title: "ختمة المصحف", body: "٦٠٤ صفحة موزّعة على الأيام اللي تختارها، والورد بيتظبط لوحده كل يوم.", badge: "٦٠٤ صفحة" },
                { title: "حفظ جزء", body: "جزء واحد على مدة تحددها، بمراجعة للأجزاء اللي فاتت كل أسبوع.", badge: "٢٠ صفحة" },
                { title: "حفظ سورة", body: "سورة واحدة بالآيات، مع تثبيت اللي حفظته قبل ما تزيد جديد.", badge: "آيات" },
                { title: "ورد يومي", body: "مقدار ثابت كل يوم من المصحف: صفحة أو ربع أو حزب، وبيقفل الدورة لوحده بعد ٦٠٤ صفحة.", badge: "يومي" },
                { title: "خطط الأطفال", body: "آيات قليلة كل يوم بنفس المحرك، والمتابعة من لوحة الوالدين من غير مقارنة ولا عقاب.", badge: "للأطفال" },
              ].map((item) => (
                <article key={item.title} className="rounded-2xl border border-brand-gold/25 bg-white p-5 text-start">
                  <span className="rounded-full bg-brand-gold/10 px-3 py-1 text-xs font-bold text-brand-gold">{item.badge}</span>
                  <h2 className="mt-3 text-lg font-bold text-brand-gold">{item.title}</h2>
                  <p className="mt-2 text-sm leading-7 text-brand-cream/70">{item.body}</p>
                </article>
              ))}
            </div>
            <div className="rounded-2xl border border-brand-gold/25 bg-white p-5">
              <h2 className="text-lg font-bold text-brand-gold">شكل الخطة جوّه الحساب</h2>
              <p className="mt-1 text-sm text-brand-cream/60">
                مثال: ختمة كاملة في ٦٠ يوم. كل يوم بيفتح على صفحته في المصحف.
              </p>
              <ol className="mt-4 space-y-2">
                {sample.map((day) => (
                  <li key={day.index} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-brand-cream/10 px-4 py-3">
                    <span className="text-sm text-brand-cream/70">
                      اليوم {ar(day.index)} · {day.label}
                    </span>
                    <Link
                      href={`/mushaf/${day.page}`}
                      className="inline-flex min-h-9 items-center rounded-full border border-brand-gold/30 px-3 text-xs text-brand-gold transition-colors hover:border-brand-gold hover:bg-brand-gold/10"
                    >
                      صفحة {ar(day.page ?? 1)} ←
                    </Link>
                  </li>
                ))}
              </ol>
            </div>
            <div className="rounded-2xl border border-[#0e4b45]/15 bg-white p-5 text-center">
              <p className="text-sm leading-7 text-brand-cream/70">
                الخطة بتتحفظ على حسابك، عشان تفتحها من أي جهاز وتلاقي ورد اليوم مستني.
              </p>
              <a href="/auth/login" className="mt-3 inline-flex min-h-11 items-center justify-center rounded-full bg-brand-gold px-6 py-3 text-sm font-bold text-black transition hover:bg-[#e1c27d]">
                سجّل الدخول وابدأ خطة
              </a>
            </div>
          </section>
        ) : plan && today ? (
          <section className="space-y-4 rounded-2xl border border-brand-gold/25 bg-white p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-xl font-bold text-brand-gold">{plan.title}</h2>
              <span className="text-sm text-brand-cream/60">
                {ar(done)} من {ar(total)} يوم
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-brand-cream/10">
              <div className="h-full rounded-full bg-brand-gold" style={{ width: `${total ? Math.round((done / total) * 100) : 0}%` }} />
            </div>
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className="rounded-full bg-brand-gold/10 px-3 py-1 text-brand-gold">
                سلسلة الأيام: {ar(progress?.streak ?? 0)}
              </span>
              {backlog && backlog.days > 0 ? (
                <span className="rounded-full border border-[#c98b2e]/40 px-3 py-1 text-[#8a5a12]">
                  متأخر {ar(backlog.days)} يوم · الحد {ar(carryLimit ?? 0)}
                </span>
              ) : null}
              {progress?.milestone ? (
                <span className="rounded-full border border-brand-cream/15 px-3 py-1 text-brand-cream/70">
                  باقي {ar(progress.milestone.remaining)} {today.unit === "page" ? "صفحة" : "آية"} على {progress.milestone.label}
                </span>
              ) : null}
            </div>
            <div className="rounded-xl border border-brand-cream/10 p-4">
              <p className="text-sm text-brand-cream/50">ورد اليوم · {formatArabicDate(today.date)}</p>
              <p className="mt-1 text-lg text-brand-gold">{today.label}</p>
              <p className="text-sm text-brand-cream/60">
                المقدار: {ar(today.amount)} {today.unit === "page" ? "صفحة" : "آية"}
              </p>
              {today.page ? (
                <Link
                  href={`/mushaf/${today.page}`}
                  className="mt-3 inline-flex min-h-10 items-center rounded-full border border-brand-gold/30 px-4 text-sm text-brand-gold transition-colors hover:border-brand-gold hover:bg-brand-gold/10"
                >
                  افتح ورد اليوم في المصحف ← صفحة {ar(today.page)}
                </Link>
              ) : null}
              <form action={completeDayAction} className="mt-3">
                <input type="hidden" name="planId" value={plan.id} />
                <input type="hidden" name="dayIndex" value={today.index} />
                <button type="submit" className="rounded-full bg-brand-gold/15 px-4 py-2 text-sm text-brand-gold hover:bg-brand-gold/25">
                  تم الورد
                </button>
              </form>
            </div>
            <div className="rounded-xl border border-brand-cream/10 p-4">
              <p className="text-sm font-bold text-brand-gold">تذكير الورد</p>
              <p className="mt-1 text-sm leading-7 text-brand-cream/60">
                اختار الساعة اللي تحب تفتكر فيها وردك. الساعة بتتحفظ على خطتك، والإشعار نفسه بيوصل مع إصدار
                التطبيق اللي فيه الإرسال.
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
                      {ar(hour)}:٠٠
                    </option>
                  ))}
                </select>
                <button type="submit" className="min-h-10 rounded-full bg-brand-gold/15 px-4 text-sm text-brand-gold hover:bg-brand-gold/25">
                  احفظ الساعة
                </button>
                {reminderHour !== null ? (
                  <span className="text-sm text-brand-cream/60">المحفوظ حاليًا: {ar(reminderHour)}:٠٠</span>
                ) : null}
              </form>
            </div>
            <div className="rounded-xl border border-brand-cream/10 p-4">
              <p className="text-sm font-bold text-brand-gold">حد التأخير</p>
              <p className="mt-1 text-sm leading-7 text-brand-cream/60">
                اليوم اللي ميتعملش بيتجمّع على اللي بعده. لو التأخير زاد عن الحد اللي تختاره، الخطة بتتقفل لوحدها
                بدل ما تتحوّل لورد مش قادر تخلصه، وتقدر تبدأ خطة جديدة على طول.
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
                      {ar(option)} أيام
                    </option>
                  ))}
                </select>
                <button type="submit" className="min-h-10 rounded-full bg-brand-gold/15 px-4 text-sm text-brand-gold hover:bg-brand-gold/25">
                  احفظ الحد
                </button>
                <span className="text-sm text-brand-cream/60">المحفوظ حاليًا: {ar(carryLimit ?? 7)} أيام</span>
              </form>
            </div>
          </section>
        ) : (
          <section className="rounded-2xl border border-brand-gold/25 bg-white p-6">
            {closedPlan ? (
              <div className="mb-5 rounded-xl border border-[#c98b2e]/40 bg-[#c98b2e]/5 p-4">
                <p className="text-sm font-bold text-[#8a5a12]">الخطة اتقفلت</p>
                <p className="mt-1 text-sm leading-7 text-brand-cream/70">
                  «{closedPlan.title}» وقفت بعد ما التأخير وصل {ar(closedPlan.backlogDays)} يوم، والحد اللي حطيته{" "}
                  {ar(closedPlan.limit)} يوم. خلّصت {ar(closedPlan.doneDays)} من {ar(closedPlan.totalDays)} يوم قبل ما
                  تقف. ابدأ خطة جديدة بمقدار تقدر عليه.
                </p>
              </div>
            ) : null}
            <h2 className="mb-3 text-lg font-bold text-brand-gold">ابدأ خطة</h2>
            <p className="mb-3 text-sm leading-7 text-brand-cream/60">
              خطط الحفظ (جزء أو سورة أو أطفال) بتحط يوم مراجعة بعد كل ٥ أيام، بيعيد نفس المقدار اللي حفظته.
            </p>
            <form action={createPlanAction} className="grid gap-3 sm:grid-cols-2">
              <label className="text-sm text-brand-cream/70">
                الهدف
                <select name="kind" className="mt-1 w-full rounded-lg border border-brand-cream/15 bg-transparent px-3 py-2 text-brand-cream">
                  <option value="khatm" className="bg-white">ختمة المصحف كاملة</option>
                  <option value="juz" className="bg-white">حفظ جزء</option>
                  <option value="surah" className="bg-white">حفظ سورة</option>
                  <option value="wird" className="bg-white">ورد يومي</option>
                  <option value="kids" className="bg-white">خطة أطفال</option>
                </select>
              </label>
              <label className="text-sm text-brand-cream/70">
                رقم الجزء أو السورة (لو اخترت جزء أو سورة)
                <input name="number" type="number" min="1" max="114" defaultValue="1" className="mt-1 w-full rounded-lg border border-brand-cream/15 bg-transparent px-3 py-2 text-brand-cream" />
              </label>
              <label className="text-sm text-brand-cream/70">
                المقدار اليومي (لو اخترت ورد يومي)
                <select name="wird" className="mt-1 w-full rounded-lg border border-brand-cream/15 bg-transparent px-3 py-2 text-brand-cream">
                  <option value="1" className="bg-white">صفحة</option>
                  <option value="5" className="bg-white">ربع (٥ صفحات)</option>
                  <option value="10" className="bg-white">حزب (١٠ صفحات)</option>
                </select>
              </label>
              <label className="text-sm text-brand-cream/70">
                آيات الطفل في اليوم (لو اخترت خطة أطفال)
                <select name="kidsAyahs" className="mt-1 w-full rounded-lg border border-brand-cream/15 bg-transparent px-3 py-2 text-brand-cream">
                  <option value="3" className="bg-white">٣ آيات</option>
                  <option value="5" className="bg-white">٥ آيات</option>
                  <option value="10" className="bg-white">١٠ آيات</option>
                </select>
              </label>
              <label className="text-sm text-brand-cream/70">
                السرعة
                <select name="pace" className="mt-1 w-full rounded-lg border border-brand-cream/15 bg-transparent px-3 py-2 text-brand-cream">
                  <option value="days" className="bg-white">عدد أيام الخطة</option>
                  <option value="pages" className="bg-white">صفحات في اليوم</option>
                </select>
              </label>
              <label className="text-sm text-brand-cream/70">
                القيمة
                <input name="value" type="number" min="1" defaultValue="30" className="mt-1 w-full rounded-lg border border-brand-cream/15 bg-transparent px-3 py-2 text-brand-cream" />
              </label>
              <label className="text-sm text-brand-cream/70">
                تاريخ البداية
                <input name="startDate" type="date" defaultValue={new Date().toISOString().slice(0, 10)} className="mt-1 w-full rounded-lg border border-brand-cream/15 bg-transparent px-3 py-2 text-brand-cream" />
              </label>
              <button type="submit" className="mt-6 h-10 rounded-full bg-brand-gold/20 px-4 text-sm font-bold text-brand-gold hover:bg-brand-gold/30">
                ابدأ الخطة
              </button>
            </form>
          </section>
        )}
      </Container>
    </main>
  );
}
