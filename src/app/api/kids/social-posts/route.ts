import { NextResponse } from "next/server";
import { supabaseServerAdminRequest } from "@/lib/supabase/admin-rest";
import { requireSupabaseRows } from "@/lib/supabase/array-response";
import { getServerEnv } from "@/lib/env";
import {
  buildPublicKidsWrittenPost,
  type CurrentKidsStory,
  type KidsWrittenQueueRow,
} from "@/features/social/services/written-content";
import { isProductionDeployment } from "@/lib/deployment-environment";

export const dynamic = "force-dynamic";

const UUID_PATTERN = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

// The feed is the same bytes for every reader: published rows only, no per-reader input, no
// cookie, no authorization. It was served `private, no-store` and rebuilt on every request,
// which on the Free plan meant a cold isolate paid this route's module graph and two database
// reads inside a CPU budget that terminated 123 of 124 requests. The Worker stores it for the
// s-maxage below (src/lib/worker-api-cache.ts), keyed by the cache token, so a deploy or a
// content-version bump retires it; without a bump, a publish or an unpublish shows up within
// five minutes, which is the staleness this feed accepts in exchange for not being rebuilt.
const PUBLIC_FEED_CACHE_CONTROL =
  "public, max-age=60, s-maxage=300, stale-while-revalidate=600";

// The feed has always answered with twelve posts. Keeping the number in one place is what lets the
// build loop stop at twelve instead of building every queued row and slicing the result.
const PUBLIC_FEED_LIMIT = 12;

type PublicFeedItem = NonNullable<ReturnType<typeof buildPublicKidsWrittenPost>>;

export async function GET() {
  // Preview and Development intentionally omit the production service-role key.
  // Keep those environments quiet, but surface a production misconfiguration instead of
  // presenting a broken Kids feed as a legitimate empty result.
  if (!getServerEnv().SUPABASE_SERVICE_ROLE_KEY) {
    if (isProductionDeployment()) {
      return NextResponse.json(
        { error: "Kids written-post feed is not configured." },
        { status: 503, headers: { "Cache-Control": "private, no-store" } },
      );
    }
    return NextResponse.json([], {
      headers: { "Cache-Control": "private, no-store" },
    });
  }

  try {
    const rows = requireSupabaseRows<KidsWrittenQueueRow>(
      await supabaseServerAdminRequest<unknown>(
        "/rest/v1/social_publish_queue?content_type=eq.written_post&status=in.%28published%2Cpartial%29&published_at=not.is.null&metadata->>audience=eq.kids&select=id,content_type,content_id,title,body,target_platforms,status,published_at,metadata&order=published_at.desc&limit=60", { timeoutMs: 5_000, retries: 0 },
      ),
      "Kids written-post queue query",
    );
    const candidateIds = [...new Set(
      rows
        .map((row) => row.content_id)
        .filter((id): id is string => typeof id === "string" && UUID_PATTERN.test(id)),
    )];
    if (candidateIds.length === 0) {
      // An empty feed is still the feed's answer, and caching it is what stops a burst of
      // readers asking a cold isolate for the same nothing.
      return NextResponse.json([], {
        headers: { "Cache-Control": PUBLIC_FEED_CACHE_CONTROL },
      });
    }

    // A post can remain in the social queue after its source story is unpublished.
    // Re-check the live source state so removed or no-longer-age-appropriate stories
    // cannot continue appearing in the public Kids feed.
    const sources = requireSupabaseRows<CurrentKidsStory>(
      await supabaseServerAdminRequest<unknown>(
        "/rest/v1/kids_content?id=in.(" + candidateIds.join(",") + ")&type=eq.story&published=eq.true&is_active=eq.true&metadata->>age_appropriate=eq.true&select=id,slug,title_ar,title_en,content_en,age_group,type,published,is_active,metadata", { timeoutMs: 5_000, retries: 0 },
      ),
      "Kids story visibility query",
    );
    const sourceById = new Map(sources.map((source) => [source.id, source]));
    // Build twelve and stop. This used to map every queued row - up to sixty - through
    // buildPublicKidsWrittenPost and then hand the result to items.slice(0, 12), so up to
    // forty-eight posts were assembled per request and discarded: most of this route's
    // per-request work went into bodies no reader ever received, on the CPU budget that
    // terminated 123 of its 124 requests. The order is unchanged, because the queue query is
    // ordered by published_at descending and the loop takes the first twelve rows that survive
    // the source check, which are the same twelve the slice used to keep.
    const items: PublicFeedItem[] = [];
    for (const row of rows) {
      if (items.length >= PUBLIC_FEED_LIMIT) break;
      const source = row.content_id ? sourceById.get(row.content_id) : undefined;
      if (!source) continue;
      const item = buildPublicKidsWrittenPost(row, source);
      if (item) items.push(item);
    }

    return NextResponse.json(items, {
      headers: { "Cache-Control": PUBLIC_FEED_CACHE_CONTROL },
    });
  } catch (error) {
    console.error("[api/kids/social-posts] GET error:", error);
    return NextResponse.json({ error: "Failed to fetch Kids social posts" }, { status: 503 });
  }
}
