import "server-only";

import { createClient } from "@/lib/supabase/server";
import { arabicDigits, generatePlan, nextDay, pageFor, type PlanDay, type PlanPace, type PlanTarget } from "@/lib/plans/generate";
import { planProgress, type PlanProgress } from "@/lib/plans/progress";
import { carryLimitOf, closedPlanOf, planBacklog, planShouldClose, type Backlog, type ClosedPlan } from "@/lib/plans/carry";

/** Hour of the day the user wants their wird reminder, or null when unset. */
export function planReminderHour(pace: unknown): number | null {
  const value = (pace as { reminderHour?: unknown } | null)?.reminderHour;
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 23 ? value : null;
}

export type StoredPlan = {
  id: string;
  kind: string;
  title: string;
  status: string;
  start_date: string;
  target: PlanTarget;
  pace: PlanPace;
  days: { day_index: number; due_date: string; amount: number; unit: string; label: string; status: string; page?: number }[];
};

async function currentUser() {
  const supabase = await createClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();
  if (error || !user) return null;
  return { supabase, user };
}

export function planTitle(target: PlanTarget, pace: PlanPace): string {
  const base =
    target.kind === "juz"
      ? `حفظ الجزء ${arabicDigits(target.juz)}`
      : target.kind === "surah"
        ? `خطة سورة رقم ${arabicDigits(target.surah)}`
        : target.kind === "range"
          ? `خطة الآيات ${arabicDigits(target.from)}–${arabicDigits(target.to)}`
          : target.kind === "wird"
            ? `ورد يومي · ${arabicDigits(target.perDay)} صفحة`
            : "ختمة المصحف";
  const speed =
    pace.kind === "days"
      ? `في ${arabicDigits(pace.days)} يوم`
      : pace.kind === "pages_per_day"
        ? `${arabicDigits(pace.pages)} صفحة يوميًا`
        : `${arabicDigits(pace.ayahs)} آية يوميًا`;
  return `${base} · ${speed}`;
}

export async function createPlan(input: {
  kind: "hifz" | "wird" | "khatm" | "surah" | "range" | "kids";
  target: PlanTarget;
  pace: PlanPace;
  startDate: string;
  audience?: "adult" | "kids";
  /** Memorised plans pass 5 so every fifth day is a review day. */
  reviewEveryDays?: number;
}): Promise<{ planId?: string; error?: string }> {
  const session = await currentUser();
  if (!session) return { error: "لازم تسجل الدخول الأول." };
  const { supabase, user } = session;

  let days: PlanDay[];
  try {
    days = generatePlan(input.target, input.pace, input.startDate, {
      ...(input.reviewEveryDays ? { reviewEveryDays: input.reviewEveryDays } : {}),
    });
  } catch (error) {
    return { error: error instanceof Error ? error.message : "خطة غير صالحة." };
  }

  const { data: plan, error: planError } = await supabase
    .from("user_plans")
    .insert({
      user_id: user.id,
      kind: input.kind,
      target: input.target,
      pace: input.pace,
      start_date: input.startDate,
      audience: input.audience ?? "adult",
      title: planTitle(input.target, input.pace),
    })
    .select("id")
    .single();

  if (planError || !plan) return { error: planError?.message ?? "مقدرناش نحفظ الخطة." };

  const rows = days.map((day) => ({
    plan_id: plan.id,
    user_id: user.id,
    day_index: day.index,
    due_date: day.date,
    amount: day.amount,
    unit: day.unit,
    label: day.label,
  }));
  const { error: daysError } = await supabase.from("plan_days").insert(rows);
  if (daysError) return { error: daysError.message };
  return { planId: plan.id };
}

type Supabase = Awaited<ReturnType<typeof createClient>>;

/** The newest plan that closed itself because its carried days passed the limit. */
async function lastClosedPlan(supabase: Supabase, audience?: "adult" | "kids"): Promise<ClosedPlan | null> {
  const query = supabase
    .from("user_plans")
    .select("title, pace")
    .eq("status", "abandoned")
    .order("created_at", { ascending: false })
    .limit(1);
  const { data } = await (audience ? query.eq("audience", audience) : query).maybeSingle();
  return closedPlanOf(data);
}

/**
 * Closes a plan whose backlog passed the user's own limit. The reason and the
 * numbers are written onto the plan's pace blob, so the page can explain why it
 * closed without a schema change.
 */
async function closePlanForBacklog(
  supabase: Supabase,
  plan: { id: string; pace: unknown },
  backlog: Backlog,
  limit: number,
  doneDays: number,
  totalDays: number,
): Promise<void> {
  const pace = {
    ...(plan.pace as Record<string, unknown>),
    closedReason: "carry-limit",
    closedAt: new Date().toISOString(),
    closedBacklogDays: backlog.days,
    closedLimit: limit,
    closedDoneDays: doneDays,
    closedTotalDays: totalDays,
  };
  await supabase.from("user_plans").update({ status: "abandoned", pace }).eq("id", plan.id);
}

export async function getActivePlan(
  audience?: "adult" | "kids",
): Promise<{
  plan: StoredPlan | null;
  today: PlanDay | null;
  progress: PlanProgress | null;
  reminderHour: number | null;
  /** Days already due and not done, and the limit the user set on them. */
  backlog: Backlog | null;
  carryLimit: number | null;
  closedPlan: ClosedPlan | null;
  loggedIn: boolean;
}> {
  const session = await currentUser();
  if (!session)
    return {
      plan: null,
      today: null,
      progress: null,
      reminderHour: null,
      backlog: null,
      carryLimit: null,
      closedPlan: null,
      loggedIn: false,
    };
  const { supabase } = session;

  const activePlans = supabase
    .from("user_plans")
    .select("id, kind, title, status, start_date, target, pace")
    .eq("status", "active")
    .order("created_at", { ascending: false })
    .limit(1);
  // The children's plans live on the same account but must not take over the
  // adult plan on /wird/plan, so each surface asks for its own audience.
  const { data: plan } = await (audience ? activePlans.eq("audience", audience) : activePlans).maybeSingle();
  if (!plan)
    return {
      plan: null,
      today: null,
      progress: null,
      reminderHour: null,
      backlog: null,
      carryLimit: null,
      closedPlan: await lastClosedPlan(supabase, audience),
      loggedIn: true,
    };

  const { data: days } = await supabase
    .from("plan_days")
    .select("day_index, due_date, amount, unit, label, status")
    .eq("plan_id", plan.id)
    .order("day_index", { ascending: true });
  if (!days?.length)
    return { plan: null, today: null, progress: null, reminderHour: null, backlog: null, carryLimit: null, closedPlan: null, loggedIn: true };

  const today = new Date().toISOString().slice(0, 10);
  const completed = days.filter((day) => day.status === "done").map((day) => day.day_index);
  const backlog = planBacklog(
    days.map((day) => ({ index: day.day_index, date: day.due_date, amount: day.amount })),
    completed,
    today,
  );
  const carryLimit = carryLimitOf(plan.pace);
  // A plan that piled up past the user's limit closes here, before it is shown,
  // so nobody is handed a wird of everything they missed.
  if (planShouldClose(backlog, carryLimit)) {
    await closePlanForBacklog(supabase, plan, backlog, carryLimit, completed.length, days.length);
    return {
      plan: null,
      today: null,
      progress: null,
      reminderHour: null,
      backlog: null,
      carryLimit: null,
      closedPlan: { title: plan.title, doneDays: completed.length, totalDays: days.length, backlogDays: backlog.days, limit: carryLimit },
      loggedIn: true,
    };
  }
  // The day's first page is derived from the days before it, so plans stored
  // before the page link existed still get one.
  let offset = 0;
  const schedule = days.map((day) => {
    const unit = day.unit as "page" | "ayah";
    const row = {
      index: day.day_index,
      date: day.due_date,
      amount: day.amount,
      unit,
      label: day.label,
      ...(unit === "page" ? { page: pageFor(plan.target as PlanTarget, offset) } : {}),
    };
    offset += day.amount;
    return row;
  });
  return {
    plan: { ...plan, target: plan.target as PlanTarget, pace: plan.pace as PlanPace, days } as StoredPlan,
    today: nextDay(schedule, completed, today),
    progress: planProgress(plan.target as PlanTarget, days),
    reminderHour: planReminderHour(plan.pace),
    backlog,
    carryLimit,
    closedPlan: null,
    loggedIn: true,
  };
}

/**
 * Saves the hour the user wants to be reminded of their wird. The hour lives on
 * the plan's own pace blob, so it needs no schema change; sending the reminder
 * itself is the publishing-phase item (the push sender is a Supabase edge
 * function, and this repo has no deployment path for one).
 */
export async function setPlanReminderHour(planId: string, hour: number): Promise<{ ok: boolean; error?: string }> {
  const session = await currentUser();
  if (!session) return { ok: false, error: "لازم تسجل الدخول." };
  if (!Number.isInteger(hour) || hour < 0 || hour > 23) return { ok: false, error: "ساعة غير صالحة." };
  const { supabase } = session;
  const { data: plan } = await supabase.from("user_plans").select("id, pace").eq("id", planId).maybeSingle();
  if (!plan) return { ok: false, error: "الخطة غير موجودة." };
  const pace = { ...(plan.pace as Record<string, unknown>), reminderHour: hour };
  const { error } = await supabase.from("user_plans").update({ pace }).eq("id", planId);
  return error ? { ok: false, error: error.message } : { ok: true };
}

/**
 * Saves how many carried days the user will accept before the plan closes
 * itself. Stored on the plan's own pace blob, like the reminder hour.
 */
export async function setPlanCarryLimit(planId: string, limit: number): Promise<{ ok: boolean; error?: string }> {
  const session = await currentUser();
  if (!session) return { ok: false, error: "لازم تسجل الدخول." };
  if (!Number.isInteger(limit) || limit < 1 || limit > 60) return { ok: false, error: "حد غير صالح." };
  const { supabase } = session;
  const { data: plan } = await supabase.from("user_plans").select("id, pace").eq("id", planId).maybeSingle();
  if (!plan) return { ok: false, error: "الخطة غير موجودة." };
  const pace = { ...(plan.pace as Record<string, unknown>), carryLimit: limit };
  const { error } = await supabase.from("user_plans").update({ pace }).eq("id", planId);
  return error ? { ok: false, error: error.message } : { ok: true };
}

export async function markDayDone(planId: string, dayIndex: number): Promise<{ ok: boolean; error?: string }> {
  const session = await currentUser();
  if (!session) return { ok: false, error: "لازم تسجل الدخول." };
  const { supabase } = session;
  const { error } = await supabase
    .from("plan_days")
    .update({ status: "done", completed_at: new Date().toISOString() })
    .eq("plan_id", planId)
    .eq("day_index", dayIndex);
  return error ? { ok: false, error: error.message } : { ok: true };
}
