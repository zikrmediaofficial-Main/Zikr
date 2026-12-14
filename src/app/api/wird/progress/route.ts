// resource-gate: cost requests=2 bytes=4000
import { revalidatePath } from "next/cache";
import { NextRequest, NextResponse } from "next/server";
import {
  getCurrentWirdProgress,
  saveCurrentWirdProgress,
} from "@/features/wird/services/progress";

export const dynamic = "force-dynamic";

/**
 * Quran wird progress, from an address the Worker always answers.
 *
 * This was a Server Action, and a Server Action posts to the page's own URL. The pages that
 * carry it - the home page, /wird and the mushaf reader - are prerendered, and Cloudflare's
 * asset layer answers a prerendered page for GET and rejects every other method, so the save
 * returned 405 and a reader's daily wird never reached their account. The home page alone is
 * the most-visited page on the site, which is why this one is worth a route handler rather
 * than falling back to the Worker for the page itself.
 */
export async function GET() {
  const progress = await getCurrentWirdProgress();
  return NextResponse.json(progress, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: NextRequest) {
  let body: { state?: unknown; expectedUserId?: unknown };
  try {
    body = (await request.json()) as { state?: unknown; expectedUserId?: unknown };
  } catch {
    return NextResponse.json({ success: false, error: "invalid_json" }, { status: 400 });
  }

  const expectedUserId = typeof body.expectedUserId === "string" ? body.expectedUserId : "";
  if (!expectedUserId) {
    return NextResponse.json({ success: false, error: "unauthorized" }, { status: 401 });
  }

  // The service validates the state shape and refuses a write for a session that does not
  // match expectedUserId, so the route passes it through rather than trusting it here.
  const result = await saveCurrentWirdProgress(body.state, expectedUserId);

  if (result.success) {
    revalidatePath("/profile");
    revalidatePath("/wird");
  }

  return NextResponse.json(result, {
    status: result.success ? 200 : 400,
    headers: { "Cache-Control": "no-store" },
  });
}
