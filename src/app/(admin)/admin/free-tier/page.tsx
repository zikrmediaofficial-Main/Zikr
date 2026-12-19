export const dynamic = "force-dynamic";

import type { Metadata } from "next";
import { Container } from "@/components/ui/container";
import { requireAdminPermission } from "@/features/admin/services/admin";
import { getAdminSettings } from "@/features/admin/services/platform";
import { AdminCard, AdminCardGrid } from "@/features/admin/components/ui/admin-card";
import { AdminTable, type AdminColumn } from "@/features/admin/components/ui/admin-table";
import { BreakableValue } from "@/features/admin/components/ui/breakable-value";
import {
  buildFreeTierRows,
  describeFreeTierLimit,
  freeTierRegistry,
  readUsageMap,
  summarizeFreeTierRows,
  type FreeTierRow,
  type FreeTierState,
} from "@/features/ops/free-tier-budget";

export const metadata: Metadata = { title: "حدود الخطط المجانية | لوحة الإدارة" };

const STATE_LABELS: Record<FreeTierState, string> = {
  ok: "داخل الحد",
  warn: "قريب من الحد",
  critical: "تجاوز الحد",
  unknown: "غير مسجل",
};

const STATE_STYLES: Record<FreeTierState, string> = {
  ok: "border-emerald-500/20 bg-emerald-500/5 text-brand-cream/60",
  warn: "border-amber-500/25 bg-amber-500/10 text-brand-cream/60",
  critical: "border-red-500/30 bg-red-500/10 text-brand-cream/60",
  unknown: "border-brand-gold/10 bg-black/10 text-brand-cream/45",
};

const WINDOW_LABELS: Record<string, string> = {
  second: "لكل ثانية",
  day: "يوميًا",
  week: "أسبوعيًا",
  month: "شهريًا",
  instant: "حد ثابت",
};

function formatNumber(value: number | null): string {
  if (value === null) return "—";
  return Number.isInteger(value) ? String(value) : String(Number(value.toFixed(2)));
}

/**
 * Three different facts used to render as one number, and the reader could not tell them apart:
 *
 *   usage not recorded  -> the used side prints «—» and the state says «غير مسجل» (already true)
 *   limit not configured -> nothing in the registry said so, and a missing limit printed as
 *                           «undefined» or, worse, as a 0 nobody had chosen
 *   limit set to zero    -> printed as a bare 0 next to «من», which reads as "zero capacity" when
 *                           the registry means it as a guard: Gemini is at 0 because
 *                           VIDEO_FREE_ONLY=true, and any usage at all is the breach
 *
 * So the limit prints a phrase, not a number, and a zero says what it is for.
 */
function unitLabel(service: { unit: string; unitAr?: string }): string {
  return service.unitAr ?? service.unit;
}

function formatPercent(value: number | null): string {
  if (value === null) return "—";
  return `${value.toFixed(value < 10 ? 1 : 0)}%`;
}

function UsageBar({ row }: { row: FreeTierRow }) {
  const width = row.percent === null ? 0 : Math.min(100, Math.max(2, row.percent));
  const tone =
    row.state === "critical" ? "bg-red-400/70" : row.state === "warn" ? "bg-amber-400/70" : "bg-emerald-400/60";
  return (
    <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/5" aria-hidden="true">
      <div className={`h-full rounded-full ${row.state === "unknown" ? "bg-white/10" : tone}`} style={{ width: `${width}%` }} />
    </div>
  );
}

export default async function AdminFreeTierPage() {
  await requireAdminPermission("system.manage");

  const settings = await getAdminSettings().catch(() => null);
  const settingsRecord = (settings ?? {}) as Record<string, unknown>;
  const usage = readUsageMap(settingsRecord.free_tier_usage);
  const recordedAt =
    typeof settingsRecord.free_tier_usage_recorded_at === "string" ? settingsRecord.free_tier_usage_recorded_at : null;

  const rows = buildFreeTierRows(usage);
  const totals = summarizeFreeTierRows(rows);
  const attention = rows.filter((row) => row.state === "warn" || row.state === "critical");
  const rules = freeTierRegistry.rules ?? {};

  const columns: readonly AdminColumn<FreeTierRow>[] = [
    {
      key: "service",
      header: "الخدمة",
      className: "min-w-[11rem]",
      render: (row) => (
        <>
          <p className="font-bold text-brand-cream/80">{row.service.labelAr ?? row.service.name}</p>
          <p className="mt-1 text-xs text-ink-faint" dir="ltr">
            <BreakableValue value={row.service.metricAr ?? row.service.metric} boundaries="_." />
          </p>
        </>
      ),
    },
    {
      key: "plan",
      header: "الخطة",
      className: "min-w-[7rem] text-xs text-brand-cream/55",
      render: (row) => (
        <span dir="ltr">
          {row.service.provider} · {row.service.plan}
        </span>
      ),
    },
    {
      // Consumed, limit, window and percentage are one fact: how much of this budget is used. As
      // three columns they squeezed the fallback text to seven lines and every row to 165px, and the
      // table still did not fit its card. As one cell they read in a single glance and the row is
      // half the height.
      key: "usage",
      header: "الاستهلاك",
      className: "min-w-[11rem] text-brand-cream/70",
      render: (row) => (
        <>
          <p className="whitespace-nowrap tabular-nums">
            {formatNumber(row.used)}{" "}
            <span className="text-xs text-ink-faint">
              من {describeFreeTierLimit(row.limit).label} {unitLabel(row.service)}
            </span>
          </p>
          <p className="mt-1 text-xs tabular-nums text-brand-cream/55">
            {formatPercent(row.percent)}
            <span className="text-ink-faint">
              {" · "}
              {WINDOW_LABELS[row.service.window] ?? row.service.window}
              {row.service.selfCap !== undefined ? " · سقفنا الداخلي" : ""}
            </span>
          </p>
          <UsageBar row={row} />
        </>
      ),
    },
    {
      key: "state",
      header: "الحالة",
      className: "min-w-[6rem]",
      render: (row) => (
        <span className={`inline-block rounded-full border px-2 py-1 text-xs ${STATE_STYLES[row.state]}`}>
          {STATE_LABELS[row.state]}
        </span>
      ),
    },
    {
      key: "fallback",
      header: "البديل المجاني",
      className: "min-w-[18rem] text-xs leading-6 text-brand-cream/55",
      // The remedy is guidance written for the person reading this screen, so the Arabic sentence
      // wins and the English original stays as the fallback for a service nobody has translated yet.
      render: (row) => (
        <>
          {row.service.fallbackAr ?? row.service.fallback ?? "—"}
          <a
            href={row.service.source}
            target="_blank"
            rel="noreferrer noopener"
            className="mt-1 block text-brand-gold/60 underline-offset-4 hover:underline"
            dir="ltr"
          >
            المصدر
          </a>
        </>
      ),
    },
  ];

  return (
    <Container className="py-10 space-y-6" dir="rtl">
      <header>
        <p className="text-xs tracking-[0.18em] text-ink-faint">حدود الخطط المجانية</p>
        <h1 className="mt-2 text-3xl font-bold text-brand-gold">ميزانية الخطط المجانية</h1>
        <p className="mt-2 text-sm leading-7 text-brand-cream/50">
          كل خدمة مجانية يعتمد عليها المشروع، بحدها الحقيقي من صفحة المزود، وما استُهلك منها، والبديل المجاني لو وصلت للحد.
          الأرقام هنا لا تُخترع: الخدمة التي لم يُسجَّل استهلاكها تظهر «غير مسجل» حتى تُدخل رقمًا حقيقيًا.
        </p>
      </header>

      {attention.length > 0 && (
        <div
          role="alert"
          className={`rounded-2xl border p-4 text-sm leading-7 ${totals.critical > 0 ? STATE_STYLES.critical : STATE_STYLES.warn}`}
        >
          <p className="font-bold">
            {totals.critical > 0
              ? `${totals.critical} خدمة تجاوزت حدها المجاني`
              : `${totals.warn} خدمة بلغت ${freeTierRegistry.alertThresholdPercent}% من حدها`}
          </p>
          <ul className="mt-2 space-y-1">
            {attention.map((row) => (
              <li key={row.service.id}>
                <span className="font-bold">{row.service.labelAr ?? row.service.name}</span> — {formatNumber(row.used)} من{" "}
                {describeFreeTierLimit(row.limit).label} {unitLabel(row.service)} ({formatPercent(row.percent)}). البديل: {row.service.fallbackAr ?? row.service.fallback ?? "غير محدد"}
              </li>
            ))}
          </ul>
        </div>
      )}

      <AdminCardGrid columns={4}>
        <AdminCard>
          <p className="text-xs text-ink-faint">الخدمات المرصودة</p>
          <p className="mt-1 text-2xl font-bold text-brand-gold">{rows.length}</p>
        </AdminCard>
        <AdminCard>
          <p className="text-xs text-ink-faint">داخل الحد</p>
          <p className="mt-1 text-2xl font-bold text-emerald-200/80">{totals.ok}</p>
        </AdminCard>
        <AdminCard>
          <p className="text-xs text-ink-faint">قريب من الحد أو متجاوز</p>
          <p className="mt-1 text-2xl font-bold text-amber-200/85">{totals.warn + totals.critical}</p>
        </AdminCard>
        <AdminCard>
          <p className="text-xs text-ink-faint">غير مسجل</p>
          <p className="mt-1 text-2xl font-bold text-brand-cream/60">{totals.unknown}</p>
        </AdminCard>
      </AdminCardGrid>

      <p className="text-xs leading-6 text-ink-faint">
        آخر تسجيل للاستهلاك: {recordedAt ?? "لا يوجد تسجيل بعد"} · الحدود مأخوذة من صفحات المزودين في{" "}
        {freeTierRegistry.verifiedAt} · وقت المشروع {freeTierRegistry.timezone}
      </p>

      <AdminCard padded={false}>
        <AdminTable
          rows={rows}
          getRowKey={(row) => row.service.id}
          emptyTitle="لا توجد خدمات مسجلة في الحدود المجانية."
          emptyDescription="تُقرأ الخدمات من سجل الحدود في المستودع."
          columns={columns}
        />
        {/* The three states a reader has to be able to tell apart, in the page's own words, because
            the numbers alone cannot: «—» is a usage nobody recorded, «غير مضبوط» is a limit nobody
            set, and a zero is a guard somebody set on purpose. */}
        <p className="border-t border-brand-gold/8 px-4 py-3 text-xs leading-6 text-ink-faint">
          «—» في خانة الاستهلاك تعني أن الاستهلاك لم يُسجَّل، لا أنه صفر. و«غير مضبوط» تعني أن الحد
          نفسه غير مضبوط في السجل. و«0 (حد حاجز)» تعني أن الحد صفر لأنه حاجز مقصود — أي استخدام عليه
          تجاوز، لا أنه خطة بلا سعة.
        </p>
      </AdminCard>
      <AdminCard className="text-sm leading-7 text-brand-cream/55">
        <h2 className="text-base font-bold text-brand-gold">قواعد الاستهلاك</h2>
        <p className="mt-2">
          الفيديو: {String((rules.video ?? {}).dailyVideoLimit ?? "—")} فيديو يوميًا، و
          {String((rules.video ?? {}).hfRunsPerDay ?? "—")} تشغيل على Hugging Face، و
          {String((rules.video ?? {}).flowClipsPerDay ?? "—")} مقطع من Flow. عند خطأ حصة من مزود، يُستبعد لبقية اليوم
          وينتقل المسار إلى القالب المحلي.
        </p>
        <p className="mt-1">{String((rules.video ?? {}).upscale ?? "")}</p>
        <p className="mt-1">
          النشر: {String((rules.publishing ?? {}).youtubeUploadsPerDay ?? "—")} رفع يوميًا على يوتيوب مع الاحتفاظ بحصة للفحص.
        </p>
        <p className="mt-1 text-xs text-ink-faint">
          لتحديث الأرقام: يُكتب استهلاك كل خدمة في إعداد <span dir="ltr">free_tier_usage</span> بصيغة JSON، وتُقرأ هنا.
          ويمكن تشغيل التقرير من الطرفية: <span dir="ltr">node scripts/free-tier-budget.mjs --usage usage.json</span>
        </p>
      </AdminCard>
    </Container>
  );
}
