export const dynamic = "force-dynamic";

import type { Metadata } from "next";

import { Container } from "@/components/ui/container";
import { requireAdminPermission } from "@/features/admin/services/admin";
import { secretsByGroup } from "@/features/admin/config/secret-registry";
import {
  VAULT_KEY_ENV,
} from "@/lib/secrets/secret-crypto";
import { secretStatuses, vaultKeyPresent } from "@/features/admin/services/secret-vault";
import { clearSecretAction, saveSecretAction, testSecretAction } from "./actions";

export const metadata: Metadata = { title: "متغيرات التشغيل والأسرار | الأدمن" };

const ARABIC_DIGITS = ["٠", "١", "٢", "٣", "٤", "٥", "٦", "٧", "٨", "٩"];

function toArabicDigits(value: string | number): string {
  return String(value).replace(/[0-9]/g, (digit) => ARABIC_DIGITS[Number(digit)]);
}

function formatDate(value: string | null): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Cairo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).formatToParts(date);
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
  await requireAdminPermission("settings.manage");
  const [{ notice, tone }, statuses] = await Promise.all([searchParams, secretStatuses()]);
  const groups = secretsByGroup();
  const missing = statuses.filter((status) => status.source === "missing");
  const stored = statuses.filter((status) => status.source === "stored");
  const keyPresent = vaultKeyPresent();

  return (
    <Container className="space-y-8 py-10 text-right" dir="rtl">
      <header className="space-y-3">
        <p className="text-xs tracking-[0.2em] text-brand-cream/30">إعدادات الإدارة</p>
        <h1 className="text-3xl font-bold text-brand-gold">متغيرات التشغيل والأسرار</h1>
        <p className="max-w-4xl text-sm leading-7 text-brand-cream/60">
          كل متغير يقرأه التطبيق، في مكان واحد. القيم تُحفظ مشفرة بمفتاح AES-256-GCM موجود في بيئة الاستضافة وليس في
          قاعدة البيانات، وتُقرأ تلقائيًا عند التشغيل. لا تُعرض القيمة مرة أخرى بعد الحفظ، ولا تُكتب في السجلات أو رسائل
          الخطأ.
        </p>
      </header>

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
            المفتاح <code className="rounded bg-black/30 px-1">{VAULT_KEY_ENV}</code> غير موجود في بيئة الاستضافة، لذلك
            لا يمكن تشفير أي قيمة. لن يُحفظ أي سر بصورة مقروءة أبدًا: الشاشة تعمل للقراءة والاختبار، وتُرفض الكتابة حتى
            يُضاف المفتاح.
          </p>
        </section>
      ) : null}

      <section className="grid gap-3 sm:grid-cols-3">
        {[
          { label: "إجمالي المتغيرات", value: statuses.length },
          { label: "محفوظة مشفرة", value: stored.length },
          { label: "غير موجودة", value: missing.length },
        ].map((card) => (
          <div key={card.label} className="rounded-2xl border border-brand-gold/20 bg-brand-gold/5 p-4">
            <p className="text-xs text-brand-cream/50">{card.label}</p>
            <p className="mt-1 text-2xl font-bold text-brand-gold">{toArabicDigits(card.value)}</p>
          </div>
        ))}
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
              const status = statuses.find((item) => item.key === entry.key);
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
                    {entry.publicAtBuild ? (
                      <span className="rounded-full border border-brand-cream/20 px-2 py-0.5 text-[11px] text-brand-cream/50">
                        يُدمج وقت البناء
                      </span>
                    ) : null}
                  </div>
                  <p className="text-sm leading-6 text-brand-cream/50">{entry.description}</p>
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
          الخادم الكامل. بقية المتغيرات يمكن أن تعيش كلها هنا.
        </p>
        <p>لا تُعرض أي قيمة في هذه الشاشة، ولا في سجلات الخادم، ولا في رسائل الخطأ.</p>
      </footer>
    </Container>
  );
}
