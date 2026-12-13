export type RadioCategory = "quran" | "reciter";

export interface RadioChannel {
  id: string;
  name: string;
  streamUrl: string;
  /** Second host for the same station, tried automatically when the primary fails. */
  fallbackStreamUrl?: string;
  description: string;
  category: RadioCategory;
  tags: string[];
}

/**
 * Every stream URL below was probed on 2026-12-12, twice: from the server (200/206
 * with an audio content type, not an HTML error page) and in a browser (an audio
 * element reaches loadedmetadata). The second check is the one that matters, and it
 * failed on a host that passed the first.
 *
 * What changed and why: ten of the nineteen URLs this list shipped with pointed at
 * backup.qurango.net, which now answers 500 to a browser for most paths and 500 to
 * the server for six of them. Even the paths that still answer 200 there refused to
 * load in a browser five times out of eleven. So every station now sits on
 * qurango.net, the host that plays, and the backup host is no longer offered as a
 * fallback: a fallback that fails after the primary has failed is not a fallback.
 *
 * Saad Al-Ghamdi was dropped rather than left in the list. qurango.net answers 502
 * for that path and the backup host does not load it in a browser, so there is no
 * working URL for the station; an entry that looks available and answers nothing is
 * worse than an absent one.
 *
 * Re-run `node scripts/verify-ramadan-streams.mjs` and its `--browser` mode after
 * changing anything here. That script checks this file as well as the Ramadan list.
 */

export const RADIO_CHANNELS: RadioChannel[] = [
  {
    id: "quran-sa",
    name: "إذاعة تلاوات القرآن",
    streamUrl: "https://qurango.net/radio/tarateel",
    description: "بث قرآني مستمر مناسب للاستماع الهادئ والتدبر.",
    category: "quran",
    tags: ["قرآن", "تلاوات", "مباشر"],
  },
  {
    id: "quran-afasy",
    name: "إذاعة القرآن - مشاري العفاسي",
    streamUrl: "https://qurango.net/radio/mishary_alafasi",
    description: "تلاوات الشيخ مشاري العفاسي عبر البث الصوتي المدرج.",
    category: "reciter",
    tags: ["قرآن", "مشاري العفاسي", "مباشر"],
  },
  {
    id: "quran-minshawi",
    name: "إذاعة القرآن - المنشاوي",
    streamUrl: "https://qurango.net/radio/mohammed_siddiq_alminshawi",
    description: "تلاوات الشيخ محمد صديق المنشاوي.",
    category: "reciter",
    tags: ["المنشاوي", "مرتل", "قرآن"],
  },
  {
    id: "quran-abdulbasit",
    name: "إذاعة القرآن - عبد الباسط (رواية ورش)",
    streamUrl: "https://qurango.net/radio/abdulbasit_abdulsamad_warsh",
    description: "تلاوات الشيخ عبد الباسط عبد الصمد برواية ورش.",
    category: "reciter",
    tags: ["عبد الباسط", "ورش", "قرآن"],
  },
  {
    id: "quran-husary",
    name: "إذاعة القرآن - الحصري (مجود)",
    streamUrl: "https://qurango.net/radio/mahmoud_khalil_alhussary_mojawwad",
    description: "تلاوات الشيخ محمود خليل الحصري بالتجويد.",
    category: "reciter",
    tags: ["الحصري", "مجود", "قرآن"],
  },
  {
    id: "quran-sudais",
    name: "إذاعة القرآن - السديس",
    streamUrl: "https://qurango.net/radio/abdulrahman_alsudaes",
    description: "تلاوات الشيخ عبد الرحمن السديس.",
    category: "reciter",
    tags: ["السديس", "قرآن"],
  },
  {
    id: "quran-maher",
    name: "إذاعة القرآن - ماهر المعيقلي",
    streamUrl: "https://qurango.net/radio/maher",
    description: "تلاوات الشيخ ماهر المعيقلي.",
    category: "reciter",
    tags: ["ماهر المعيقلي", "قرآن"],
  },
  {
    id: "quran-yasser",
    name: "إذاعة القرآن - ياسر الدوسري",
    streamUrl: "https://qurango.net/radio/yasser_aldosari",
    description: "تلاوات الشيخ ياسر الدوسري.",
    category: "reciter",
    tags: ["ياسر الدوسري", "قرآن"],
  },
  {
    id: "quran-nasser",
    name: "إذاعة القرآن - ناصر القطامي",
    streamUrl: "https://qurango.net/radio/nasser_alqatami",
    description: "تلاوات الشيخ ناصر القطامي.",
    category: "reciter",
    tags: ["ناصر القطامي", "قرآن"],
  },
  {
    id: "quran-idris",
    name: "إذاعة القرآن - إدريس أبكر",
    streamUrl: "https://qurango.net/radio/idrees_abkr",
    description: "تلاوات الشيخ إدريس أبكر.",
    category: "reciter",
    tags: ["إدريس أبكر", "قرآن"],
  },
  {
    id: "quran-ali-jaber",
    name: "إذاعة القرآن - علي جابر",
    streamUrl: "https://qurango.net/radio/ali_jaber",
    description: "تلاوات الشيخ علي جابر.",
    category: "reciter",
    tags: ["علي جابر", "قرآن"],
  },
  {
    id: "quran-shuraim",
    name: "إذاعة القرآن - سعود الشريم",
    streamUrl: "https://qurango.net/radio/saud_alshuraim",
    description: "تلاوات الشيخ سعود الشريم.",
    category: "reciter",
    tags: ["سعود الشريم", "قرآن"],
  },
  {
    id: "quran-shatri",
    name: "إذاعة القرآن - أبو بكر الشاطري",
    streamUrl: "https://qurango.net/radio/shaik_abu_bakr_al_shatri",
    description: "تلاوات الشيخ أبو بكر الشاطري.",
    category: "reciter",
    tags: ["أبو بكر الشاطري", "قرآن"],
  },
  {
    id: "quran-kandari",
    name: "إذاعة القرآن - عبد الله الكندري",
    streamUrl: "https://qurango.net/radio/abdullah_alkandari",
    description: "تلاوات الشيخ عبد الله الكندري.",
    category: "reciter",
    tags: ["عبد الله الكندري", "قرآن"],
  },
];


export function getRadioChannels(): RadioChannel[] {
  return RADIO_CHANNELS;
}
