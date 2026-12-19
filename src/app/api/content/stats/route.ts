import { getContentStats } from "@/features/content/services/stats";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const payload = await getContentStats();
    return NextResponse.json(payload, {
      headers: {
        "Cache-Control":
          "public, s-maxage=300, stale-while-revalidate=900",
      },
    });
  } catch (error) {
    // A catch that logs nothing is a failure that reports success. On 2026-12-17 this route
    // answered 503 four times to one outside caller and left no line anywhere, so the only way
    // to find it was the edge's status code: the cause is still unknown because the failure was
    // silent. Every occurrence now arrives with its own explanation attached.
    console.error(
      "[api/content/stats] GET error:",
      error instanceof Error ? `${error.name}: ${error.message}` : String(error),
    );
    return NextResponse.json(
      { error: "Unable to load library statistics" },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
