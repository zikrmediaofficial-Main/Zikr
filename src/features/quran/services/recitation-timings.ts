/**
 * Verse timing segments for the recitations we serve.
 *
 * The timings come from mp3quran's own v4 Timing API, keyed to the same audio files our
 * quran_audio rows point at, so the segments line up with the file the player streams
 * (surah 1: last ayah ends at 51,931 ms against a 51.931 s file). They are fetched in the
 * browser and cached on the device; we never re-serve them.
 *
 * Only recitations with a published timing set appear here. A reciter absent from this map
 * plays exactly as before, without verse sync.
 */
import recitationTimingsAllowlist from "@/features/quran/data/recitation-timings-allowlist.json";

export const MP3QURAN_RECITATION_ID: Record<string, number> = {
  "3siri": 3,
  "a-ahmed": 53,
  "a-binaoun-rewayat-hafs-a-n-assem": 128,
  "a-jbr": 74,
  "a-klb": 139,
  "a-majed": 194,
  "aamer": 170,
  "abdulbasit": 51,
  "abdullahk": 169,
  "abkr": 12,
  "ahmad-nu": 9,
  "ajm": 5,
  "akdr": 1,
  "akrm": 10,
  "alafasy": 118,
  "aloosi": 186,
  "alosfor": 202,
  "alzain": 13,
  "arkani": 70,
  "balilah": 181,
  "bari": 48,
  "bilal": 140,
  "bl3-rewayat-warsh-a-n-nafi": 27,
  "bna-almusshaf-al-mojawwad": 117,
  "bsfr": 58,
  "bu-khtr": 45,
  "buajan": 56,
  "dokali": 175,
  "fateh": 178,
  "frs-a": 78,
  "ghamdi": 29,
  "gulan": 61,
  "habdan": 41,
  "hafz": 76,
  "hajjaj": 75,
  "hamza": 25,
  "hani": 86,
  "harthi": 165,
  "hatem": 142,
  "hawashi": 6,
  "hkm": 38,
  "ibrahim-dosri-rewayat-hafs-a-n-assem": 193,
  "jamal": 18,
  "jaman": 150,
  "jbrl": 106,
  "jhn": 60,
  "jleel": 20,
  "jormy": 143,
  "kafi": 22,
  "kanakeri": 68,
  "khalf": 198,
  "khan": 173,
  "koshi": 16,
  "kurdi": 184,
  "kyat": 59,
  "lahoni": 121,
  "lhdan": 102,
  "m-qari": 190,
  "m-sayed-rewayat-warsh-a-n-nafi": 126,
  "mahermuaiqly": 97,
  "mansor": 199,
  "mhsny": 103,
  "minshawi": 107,
  "mohna": 138,
  "mohsin-harthi": 64,
  "mousa-rewayat-hafs-a-n-assem": 197,
  "mrifai": 144,
  "mtrod": 57,
  "nabil": 84,
  "namh": 85,
  "noah": 161,
  "nourin-siddig-rewayat-aldori-a-n-abi-amr": 130,
  "obk": 67,
  "omar-warsh": 77,
  "qari": 14,
  "qasm": 65,
  "qht": 21,
  "qtm": 83,
  "qurashi": 90,
  "ra3ad": 122,
  "rami": 191,
  "rashad": 166,
  "ryan": 46,
  "s-bud": 42,
  "saber": 8,
  "sahood": 39,
  "salah-hashim-m": 43,
  "salamah-rewayat-hafs-a-n-assem": 135,
  "sayed": 35,
  "shah": 105,
  "shaksh": 132,
  "shatri": 4,
  "shl": 31,
  "shuraim": 30,
  "sudais": 52,
  "taher": 37,
  "tareq": 179,
  "thubti": 47,
  "tnjy": 24,
  "trabulsi": 168,
  "twfeeq": 17,
  "waleed": 88,
  "wdee3": 183,
  "wdod": 69,
  "yahya": 93,
  "yasser": 89,
  "yousef": 94,
  "zahrani": 54,
  "zaki": 32,
  "zaml": 131,
};

export type AyahTiming = [ayah: number, startMs: number, endMs: number];

const TIMINGS_CACHE = "zikr-quran-timings-v1";
const TIMINGS_ORIGIN = "https://api.mp3quran.net";

/**
 * Which recitations may serve verse sync.
 *
 * Appearing in MP3QURAN_RECITATION_ID is not enough. A timing set can be short an ayah,
 * overlap itself, or split a long ayah into several segments and renumber the rest — the
 * player then highlights the wrong verse from the first split onward, which in a Qur'an
 * reader is worse than no highlight at all. 55 of the 110 recitations in the map fail that
 * test today.
 *
 * The allowlist is a measurement, not a list someone typed: scripts/quran/verify-recitation-timings.mjs
 * walks every recitation against every surah, holds the timings to the mushaf text and to
 * the real length of the audio file we serve, and writes the result here. The nightly job
 * regenerates it, so it cannot go stale quietly.
 *
 * Fail closed: a recitation missing from the file serves no verse sync. To allow one that
 * the verifier rejected, fix the timings or fix the check — do not add a name here by hand.
 */
const VERIFIED_RECITATIONS: ReadonlySet<string> = new Set(recitationTimingsAllowlist.allowlist);

export function hasAyahTimings(reciterCode: string): boolean {
  return VERIFIED_RECITATIONS.has(reciterCode) && Number.isInteger(MP3QURAN_RECITATION_ID[reciterCode]);
}

export function ayahTimingsUrl(surah: number, reciterCode: string): string | null {
  const id = MP3QURAN_RECITATION_ID[reciterCode];
  if (!Number.isInteger(id) || surah < 1 || surah > 114) return null;
  return `${TIMINGS_ORIGIN}/v4/recitations/${id}/surahs/${surah}/ayah-timings`;
}

/** Cache-first, so a downloaded surah keeps its verse sync offline. */
export async function loadAyahTimings(surah: number, reciterCode: string): Promise<AyahTiming[] | null> {
  const url = ayahTimingsUrl(surah, reciterCode);
  if (!url) return null;

  const parse = (payload: unknown): AyahTiming[] | null => {
    const ayahs = (payload as { data?: { ayahs?: unknown } })?.data?.ayahs;
    if (!Array.isArray(ayahs)) return null;
    const out: AyahTiming[] = [];
    for (const row of ayahs) {
      if (!Array.isArray(row) || row.length < 3) continue;
      const [ayah, start, end] = row;
      if (!Number.isFinite(ayah) || !Number.isFinite(start) || !Number.isFinite(end)) continue;
      out.push([Number(ayah), Number(start), Number(end)]);
    }
    return out.length ? out : null;
  };

  if (typeof window !== "undefined" && "caches" in window) {
    try {
      const cache = await caches.open(TIMINGS_CACHE);
      const hit = await cache.match(url);
      if (hit) {
        const cached = parse(await hit.json());
        if (cached) return cached;
      }
    } catch {
      // A cache miss is not an error; fall through to the network.
    }
  }

  try {
    const response = await fetch(url, { headers: { Accept: "application/json" } });
    if (!response.ok) return null;
    const payload = await response.json();
    const timings = parse(payload);
    if (timings && typeof window !== "undefined" && "caches" in window) {
      try {
        const cache = await caches.open(TIMINGS_CACHE);
        await cache.put(url, new Response(JSON.stringify(payload), { headers: { "Content-Type": "application/json" } }));
      } catch {
        // Storing is a convenience; playback does not depend on it.
      }
    }
    return timings;
  } catch {
    return null;
  }
}

/** The ayah playing at a position, or null in the silence between two ayahs. */
export function ayahAtMs(timings: AyahTiming[] | null, ms: number): AyahTiming | null {
  if (!timings || !Number.isFinite(ms)) return null;
  for (const row of timings) {
    if (ms >= row[1] && ms < row[2]) return row;
  }
  return null;
}
