/**
 * Live audio the Ramadan section is allowed to play, and where each one comes from.
 *
 * Two checks gate this list, and an entry has to pass both:
 *
 * 1. Reachability from the server: the URL answers 200/206 with an audio content
 *    type and hands back bytes. `node scripts/verify-ramadan-streams.mjs`.
 * 2. Playability in a browser: the audio element actually loads metadata, which
 *    is what the reader needs. `node scripts/verify-ramadan-streams.mjs --browser`.
 *
 * The second check is not a formality. On 2026-12-12 the streams that answered
 * 200 from curl and still refused to play in a browser were:
 *
 * - stream.radiojar.com / n0c.radiojar.com (the usual relay of Quran Radio, Cairo):
 *   the redirect lands on a plain-http host, which a page served over https blocks
 *   as mixed content. Every one of them failed with MEDIA_ELEMENT_ERROR code 4.
 * - backup.qurango.net: answers 500 to a browser request (and did so from curl
 *   minutes later too), so ten of the nineteen URLs the audio feature ships with
 *   are dead hosts today.
 *
 * What does play in a browser is qurango.net's own host, so every playable station
 * below is one of those, each verified twice.
 *
 * The National Media Authority (maspero.eg) publishes the national radio and TV
 * streams as official pages with a Dailymotion player, not as an audio URL. Those
 * are `official-link`: the section sends the reader to the Authority's own player
 * instead of re-hosting anything, and that is also the only honest way to reach
 * Quran Radio Cairo itself.
 */

export type RamadanStreamKind = "quran" | "station" | "official-link";

export interface RamadanStream {
  id: string;
  nameAr: string;
  nameEn: string;
  kind: RamadanStreamKind;
  /** The stream itself for `audio` entries; the Authority's player page for links. */
  url: string;
  /** Second host for the same station, tried when the first fails. */
  fallbackUrl?: string;
  /** How this stream may be played. */
  delivery: "audio" | "hls" | "link";
  sourceAr: string;
  sourceEn: string;
  /** ISO date of the last successful browser check. */
  verifiedAt: string;
  /** What the check saw, in one line. */
  probeAr: string;
  probeEn: string;
}

/**
 * The station the section opens on. Quran Radio Cairo has no public audio URL that
 * a browser will play, so the default is the continuous recitation stream on the
 * host that does play, and the Cairo station sits with the official players.
 */
export const QURAN_RADIO: RamadanStream = {
  id: "quran-tarateel",
  nameAr: "إذاعة القرآن الكريم — تلاوات متتابعة",
  nameEn: "Quran radio — continuous recitation",
  kind: "quran",
  url: "https://qurango.net/radio/tarateel",
  delivery: "audio",
  sourceAr: "qurango.net",
  sourceEn: "qurango.net",
  verifiedAt: "2026-12-12",
  probeAr: "200 مع صوت MPEG، وبيحمّل في المتصفح",
  probeEn: "200 with MPEG audio, and it loads in the browser",
};

export const RAMADAN_STREAMS: readonly RamadanStream[] = [
  QURAN_RADIO,
  {
    id: "quran-cairo-official",
    nameAr: "إذاعة القرآن الكريم من القاهرة",
    nameEn: "Quran Radio, Cairo",
    kind: "quran",
    // The broadcaster's own live stream, read out of misrquran.gov.eg's player.
    // It is HLS, so it plays through a video element: iOS and Android play it
    // natively, a desktop browser needs hls.js and will report that it cannot play.
    url: "https://service.webvideocore.net/CL1olYogIrDWvwqiIKK7eCxOS4PStqG9DuEjAr2ZjZQtvS3d4y9r0cvRhvS17SGN/a_7a4vuubc6mo8.m3u8",
    delivery: "hls",
    sourceAr: "الموقع الرسمي لإذاعة القرآن الكريم من القاهرة (misrquran.gov.eg)",
    sourceEn: "The station's own site, misrquran.gov.eg",
    verifiedAt: "2026-12-12",
    probeAr: "HLS 200، وعنصر فيديو حمّل البيانات؛ بيشتغل أصلي على iOS وأندرويد",
    probeEn: "HLS 200 and a video element loaded metadata; native on iOS and Android",
  },
  {
    id: "quran-afasy",
    nameAr: "مشاري العفاسي",
    nameEn: "Mishary Alafasy",
    kind: "quran",
    url: "https://qurango.net/radio/mishary_alafasi",
    delivery: "audio",
    sourceAr: "qurango.net",
    sourceEn: "qurango.net",
    verifiedAt: "2026-12-12",
    probeAr: "200 مع صوت MPEG، وبيحمّل في المتصفح",
    probeEn: "200 with MPEG audio, and it loads in the browser",
  },
  {
    id: "quran-minshawi",
    nameAr: "المنشاوي",
    nameEn: "Al-Minshawi",
    kind: "quran",
    url: "https://qurango.net/radio/mohammed_siddiq_alminshawi",
    delivery: "audio",
    sourceAr: "qurango.net",
    sourceEn: "qurango.net",
    verifiedAt: "2026-12-12",
    probeAr: "200 مع صوت MPEG، وبيحمّل في المتصفح",
    probeEn: "200 with MPEG audio, and it loads in the browser",
  },
  {
    id: "quran-abdulbasit",
    nameAr: "عبد الباسط عبد الصمد",
    nameEn: "Abdulbasit Abdulsamad",
    kind: "quran",
    url: "https://qurango.net/radio/abdulbasit_abdulsamad",
    delivery: "audio",
    sourceAr: "qurango.net",
    sourceEn: "qurango.net",
    verifiedAt: "2026-12-12",
    probeAr: "200 مع صوت MPEG، وبيحمّل في المتصفح",
    probeEn: "200 with MPEG audio, and it loads in the browser",
  },
  {
    id: "quran-sudais",
    nameAr: "السديس",
    nameEn: "Al-Sudais",
    kind: "quran",
    url: "https://qurango.net/radio/abdulrahman_alsudaes",
    delivery: "audio",
    sourceAr: "qurango.net",
    sourceEn: "qurango.net",
    verifiedAt: "2026-12-12",
    probeAr: "200 مع صوت MPEG، وبيحمّل في المتصفح",
    probeEn: "200 with MPEG audio, and it loads in the browser",
  },
  {
    id: "quran-yasser",
    nameAr: "ياسر الدوسري",
    nameEn: "Yasser Al-Dosari",
    kind: "quran",
    url: "https://qurango.net/radio/yasser_aldosari",
    delivery: "audio",
    sourceAr: "qurango.net",
    sourceEn: "qurango.net",
    verifiedAt: "2026-12-12",
    probeAr: "200 مع صوت MPEG، وبيحمّل في المتصفح",
    probeEn: "200 with MPEG audio, and it loads in the browser",
  },
  {
    id: "quran-ali-jaber",
    nameAr: "علي جابر",
    nameEn: "Ali Jaber",
    kind: "quran",
    url: "https://qurango.net/radio/ali_jaber",
    delivery: "audio",
    sourceAr: "qurango.net",
    sourceEn: "qurango.net",
    verifiedAt: "2026-12-12",
    probeAr: "200 مع صوت MPEG، وبيحمّل في المتصفح",
    probeEn: "200 with MPEG audio, and it loads in the browser",
  },
  {
    id: "quran-kandari",
    nameAr: "عبد الله الكندري",
    nameEn: "Abdullah Al-Kandari",
    kind: "quran",
    url: "https://qurango.net/radio/abdullah_alkandari",
    delivery: "audio",
    sourceAr: "qurango.net",
    sourceEn: "qurango.net",
    verifiedAt: "2026-12-12",
    probeAr: "200 مع صوت MPEG، وبيحمّل في المتصفح",
    probeEn: "200 with MPEG audio, and it loads in the browser",
  },
  {
    id: "quran-maher",
    nameAr: "ماهر المعيقلي",
    nameEn: "Maher Al-Muaiqly",
    kind: "quran",
    url: "https://qurango.net/radio/maher_al_muaiqly",
    delivery: "audio",
    sourceAr: "qurango.net",
    sourceEn: "qurango.net",
    verifiedAt: "2026-12-12",
    probeAr: "200 مع صوت MPEG، وبيحمّل في المتصفح",
    probeEn: "200 with MPEG audio, and it loads in the browser",
  },
  {
    id: "nma-quran",
    nameAr: "إذاعة القرآن الكريم من القاهرة — مشغل الهيئة",
    nameEn: "Quran Radio, Cairo — Authority player",
    kind: "official-link",
    url: "https://www.maspero.eg/stream/7",
    delivery: "link",
    sourceAr: "الهيئة الوطنية للإعلام",
    sourceEn: "National Media Authority",
    verifiedAt: "2026-12-12",
    probeAr: "صفحة رسمية بمشغل Dailymotion، بدون رابط صوت مباشر",
    probeEn: "Official page with a Dailymotion player, no direct audio URL",
  },
  {
    id: "nma-radio-masr",
    nameAr: "راديو مصر",
    nameEn: "Radio Masr",
    kind: "official-link",
    url: "https://www.maspero.eg/stream/8",
    delivery: "link",
    sourceAr: "الهيئة الوطنية للإعلام",
    sourceEn: "National Media Authority",
    verifiedAt: "2026-12-12",
    probeAr: "صفحة رسمية",
    probeEn: "Official page",
  },
  {
    id: "nma-general",
    nameAr: "البرنامج العام",
    nameEn: "General Programme",
    kind: "official-link",
    url: "https://www.maspero.eg/stream/10",
    delivery: "link",
    sourceAr: "الهيئة الوطنية للإعلام",
    sourceEn: "National Media Authority",
    verifiedAt: "2026-12-12",
    probeAr: "صفحة رسمية",
    probeEn: "Official page",
  },
  {
    id: "nma-arab-voice",
    nameAr: "صوت العرب",
    nameEn: "Voice of the Arabs",
    kind: "official-link",
    url: "https://www.maspero.eg/stream/9",
    delivery: "link",
    sourceAr: "الهيئة الوطنية للإعلام",
    sourceEn: "National Media Authority",
    verifiedAt: "2026-12-12",
    probeAr: "صفحة رسمية",
    probeEn: "Official page",
  },
  {
    id: "nma-culture",
    nameAr: "البرنامج الثقافي",
    nameEn: "Cultural Programme",
    kind: "official-link",
    url: "https://www.maspero.eg/stream/12",
    delivery: "link",
    sourceAr: "الهيئة الوطنية للإعلام",
    sourceEn: "National Media Authority",
    verifiedAt: "2026-12-12",
    probeAr: "صفحة رسمية",
    probeEn: "Official page",
  },
  {
    id: "nma-channel-one",
    nameAr: "القناة الأولى",
    nameEn: "Channel One",
    kind: "official-link",
    url: "https://www.maspero.eg/stream/2",
    delivery: "link",
    sourceAr: "الهيئة الوطنية للإعلام",
    sourceEn: "National Media Authority",
    verifiedAt: "2026-12-12",
    probeAr: "صفحة رسمية",
    probeEn: "Official page",
  },
  {
    id: "nma-nile-drama",
    nameAr: "النيل للدراما",
    nameEn: "Nile Drama",
    kind: "official-link",
    url: "https://www.maspero.eg/stream/19",
    delivery: "link",
    sourceAr: "الهيئة الوطنية للإعلام",
    sourceEn: "National Media Authority",
    verifiedAt: "2026-12-12",
    probeAr: "صفحة رسمية",
    probeEn: "Official page",
  },
];

export const PLAYABLE_STREAMS: readonly RamadanStream[] = RAMADAN_STREAMS.filter(
  (stream) => stream.delivery === "audio" || stream.delivery === "hls",
);

export const OFFICIAL_PLAYERS: readonly RamadanStream[] = RAMADAN_STREAMS.filter(
  (stream) => stream.delivery === "link",
);

const BY_ID = new Map(RAMADAN_STREAMS.map((stream) => [stream.id, stream]));

export function findStream(id: string | null | undefined): RamadanStream | null {
  if (!id) return null;
  return BY_ID.get(id) ?? null;
}

/**
 * The station a governorate should open with. Today that is Quran radio for all
 * 27, because no governorate station has a public stream; when one is verified it
 * only takes a `stationId` in governorates.ts to change this.
 */
export function stationForGovernorate(stationId: string | null): RamadanStream {
  const own = findStream(stationId);
  if (own && own.delivery !== "link") return own;
  return QURAN_RADIO;
}
