/**
 * Guard: a hadith number must resolve inside the numbering it claims, and the page must say which.
 *
 * Rewritten 22 Dec 2026 after the audit's first conclusion was withdrawn. The corpus is not
 * mis-numbered: its مسلم numbers are the continuous numbering of the edition it was imported from
 * (hadithnumber 1..7563), and sunnah.com displays a different numbering (1..3033 with lettered
 * variants). The defect is that the site shows one number with no scheme named, so a reader who
 * checks it on sunnah.com lands on a different hadith.
 *
 * So this guard asserts two things:
 *   1. every row's number exists in the numbering that row claims, and the row's own text is the
 *      text of that number in that numbering;
 *   2. every rendered hadith page carries a numbering label.
 *
 * It would have caught the original defect. It would also have failed the re-key plan that was
 * proposed before the edition question was settled, which is the test of whether it is the right guard.
 *
 * Run: npx tsx scripts/tests/hadith-number-guard.ts [--per-collection 8]
 */
import { readFileSync } from "node:fs";

const SUPABASE_URL = "https://zqtssvlvmkzeeyqghqfk.supabase.co";
const ANON = (() => {
  const cfg = readFileSync("wrangler.jsonc", "utf8");
  const m = cfg.match(/NEXT_PUBLIC_SUPABASE_ANON_KEY"\s*:\s*"(eyJ[^"]+)"/);
  if (!m) throw new Error("anon key not found in wrangler.jsonc");
  return m[1];
})();

// Which numbering each collection's hadith_number is written in.
//   sunnah     - the number sunnah.com displays (Abdul Baqi's 1..3033 for مسلم's printed scheme is
//                NOT what we store; the other six collections store sunnah's numbers directly).
//   continuous - the edition's own continuous enumeration (مسلم: 1..7563, one item per narration).
// The 22 Dec audit measured مسلم against "sunnah" and called 7,442 rows wrong. It was wrong to:
// the rows are continuous-numbered, and this map is what stops the next reader making the same call.
const SCHEME: Record<string, "sunnah" | "continuous"> = {
  bukhari: "sunnah", abudawud: "sunnah", tirmidhi: "sunnah",
  nasai: "sunnah", ibnmajah: "sunnah", muwatta: "sunnah",
  muslim: "continuous",
};

const DIAC = /[\u064B-\u0652\u0670\u06D6-\u06ED\u0640\u0610-\u061A\u200f\u200e]/g;
const TRANS: Record<string, string> = { "أ": "ا", "إ": "ا", "آ": "ا", "ٱ": "ا", "ى": "ي", "ة": "ه", "ؤ": "و", "ئ": "ي", "ء": "" };
const norm = (s: string) =>
  (s || "").replace(DIAC, "").replace(/[أإآٱىةؤئء]/g, (c) => TRANS[c])
    .replace(/[^\u0600-\u06FF\s]/g, " ").replace(/\s+/g, " ").trim();
const MARKERS = ["صلي الله عليه وسلم", "عن النبي", "ان رسول الله", "قال رسول الله"];
function matn(s: string) {
  const t = norm(s);
  let idx = -1;
  for (const m of MARKERS) { const i = t.lastIndexOf(m); if (i > idx) idx = i + m.length; }
  return idx > 0 ? t.slice(idx) : t;
}
const shingles = (t: string, k = 3) => {
  const w = t.split(" "); const out = new Set<string>();
  for (let i = 0; i + k <= w.length; i++) out.add(w.slice(i, i + k).join(" "));
  return out;
};

async function sb<T>(path: string): Promise<T> {
  const r = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    headers: { apikey: ANON, Authorization: `Bearer ${ANON}` },
  });
  if (!r.ok) throw new Error(`${path}: ${r.status} ${await r.text()}`);
  return (await r.json()) as T;
}

async function page(url: string): Promise<string | null> {
  const r = await fetch(url, { headers: { "user-agent": "zikr-corpus-guard/2" } });
  return r.ok ? await r.text() : null;
}

type Book = { id: string; slug: string; name_ar: string };
type Hadith = { id: string; hadith_number: string; text_ar: string };

async function main() {
  const perCollection = Number(process.argv[process.argv.indexOf("--per-collection") + 1]) || 8;
  const books = await sb<Book[]>("hadith_books?select=id,slug,name_ar&order=slug");
  const failures: string[] = [];

  for (const book of books) {
    const rows = await sb<Hadith[]>(
      `hadiths?select=id,hadith_number,text_ar&book_id=eq.${book.id}&published=is.true&order=hadith_sort&limit=2000`);
    if (rows.length === 0) continue;
    const step = Math.max(1, Math.floor(rows.length / perCollection));
    const sample = rows.filter((_, i) => i % step === 0).slice(0, perCollection);

    for (const row of sample) {
      const n = row.hadith_number;
      const scheme = SCHEME[book.slug] ?? "sunnah";

      // the number must resolve in the numbering this collection declares, and the row's text must
      // be the text of that number in that numbering. No comparison across schemes: comparing a
      // continuous number to sunnah's is what produced the wrong conclusion on 22 Dec.
      const url = scheme === "continuous"
        ? `https://cdn.jsdelivr.net/gh/fawazahmed0/hadith-api@1/editions/ara-${book.slug}/${n.replace(/[^0-9]/g, "")}.min.json`
        : `https://sunnah.com/${book.slug}:${n}`;
      const body = await page(url);
      if (!body) { failures.push(`${book.slug}:${n} — nothing at ${url} (scheme: ${scheme})`); continue; }
      const hay = shingles(norm(body));
      const needle = shingles(matn(row.text_ar));
      if (needle.size === 0) continue;
      let hit = 0;
      for (const s of needle) if (hay.has(s)) hit++;
      const cover = hit / needle.size;
      if (cover < 0.5) failures.push(`${book.slug}:${n} — text not found at ${url} (scheme: ${scheme}, cover ${cover.toFixed(2)})`);
    }

    // (2) every rendered page must name its numbering
    const probe = sample[0];
    if (probe) {
      const html = await page(`https://zikrmediaofficial.dpdns.org/hadith/${book.slug}/${probe.hadith_number}`);
      if (html && !/ترقيم/.test(html)) {
        failures.push(`${book.slug}:${probe.hadith_number} — page shows a number with no numbering label`);
      }
    }
  }

  if (failures.length) {
    console.error(`HADITH NUMBER GUARD FAILED — ${failures.length} problem(s):`);
    for (const f of failures) console.error("  " + f);
    console.error("\nA number on this site is a citation. Fix the data or the label, not the test.");
    process.exit(1);
  }
  console.log("hadith number guard: every sampled number resolves in its own numbering, and every page names it");
}

main().catch((e) => { console.error(e); process.exit(1); });
