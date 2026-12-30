import { createAdminClient } from "@/lib/supabase/server";
import {
  deriveLeadFromSettingRows,
  generationStartForSlot,
  LEAD_MEASUREMENT_WINDOW,
  type PublishLead,
} from "@/features/videos/services/publish-lead";
import { slotState, type SlotRow, type SlotSkip, type SlotState } from "@/features/videos/services/slot-state";
import { readPurgeLease, type PurgeLease } from "@/features/videos/services/video-purge-lease";
import { familyMixForWeek, type GridFamily } from "@/features/videos/services/video-day-grid";

/**
 * The control centre's numbers, gathered in one place so the screen holds no rules.
 *
 * Every section carries its own state. A table that cannot be read is `unreadable` with the reason, and a
 * table that is simply empty is `empty` - because "no slots configured" and "the slots table did not answer"
 * look the same as a list, and a screen that shows the first when it means the second tells the owner their
 * schedule is gone. The slots table is also not applied to production yet, which is exactly the case that
 * has to read as "not set up" rather than as zero of something.
 */

export type Section<T> =
  | { state: "ok"; value: T }
  | { state: "empty"; noteAr: string }
  | { state: "unreadable"; reasonAr: string };

export type SlotView = {
  id: string;
  minuteOfDay: number;
  timeLabel: string;
  daysLabel: string;
  enabled: boolean;
  platforms: string[];
  /** When generation must start for this slot, from the derived lead. */
  generationStartLabel: string;
  /** Which day this slot next runs, in Cairo time: «اليوم», «غدًا», or the weekday name. */
  dayLabelAr: string;
  /** The day label and the weekday list as one line, with the repetition dropped: a Friday-only slot read
   *  «الجمعة · الجمعة», which is the page saying the same thing twice and looking unsure about it. */
  dayLineAr: string;
  /** Days ahead of today for that run (0 = today), so the list can be ordered by what happens next. */
  dayOffset: number;
  state: SlotState;
  skip: SlotSkip | null;
};

export type SwitchView = {
  key: string;
  labelAr: string;
  value: boolean | number | null;
  /** When the switch last moved, on the Cairo clock, in words. Empty when no version row exists. */
  lastChangeAtAr: string;
  /** What kind of change it was, from the version row's own `operation`. */
  lastChangeOperationAr: string;
  /** Who made it, resolved to a name when the row carries an actor. */
  lastChangeActorAr: string;
  sourceAr: string;
};

/** Each term as an equation with its units, so "3.5 × 60" cannot be read as one render of 210 seconds. */
function termEquationAr(term: { key: "renders" | "repair" | "margin"; minutes: number }, terms: { rendersPerSlot: number; renderP90Seconds: number; repairDelayMinutes: number; marginMinutes: number }): string {
  const p90 = Math.max(60, Math.round(terms.renderP90Seconds || 0));
  if (term.key === "renders") {
    return `${terms.rendersPerSlot} فيديو × ${p90} ثانية = ${Math.round(term.minutes * 10) / 10} دقيقة`;
  }
  if (term.key === "repair") {
    return `انتظار ${Math.round(terms.repairDelayMinutes)} دقيقة + إعادة توليد ${p90} ثانية = ${Math.round(term.minutes * 10) / 10} دقيقة`;
  }
  return `${Math.round(terms.marginMinutes)} دقيقة هامش ثابت`;
}

export type ControlCentre = {
  switches: Section<SwitchView[]>;
  slots: Section<SlotView[]>;
  lead: Section<PublishLead & { nextSlotAr: string; measuredAr: string; equationsAr: Record<string, string>; skipReasonAr: string }>;
  counts: Section<Array<{ labelAr: string; value: number; sourceAr: string }>>;
  /** The purge lock, read as a lease with an age. Derived from the settings read below, so it costs no extra view. */
  purgeLease: Section<PurgeLease>;
  schedulerNoteAr: string;
};

/**
 * What a switch says on the screen. Extracted and tested because a control that shows "off" while it is on is
 * the most dangerous thing a control centre can render: the owner presses it to turn publishing on and turns
 * it off. The mapping is asserted for a known true, a known false and a missing row.
 */
export function switchLabelAr(value: boolean | number | null): string {
  // His words, not ours: he says «افتحه» and «النشر ميتقفلش», so the two states are «مفتوح» and «مقفول».
  // «مفعّل» is the vocabulary of the schema, and a control he has to translate in his head is one he will
  // not trust.
  if (value === true) return "مفتوح";
  if (value === false) return "مقفول";
  if (typeof value === "number") return String(value);
  return "غير مضبوط";
}

const WEEKDAYS_AR = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];

/** The six families, in the owner's words. The grid names them in English; he reads them in Arabic. */
const FAMILY_LABEL_AR: Record<GridFamily, string> = {
  quran: "قرآن",
  hadith: "حديث",
  dua: "دعاء",
  adhkar: "أذكار",
  layl: "ليل",
  story: "قصص",
  kids: "أطفال",
};

function clockLabel(minuteOfDay: number): string {
  const hours = Math.floor(minuteOfDay / 60);
  const minutes = minuteOfDay % 60;
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
}

function daysLabel(days: readonly number[]): string {
  if (days.length === 7) return "كل يوم";
  return days.map((day) => WEEKDAYS_AR[day] ?? String(day)).join(" · ");
}

const CAIRO_TZ = "Africa/Cairo";

/**
 * The clock the schedule runs on, not the clock the server happens to be in.
 *
 * Vercel renders in UTC and the slots are Cairo wall-clock minutes, so a page that asked the server for the
 * hour would put every slot on the wrong side of midnight for three hours a night.
 */
function cairoNow(now: Date): { weekday: number; minuteOfDay: number } {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: CAIRO_TZ,
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(now);
  const value = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  const weekday = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(value("weekday"));
  // Some engines answer "24" at midnight when hour12 is false.
  const hour = Number(value("hour")) % 24;
  const minute = Number(value("minute"));
  return {
    weekday: weekday < 0 ? 0 : weekday,
    minuteOfDay: (Number.isFinite(hour) ? hour : 0) * 60 + (Number.isFinite(minute) ? minute : 0),
  };
}

/**
 * When a slot next runs, said as a day rather than as an offset.
 *
 * A slot at 06:30 seen at 18:30 is tomorrow's run, and nothing else on the card said so: the days label
 * describes which weekdays a slot uses, not whether the next one is tonight or tomorrow. The weekday list is
 * honoured, so a Friday-only slot is never called «غدًا» on a Wednesday.
 */
export function nextOccurrence(
  minuteOfDay: number,
  days: readonly number[],
  now: Date,
): { offset: number; labelAr: string } {
  const { weekday, minuteOfDay: nowMinute } = cairoNow(now);
  const allowed = days.length ? days : [0, 1, 2, 3, 4, 5, 6];
  for (let offset = 0; offset <= 7; offset += 1) {
    const day = (weekday + offset) % 7;
    if (!allowed.includes(day)) continue;
    // A time that has already passed today runs tomorrow, not in the past.
    if (offset === 0 && minuteOfDay <= nowMinute) continue;
    if (offset === 0) return { offset, labelAr: "اليوم" };
    if (offset === 1) return { offset, labelAr: "غدًا" };
    return { offset, labelAr: WEEKDAYS_AR[day] ?? `بعد ${offset} أيام` };
  }
  return { offset: 7, labelAr: "لا يوم قادم" };
}

function message(error: { message: string } | null): string {
  return error?.message ?? "خطأ غير معروف";
}

/**
 * A stored timestamp as a person reads it: on the Cairo clock, in words, with the date and the time.
 *
 * The panel printed the raw column - «2026-12-10T09:02:00.000Z» - which is checkable and unusable: the owner
 * has to add two hours in his head to know when a switch moved, and the field that makes the screen
 * attributable becomes the field he skips. The zone is the same one the slot cards use, and the digits are
 * Latin like the times on those cards, so one page does not show two numbering systems.
 */
export function cairoStampAr(iso: string | null | undefined): string {
  if (!iso) return "";
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return "";
  const parts = new Intl.DateTimeFormat("ar-EG-u-nu-latn", {
    timeZone: CAIRO_TZ,
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }).formatToParts(at);
  const value = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  const date = `${value("day")} ${value("month")} ${value("year")}`;
  const time = `${value("hour")}:${value("minute")} ${value("dayPeriod")}`.trim();
  return `${date}، ${time} بتوقيت القاهرة`;
}

/**
 * What kind of change a version row records.
 *
 * The table's own word is `operation`, and the rows that exist today are almost all `baseline`: the value was
 * seeded, nobody changed it. Rendering that as nothing at all is how a screen ends up saying "no recorded
 * change" over eleven recorded rows, so each kind is named, and an unknown one is printed as itself rather
 * than swallowed.
 */
export function versionOperationAr(operation: string | null | undefined): string {
  const value = (operation ?? "").trim().toLowerCase();
  if (!value) return "تغيير بلا نوع مسجّل";
  if (value === "baseline") return "تغيير أساسي";
  if (value === "update" || value === "updated" || value === "set") return "تحديث";
  if (value === "revert" || value === "reverted" || value === "rollback") return "رجوع";
  if (value === "delete" || value === "deleted") return "حذف";
  if (value === "create" || value === "created" || value === "insert") return "إنشاء";
  return (operation ?? "").trim();
}

/**
 * Who made a change, as far as the row knows.
 *
 * The column is `actor_user_id` and it is null on every baseline row, because a seed has no author. A screen
 * that invented a name there would be worse than one that says so; a screen that showed nothing would be
 * claiming nothing happened. So: the name when one resolves, the id when only the id exists, and otherwise
 * the plain sentence.
 */
export function versionActorAr(name: string | null | undefined, id: string | null | undefined): string {
  const clean = (name ?? "").trim();
  if (clean) return clean;
  if (id) return `مستخدم ${id.slice(0, 8)}`;
  return "بلا فاعل مسجّل";
}

/** How a switch reads: the value, when it last changed, and where the number comes from. */
function switchFromSetting(
  key: string,
  labelAr: string,
  row: { value: unknown } | undefined,
  version: { created_at: string | null; operation: string | null; actor_user_id: string | null } | undefined,
  actorNames: Map<string, string>,
): SwitchView {
  const raw = row?.value;
  const value = typeof raw === "boolean" || typeof raw === "number" ? raw : raw == null ? null : String(raw);
  return {
    key,
    labelAr,
    value: value as boolean | number | null,
    lastChangeAtAr: cairoStampAr(version?.created_at),
    lastChangeOperationAr: version ? versionOperationAr(version.operation) : "",
    lastChangeActorAr: version
      ? versionActorAr(version.actor_user_id ? actorNames.get(version.actor_user_id) : null, version.actor_user_id)
      : "",
    sourceAr: `admin_settings.${key}`,
  };
}

export async function loadControlCentre(now = new Date()): Promise<ControlCentre> {
  const supabase = createAdminClient();

  // Four reads, which is the ceiling a page view is allowed. The slots carry their own queue rows and their
  // own skips through the foreign keys, so the per-slot detail costs nothing extra; the queue is read once
  // for the counts and the p90.
  const [settingsRead, versionsRead, slotsRead, queueRead] = await Promise.all([
    supabase.from("admin_settings").select("key,value,updated_at,description").in("key", [
      "video_automation_enabled",
      "video_automation_auto_publish",
      "video_automation_daily_target",
      "video_automation_lead_margin_minutes",
      // The lead's other two terms and its stored fallback. The scheduler reads the same keys, so the
      // screen and the tick cannot derive different leads from the same database.
      "video_automation_batch_size",
      "video_automation_repair_delay_minutes",
      "video_automation_render_p90_seconds",
      // The purge lock. It is read here rather than in a fifth request because the whole point of showing it
      // is that a stuck lock is the reason a pipeline has produced nothing, and a reason the page cannot read
      // is a reason the page cannot give.
      "video_purge_in_progress",
    ])
      // Eight keys, and the bound says so: a settings read that could return the table is how a page view
      // starts costing more every time someone adds a setting.
      .limit(12),
    supabase
      .from("admin_setting_versions")
      // The real columns. It read `reason`, which this table has never had: PostgREST answered 42703, the
      // failed read became an empty list, and every switch rendered «لا يوجد تغيير مسجّل» over eleven rows.
      .select("setting_key,created_at,operation,actor_user_id")
      .order("created_at", { ascending: false })
      .limit(50),
    supabase
      .from("video_publish_slots")
      .select("id,minute_of_day,days_of_week,platforms,enabled,video_generation_requests(status,video_url),video_branch_skips(branch,cause,reason_ar,created_at)")
      .order("minute_of_day", { ascending: true })
      // A schedule is a handful of times, not a table that grows: the bound is the shape of the thing.
      .limit(48),
    supabase
      .from("video_generation_requests")
      // `category` and `created_at` ride on the read the counts already make: the mix is what each family
      // published this week against the grid, and a fifth request for two columns would spend the page's
      // whole read budget on a panel the owner asked for as one number per family.
      .select("status,video_url,publish_slot_id,render_duration_ms,category,created_at")
      // The counts and the p90 are read from the recent queue rather than the whole history: a page that
      // scanned every request ever made would get slower every day and say the same thing.
      .order("created_at", { ascending: false })
      .limit(2000),
  ]);

  // ---- switches -------------------------------------------------------------------------------
  let switches: Section<SwitchView[]>;
  if (settingsRead.error) {
    switches = { state: "unreadable", reasonAr: `تعذر قراءة مفاتيح التشغيل: ${message(settingsRead.error)}` };
  } else {
    const rows = (settingsRead.data ?? []) as Array<{ key: string; value: unknown }>;
    const versions = versionsRead.error
      ? []
      : ((versionsRead.data ?? []) as Array<{
          setting_key: string;
          created_at: string | null;
          operation: string | null;
          actor_user_id: string | null;
        }>);
    const latest = (key: string) => versions.find((version) => version.setting_key === key);
    const pick = (key: string) => rows.find((row) => row.key === key);
    // One extra read, and only when a row actually names an actor to resolve. There is no foreign key from
    // actor_user_id to profiles, so PostgREST cannot embed the name; the alternative was showing an id where
    // the owner asked for a person. This page is behind admin auth, so no crawler turns it into invocations,
    // and on today's rows every actor is null, so the read never happens.
    const actorIds = [...new Set(versions.map((version) => version.actor_user_id).filter((id): id is string => Boolean(id)))];
    const actorNames = new Map<string, string>();
    if (actorIds.length) {
      const people = await supabase.from("profiles").select("id,display_name,email").in("id", actorIds.slice(0, 12));
      for (const person of (people.data ?? []) as Array<{ id: string; display_name: string | null; email: string | null }>) {
        const name = (person.display_name ?? "").trim() || (person.email ?? "").trim();
        if (name) actorNames.set(person.id, name);
      }
    }
    switches = {
      state: "ok",
      value: [
        switchFromSetting("video_automation_enabled", "التشغيل الآلي", pick("video_automation_enabled"), latest("video_automation_enabled"), actorNames),
        switchFromSetting("video_automation_auto_publish", "النشر التلقائي", pick("video_automation_auto_publish"), latest("video_automation_auto_publish"), actorNames),
        switchFromSetting("video_automation_daily_target", "الهدف اليومي", pick("video_automation_daily_target"), latest("video_automation_daily_target"), actorNames),
        switchFromSetting(
          "video_automation_lead_margin_minutes",
          "هامش القرار (دقائق)",
          pick("video_automation_lead_margin_minutes"),
          latest("video_automation_lead_margin_minutes"),
          actorNames,
        ),
      ],
    };
  }

  // ---- purge lease ------------------------------------------------------------------------------
  // The lock that stops generation while generated media is being purged, dated. Nothing used to read its age,
  // so a purge that crashed between acquire and release held the pipeline for ever and the page showed nothing:
  // the first a person heard of it was a refusal on a switch, saying "the purge is running" whether the lock was
  // nine seconds or nine hours old. Derived from the settings read above, so it costs no extra view.
  let purgeLease: Section<PurgeLease>;
  if (settingsRead.error) {
    purgeLease = { state: "unreadable", reasonAr: `تعذر قراءة قفل التنظيف: ${message(settingsRead.error)}` };
  } else {
    const leaseRows = ((settingsRead.data ?? []) as Array<{ key: string; value: unknown; updated_at?: string | null; description?: string | null }>)
      .filter((row) => row.key === "video_purge_in_progress")
      .map((row) => ({ value: row.value, updated_at: row.updated_at ?? undefined, description: row.description ?? undefined }));
    purgeLease = { state: "ok", value: readPurgeLease(leaseRows) };
  }

  // ---- derived lead ---------------------------------------------------------------------------
  // The p90 comes from the queue's own render_duration_ms, because a lead built on a remembered number is a
  // guess wearing a unit. With no measurements yet the lead says so instead of implying it measured.
  // The derivation itself is shared with the scheduler: the screen prints the start time the tick acts on.
  const queueRows = queueRead.error
    ? []
    : ((queueRead.data ?? []) as Array<{ render_duration_ms?: number | string | null }>);
  const lead = deriveLeadFromSettingRows({
    settings: (settingsRead.data ?? []) as Array<{ key: string; value: unknown }>,
    renderDurationsMs: queueRows.map((row) => row.render_duration_ms),
  });
  const leadSourceAr = lead.measuredP90Seconds
    ? `p90 من ${Math.min(queueRows.length, LEAD_MEASUREMENT_WINDOW)} قياسًا في الطابور`
    : "لا قياسات في الطابور بعد، فالمستخدم التقدير المخزَّن ثم الحد الأدنى ٦٠ ثانية";

  // ---- slots ----------------------------------------------------------------------------------
  let slots: Section<SlotView[]>;
  if (slotsRead.error) {
    const missingTable = /does not exist|schema cache|not find the table/i.test(slotsRead.error.message);
    slots = {
      state: missingTable ? "empty" : "unreadable",
      ...(missingTable
        ? { noteAr: "جدول أوقات النشر غير مُطبَّق على قاعدة البيانات بعد، فلا توجد أوقات محفوظة تُعرض." }
        : { reasonAr: `تعذر قراءة أوقات النشر: ${slotsRead.error.message}` }),
    } as Section<SlotView[]>;
  } else {
    const slotRows = (slotsRead.data ?? []) as Array<{
      id: string;
      minute_of_day: number;
      days_of_week: number[];
      platforms: string[];
      enabled: boolean;
    }>;
    if (!slotRows.length) {
      // Two facts, both true: the table exists and holds nothing, and this page cannot add a row. The
      // sentence used to say «أضف وقتًا ليبدأ الجدول بالعمل» while the panel only renders an editor for a
      // slot that already exists, so it instructed an action the page does not offer.
      slots = {
        state: "empty",
        noteAr:
          "جدول أوقات النشر موجود على قاعدة البيانات وفارغ: لا وقت نشر محفوظ. هذه الصفحة تعدّل وقتًا محفوظًا فقط، ولا تضيف وقتًا جديدًا بعد.",
      };
    } else {
      slots = {
        state: "ok",
        value: ((slotsRead.data ?? []) as Array<{
          id: string;
          minute_of_day: number;
          days_of_week: number[];
          platforms: string[];
          enabled: boolean;
          video_generation_requests?: Array<{ status: string | null; video_url: string | null }>;
          video_branch_skips?: Array<{ branch: string; cause: string | null; reason_ar: string; created_at: string }>;
        }>).map((slot) => {
          const rows: SlotRow[] = (slot.video_generation_requests ?? []).map((row) => ({
            status: row.status,
            videoUrl: row.video_url ?? null,
          }));
          // A skip belongs to the slot it was recorded against, and the embed returns only that slot's.
          //
          // The newest row is not always the one to show: a re-run that finds the slot already filled
          // records cause 'duplicate', which is the seeder working, not the slot being stopped. Showing
          // it on the card replaced the real reason with "already requested today" and made the card
          // read as if the slot had never been filled. The card shows the newest row that says why the
          // slot produced nothing; a duplicate is kept in the table and not shown as a stop.
          const signalRows = (slot.video_branch_skips ?? []).filter((row) => row.cause !== "duplicate");
          const skipRow = [...signalRows].sort((a, b) => (a.created_at < b.created_at ? 1 : -1))[0];
          const skip: SlotSkip | null = skipRow
            ? { branch: skipRow.branch, reasonAr: skipRow.reason_ar, createdAt: skipRow.created_at }
            : null;
          const next = nextOccurrence(slot.minute_of_day, slot.days_of_week ?? [], now);
          return {
            id: slot.id,
            minuteOfDay: slot.minute_of_day,
            timeLabel: clockLabel(slot.minute_of_day),
            daysLabel: daysLabel(slot.days_of_week ?? []),
            enabled: slot.enabled,
            platforms: slot.platforms ?? [],
            generationStartLabel: clockLabel(generationStartForSlot(slot.minute_of_day, lead.minutes)),
            state: slotState(rows, skip),
            skip,
            dayLabelAr: next.labelAr,
            dayLineAr: (() => {
              const weekdays = daysLabel(slot.days_of_week ?? []);
              return weekdays === next.labelAr ? next.labelAr : `${next.labelAr} · ${weekdays}`;
            })(),
            dayOffset: next.offset,
          };
        })
          // Ordered by the next run rather than by the clock alone: at 18:30 the 06:30 slot is tomorrow's,
          // and a list that read 06:30, 13:00, 17:30, 21:30 would put tomorrow's first run above tonight's
          // with no day on the cards to explain it. The read asks for minute_of_day ascending; this sort is
          // what makes the order hold even when that ask does not survive a proxy, an embed or a test double.
          .sort((a, b) => a.dayOffset - b.dayOffset || a.minuteOfDay - b.minuteOfDay),
      };
    }
  }

  // ---- lead, with the next slot it serves ------------------------------------------------------
  // The list is already in the order things happen, so the nearest enabled slot is the first one.
  const nextSlot = slots.state === "ok" ? slots.value.find((slot) => slot.enabled) : undefined;
  const leadSection: Section<PublishLead & { nextSlotAr: string; measuredAr: string; equationsAr: Record<string, string>; skipReasonAr: string }> = {
    state: "ok",
    value: {
      ...lead,
      measuredAr: leadSourceAr,
      equationsAr: Object.fromEntries(
        lead.terms.map((term) => [
          term.key,
          // The equation printed beside each term is built from the same inputs the term was, so the
          // arithmetic on the screen is the arithmetic the tick used.
          termEquationAr(term, {
            rendersPerSlot: lead.settings.batchSize,
            renderP90Seconds: lead.usedP90Seconds,
            repairDelayMinutes: lead.settings.repairDelayMinutes,
            marginMinutes: lead.settings.marginMinutes,
          }),
        ]),
      ),
      nextSlotAr: nextSlot
        ? `أقرب وقت: ${nextSlot.dayLabelAr} ${nextSlot.timeLabel} — يبدأ التوليد ${nextSlot.generationStartLabel}`
        : "لا يوجد وقت نشر مفعّل، فلا موعد يشتق منه",
      skipReasonAr: (() => {
        if (slots.state !== "ok") return "";
        const latest = slots.value
          .map((slot) => slot.skip)
          .filter((skip): skip is NonNullable<typeof skip> => Boolean(skip))
          .sort((a, b) => ((a.createdAt ?? "") < (b.createdAt ?? "") ? 1 : -1))[0];
        return latest ? `آخر تخطٍّ (${latest.branch}): ${latest.reasonAr}` : "";
      })(),
    },
  };

  // ---- counts, each from its own table --------------------------------------------------------
  const counts: Array<{ labelAr: string; value: number; sourceAr: string }> = [];
  if (!queueRead.error) {
    const statuses = ((queueRead.data ?? []) as Array<{ status: string | null }>).map((row) => String(row.status ?? ""));
    const byStatus = (name: string) => statuses.filter((status) => status === name).length;
    counts.push({ labelAr: "في الطابور", value: byStatus("pending") + byStatus("processing") + byStatus("retry_wait"), sourceAr: "video_generation_requests" });
    counts.push({ labelAr: "فشل", value: byStatus("failed"), sourceAr: "video_generation_requests" });
  }
  // The skips count comes from the slots' own embed rather than a fifth read; a slot's skip is what the card
  // shows anyway, and counting them here keeps the number tied to the same rows the screen is describing.
  const skipCount = slots.state === "ok" ? slots.value.filter((slot) => slot.skip).length : 0;
  if (slots.state === "ok") {
    counts.push({ labelAr: "أوقات لها تخطٍّ مسجّل", value: skipCount, sourceAr: "video_branch_skips (ضمن أوقات النشر)" });
    // A branch that stops and writes a reason nobody reads is a branch that stops. The quran slots run
    // out first - a fixed set of bundled chapters, one film each - so their skips get a number of their
    // own next to «فشل», and the reason is put on the lead line rather than left in the table.
    const quranSkips = slots.value.filter((slot) => slot.skip?.branch === "quran").length;
    if (quranSkips > 0) {
      counts.push({
        labelAr: "أوقات قرآن متوقفة (لا تلاوة متاحة)",
        value: quranSkips,
        sourceAr: "video_branch_skips · branch=quran",
      });
    }
  }

  // ---- the week's mix, against the grid --------------------------------------------------------
  // The grid says how many films of each family a week owes. Without this the page could say how many films
  // were made and never whether the channel published the mix it was designed to publish, which is the one
  // question the schedule exists to answer. The arithmetic is `familyMixForWeek` in the grid module, so the
  // number here and any report written from the same function cannot disagree about what "on the grid" means.
  if (!queueRead.error) {
    const weekStart = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString();
    const mixRows = ((queueRead.data ?? []) as Array<{ category?: string | null; status?: string | null; created_at?: string | null }>)
      .map((row) => ({ category: row.category, status: row.status, createdAt: row.created_at }));
    for (const row of familyMixForWeek(mixRows, weekStart)) {
      counts.push({
        labelAr: `${FAMILY_LABEL_AR[row.family]}: ${row.published} من ${row.grid} في الأسبوع`,
        value: row.published,
        sourceAr: `video_generation_requests · category=${row.family} · آخر ٧ أيام مقابل شبكة اليوم`,
      });
    }
  }

  return {
    switches,
    slots,
    lead: leadSection,
    purgeLease,
    counts: counts.length
      ? { state: "ok", value: counts }
      : { state: "unreadable", reasonAr: "لم تُقرأ أي طاولة عدّ، فلا توجد أرقام تُعرض." },
    // The scheduler's own switch is a repository variable, not a database row. Saying so is the honest
    // thing: a screen that showed a green light for a variable it cannot read would be inventing one.
    schedulerNoteAr:
      "مفتاح المجدول (VIDEO_PUBLISH_SCHEDULER_ENABLED) متغيّر في المستودع ولا يُقرأ من هذه الصفحة. ما تراه أعلاه هو حال الطاولات، لا حال ذلك المتغيّر.",
  };
}
