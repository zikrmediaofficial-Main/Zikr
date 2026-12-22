"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { requireAdminPermission } from "@/features/admin/services/admin";
import { recordAdminAuditEvent } from "@/features/admin/services/audit";
import { readSeriesLibrary } from "@/features/studio/services/series-library-read";
import { episodeLabel, episodeWriteFor, planNextEpisode } from "@/features/studio/services/series-library";
import { createVideoGenerationRequest } from "@/features/videos/services/video-automation";
import { supabaseServerAdminRequest } from "@/lib/supabase/server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const STUDIO_PATH = "/admin/video/studio?panel=series";

// Typed as a const with an explicit `never` return, so the compiler knows every refusal above is
// unreachable-after: without it the plan's success branch is not narrowed and the action would have to
// re-check what it just refused.
const back: (error: string) => never = (error) => {
  redirect(`${STUDIO_PATH}&studioError=${encodeURIComponent(error)}`);
};

/**
 * The generate-episodes button, for one series.
 *
 * It does four things in order, and the order is the design:
 *   1. checks the permission, so a reader cannot spend a render;
 *   2. re-plans from a fresh read, because the page the button was on may be minutes old;
 *   3. refuses by name, in words, instead of failing after the click;
 *   4. only then inserts the episode row and the generation request.
 *
 * The episode row is the idempotency: `studio_episodes` carries a unique index on
 * (series_id, part_number, episode_number), so a double press loses at the database and comes back
 * as "already exists" rather than as a second film. The request is created only by the press that
 * won the insert, which is why the request cannot be duplicated by a refresh either.
 */
export async function generateSeriesEpisodeAction(formData: FormData) {
  await requireAdminPermission("video.manage");

  const seriesId = String(formData.get("seriesId") ?? "").trim();
  if (!UUID.test(seriesId)) back("معرّف المسلسل غير صالح.");

  const read = await readSeriesLibrary();
  if (!read.ok) back(read.error);

  const series = read.library.series.find((row) => row.id === seriesId);
  if (!series) back("المسلسل ده مش موجود في المكتبة، يمكن اتحذف من شاشة تانية.");

  const plan = planNextEpisode({
    series: series!,
    scenarios: read.library.scenarios,
    episodes: read.library.episodes,
    readiness: read.library.readiness,
  });
  if (!plan.ok) back(plan.reason);

  // The library row may already exist at scenario_ready - the seeder places it when the script lands.
  // That row is the episode this press is for, so it is moved to queued rather than duplicated; the
  // insert path is only for a series with no row for this episode at all. The decision lives in
  // episodeWriteFor, so "one press, one write, and a row that already exists is the row that moves"
  // is asserted by a test rather than by reading this branch.
  const write = episodeWriteFor(plan, series!);
  let episodeId: string | null = null;
  if (write.kind === "patch") {
    await supabaseServerAdminRequest<null>(`/rest/v1/studio_episodes?id=eq.${write.episodeId}`, {
      method: "PATCH",
      headers: { Prefer: "return=minimal" },
      body: JSON.stringify({
        scenario_id: write.scenarioId,
        status: write.status,
        character_ids: write.characterIds,
      }),
    });
    episodeId = write.episodeId;
  } else {
    const inserted = await supabaseServerAdminRequest<Array<{ id: string }>>(
      "/rest/v1/studio_episodes?on_conflict=series_id,part_number,episode_number&select=id",
      {
        method: "POST",
        headers: { Prefer: "resolution=ignore-duplicates,return=representation" },
        body: JSON.stringify({
          series_id: write.seriesId,
          scenario_id: write.scenarioId,
          part_number: write.partNumber,
          episode_number: write.episodeNumber,
          status: write.status,
          character_ids: write.characterIds,
        }),
      },
    );
    episodeId = Array.isArray(inserted) && inserted[0] ? inserted[0].id : null;
  }

  if (!episodeId) {
    back(`«${plan.seriesNameAr}»: ${episodeLabel(plan.partNumber, plan.episodeNumber)} متولدة بالفعل أو بتتولد دلوقتي، فمفيش رندر تاني اتعمل.`);
  }

  const scenario = plan.scenario;
  const citation = typeof scenario.scenario_body === "string"
    ? (scenario.scenario_body.match(/البخاري[^\n]{0,40}|مسلم[^\n]{0,40}|سورة[^\n]{0,40}/u)?.[0] ?? null)
    : null;

  const request = await createVideoGenerationRequest({
    title: `${plan.seriesNameAr} — ${scenario.title}`,
    description: `الحلقة ${plan.episodeNumber} من ${plan.seriesNameAr}`,
    category: "story",
    content: {
      renderer: "template",
      type: "story",
      sourceType: "story",
      seriesId: plan.seriesId,
      seriesSlug: plan.seriesSlug,
      partNumber: plan.partNumber,
      episodeNumber: plan.episodeNumber,
      scenarioId: scenario.id,
      studioEpisodeId: episodeId,
      script: scenario.scenario_body ?? "",
      characterIds: series!.character_ids ?? [],
      ...(citation ? { sourceLabel: citation } : {}),
    },
    options: {
      automationKey: `studio:${plan.seriesSlug}:p${plan.partNumber}:e${plan.episodeNumber}`,
      status: "pending",
    },
  });

  if (!request?.id) {
    await supabaseServerAdminRequest(
      `/rest/v1/studio_episodes?id=eq.${episodeId}`,
      {
        method: "PATCH",
        headers: { Prefer: "return=minimal" },
        body: JSON.stringify({ status: "failed", last_error: "تعذر إنشاء طلب التوليد." }),
      },
    );
    back(`«${plan.seriesNameAr}»: الحلقة اتسجلت بس طلب التوليد ما اتعملش، فالحلقة متعلمة «فشلت» ومحتاجة ضغطة تانية.`);
  }

  await supabaseServerAdminRequest(`/rest/v1/studio_episodes?id=eq.${episodeId}`, {
    method: "PATCH",
    headers: { Prefer: "return=minimal" },
    body: JSON.stringify({ request_id: request!.id }),
  });

  try {
    await recordAdminAuditEvent({
      action: "studio.generate_episode",
      permission: "video.manage",
      resourceType: "studio_episodes",
      resourceId: episodeId,
      metadata: {
        seriesSlug: plan.seriesSlug,
        partNumber: plan.partNumber,
        episodeNumber: plan.episodeNumber,
        scenarioId: scenario.id,
        requestId: request!.id,
      },
    });
  } catch (error) {
    // The render is queued and the audit is a record of it; a failed record must not read as a
    // failed generation, and the queue row is the truth either way.
    console.error("[studio] audit event failed after a queued episode:", error);
  }

  revalidatePath("/admin/video/studio");
  redirect(`${STUDIO_PATH}&studioQueued=${encodeURIComponent(`${plan.seriesNameAr} — ${scenario.title}`)}`);
}
