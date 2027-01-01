/**
 * The reads behind the plates studio page.
 *
 * The store is a committed JSON file, so it is imported rather than fetched: a library that could not
 * render because a request failed would be a screen that blames the network for a file in the repository.
 * The films come from the generation queue, and their background attribution is read from the row.
 *
 * A failed film read is reported, not rendered as an empty library: "no film has used this plate" and
 * "I could not read the films" look the same on screen and mean opposite things.
 */
import store from "@/features/videos/data/background-store.json";
import { supabaseServerAdminRequest } from "@/lib/supabase/admin-rest";

import type { BackgroundPlate, BackgroundSequence } from "@/features/videos/services/background-store";
import { backgroundUsageIndex, parseBackgroundAttribution } from "@/features/videos/services/background-attribution";
import { buildPlateLibrary, type PlateLibrary } from "@/features/videos/services/plate-library";

export type TypeBindingRow = {
  typeSlug: string;
  nameAr: string;
  templateSlug: string | null;
  backgroundFamily: string | null;
};

export type RecentFilmRow = {
  id: string;
  title: string | null;
  sequenceId: string | null;
  family: string | null;
  /** Set when a person chose this film's background, so the page can say so. */
  overrideRequested: string | null;
  overrideRecordedAt: string | null;
  /** Why a person's choice did not apply, when it did not. */
  overrideRejected: string | null;
};

export type PlateStudioSnapshot = {
  library: PlateLibrary;
  /** null means the films could not be read, which is not the same as no film having used a plate. */
  filmsReadable: boolean;
  filmsRead: number;
  typeBindings: TypeBindingRow[];
  bindingsReadable: boolean;
  recentFilms: RecentFilmRow[];
};

const FILM_LIMIT = 300;

export async function loadPlateStudio(): Promise<PlateStudioSnapshot> {
  const plates = (store.plates ?? []) as BackgroundPlate[];
  const sequences = (store.sequences ?? []) as BackgroundSequence[];

  const [filmRows, typeRows] = await Promise.all([
    supabaseServerAdminRequest<Array<{ id?: string | null; title?: string | null; content?: unknown }>>(
      `/rest/v1/video_generation_requests?select=id,title,content&order=created_at.desc&limit=${FILM_LIMIT}`,
    ).catch(() => null),
    supabaseServerAdminRequest<Array<{ type_slug?: string; name_ar?: string; template_slug?: string | null; background_family?: string | null }>>(
      "/rest/v1/studio_type_panel?select=type_slug,name_ar,template_slug,background_family&order=sort_order.asc",
    ).catch(() => null),
  ]);

  const usage = backgroundUsageIndex(filmRows ?? []);
  const typeBindings: TypeBindingRow[] = (typeRows ?? []).map((row) => ({
    typeSlug: String(row.type_slug ?? ""),
    nameAr: String(row.name_ar ?? row.type_slug ?? ""),
    templateSlug: row.template_slug ?? null,
    backgroundFamily: row.background_family ?? null,
  }));

  // The last dozen films, with what each drew and whether a person chose it: this is the list a person
  // looks at when they want to change one, so it carries the answer rather than an id.
  const recentFilms: RecentFilmRow[] = (filmRows ?? []).slice(0, 12).map((row) => {
    const content = (row.content ?? {}) as Record<string, unknown>;
    const render = (content.render ?? {}) as Record<string, unknown>;
    const attribution = parseBackgroundAttribution(render.background ?? content.background);
    return {
      id: String(row.id ?? ""),
      title: typeof row.title === "string" ? row.title : null,
      sequenceId: attribution?.sequenceId ?? null,
      family: attribution?.family ?? null,
      overrideRequested: attribution?.override?.requested ?? null,
      overrideRecordedAt: attribution?.override?.recordedAt ?? null,
      overrideRejected: attribution?.overrideRejected ?? null,
    };
  });

  return {
    library: buildPlateLibrary({ plates, sequences, usage }),
    recentFilms,
    filmsReadable: filmRows !== null,
    filmsRead: (filmRows ?? []).length,
    typeBindings,
    bindingsReadable: typeRows !== null,
  };
}
