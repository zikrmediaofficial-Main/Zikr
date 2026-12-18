import "server-only";

import { readPublicJson, readPublicText } from "@/lib/server/public-asset";
import { supabaseServerContentRequest } from "@/lib/supabase/server";
import { mergePublishedBySlug } from "@/lib/data/content-merge";

export type BattleRecord = {
  id: string;
  name_ar: string;
  name_en?: string;
  slug: string;
  date_hijri: string | null;
  date_gregorian: string | null;
  location_ar: string | null;
  location_en?: string | null;
  description_ar: string | null;
  description_en?: string | null;
  thumbnail_url: string | null;
  featured_image_url?: string | null;
  order_num: number | null;
  published: boolean;
  metadata?: Record<string, unknown> | null;
};

export type BattleEvent = {
  id: string;
  battle_id: string;
  title_ar: string;
  title_en?: string | null;
  content_ar: string;
  content_en?: string | null;
  event_type: string | null;
  order_num: number | null;
};

export type BattleNarrative = {
  covers?: string;
  contested: { claim: string; positions: string; resolution?: string }[];
  weakReports: { report: string; grading: string; source: string }[];
  notRecorded: string[];
  sources: { work: string; author?: string; edition?: string; locator: string; url?: string }[];
};

/**
 * الشرح المسند للغزوة يُخزَّن في `battles.metadata.narrative`: قوائم الخلاف
 * والأخبار الضعيفة وما لم يُسجَّل والمصادر، بينما المحطات صفوف في
 * `battle_events`. والغزوة التي لم تُكتب بعد لا تحمل هذا الحقل، فترجع الدالة
 * null وتُعرض الصفحة كما كانت، بلا اختراع مادة.
 */
export function readBattleNarrative(
  metadata: Record<string, unknown> | null | undefined,
): BattleNarrative | null {
  const raw = metadata?.narrative;
  if (!raw || typeof raw !== "object") return null;
  const n = raw as Record<string, unknown>;
  const list = <T,>(value: unknown): T[] => (Array.isArray(value) ? (value as T[]) : []);
  return {
    covers: typeof n.covers === "string" ? n.covers : undefined,
    contested: list(n.contested),
    weakReports: list(n.weakReports ?? n.weak_reports),
    notRecorded: list(n.notRecorded ?? n.not_recorded),
    sources: list(n.sources),
  };
}

const LEGACY_BATTLE_SLUGS: Record<string, string> = {
  qaynuqa: "banu-qaynuqa",
  nadir: "banu-nadir",
  qurayza: "banu-qurayza",
  mutah: "mu-tah",
  salasel: "dhat-salasil",
};

type RawRow = Record<string, unknown>;

// Resolved rows only. A cached promise from a finished request is awaited by
// the next one on a reused Worker isolate and throws.
let offlineBattles: BattleRecord[] | null = null;
let offlineEvents: BattleEvent[] | null = null;

async function loadOfflineJson<T>(fileName: string): Promise<T> {
  return readPublicJson<T>(`offline-content/v1/${fileName}`);
}

function mapBattle(row: RawRow): BattleRecord {
  return {
    id: String(row.id ?? ""),
    name_ar: String(row.name_ar ?? ""),
    name_en: typeof row.name_en === "string" ? row.name_en : undefined,
    slug: String(row.slug ?? ""),
    date_hijri: typeof row.date_hijri === "string" ? row.date_hijri : null,
    date_gregorian:
      typeof row.date_gregorian === "string" ? row.date_gregorian : null,
    location_ar:
      typeof row.location_ar === "string" ? row.location_ar : null,
    location_en:
      typeof row.location_en === "string" ? row.location_en : null,
    description_ar:
      typeof row.description_ar === "string" ? row.description_ar : null,
    description_en:
      typeof row.description_en === "string" ? row.description_en : null,
    thumbnail_url:
      typeof row.thumbnail_url === "string" ? row.thumbnail_url : null,
    featured_image_url:
      typeof row.featured_image_url === "string"
        ? row.featured_image_url
        : null,
    order_num:
      typeof row.order_num === "number" ? row.order_num : null,
    published: row.published === true,
    metadata:
      row.metadata && typeof row.metadata === "object"
        ? (row.metadata as Record<string, unknown>)
        : null,
  };
}

function mapEvent(row: RawRow): BattleEvent {
  return {
    id: String(row.id ?? ""),
    battle_id: String(row.battle_id ?? ""),
    title_ar: String(row.title_ar ?? ""),
    title_en: typeof row.title_en === "string" ? row.title_en : null,
    content_ar: String(row.content_ar ?? ""),
    content_en: typeof row.content_en === "string" ? row.content_en : null,
    event_type:
      typeof row.event_type === "string" ? row.event_type : null,
    order_num:
      typeof row.order_num === "number" ? row.order_num : null,
  };
}

async function loadOfflineBattles(): Promise<BattleRecord[]> {
  if (offlineBattles) return offlineBattles;
  const rows = await loadOfflineJson<RawRow[]>("battles.json");
  offlineBattles = rows
    .filter((row) => row.published === true)
    .map(mapBattle)
    .filter((battle) => battle.slug && battle.name_ar)
    .sort(
      (a, b) =>
        (a.order_num ?? Number.MAX_SAFE_INTEGER) -
        (b.order_num ?? Number.MAX_SAFE_INTEGER),
    );
  return offlineBattles;
}

async function loadOfflineEvents(): Promise<BattleEvent[]> {
  if (offlineEvents) return offlineEvents;
  const rows = await loadOfflineJson<RawRow[]>("battle_events.json");
  offlineEvents = rows
    .map(mapEvent)
    .filter((event) => event.battle_id && event.content_ar)
    .sort(
      (a, b) =>
        (a.order_num ?? Number.MAX_SAFE_INTEGER) -
        (b.order_num ?? Number.MAX_SAFE_INTEGER),
    );
  return offlineEvents;
}

function canonicalSlug(slug: string): string {
  return LEGACY_BATTLE_SLUGS[slug] ?? slug;
}

async function getDatabaseBattles(): Promise<BattleRecord[]> {
  try {
    const rows = await supabaseServerContentRequest<RawRow[]>(
      "/rest/v1/battles?select=id,name_ar,name_en,slug,date_hijri,date_gregorian,location_ar,location_en,description_ar,description_en,thumbnail_url,featured_image_url,order_num,published,metadata&published=eq.true&order=order_num.asc",
    );
    return rows.map(mapBattle);
  } catch (error) {
    console.error("[battles] Failed to fetch published battles:", error);
    return [];
  }
}

export async function getBattles(): Promise<BattleRecord[]> {
  let offline: BattleRecord[] = [];
  try {
    offline = await loadOfflineBattles();
  } catch (error) {
    console.error("[battles] Offline catalogue unavailable:", error);
  }

  const database = await getDatabaseBattles();
  if (!database.length) return offline;

  return mergePublishedBySlug(database, offline);
}

export async function getBattleBySlug(
  slug: string,
): Promise<{ battle: BattleRecord; events: BattleEvent[] } | null> {
  const cleanSlug = canonicalSlug(slug.trim());
  if (!cleanSlug) return null;

  let offlineBattle: BattleRecord | null = null;
  let offlineEvents: BattleEvent[] = [];

  try {
    const battles = await loadOfflineBattles();
    offlineBattle = battles.find((battle) => battle.slug === cleanSlug) ?? null;

    if (offlineBattle) {
      offlineEvents = (await loadOfflineEvents()).filter(
        (event) => event.battle_id === offlineBattle?.id,
      );
    }
  } catch (error) {
    console.error("[battles] Offline detail unavailable:", error);
  }

  try {
    const rows = await supabaseServerContentRequest<RawRow[]>(
      `/rest/v1/battles?select=id,name_ar,name_en,slug,date_hijri,date_gregorian,location_ar,location_en,description_ar,description_en,thumbnail_url,featured_image_url,order_num,published,metadata&slug=eq.${encodeURIComponent(cleanSlug)}&published=eq.true&limit=1`,
    );

    const row = rows[0];
    if (row) {
      const battle = mapBattle(row);
      const events = await supabaseServerContentRequest<RawRow[]>(
        `/rest/v1/battle_events?select=id,battle_id,title_ar,title_en,content_ar,content_en,event_type,order_num&battle_id=eq.${encodeURIComponent(battle.id)}&order=order_num.asc`,
      ).catch((error) => {
        console.error("[battles] Failed to fetch battle events:", error);
        return [];
      });

      return {
        battle,
        events: events.length > 0 ? events.map(mapEvent) : offlineEvents,
      };
    }
  } catch (error) {
    console.error("[battles] Failed to fetch battle detail:", error);
  }

  return offlineBattle
    ? { battle: offlineBattle, events: offlineEvents }
    : null;
}

export function getCanonicalBattleSlug(slug: string): string {
  return canonicalSlug(slug);
}
