import "server-only";

import { bumpPublicContentCacheVersion, createClient } from "@/lib/supabase/server";

export type AdminBattle = {
  id: string;
  name_ar: string;
  name_en: string | null;
  slug: string;
  year_hijri: number | null;
  published: boolean;
  metadata: Record<string, unknown> | null;
};

export type AdminBattlesReadResult = {
  rows: AdminBattle[];
  ok: boolean;
};

export async function getAdminBattles(): Promise<AdminBattlesReadResult> {
  try {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("battles")
      .select("id,name_ar,name_en,slug,year_hijri,published,metadata")
      .order("year_hijri", { ascending: true });
    if (error) {
      console.error("[admin/battles] failed to load battles:", error);
      return { rows: [], ok: false };
    }
    return { rows: data ?? [], ok: true };
  } catch (error) {
    console.error("[admin/battles] failed to load battles:", error);
    return { rows: [], ok: false };
  }
}

export async function saveAdminBattleVideo(
  id: string,
  videoId: string | null,
): Promise<boolean> {
  const supabase = await createClient();
  const { data: current, error: readError } = await supabase
    .from("battles")
    .select("metadata,updated_at")
    .eq("id", id)
    .single();

  if (readError || !current) return false;

  const existingMeta =
    (current.metadata as Record<string, unknown> | null) ?? {};
  const metadata = videoId
    ? { ...existingMeta, youtube_video_id: videoId }
    : Object.fromEntries(
        Object.entries(existingMeta).filter(
          ([key]) => key !== "youtube_video_id",
        ),
      );

  let update = supabase
    .from("battles")
    .update({ metadata, updated_at: new Date().toISOString() })
    .eq("id", id);
  update = current.updated_at
    ? update.eq("updated_at", current.updated_at)
    : update.is("updated_at", null);
  const { data: updated, error } = await update.select("id").maybeSingle();

  if (error || !updated) {
    if (error) console.error("[admin/battles] failed to save video:", error);
    return false;
  }
  await bumpPublicContentCacheVersion("admin battle metadata update");

  return true;
}

export async function setAdminBattlePublished(
  id: string,
  published: boolean,
): Promise<boolean> {
  const supabase = await createClient();
  const { data: updated, error } = await supabase
    .from("battles")
    .update({ published, updated_at: new Date().toISOString() })
    .eq("id", id)
    .select("id")
    .maybeSingle();

  if (error || !updated) {
    if (error) console.error("[admin/battles] failed to update published state:", error);
    return false;
  }
  await bumpPublicContentCacheVersion("admin battle publish state update");

  return true;
}
