/**
 * Unpublish kids_content rows that have no Arabic source text.
 *
 * A published row with empty title_ar, summary_ar and content_ar renders an empty
 * page and can never be translated into English, so it is hidden from the public
 * catalog until someone writes its content. The change is reversible: every id is
 * printed and recorded in docs/content/KIDS_CONTENT_EMPTY_UNPUBLISHED.md.
 *
 * Dry run by default. Pass --apply to write.
 */
import { assertCanonicalSupabaseProjectUrl } from "./lib/canonical-supabase-project.mjs";

type KidsRow = {
  id: string;
  title_ar: string | null;
  summary_ar: string | null;
  content_ar: string | null;
  published: boolean;
  is_active: boolean | null;
  updated_at: string | null;
};

const SUPABASE_TIMEOUT_MS = 15_000;
const supabaseUrl = assertCanonicalSupabaseProjectUrl(required("SUPABASE_URL"));
const serviceRoleKey = required("SUPABASE_SERVICE_ROLE_KEY");
const apply = process.argv.includes("--apply");

function required(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error("Missing required environment variable: " + name);
  return value;
}

function asText(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

async function supabase<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(supabaseUrl + path, {
    ...init,
    signal: init.signal ?? AbortSignal.timeout(SUPABASE_TIMEOUT_MS),
    headers: {
      apikey: serviceRoleKey,
      Authorization: "Bearer " + serviceRoleKey,
      "Content-Type": "application/json",
      Prefer: "return=representation",
      ...(init.headers ?? {}),
    },
  });
  if (!response.ok) {
    throw new Error("Supabase " + response.status + ": " + (await response.text()).slice(0, 500));
  }
  const raw = await response.text();
  return (raw.trim() ? JSON.parse(raw) : {}) as T;
}

async function main(): Promise<void> {
  const select = "id,title_ar,summary_ar,content_ar,published,is_active,updated_at";
  const rows = await supabase<KidsRow[]>(
    "/rest/v1/kids_content?select=" + select + "&published=eq.true&order=updated_at.asc&limit=500",
  );

  const empty = rows.filter(
    (row) => !asText(row.title_ar) && !asText(row.summary_ar) && !asText(row.content_ar),
  );

  console.info(
    "[kids-content] " + rows.length + " published rows scanned; " + empty.length + " have no Arabic source text.",
  );

  if (empty.length === 0) {
    console.info("[kids-content] Nothing to unpublish.");
    return;
  }

  for (const row of empty) {
    console.info(
      "[kids-content] empty id=" + row.id +
        " active=" + String(row.is_active) +
        " updated_at=" + String(row.updated_at ?? "none"),
    );
  }

  if (!apply) {
    console.info("[kids-content] Dry run. Re-run with --apply to unpublish these " + empty.length + " rows.");
    return;
  }

  const ids = empty.map((row) => row.id);
  const updated = await supabase<Array<{ id: string }>>(
    "/rest/v1/kids_content?select=id&id=in.(" + ids.map(encodeURIComponent).join(",") + ")",
    {
      method: "PATCH",
      body: JSON.stringify({ published: false, updated_at: new Date().toISOString() }),
    },
  );

  console.info("[kids-content] Unpublished " + updated.length + " of " + ids.length + " rows.");
  if (updated.length !== ids.length) {
    throw new Error(
      "Expected to unpublish " + ids.length + " rows but updated " + updated.length + ".",
    );
  }
}

await main();
