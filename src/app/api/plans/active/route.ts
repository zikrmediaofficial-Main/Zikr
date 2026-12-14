import { NextResponse } from "next/server";

import { getActivePlan } from "@/features/plans/services/plan-store";
import { requireSupabaseAuth } from "@/lib/supabase/guard";

export const dynamic = "force-dynamic";

/**
 * The signed-in user's active plan, for the parent dashboard (audience=kids)
 * and any other surface that shows progress without rendering /wird/plan.
 */
export async function GET(request: Request) {
  const unavailable = requireSupabaseAuth();
  if (unavailable) return unavailable;

  const audience = new URL(request.url).searchParams.get("audience");
  const scope = audience === "kids" ? "kids" : audience === "adult" ? "adult" : undefined;

  try {
    const { plan, today, progress, backlog, carryLimit, closedPlan, loggedIn } = await getActivePlan(scope);
    const done = plan?.days.filter((day) => day.status === "done").length ?? 0;
    return NextResponse.json({
      loggedIn,
      plan: plan
        ? { id: plan.id, kind: plan.kind, title: plan.title, done, total: plan.days.length, today, progress, backlog, carryLimit }
        : null,
      closedPlan,
    });
  } catch (error) {
    console.error("[api/plans/active] unexpected error", error instanceof Error ? error.message : "unknown");
    return NextResponse.json({ error: "Could not load the plan" }, { status: 500 });
  }
}
