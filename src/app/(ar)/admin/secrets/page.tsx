export const dynamic = "force-dynamic";

import type { Metadata } from "next";

import { Container } from "@/components/ui/container";
import { requireAdminPermission } from "@/features/admin/services/admin";
import { secretsByGroup } from "@/lib/secrets/secret-registry";
import {
  VAULT_KEY_ENV,
} from "@/lib/secrets/secret-crypto";
import { masterKeyStatus } from "@/lib/secrets/master-key";
import { secretStatuses } from "@/features/admin/services/secret-vault";
import { recentSyncRuns } from "@/lib/secrets/secret-sync";
import { AdminPageHeader } from "@/features/admin/components/ui/admin-page-header";
import {
  clearSecretAction,
  resealAction,
  resealUnderPreviousKeyAction,
  saveSecretAction,
  syncSecretsAction,
  testSecretAction,
} from "./actions";

export const metadata: Metadata = { title: "متغيرات التشغيل والأسرار | الأدمن" };

const ARABIC_DIGITS = ["٠", "١", "٢", "٣", "٤", "٥", "٦", "٧", "٨", "٩"];

function toArabicDigits(value: string | number): string {
  return String(value).replace(/[0-9]/g, (digit) => ARABIC_DIGITS[Number(digit)]);
}

// A formatter is built once, not once per call. This page formats two dates for each of the
// seventy-five secrets, so constructing one here was roughly a hundred and fifty ICU formatter
// constructions per request for output that never differs. Same options, same parts, same text.
const DATE_PARTS = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Africa/Cairo",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
});

function formatDate(value: string | null): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  const parts = DATE_PARTS.formatToParts(date);
  const pick = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  return toArabicDigits(`${pick("year")}-${pick("month")}-${pick("day")} ${pick("hour")}:${pick("minute")}`);
}

const SOURCE_LABEL: Record<string, { text: string; className: string }> = {
  stored: { text: "مشفر في الخزنة", className: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30" },
  environment: { text: "من بيئة الاستضافة", className: "bg-sky-500/15 text-sky-300 border-sky-500/30" },
  missing: { text: "غير موجود", className: "bg-rose-500/15 text-rose-300 border-rose-500/30" },
};

export default async function AdminSecretsPage({
  searchParams,
}: {
  searchParams: Promise<{ notice?: string; tone?: string }>;
}) {
  await requireAdminPermission("settings.read");
  const [{ notice, tone }, statuses, key, runs] = await Promise.all([
    searchParams,
    secretStatuses(),
    masterKeyStatus(),
    recentSyncRuns(3),
  ]);
  const groups = secretsByGroup();
  // Looked up per entry rather than scanned per entry: seventy-five entries against seventy-five
  // statuses was five and a half thousand comparisons on every render.
  const statusByKey = new Map(statuses.map((status) => [status.key, status] as const));
  const missing = statuses.filter((status) => status.source === "missing");
  const requiredMissing = missing.filter((status) => status.required);
  const requiredCount = statuses.filter((status) => status.required).length;
  const stored = statuses.filter((status) => status.source === "stored");
  const keyPresent = key.source !== "none";
  const lastRun = runs[0] ?? null;

  return (
    <Container className="space-y-8 py-10 text-right" dir="rtl">
      <AdminPageHeader
  eyebrow={<>إعدادات الإدارة</>}
        title="متغيرات التشغيل والأسرار"
        description={<>كل متغير يقرأه التطبيق، في مكان واحد. القيم تُحفظ مشفرة بمفتاح AES-256-GCM، وللمفتاح نفسه نسخة مختومة داخل
          قاعدة البيانات حتى لا يضيع المخزون عند تغيير الاستضافة. تُقرأ القيم تلقائيًا عند التشغيل، ولا تُعرض مرة أخرى
          بعد الحفظ، ولا تُكتب في السجلات أو رسائل الخطأ.</>}
      />

      {notice ? (
        <p
          className={`rounded-2xl border px-4 py-3 text-sm ${
            tone === "error"
              ? "border-rose-500/40 bg-rose-500/10 text-rose-200"
              : "border-emerald-500/40 bg-emerald-500/10 text-brand-cream/60"
          }`}
        >
          {notice}
        </p>
      ) : null}

      {!keyPresent ? (
        <section className="space-y-2 rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm leading-7 text-brand-cream/60">
          <p className="font-bold">التخزين المشفر غير مفعّل بعد.</p>
          <p>
            المفتاح <code className="rounded bg-black/30 px-1">{VAULT_KEY_ENV}</code> غير موجود في بيئة الاستضافة، ولا
            توجد نسخة مختومة تُفتح بمفتاح الخدمة الحالي. لن يُحفظ أي سر بصورة مقروءة أبدًا: الشاشة تعمل للقراءة
            والاختبار، وتُرفض الكتابة حتى يتوفر المفتاح.
          </p>
        </section>
      ) : null}

      <section className="grid gap-3 sm:grid-cols-3">
        {[
          { label: "إجمالي المتغيرات", value: statuses.length, note: `${requiredCount} منها مطلوبة` },
          { label: "محفوظة مشفرة", value: stored.length, note: "نسخة داخل الخزنة" },
          {
            label: "غير موجودة",
            value: missing.length,
            // العدد وحده كان يُقرأ كإنذار: خمسون من خمسة وسبعين «غير موجودة»، ومعظمها
            // تكاملات اختيارية. المطلوب منها يُقال صراحةً، فإن غاب واحد مطلوب ظهر هنا.
            note: `${requiredMissing.length} منها مطلوبة`,
          },
        ].map((card) => (
          <div key={card.label} className="rounded-2xl border border-brand-gold/20 bg-brand-gold/5 p-4">
            <p className="text-xs text-brand-cream/50">{card.label}</p>
            <p className="mt-1 text-2xl font-bold text-brand-gold">{toArabicDigits(card.value)}</p>
            <p className="mt-1 text-[11px] text-brand-cream/45">{card.note}</p>
          </div>
        ))}
      </section>

      <section className="grid gap-3 lg:grid-cols-2">
        <div className="space-y-2 rounded-2xl border border-brand-gold/20 bg-black/20 p-4 text-sm leading-7 text-brand-cream/60">
          <p className="font-bold text-brand-gold">مفتاح الخزنة</p>
          <p>
            {key.source === "environment"
              ? "المفتاح موجود في بيئة الاستضافة، وهو المصدر الأول."
              : key.source === "sealed"
                ? "المفتاح غير موجود في بيئة الاستضافة، وفتحنا النسخة المختومة من قاعدة البيانات. هذا هو الوضع الذي يجعل المخزون يصمد بعد تغيير الاستضافة."
                : "لا يوجد مفتاح متاح الآن، فلا يمكن قراءة أي قيمة مخزنة أو كتابة قيمة جديدة."}
          </p>
          {key.sealedAt ? <p className="text-xs text-brand-cream/40">تاريخ ختم النسخة: {formatDate(key.sealedAt)}</p> : null}
          {key.sealedProjectRef ? (
            <p className="text-xs text-brand-cream/40" dir="ltr">
              sealed under project {key.sealedProjectRef}
              {key.sealedKeyFingerprint ? ` · key ${key.sealedKeyFingerprint}` : ""}
              {key.currentProjectRef ? ` · current project ${key.currentProjectRef}` : ""}
            </p>
          ) : null}
          {key.reason ? <p className="text-xs text-amber-300/80">{key.reason}</p> : null}
          {key.projectMatches === false || key.fingerprintMatches === false ? (
            <p className="text-xs text-amber-300/80">
              الختم لا يخص هذا المشروع أو هذا المفتاح. إن كنت نقلت المشروع، أعِد الختم بمفتاح الخدمة السابق أدناه: نفس المفتاح
              الرئيسي يُعاد لفّه تحت المفتاح الجديد، وكل القيم المخزنة تُفتح كما هي.
            </p>
          ) : null}
          {key.envConfigured && !key.sealedAt ? (
            <form action={resealAction}>
              <button
                type="submit"
                className="rounded-xl border border-brand-gold/40 bg-brand-gold/15 px-4 py-2 text-sm font-bold text-brand-gold"
              >
                ختم نسخة من المفتاح داخل قاعدة البيانات
              </button>
            </form>
          ) : null}
          <form action={resealUnderPreviousKeyAction} className="flex flex-wrap items-end gap-2 border-t border-brand-gold/10 pt-3">
            <label className="flex-1 text-xs text-brand-cream/50">
              إعادة الختم بعد نقل المشروع: مفتاح الخدمة السابق
              <input
                type="password"
                name="previousKey"
                autoComplete="off"
                dir="ltr"
                className="mt-1 w-full rounded-xl border border-brand-gold/20 bg-black/40 px-3 py-2 font-mono text-sm text-brand-cream outline-none focus:border-brand-gold/60"
                placeholder="••••••••"
              />
            </label>
            <button
              type="submit"
              className="rounded-xl border border-brand-cream/20 px-4 py-2 text-sm text-brand-cream/70"
            >
              إعادة الختم
            </button>
          </form>
          <p className="text-xs text-brand-cream/40">
            المفتاح السابق يُستخدم في الذاكرة فقط، ولا يُحفظ ولا يُكتب في السجل. وإن ضاع المشروع القديم ومفتاحه، فالنسخة
            المحفوظة من المفتاح الرئيسي عندك هي الطريق الوحيد.
          </p>
        </div>

        <div className="space-y-2 rounded-2xl border border-brand-gold/20 bg-black/20 p-4 text-sm leading-7 text-brand-cream/60">
          <p className="font-bold text-brand-gold">المزامنة من بيئة الاستضافة</p>
          <p>
            تعمل تلقائيًا عند تسجيل دخولك، وتنسخ كل متغير موجود في البيئة وليس له قيمة محفوظة. لا تستبدل قيمة محفوظة
            أبدًا، فلا تلغي تدويرًا قمت به.
          </p>
          {lastRun ? (
            <p className="text-xs text-brand-cream/40">
              آخر مزامنة: {formatDate(lastRun.ran_at)} · أُضيف {toArabicDigits(lastRun.stored_keys.length)} · موجود
              سابقًا {toArabicDigits(lastRun.skipped_count)}
              {lastRun.blocked_reason ? ` · تعذرت: ${lastRun.blocked_reason}` : ""}
            </p>
          ) : (
            <p className="text-xs text-brand-cream/40">لم تُسجّل مزامنة بعد.</p>
          )}
          <form action={syncSecretsAction}>
            <button
              type="submit"
              disabled={!keyPresent}
              className="rounded-xl border border-brand-gold/40 bg-brand-gold/15 px-4 py-2 text-sm font-bold text-brand-gold disabled:opacity-40"
            >
              مزامنة الآن
            </button>
          </form>
        </div>
      </section>

      <section className="space-y-3 rounded-2xl border border-rose-500/30 bg-rose-500/5 p-4 text-sm leading-7 text-brand-cream/70">
        <h2 className="text-lg font-bold text-brand-gold">نسخة احتياطية من كل المفاتيح</h2>
        <p>
          ملف واحد بكل مفتاح حالي، بصيغة بيئة جاهزة للاستخدام. هذه هي النسخة التي تبقى معك لو ضاع الموقع أو الاستضافة أو
          قاعدة البيانات: منها يعاد بناء كل شيء.
        </p>
        <p className="text-rose-200/90">
          الملف يحتوي مفاتيح حيّة. أي شخص أو برنامج يقرأه يستطيع أن يتصرف بصلاحيتك: ينشر، يرفع، يمسح، ويصل إلى قاعدة
          البيانات. احفظه في مدير كلمات مرور، لا في مجلد ولا في محادثة ولا في بريد.
        </p>
        <form action="/api/admin/secrets/export" method="post" className="flex flex-wrap items-end gap-2">
          <label className="flex-1 text-xs text-brand-cream/50">
            كلمة المرور، للتأكيد الآن قبل التصدير
            <input
              type="password"
              name="password"
              autoComplete="current-password"
              dir="ltr"
              className="mt-1 w-full rounded-xl border border-brand-gold/20 bg-black/40 px-3 py-2 font-mono text-sm text-brand-cream outline-none focus:border-brand-gold/60"
              placeholder="••••••••"
            />
          </label>
          <button
            type="submit"
            className="rounded-xl border border-rose-500/40 bg-rose-500/15 px-4 py-2 text-sm font-bold text-rose-200"
          >
            تنزيل النسخة
          </button>
        </form>
        <p className="text-xs text-brand-cream/40">
          الجلسة وحدها لا تكفي: يلزم تأكيد الهوية الآن بكلمة المرور، أو بتسجيل دخول حدث خلال خمس دقائق. لا يُحفظ الملف
          على الخادم؛ يُبنى في الذاكرة ويُسلَّم مرة واحدة، ويُسجَّل في السجل أن تصديرًا حدث وعدد المفاتيح فقط، دون أسماء
          ودون قيم.
        </p>
      </section>

      {missing.length > 0 ? (
        <section className="rounded-2xl border border-brand-gold/20 p-4 text-sm leading-7 text-brand-cream/60">
          <p className="font-bold text-brand-gold">ناقص الآن:</p>
          <p className="mt-1 font-mono text-xs text-brand-cream/70">{missing.map((status) => status.key).join(" · ")}</p>
        </section>
      ) : null}

      {groups.map((group) => (
        <section key={group.id} className="space-y-3">
          <h2 className="text-xl font-bold text-brand-gold">{group.label}</h2>
          <div className="space-y-3">
            {group.entries.map((entry) => {
              const status = statusByKey.get(entry.key);
              const source = SOURCE_LABEL[status?.source ?? "missing"];
              return (
                <article
                  key={entry.key}
                  className="space-y-3 rounded-2xl border border-brand-gold/15 bg-black/20 p-4"
                  id={`secret-${entry.key}`}
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-bold text-brand-cream">{entry.label}</h3>
                    <code className="rounded bg-black/40 px-2 py-0.5 text-xs text-brand-cream/60">{entry.key}</code>
                    <span className={`rounded-full border px-2 py-0.5 text-[11px] ${source.className}`}>{source.text}</span>
                    {entry.required ? (
                      <span className="rounded-full border border-brand-gold/30 px-2 py-0.5 text-[11px] text-brand-gold">
                        مطلوب
                      </span>
                    ) : null}
                    {status?.bootstrap ? (
                      <span className="rounded-full border border-sky-500/30 px-2 py-0.5 text-[11px] text-sky-300">
                        يلزم في الاستضافة أيضًا
                      </span>
                    ) : null}
                    {status?.irrecoverable ? (
                      <span className="rounded-full border border-rose-500/30 px-2 py-0.5 text-[11px] text-rose-300">
                        لا يمكن تعويضه
                      </span>
                    ) : null}
                    {entry.publicAtBuild ? (
                      <span className="rounded-full border border-brand-cream/20 px-2 py-0.5 text-[11px] text-brand-cream/50">
                        يُدمج وقت البناء
                      </span>
                    ) : null}
                  </div>
                  <p className="text-sm leading-6 text-brand-cream/50">{entry.description}</p>
                  {entry.operatorOnly ? (
                    <p className="text-[11px] leading-5 text-brand-cream/40">
                      يُقرأ من طرفية المشغّل، لا من التطبيق أثناء العمل؛ فغيابه هنا هو حاله الصحيحة.
                    </p>
                  ) : null}
                  <p className="text-xs text-brand-cream/40">
                    آخر تحديث: {formatDate(status?.updatedAt ?? null)} · آخر اختبار: {formatDate(status?.lastCheckAt ?? null)}
                    {status?.lastCheckOk === null || status?.lastCheckOk === undefined
                      ? ""
                      : status.lastCheckOk
                        ? " · ناجح"
                        : " · فاشل"}
                  </p>
                  {status?.lastCheckMessage ? (
                    <p className={`text-xs ${status.lastCheckOk ? "text-emerald-300/80" : "text-rose-300/80"}`}>
                      {status.lastCheckMessage}
                    </p>
                  ) : null}
                  <div className="flex flex-wrap items-end gap-2">
                    <form action={saveSecretAction} className="flex flex-1 flex-wrap items-end gap-2">
                      <input type="hidden" name="key" value={entry.key} />
                      <label className="flex-1 text-xs text-brand-cream/50">
                        {status?.source === "stored" ? "استبدال القيمة" : "إضافة القيمة"}
                        <input
                          type="password"
                          name="value"
                          autoComplete="new-password"
                          dir="ltr"
                          className="mt-1 w-full rounded-xl border border-brand-gold/20 bg-black/40 px-3 py-2 font-mono text-sm text-brand-cream outline-none focus:border-brand-gold/60"
                          placeholder="••••••••"
                        />
                      </label>
                      <button
                        type="submit"
                        disabled={!keyPresent}
                        className="rounded-xl border border-brand-gold/40 bg-brand-gold/15 px-4 py-2 text-sm font-bold text-brand-gold disabled:opacity-40"
                      >
                        حفظ مشفرًا
                      </button>
                    </form>
                    {entry.testable ? (
                      <form action={testSecretAction}>
                        <input type="hidden" name="key" value={entry.key} />
                        <button
                          type="submit"
                          className="rounded-xl border border-brand-cream/20 px-4 py-2 text-sm text-brand-cream/70"
                        >
                          اختبار الاتصال
                        </button>
                      </form>
                    ) : null}
                    {status?.source === "stored" ? (
                      <form action={clearSecretAction}>
                        <input type="hidden" name="key" value={entry.key} />
                        <button
                          type="submit"
                          className="rounded-xl border border-rose-500/30 px-4 py-2 text-sm text-rose-300"
                        >
                          حذف القيمة المخزنة
                        </button>
                      </form>
                    ) : null}
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      ))}

      <footer className="space-y-2 rounded-2xl border border-brand-gold/20 bg-brand-gold/5 p-4 text-sm leading-7 text-brand-cream/60">
        <p>
          القراءة تلقائية: أي قيمة محفوظة هنا تُستخدم قبل قيمة البيئة، ولو تعذّر فك تشفيرها يرجع التطبيق إلى البيئة
          ويستمر في العمل بدلًا من التوقف.
        </p>
        <p>
          قيمتان لا بد أن تبقى في بيئة الاستضافة لأنهما تُقرأ قبل الوصول إلى الخزنة: عنوان قاعدة البيانات ومفتاح
          الخادم الكامل. وكلاهما موجود في حساب سوبابيس نفسه، فيمكن استعادته من هناك بعد أي تغيير في الاستضافة. بقية
          المتغيرات يمكن أن تعيش كلها هنا.
        </p>
        <p>
          مفتاح الخزنة لا يُحفظ داخل الخزنة. تُحفظ منه نسخة مختومة في قاعدة البيانات، مفتاحها مشتق من مفتاح الخدمة،
          فتبقى القيم مقروءة حتى لو اختفى مفتاح الاستضافة.
        </p>
        <p>لا تُعرض أي قيمة في هذه الشاشة، ولا في سجلات الخادم، ولا في رسائل الخطأ.</p>
      </footer>
    </Container>
  );
}
