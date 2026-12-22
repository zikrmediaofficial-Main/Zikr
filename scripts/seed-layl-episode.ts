/**
 * Queue one Layl episode by hand.
 *
 * The weekly seeder only advances on Sunday and only after the previous episode completed
 * (see `resolveNextScheduledLaylEpisode`), which is right for the schedule but leaves no way to
 * queue a specific episode for a render check. This builds the same request payload the seeder
 * builds, for the episode number you name, and refuses to duplicate one that already exists.
 *
 *   npx tsx scripts/seed-layl-episode.ts --episode 3 --dry-run
 *   npx tsx scripts/seed-layl-episode.ts --episode 3
 *
 * The request lands as `pending` with `approvalStatus: awaiting_automated_review`; publishing
 * stays behind the normal automated review and approval gate.
 */

import { supabaseServerAdminRequest } from "../src/lib/supabase/admin-rest";
import { videoContentHash, sourceHash } from "../src/features/videos/providers/content-hash";
import { CURRENT_VIDEO_RENDERER_VERSION } from "../src/features/videos/services/video-template-version";
import {
  countLaylNarrationWords,
  LAYL_EPISODES,
  LAYL_MAX_DURATION_SECONDS,
  LAYL_MAX_NARRATION_WORDS,
  LAYL_PROGRAM_ID,
  LAYL_PROGRAM_TITLE,
  LAYL_VOICE_PROFILE,
  LAYL_VISUAL_THEME,
} from "../src/features/videos/data/layl-program";

const SEASON_NUMBER = 1;

function flag(name: string): string | null {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 ? process.argv[index + 1] ?? "" : null;
}

function hasFlag(name: string): boolean {
  return process.argv.includes(`--${name}`);
}

function buildRequest(episodeNumber: number) {
  const episode = LAYL_EPISODES.find((entry) => entry.number === episodeNumber);
  if (!episode) {
    throw new Error(
      `Layl episode ${episodeNumber} does not exist; the program has ${LAYL_EPISODES.length} episodes.`,
    );
  }
  const narration = episode.script.trim();
  const narrationWords = countLaylNarrationWords(narration);
  if (narrationWords > LAYL_MAX_NARRATION_WORDS) {
    throw new Error(
      `Layl episode ${episodeNumber} exceeds its narration budget (${narrationWords}/${LAYL_MAX_NARRATION_WORDS} words).`,
    );
  }

  const automationKey = `layl-manual:season-${SEASON_NUMBER}:episode-${episode.number}`;
  const content: Record<string, unknown> = {
    renderer: "template",
    type: "layl_program_episode",
    workflow: "layl-program",
    programId: LAYL_PROGRAM_ID,
    seriesId: LAYL_PROGRAM_ID,
    seriesTitle: LAYL_PROGRAM_TITLE,
    seasonNumber: SEASON_NUMBER,
    episodeNumber: episode.number,
    episodeTitle: episode.title,
    sourceType: "editorial",
    sourceLabel: episode.referenceLabel,
    sourceUrl: episode.referenceUrl,
    editorialNote: episode.editorialNote,
    textAr: narration,
    text: narration,
    script: narration,
    prompt: narration,
    narration,
    audience: "general",
    language: "ar-EG",
    voiceProfile: LAYL_VOICE_PROFILE,
    visualTheme: LAYL_VISUAL_THEME,
    visualBackground: episode.visualBackground,
    videoFormat: "vertical",
    resolution: "1080x1920",
    maxDurationSeconds: LAYL_MAX_DURATION_SECONDS,
    platformAudience: "general",
    approvalStatus: "awaiting_automated_review",
    automationKey,
    templateBindingMode: "specialized",
    templateBindingReason: "dedicated-layl-program-renderer",
    aiMode: "layl-scripted",
    contentFormat: "weekly_program_episode",
  };

  const contentHash = videoContentHash({
    category: "other",
    sourceId: `${LAYL_PROGRAM_ID}:season-${SEASON_NUMBER}:episode-${episode.number}`,
    text: narration,
    format: "vertical",
    templateVersion: CURRENT_VIDEO_RENDERER_VERSION,
    language: "ar-EG",
    style: LAYL_VISUAL_THEME,
  });
  const sourceHashValue = sourceHash({
    sourceId: `${LAYL_PROGRAM_ID}:season-${SEASON_NUMBER}:episode-${episode.number}`,
    sourceUrl: episode.referenceUrl,
    text: narration,
  });

  return {
    title: `${LAYL_PROGRAM_TITLE} — الحلقة ${episode.number}: ${episode.title}`,
    description: episode.description,
    category: "other",
    content: { ...content, contentHash, sourceHash: sourceHashValue, templateVersion: CURRENT_VIDEO_RENDERER_VERSION },
    duration: 120,
    status: "pending",
    automation_key: automationKey,
    content_hash: contentHash,
    source_hash: sourceHashValue,
    provider: "template",
    template_version: CURRENT_VIDEO_RENDERER_VERSION,
  };
}

async function main() {
  const episodeNumber = Number(flag("episode"));
  if (!Number.isInteger(episodeNumber) || episodeNumber < 1) {
    throw new Error("Pass --episode <number>");
  }
  const payload = buildRequest(episodeNumber);

  const existing = await supabaseServerAdminRequest<Array<{ id: string; status: string }>>(
    `/rest/v1/video_generation_requests?automation_key=eq.${encodeURIComponent(String(payload.automation_key))}&select=id,status&limit=1`,
  );
  if (existing && existing.length > 0) {
    console.log(JSON.stringify({ skipped: true, reason: "already queued", id: existing[0].id, status: existing[0].status }));
    return;
  }

  if (hasFlag("dry-run")) {
    console.log(JSON.stringify({ dryRun: true, title: payload.title, automationKey: payload.automation_key, contentHash: payload.content_hash.slice(0, 12) }, null, 2));
    return;
  }

  const inserted = await supabaseServerAdminRequest<Array<{ id: string; status: string }>>(
    "/rest/v1/video_generation_requests?select=id,status",
    {
      method: "POST",
      headers: { "Content-Type": "application/json", Prefer: "return=representation" },
      body: JSON.stringify(payload),
    },
  );
  console.log(JSON.stringify({ queued: true, episode: episodeNumber, id: inserted?.[0]?.id ?? null, status: inserted?.[0]?.status ?? null }, null, 2));
}

main().catch((error) => {
  console.error("[seed-layl-episode] failed:", error);
  process.exitCode = 1;
});
