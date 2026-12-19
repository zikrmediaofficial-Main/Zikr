import "server-only";

import { createAdminClient } from "@/lib/supabase/server";
import { CURATED_AUDIO_LIBRARY, getCuratedAudioByStoragePath } from "@/lib/audio/curated-library";

export type SiteAudioAsset = {
  id: string;
  kind: "adhan" | "salawat" | "dhikr";
  title: string | null;
  url: string;
  updatedAt: string | null;
  isPrimary: boolean;
  isHuman: boolean;
  sourceUrl: string | null;
  sourceName: string | null;
  license: string | null;
  attribution: string | null;
  isCurated: boolean;
};

const DEFAULT_CURATED_KEYS = new Set([
  "adhan:beautiful",
  "salawat:muhammad-pbuh",
  "dhikr:subhanallah-1",
]);

function getCuratedFallbackLibrary(): SiteAudioAsset[] {
  return CURATED_AUDIO_LIBRARY.map(audio => ({
    id: "curated:" + audio.key,
    kind: audio.kind,
    title: audio.title,
    url: audio.webUrl,
    updatedAt: null,
    isPrimary: DEFAULT_CURATED_KEYS.has(audio.key),
    isHuman: true,
    sourceUrl: audio.sourceUrl,
    sourceName: audio.sourceName,
    license: audio.license,
    attribution: audio.attribution ?? null,
    isCurated: true,
  }));
}

function resolveAudio(storagePath: string, db: ReturnType<typeof createAdminClient>) {
  const curated = getCuratedAudioByStoragePath(storagePath);
  if (curated) {
    return {
      url: curated.webUrl,
      isHuman: true,
      sourceUrl: curated.sourceUrl,
      sourceName: curated.sourceName,
      license: curated.license,
      attribution: curated.attribution ?? null,
      isCurated: true,
    };
  }

  if (/^https?:\/\//i.test(storagePath)) {
    return {
      url: storagePath,
      isHuman: false,
      sourceUrl: storagePath,
      sourceName: "مصدر خارجي",
      license: null,
      attribution: null,
      isCurated: false,
    };
  }

  return {
    url: db.storage.from("site-audio").getPublicUrl(storagePath).data.publicUrl,
    isHuman: false,
    sourceUrl: null,
    sourceName: null,
    license: null,
    attribution: null,
    isCurated: false,
  };
}


/** Where the prebuild writes the audio catalogue, and where this module reads it back. */
export const BAKED_SITE_AUDIO_PATH = "offline-content/v1/site-audio-catalogue.json";

export type SiteAudioRow = {
  id: string;
  kind: string;
  title: string | null;
  storage_path: string;
  is_primary: boolean;
  updated_at: string | null;
  created_at: string | null;
};

export type BakedSiteAudio = { generatedAt: string; rows: SiteAudioRow[] };

async function readBakedSiteAudio(): Promise<BakedSiteAudio | null> {
  try {
    const { readPublicJson } = await import("@/lib/server/public-asset");
    const baked = await readPublicJson<BakedSiteAudio>(BAKED_SITE_AUDIO_PATH);
    if (!baked || !Array.isArray(baked.rows) || baked.rows.length === 0) return null;
    return baked;
  } catch (error) {
    console.error("[site-audio] baked catalogue unreadable:", error);
    return null;
  }
}

/**
 * The catalogue from the baked rows, in the same shape the database path produces.
 *
 * The URLs are resolved here rather than stored, because they are derived from the storage path and
 * the curated library, and storing a resolved URL would freeze one that a later change to the curated
 * catalogue should have moved.
 */
function bakedLibrary(baked: BakedSiteAudio, db: ReturnType<typeof createAdminClient> | null): SiteAudioAsset[] {
  return baked.rows.map((row) => {
    const resolved = db
      ? resolveAudio(row.storage_path, db)
      : { url: row.storage_path, isHuman: false, sourceUrl: null, sourceName: null, license: null, attribution: null, isCurated: false };
    return {
      id: row.id,
      kind: row.kind as SiteAudioAsset["kind"],
      title: row.title ?? null,
      updatedAt: row.updated_at ?? null,
      isPrimary: Boolean(row.is_primary),
      ...resolved,
    };
  });
}

/**
 * Where the catalogue came from.
 *
 * A fallback that is indistinguishable from success cannot be monitored, and this one was
 * indistinguishable from the day it was written: with the database unreachable the route answered 200
 * and served the curated catalogue, so every uploaded asset was gone while the surface looked healthy.
 * The route turns this into a header, so a monitor can see which source answered and how many assets
 * it held.
 */
export type SiteAudioSource = "database" | "baked" | "curated";

export type SiteAudioLibraryState = { source: SiteAudioSource; assets: SiteAudioAsset[] };

export async function getSiteAudioLibraryState(): Promise<SiteAudioLibraryState> {
  try {
    const db = createAdminClient();
    const { data, error } = await db
      .from("site_audio_assets")
      .select("id,kind,title,storage_path,is_primary,updated_at,created_at")
      .in("kind", ["adhan", "salawat", "dhikr"])
      .order("kind", { ascending: true })
      .order("is_primary", { ascending: false })
      .order("created_at", { ascending: true });

    // A successful empty result is authoritative for the database-managed
    // rows, but must not leave a public audio category unusable. The curated
    // catalogue fills only categories with no database rows below.
    if (error) throw error;

    const databaseAssets = (data ?? []).map(asset => {
      const resolved = resolveAudio(asset.storage_path, db);
      return {
        id: asset.id,
        kind: asset.kind as SiteAudioAsset["kind"],
        title: asset.title ?? null,
        updatedAt: asset.updated_at ?? null,
        isPrimary: Boolean(asset.is_primary),
        ...resolved,
      };
    });

    // Keep every public audio category usable even when only some categories
    // have been populated in Supabase. Existing DB rows remain authoritative
    // for their own kind; the reviewed static catalogue fills missing kinds.
    const populatedKinds = new Set(databaseAssets.map(asset => asset.kind));
    const missingKindFallbacks = getCuratedFallbackLibrary().filter(
      asset => !populatedKinds.has(asset.kind),
    );
    return { source: "database", assets: [...databaseAssets, ...missingKindFallbacks] };
  } catch (error) {
    console.error(
      "[site-audio] Database catalogue unavailable; serving the baked catalogue:",
      error instanceof Error ? error.message : "unknown error",
    );
    // The bundled curated catalogue is the last resort, not the first: it holds only the reviewed
    // static recordings, so serving it alone would drop every asset an admin uploaded. The baked
    // artefact carries the database rows as they stood at build time, and the curated catalogue fills
    // only the kinds it has no rows for - the same rule the healthy path uses.
    //
    // A healthy database still wins, and the fallback is only reached when the read throws. Nothing
    // here depends on today: an audio asset's URL does not change with the date, so the rows are what
    // is baked and the URLs are resolved at request time.
    const baked = await readBakedSiteAudio();
    if (baked) {
      let db: ReturnType<typeof createAdminClient> | null = null;
      try {
        db = createAdminClient();
      } catch {
        db = null;
      }
      const bakedAssets = bakedLibrary(baked, db);
      const populatedKinds = new Set(bakedAssets.map(asset => asset.kind));
      const missingKindFallbacks = getCuratedFallbackLibrary().filter(asset => !populatedKinds.has(asset.kind));
      console.error(`[site-audio] serving the baked catalogue instead: ${bakedAssets.length} asset(s), written ${baked.generatedAt}`);
      return { source: "baked", assets: [...bakedAssets, ...missingKindFallbacks] };
    }
    return { source: "curated", assets: getCuratedFallbackLibrary() };
  }
}

export async function getPrimarySiteAudioAssets(): Promise<Record<string, SiteAudioAsset>> {
  const library = await getSiteAudioLibrary();
  return Object.fromEntries(library.filter(asset => asset.isPrimary).map(asset => [asset.kind, asset]));
}

/** The catalogue alone, for callers that do not need to know where it came from. */
export async function getSiteAudioLibrary(): Promise<SiteAudioAsset[]> {
  return (await getSiteAudioLibraryState()).assets;
}
