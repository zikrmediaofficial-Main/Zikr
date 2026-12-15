#!/usr/bin/env node
/**
 * What the generated-scene shelf actually holds, by theme, against the themes the pipeline asked for.
 *
 * The question this answers is not "how many scenes do we have" but "how many of the looks we
 * actually request could be served without generating again". A theme with zero scenes is printed
 * as zero rather than left out, because a gap you cannot see is a gap that gets filled by
 * generating the same look a second time.
 *
 * Generated scenes only: the hand-uploaded clips are a different provenance and are counted apart,
 * never merged into the generated total.
 */
import { supabaseServerAdminRequest } from "../src/lib/supabase/admin-rest";

type ClipRow = { visual_theme: string | null; mood: string | null; topic: string | null; duration_seconds: number | null };
type RequestRow = { content: { visualTheme?: unknown } | null };

async function main() {
  const scenes = await supabaseServerAdminRequest<ClipRow[]>(
    "/rest/v1/video_clip_library?select=visual_theme,mood,topic,duration_seconds&origin=eq.generated&status=eq.approved&limit=5000",
  );
  const manual = await supabaseServerAdminRequest<ClipRow[]>(
    "/rest/v1/video_clip_library?select=visual_theme&origin=eq.manual&status=eq.approved&limit=5000",
  );
  const requests = await supabaseServerAdminRequest<RequestRow[]>(
    "/rest/v1/video_generation_requests?select=content&limit=1000",
  );

  const requested = new Map<string, number>();
  for (const row of requests) {
    const theme = row.content?.visualTheme;
    if (typeof theme !== "string" || !theme.trim()) continue;
    requested.set(theme.trim(), (requested.get(theme.trim()) ?? 0) + 1);
  }

  const held = new Map<string, number>();
  for (const row of scenes) {
    const theme = row.visual_theme?.trim() || "(untagged)";
    held.set(theme, (held.get(theme) ?? 0) + 1);
  }

  const themes = [...new Set([...requested.keys(), ...held.keys()])].sort();
  const covered = themes.filter((theme) => (held.get(theme) ?? 0) > 0);
  const requestedThemes = [...requested.keys()];

  console.log("generated scenes: " + scenes.length + " (hand-uploaded clips kept apart: " + manual.length + ")");
  console.log("themes requested: " + requestedThemes.length + "; themes with at least one scene: " + covered.length);

  const thin: string[] = [];
  const empty: string[] = [];
  console.log("\nper theme (requested x held):");
  for (const theme of themes) {
    const asked = requested.get(theme) ?? 0;
    const have = held.get(theme) ?? 0;
    if (asked > 0 && have === 0) empty.push(theme);
    else if (asked > 0 && have < 2) thin.push(theme);
    console.log(
      "  " + theme.padEnd(20) + " asked " + String(asked).padStart(3) + "  held " + String(have).padStart(3),
    );
  }

  console.log("\nempty for themes that were requested: " + (empty.length ? empty.join(", ") : "none"));
  console.log("thin (one scene only): " + (thin.length ? thin.join(", ") : "none"));

  const durations = scenes.map((row) => Number(row.duration_seconds ?? 0)).filter((value) => value > 0);
  if (durations.length) {
    const mean = durations.reduce((sum, value) => sum + value, 0) / durations.length;
    console.log(
      "\nscene length: mean " + mean.toFixed(1) + "s, min " + Math.min(...durations).toFixed(1) +
      "s, max " + Math.max(...durations).toFixed(1) + "s",
    );
  }
}

main().catch((error) => {
  console.error("scene capture coverage failed: " + (error instanceof Error ? error.message : String(error)));
  process.exitCode = 1;
});
