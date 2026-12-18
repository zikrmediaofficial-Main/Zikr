import { NextResponse } from "next/server";
import { getAdminOverview } from "@/features/admin/services/platform";
import { requireAdminApi } from "@/features/admin/services/admin";
import { markTiming, startRouteTiming, timeStep, withServerTiming } from "@/lib/observability/route-timing";

export const dynamic = "force-dynamic";

export async function GET() {
  const timing = startRouteTiming();
  const auth = await requireAdminApi("dashboard.view", timing);
  if (!auth.ok) {
    return withServerTiming(NextResponse.json({ error: auth.error }, { status: auth.status }), timing);
  }

  try {
    const payload = await timeStep(timing, "overview", async () => getAdminOverview(auth.profile.role));
    markTiming(timing, "beforeSerialise");
    return withServerTiming(NextResponse.json(payload, {
      headers: { "Cache-Control": "private, no-store" },
    }), timing);
  } catch (error) {
    console.error("[api/admin/overview] GET:", error);
    return NextResponse.json(
      { error: "تعذر تحميل ملخص لوحة الإدارة." },
      { status: 500 },
    );
  }
}
