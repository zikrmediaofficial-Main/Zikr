"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { requireAdminPermission } from "@/features/admin/services/admin";
import { recordAdminAuditEvent } from "@/features/admin/services/audit";
import { hasAdminPermission } from "@/features/admin/services/permissions";
import { readSeriesLibrary } from "@/features/studio/services/series-library-read";
import { episodeLabel, episodeWriteFor, planNextEpisode } from "@/features/studio/services/series-library";
import {
  assertStudioEpisodeSlotFree,
  parseStudioPublishTime,
  placeStudioEpisodeForPublish,
  resolveStudioEpisodeSlot,
  studioEpisodeTargets,
  StudioEpisodePlacementError,
  STUDIO_EPISODE_PLACEMENT_KEY,
  STUDIO_EPISODE_TEMPLATE_VERSION,
  type AdminRequestFn,
  type StudioEpisodeFilm,
  type StudioEpisodePlacement,
} from "@/features/studio/services/studio-episode-placement";
import { createVideoGenerationRequest } from "@/features/videos/services/video-automation";
import { resolveVideoMediaUrl } from "@/features/videos/services/video-media-contract";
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

/** The permissions a placement needs: managing the studio is not the same as publishing to a channel. */
const STUDIO_PUBLISH_PERMISSION = "social.publish";

type StudioEpisodeReadRow = {
  id: string;
  series_id: string;
  scenario_id: string | null;
  part_number: number;
  episode_number: number;
  status: string;
  request_id: string | null;
  video_id: string | null;
};

type StudioSeriesReadRow = { id: string; slug: string; name_ar: string };
type StudioScenarioReadRow = { id: string; title: string; scenario_body: string | null };
type StudioFilmReadRow = {
  id: string;
  title: string | null;
  duration: number | null;
  published: boolean | null;
  metadata: Record<string, unknown> | null;
};

function cairoSlotLabel(iso: string): string {
  try {
    return new Intl.DateTimeFormat("ar-EG", {
      timeZone: "Africa/Cairo",
      weekday: "long",
      day: "numeric",
      month: "long",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

/**
 * The publish-now button, for one episode.
 *
 * What it does: takes one episode that is at `ready` with a film attached, and places it on the
 * social queue with its own film, title, caption and sources - on a publish time that is either the
 * first free slot the schedule offers or the time the press named. What it does not do: publish.
 * Nothing here uploads, and nothing here touches a channel - the publisher claims the row at its
 * slot, so quota, rate limits, the purge lock, media validation and the retry accounting all stay in
 * the one place they already live.
 *
 * A named time is not a suggestion: it is checked against the queue for that platform and Cairo day
 * before anything is written, and refused with the reason when a film already holds it. The
 * allocator is only asked when no time was named.
 *
 * The order is the design, and it is the same order the generate button uses:
 *   1. check the permission, so a reader cannot spend a channel's quota;
 *   2. re-read the episode, its series, its scenario and its film, because the page may be minutes
 *      old and the episode may have moved;
 *   3. refuse by name, in words, instead of failing after the press;
 *   4. only then create the generation request the row must point at, and insert the row.
 *
 * A second press is not a second film: the row is keyed on the episode, so the press that loses
 * finds the row the first one wrote and says so.
 */
export async function publishStudioEpisodeAction(formData: FormData) {
  const admin = await requireAdminPermission("video.manage");
  if (!hasAdminPermission(admin.role, STUDIO_PUBLISH_PERMISSION)) {
    back("الحساب ده معاه إدارة الفيديو، والنشر الاجتماعي صلاحية تانية (social.publish). الحلقة متلمستش.");
  }

  const episodeId = String(formData.get("episodeId") ?? "").trim();
  if (!UUID.test(episodeId)) back("معرّف الحلقة غير صالح.");

  // A time is optional, and empty means "the schedule decides" - the behaviour the button had before
  // it could be given one. A typed time is Cairo wall clock, because the input carries no zone and
  // every publish time in this system is Cairo. It is read before the episode is, so a date that does
  // not exist is refused before any read or write happens, rather than falling back to the allocator
  // and placing the film somewhere nobody asked for.
  let chosenTime: string | null = null;
  // A form entry is a string or a File, and a File cannot be a time: anything that is not a string is
  // read as an empty field, which keeps the allocator's behaviour rather than failing a press on a
  // value the form never sends.
  const submittedTime = formData.get("scheduledAt");
  try {
    chosenTime = parseStudioPublishTime(typeof submittedTime === "string" ? submittedTime : null);
  } catch (error) {
    if (!(error instanceof StudioEpisodePlacementError)) throw error;
    back(
      "الميعاد اللي اتكتب مش ميعاد صالح. الحلقة متلمستش — اكتب التاريخ والوقت بتوقيت القاهرة، أو سيب الخانة فاضية والنظام هيختار أول ميعاد فاضي.",
    );
  }

  const adminRequest: AdminRequestFn = async <T,>(path: string, init?: RequestInit): Promise<T | null> =>
    supabaseServerAdminRequest<T>(path, init as Parameters<typeof supabaseServerAdminRequest>[1]);

  // The reads are one try, and the refusals are after it, so a database that is answering with an
  // error is reported as that and not as "the episode does not exist". A press that cannot read is a
  // press that must not write: nothing below runs, and the person is told which of the two happened.
  let episodeRows: StudioEpisodeReadRow[] | null = null;
  let seriesRows: StudioSeriesReadRow[] | null = null;
  let scenarioRows: StudioScenarioReadRow[] | null = null;
  let filmRows: StudioFilmReadRow[] | null = null;
  try {
    episodeRows = await supabaseServerAdminRequest<StudioEpisodeReadRow[]>(
      `/rest/v1/studio_episodes?id=eq.${encodeURIComponent(episodeId)}&select=id,series_id,scenario_id,part_number,episode_number,status,request_id,video_id&limit=1`,
    );
    const found = Array.isArray(episodeRows) ? episodeRows[0] : undefined;
    if (found) {
      seriesRows = await supabaseServerAdminRequest<StudioSeriesReadRow[]>(
        `/rest/v1/studio_series?id=eq.${encodeURIComponent(found.series_id)}&select=id,slug,name_ar&limit=1`,
      );
      if (found.scenario_id) {
        scenarioRows = await supabaseServerAdminRequest<StudioScenarioReadRow[]>(
          `/rest/v1/studio_scenarios?id=eq.${encodeURIComponent(found.scenario_id)}&select=id,title,scenario_body&limit=1`,
        );
      }
      if (found.video_id) {
        filmRows = await supabaseServerAdminRequest<StudioFilmReadRow[]>(
          `/rest/v1/videos?id=eq.${encodeURIComponent(found.video_id)}&select=id,title,duration,published,metadata&limit=1`,
        );
      }
    }
  } catch (error) {
    console.error("[studio] publish read failed:", error);
    back("تعذر قراءة الحلقة من قاعدة البيانات، فمفيش حاجة اتحطت في الطابور. جرّب تاني بعد شوية.");
  }

  const episode = Array.isArray(episodeRows) ? episodeRows[0] : undefined;
  if (!episode) back("الحلقة دي مش موجودة، يمكن اتحذفت من شاشة تانية.");

  const series = Array.isArray(seriesRows) ? seriesRows[0] : undefined;
  if (!series) back("المسلسل بتاع الحلقة مش موجود، فالحلقة مش هتتنشر من غير سلسلة.");

  const scenario: StudioScenarioReadRow | null = Array.isArray(scenarioRows) ? scenarioRows[0] ?? null : null;
  const film: StudioFilmReadRow | null = Array.isArray(filmRows) ? filmRows[0] ?? null : null;

  const metadata = film?.metadata ?? {};
  const filmForPlacement: StudioEpisodeFilm | null = film
    ? {
        id: film.id,
        title: film.title ?? scenario?.title ?? "",
        videoUrl: resolveVideoMediaUrl({ ...film, metadata }),
        durationSeconds: Number.isFinite(Number(film.duration)) && Number(film.duration) > 0
          ? Number(film.duration)
          : Number.isFinite(Number(metadata.durationSeconds))
            ? Number(metadata.durationSeconds)
            : null,
        sha256: typeof metadata.mediaSha256 === "string" ? metadata.mediaSha256 : null,
        sourceCitation: typeof metadata.sourceCitation === "string" ? metadata.sourceCitation : null,
        hashtags: typeof metadata.hashtags === "string" ? metadata.hashtags : null,
        published: film.published === true,
      }
    : null;

  const placedBy = String(admin.display_name ?? "").trim() || String(admin.email ?? "").trim() || admin.id;
  const placement: StudioEpisodePlacement = {
    episode: {
      id: episode!.id,
      partNumber: episode!.part_number,
      episodeNumber: episode!.episode_number,
      status: episode!.status,
      scenarioId: episode!.scenario_id,
      videoId: episode!.video_id,
      requestId: episode!.request_id,
    },
    series: { id: series!.id, slug: series!.slug, nameAr: series!.name_ar },
    scenario: scenario ? { id: scenario.id, title: scenario.title, body: scenario.scenario_body } : null,
    film: filmForPlacement,
    placedBy,
    placedAt: new Date().toISOString(),
    // Null keeps the allocator in charge; a time is placed exactly, after the queue is checked for it.
    scheduledAt: chosenTime,
    requestId: episode!.request_id,
    targets: studioEpisodeTargets(),
  };

  let result: Awaited<ReturnType<typeof placeStudioEpisodeForPublish>>;
  try {
    result = await placeStudioEpisodeForPublish(
      placement,
      adminRequest,
      async (placing, row) => {
        const record = (row.metadata[STUDIO_EPISODE_PLACEMENT_KEY] ?? {}) as Record<string, unknown>;
        const durationSeconds = Number(record.durationSeconds);
        const created = await createVideoGenerationRequest({
          title: row.title,
          description: `الحلقة ${placing.episode.episodeNumber} من ${placing.series.nameAr}`,
          category: "other",
          content: {
            placement: "studio-episode",
            // The film's own bytes are its identity, exactly as they are for a handmade film: no
            // template rendered these words, so nothing here claims a render.
            filmSha256: record.filmSha256,
            templateVersion: STUDIO_EPISODE_TEMPLATE_VERSION,
            durationSeconds,
            studioEpisodeId: placing.episode.id,
            seriesId: placing.series.id,
            seriesSlug: placing.series.slug,
            partNumber: placing.episode.partNumber,
            episodeNumber: placing.episode.episodeNumber,
            scenarioId: placing.scenario?.id ?? null,
            videoId: placing.episode.videoId,
            audience: "general",
            sourceCitation: record.sourceCitation ?? null,
            sourceLinks: record.sourceLinks ?? [],
            placedBy: placing.placedBy,
            record:
              "Records a finished studio episode placed on the publish queue from the studio library. " +
              "Not produced by the video pipeline: no template version, render timing or source hash is claimed.",
          },
          options: {
            status: "completed",
            videoUrl: row.video_url,
            provider: "studio-episode-manual",
            deriveMeasurements: false,
            automationKey: "studio-episode:" + placing.episode.id,
            durationSeconds,
            request: adminRequest,
          },
        });
        const requestId = created?.id ?? null;
        if (requestId) {
          // The episode now names the request that describes its film. Best effort: the queue row is
          // the placement, and a failed link must not read as a failed placement.
          try {
            await adminRequest(`/rest/v1/studio_episodes?id=eq.${encodeURIComponent(placing.episode.id)}`, {
              method: "PATCH",
              headers: { Prefer: "return=minimal" },
              body: JSON.stringify({ request_id: requestId }),
            });
          } catch (error) {
            console.error("[studio] episode request link failed after a placed episode:", error);
          }
        }
        return requestId;
      },
      (row) => resolveStudioEpisodeSlot({ targets: row.target_platforms, request: adminRequest }),
      (row, scheduledAt) =>
        assertStudioEpisodeSlotFree({ scheduledAt, targets: row.target_platforms, request: adminRequest }),
    );
  } catch (error) {
    if (error instanceof StudioEpisodePlacementError) back(error.message);
    // Anything else is the database or the network, not the episode: say what is and is not known
    // rather than showing an error page. A row may have been written before the failure, so the
    // sentence points at the queue instead of promising nothing was recorded - and the press is
    // idempotent, so a second one cannot put the film on the channel twice.
    console.error("[studio] publish placement failed:", error);
    back("حصل خطأ قبل ما نتأكد إن الحلقة اتسجلت في طابور النشر. راجع الطابور قبل ما تضغط تاني — الضغط التاني مش هيزوّد نسخة.");
  }

  const label = episodeLabel(episode!.part_number, episode!.episode_number);
  try {
    await recordAdminAuditEvent({
      action: "studio.publish_episode",
      permission: STUDIO_PUBLISH_PERMISSION,
      resourceType: "social_publish_queue",
      resourceId: result.queueRowId ?? undefined,
      metadata: {
        status: result.status,
        episodeId: episode!.id,
        seriesSlug: series!.slug,
        partNumber: episode!.part_number,
        episodeNumber: episode!.episode_number,
        videoId: episode!.video_id,
        targets: result.targets,
        scheduledAt: result.scheduledAt,
        requestCreated: result.requestCreated,
      },
    });
  } catch (error) {
    // The row is written and the publisher will act on it; a failed audit record must not read as
    // a failed placement.
    console.error("[studio] audit event failed after a placed episode:", error);
  }

  revalidatePath("/admin/video/studio");
  const when = result.scheduledAt ? cairoSlotLabel(result.scheduledAt) : null;
  redirect(
    `${STUDIO_PATH}&studioPublished=${encodeURIComponent(
      result.status === "already_queued"
        ? `${label}: كانت متحطة في طابور النشر بالفعل${when ? ` — ${when}` : ""}. مفيش نسخة تانية اتضافت.`
        : `${label}: اتحطت في طابور النشر${when ? ` — ${when}` : ""}. مش هتتنشر غير لما الطابور ياخدها في ميعادها.`,
    )}`,
  );
}
