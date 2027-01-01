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
import { backgroundUsageIndex } from "@/features/videos/services/background-attribution";
import { buildPlateLibrary, type PlateLibrary } from "@/features/videos/services/plate-library";

export type TypeBindingRow = {
  typeSlug: string;
  nameAr: string;
  templateSlug: string | null;
  backgroundFamily: string | null;
};

export type PlateStudioSnapshot = {
  library: PlateLibrary;
  /** null means the films could not be read, which is not the same as no film having used a plate. */
  filmsReadable: boolean;
  filmsRead: number;
  typeBindings: TypeBindingRow[];
  bindingsReadable: boolean;
};

const FILM_LIMIT = 300;

export async function loadPlateStudio(): Promise<PlateStudioSnapshot> {
  const plates = (store.plates ?? []) as BackgroundPlate[];
  const sequences = (store.sequences ?? []) as BackgroundSequence[];

  const [filmRows, typeRows] = await Promise.all([
    supabaseServerAdminRequest<Array<{ id?: string | null; content?: unknown }>>(
      `/rest/v1/video_generation_requests?select=id,content&order=created_at.desc&limit=${FILM_LIMIT}`,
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

  return {
    library: buildPlateLibrary({ plates, sequences, usage }),
    filmsReadable: filmRows !== null,
    filmsRead: (filmRows ?? []).length,
    typeBindings,
    bindingsReadable: typeRows !== null,
  };
}
