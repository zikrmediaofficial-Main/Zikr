"use client";

import { useMemo, useState } from "react";
import { formatAdminDateTime } from "@/features/admin/lib/format-date";
import { CalendarClock, Check, Filter, Search, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { AdminCard } from "@/features/admin/components/ui/admin-card";
import { AdminTable, type AdminColumn } from "@/features/admin/components/ui/admin-table";
import { BreakableValue } from "@/features/admin/components/ui/breakable-value";
import { Button } from "@/components/ui/button";
import { scheduleContentPublishAction, cancelContentPublishAction, safeDeleteContentAction, safeTogglePublishAction } from "../content-actions";
import { AdminDestructiveAction } from "@/features/admin/components/admin-destructive-action";
import type { ManagedContentItem, ScheduledContentItem } from "@/features/admin/services/content";
import { formatLocalDateTimeInputValue, getLocalDateTimeOffsetMinutes, localDateTimeToUtcIso } from "@/features/admin/services/content-schedule";

type Props = { content: ManagedContentItem[]; scheduled: ScheduledContentItem[]; scheduledAvailable?: boolean; canPublish: boolean; canDelete: boolean };
const dateLabel = (value: string) => formatAdminDateTime(value, { locale: "ar-EG-u-nu-latn", ...({ day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) });

export function ContentConsole({ content, scheduled, scheduledAvailable = true, canPublish, canDelete }: Props) {
  const [query, setQuery] = useState("");
  const [type, setType] = useState("الكل");
  const [status, setStatus] = useState("الكل");
  const [selected, setSelected] = useState<ManagedContentItem | null>(null);
  const [scheduleInputValue, setScheduleInputValue] = useState("");
  const [scheduledAtUtc, setScheduledAtUtc] = useState("");
  const types = ["الكل", ...new Set(content.map((item) => item.type))];
  const filtered = useMemo(() => content.filter((item) => {
    const matchesQuery = item.title.toLocaleLowerCase("ar").includes(query.trim().toLocaleLowerCase("ar"));
    const matchesType = type === "الكل" || item.type === type;
    const matchesStatus = status === "الكل" || (status === "منشور" ? item.published : !item.published);
    return matchesQuery && matchesType && matchesStatus;
  }), [content, query, status, type]);
  const scheduledByContent = new Map(scheduled.map((item) => [`${item.content_table}:${item.content_id}`, item]));

  const columns: readonly AdminColumn<ManagedContentItem>[] = [
    {
      key: "item",
      header: "العنصر",
      className: "min-w-[14rem]",
      // The title used to truncate at 360px. A content title cut with an ellipsis is the one thing
      // a reviewer cannot work from, so it wraps and the row grows instead.
      render: (item) => (
        <>
          <p className="font-semibold text-brand-cream/85">{item.title}</p>
          <p className="mt-1 text-xs text-brand-cream/45">
            {item.type} ·{" "}
            <span dir="ltr">
              <BreakableValue value={item.table} boundaries="_" />
            </span>
          </p>
        </>
      ),
    },
    {
      key: "status",
      header: "الحالة",
      className: "min-w-[9rem]",
      render: (item) => {
        const activeSchedule = scheduledByContent.get(`${item.table}:${item.id}`);
        return (
          <div className="flex flex-wrap gap-1.5">
            <Badge
              variant={item.published ? "secondary" : "outline"}
              className={
                item.published
                  ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                  : "border-amber-500/30 bg-amber-500/10 text-amber-300"
              }
            >
              {item.published ? "منشور" : "مسودة"}
            </Badge>
            {activeSchedule ? (
              <Badge
                variant="outline"
                className={
                  activeSchedule.status === "processing"
                    ? "border-amber-400/30 bg-amber-400/10 text-brand-cream/60"
                    : "border-sky-400/30 bg-sky-400/10 text-sky-200"
                }
              >
                <CalendarClock size={12} className="ml-1" />
                {activeSchedule.status === "processing" ? "قيد النشر" : dateLabel(activeSchedule.scheduled_at)}
              </Badge>
            ) : null}
          </div>
        );
      },
    },
    {
      key: "views",
      header: "الأداء",
      className: "min-w-[6rem] whitespace-nowrap tabular-nums text-brand-cream/60",
      render: (item) => (
        <>
          {item.views ? item.views.toLocaleString("ar-EG-u-nu-latn") : "—"}
          <span className="mr-1 text-xs text-ink-faint">مشاهدة</span>
        </>
      ),
    },
    {
      key: "updated_at",
      header: "آخر تحديث",
      className: "min-w-[9rem] whitespace-nowrap text-xs text-brand-cream/55",
      render: (item) => dateLabel(item.updated_at),
    },
    {
      key: "actions",
      header: "إجراء",
      className: "min-w-[14rem]",
      render: (item) => {
        const activeSchedule = scheduledByContent.get(`${item.table}:${item.id}`);
        return (
          <div className="flex flex-wrap gap-2">
            {canPublish ? (
              <form action={safeTogglePublishAction}>
                <input type="hidden" name="table" value={item.table} />
                <input type="hidden" name="id" value={item.id} />
                <input type="hidden" name="updatedAt" value={item.updated_at} />
                <input type="hidden" name="next" value={item.published ? "false" : "true"} />
                <Button size="sm" variant="outline" type="submit">
                  {item.published ? "إخفاء" : "نشر"}
                </Button>
              </form>
            ) : null}
            {canPublish && scheduledAvailable && !item.published && !activeSchedule ? (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => {
                  setSelected(item);
                  setScheduleInputValue("");
                  setScheduledAtUtc("");
                }}
                className="text-sky-200 hover:text-sky-100"
              >
                <CalendarClock size={14} className="ml-1" />
                جدولة
              </Button>
            ) : null}
            {canPublish && scheduledAvailable && activeSchedule ? (
              <form action={cancelContentPublishAction}>
                <input type="hidden" name="queueId" value={activeSchedule.id} />
                <Button size="sm" variant="ghost" type="submit" className="text-brand-cream/60">
                  <X size={14} className="ml-1" />
                  إلغاء
                </Button>
              </form>
            ) : null}
            {canDelete ? (
              <AdminDestructiveAction
                action={safeDeleteContentAction}
                fields={{ table: item.table, id: item.id, updatedAt: item.updated_at }}
                label="حذف"
                title="حذف نهائي"
                objectLabel={item.title}
                verb="حذف"
                // The server refuses a published row («لا يمكن حذف عنصر منشور. قم بإخفائه أولًا»),
                // and until now the dialog offered the delete anyway, collected a reason and the
                // typed word, and then answered with an error page. A control that cannot succeed
                // must say so before it asks for a confirmation, not after.
                disabled={item.published}
                disabledReason="منشور: أخفه أولًا ثم احذفه. الخادم يرفض حذف عنصر منشور."
                consequences={[
                  "يختفي من الموقع والتطبيق عند التحديث القادم.",
                  "لا يمكن استرجاعه من اللوحة؛ يبقى أثره في سجل التدقيق فقط.",
                ]}
                buttonClassName="rounded-lg border border-red-500/20 px-2 py-1 text-xs text-red-300"
              />
            ) : null}
          </div>
        );
      },
    },
  ];

  return <div className="space-y-5" dir="rtl">
    {!scheduledAvailable ? (
      <div role="alert" className="rounded-xl border border-red-500/20 bg-red-500/5 p-3 text-sm leading-6 text-brand-cream/60">
        طابور جدولة المحتوى غير متاح حاليًا. يمكنك مراجعة المحتوى وتغيير حالته، لكن تم إيقاف إنشاء الجدولة وإلغائها حتى تعود القراءة.
      </div>
    ) : null}
    <AdminCard className="grid gap-3 lg:grid-cols-[1fr_auto_auto]">
      <label className="relative block"><Search size={16} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-brand-cream/40" /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="ابحث بعنوان المحتوى..." className="w-full rounded-xl border border-brand-gold/15 bg-black/20 py-2.5 pl-3 pr-10 text-sm text-brand-cream outline-none focus:border-brand-gold/40" /></label>
      <label className="flex items-center gap-2 rounded-xl border border-brand-gold/15 px-3 text-sm text-brand-cream/65"><Filter size={15} className="text-brand-gold" /><select value={type} onChange={(event) => setType(event.target.value)} className="bg-transparent py-2.5 outline-none">{types.map((item) => <option key={item} className="bg-[#071510]">{item}</option>)}</select></label>
      <select value={status} onChange={(event) => setStatus(event.target.value)} className="rounded-xl border border-brand-gold/15 bg-black/20 px-3 py-2.5 text-sm text-brand-cream outline-none"><option className="bg-[#071510]">الكل</option><option className="bg-[#071510]">منشور</option><option className="bg-[#071510]">مسودة</option></select>
    </AdminCard>

    <div className="flex items-center justify-between gap-3 text-xs text-brand-cream/50"><span>{filtered.length} عنصر مطابق</span><span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-emerald-400" />نشر مباشر <span className="mr-2 h-2 w-2 rounded-full bg-amber-300" />{scheduledAvailable ? "مجدول" : "الجدولة غير متاحة"}</span></div>
    <AdminCard padded={false}>
      <AdminTable
        rows={filtered}
        getRowKey={(item) => `${item.table}-${item.id}`}
        emptyTitle="لا توجد عناصر مطابقة لهذه الفلاتر."
        emptyDescription="امسح البحث أو أعد التصنيف إلى الكل."
        columns={columns}
      />
    </AdminCard>

    {canPublish && scheduledAvailable && selected ? <div className="rounded-2xl border border-sky-400/20 bg-sky-400/5 p-5"><div className="flex items-start justify-between gap-3"><div><p className="text-xs text-sky-200/70">جدولة نشر آلي</p><h3 className="mt-1 text-lg font-bold text-brand-cream">{selected.title}</h3><p className="mt-1 text-sm text-brand-cream/50">سيقوم العامل الخلفي بنشر العنصر عند حلول الموعد.</p></div><button type="button" onClick={() => { setSelected(null); setScheduleInputValue(""); setScheduledAtUtc(""); }} className="rounded-lg p-1 text-brand-cream/50 hover:bg-white/5" aria-label="إغلاق"><X size={18} /></button></div><form action={scheduleContentPublishAction} className="mt-4 flex flex-wrap items-end gap-3"><input type="hidden" name="table" value={selected.table} /><input type="hidden" name="id" value={selected.id} /><label className="flex-1"><span className="mb-1 block text-xs text-brand-cream/55">موعد النشر</span><input required type="datetime-local" value={scheduleInputValue} min={formatLocalDateTimeInputValue(new Date(Date.now() + 60_000))} onChange={(event) => { const value = event.target.value; setScheduleInputValue(value); const timezoneOffsetMinutes = getLocalDateTimeOffsetMinutes(value); setScheduledAtUtc(timezoneOffsetMinutes === null ? "" : localDateTimeToUtcIso(value, timezoneOffsetMinutes) ?? ""); }} className="w-full rounded-xl border border-brand-gold/15 bg-black/30 px-3 py-2.5 text-sm text-brand-cream" /><input type="hidden" name="scheduledAt" value={scheduledAtUtc} /></label>{scheduleInputValue && !scheduledAtUtc ? <p role="alert" className="basis-full text-xs text-amber-200">التوقيت المحلي المحدد غير صالح أو غير موجود بسبب تغيير التوقيت الصيفي؛ اختر موعداً آخر.</p> : null}<Button type="submit" disabled={!scheduledAtUtc} className="min-w-32"><Check size={15} className="ml-1" />حفظ الجدولة</Button></form></div> : null}
  </div>;
}
