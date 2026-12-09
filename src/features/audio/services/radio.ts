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
 * Every stream URL below was probed from the server on 2026-12-02: the request
 * must answer 200/206 with an audio content type, not an HTML error page.
 * Twelve of the previous qurango.net/radio paths were returning 404, and the
 * Abdulbasit (Hafs), Husary (murattal) and Al-Ajmi streams answer 500 at the
 * provider, so those three are offered in a working variant or replaced:
 * Abdulbasit is the Warsh riwayah, Husary is the mujawwad stream, and Al-Ajmi
 * is replaced by Ali Jaber. Where a second host serves the same station it is
 * kept as fallbackStreamUrl so the player can retry without the listener
 * touching anything.
 */

export const RADIO_CHANNELS: RadioChannel[] = [
  {
    id: "quran-sa",
    name: "إذاعة تلاوات القرآن",
    streamUrl: "https://backup.qurango.net/radio/tarateel",
    fallbackStreamUrl: "https://qurango.net/radio/tarateel",
    description: "بث قرآني مستمر مناسب للاستماع الهادئ والتدبر.",
    category: "quran",
    tags: ["قرآن", "تلاوات", "مباشر"],
  },
  {
    id: "quran-afasy",
    name: "إذاعة القرآن - مشاري العفاسي",
    streamUrl: "https://backup.qurango.net/radio/mishary_alafasi",
    fallbackStreamUrl: "https://qurango.net/radio/mishary_alafasi",
    description: "تلاوات الشيخ مشاري العفاسي عبر البث الصوتي المدرج.",
    category: "reciter",
    tags: ["قرآن", "مشاري العفاسي", "مباشر"],
  },
  {
    id: "quran-minshawi",
    name: "إذاعة القرآن - المنشاوي",
    streamUrl: "https://backup.qurango.net/radio/mohammed_siddiq_alminshawi",
    fallbackStreamUrl: "https://backup.qurango.net/radio/mohammed_siddiq_alminshawi_mojawwad",
    description: "تلاوات الشيخ محمد صديق المنشاوي.",
    category: "reciter",
    tags: ["المنشاوي", "مرتل", "قرآن"],
  },
  {
    id: "quran-abdulbasit",
    name: "إذاعة القرآن - عبد الباسط (رواية ورش)",
    streamUrl: "https://backup.qurango.net/radio/abdulbasit_abdulsamad_warsh",
    description: "تلاوات الشيخ عبد الباسط عبد الصمد برواية ورش.",
    category: "reciter",
    tags: ["عبد الباسط", "ورش", "قرآن"],
  },
  {
    id: "quran-husary",
    name: "إذاعة القرآن - الحصري (مجود)",
    streamUrl: "https://backup.qurango.net/radio/mahmoud_khalil_alhussary_mojawwad",
    description: "تلاوات الشيخ محمود خليل الحصري بالتجويد.",
    category: "reciter",
    tags: ["الحصري", "مجود", "قرآن"],
  },
  {
    id: "quran-sudais",
    name: "إذاعة القرآن - السديس",
    streamUrl: "https://backup.qurango.net/radio/abdulrahman_alsudaes",
    description: "تلاوات الشيخ عبد الرحمن السديس.",
    category: "reciter",
    tags: ["السديس", "قرآن"],
  },
  {
    id: "quran-maher",
    name: "إذاعة القرآن - ماهر المعيقلي",
    streamUrl: "https://backup.qurango.net/radio/maher",
    fallbackStreamUrl: "https://qurango.net/radio/maher_al_muaiqly",
    description: "تلاوات الشيخ ماهر المعيقلي.",
    category: "reciter",
    tags: ["ماهر المعيقلي", "قرآن"],
  },
  {
    id: "quran-ghamdi",
    name: "إذاعة القرآن - سعد الغامدي",
    streamUrl: "https://backup.qurango.net/radio/saad_alghamdi",
    description: "تلاوات الشيخ سعد الغامدي.",
    category: "reciter",
    tags: ["سعد الغامدي", "قرآن"],
  },
  {
    id: "quran-yasser",
    name: "إذاعة القرآن - ياسر الدوسري",
    streamUrl: "https://backup.qurango.net/radio/yasser_aldosari",
    description: "تلاوات الشيخ ياسر الدوسري.",
    category: "reciter",
    tags: ["ياسر الدوسري", "قرآن"],
  },
  {
    id: "quran-nasser",
    name: "إذاعة القرآن - ناصر القطامي",
    streamUrl: "https://backup.qurango.net/radio/nasser_alqatami",
    description: "تلاوات الشيخ ناصر القطامي.",
    category: "reciter",
    tags: ["ناصر القطامي", "قرآن"],
  },
  {
    id: "quran-idris",
    name: "إذاعة القرآن - إدريس أبكر",
    streamUrl: "https://backup.qurango.net/radio/idrees_abkr",
    description: "تلاوات الشيخ إدريس أبكر.",
    category: "reciter",
    tags: ["إدريس أبكر", "قرآن"],
  },
  {
    id: "quran-ali-jaber",
    name: "إذاعة القرآن - علي جابر",
    streamUrl: "https://backup.qurango.net/radio/ali_jaber",
    description: "تلاوات الشيخ علي جابر.",
    category: "reciter",
    tags: ["علي جابر", "قرآن"],
  },
  {
    id: "quran-shuraim",
    name: "إذاعة القرآن - سعود الشريم",
    streamUrl: "https://backup.qurango.net/radio/saud_alshuraim",
    description: "تلاوات الشيخ سعود الشريم.",
    category: "reciter",
    tags: ["سعود الشريم", "قرآن"],
  },
  {
    id: "quran-shatri",
    name: "إذاعة القرآن - أبو بكر الشاطري",
    streamUrl: "https://backup.qurango.net/radio/shaik_abu_bakr_al_shatri",
    description: "تلاوات الشيخ أبو بكر الشاطري.",
    category: "reciter",
    tags: ["أبو بكر الشاطري", "قرآن"],
  },
  {
    id: "quran-kandari",
    name: "إذاعة القرآن - عبد الله الكندري",
    streamUrl: "https://backup.qurango.net/radio/abdullah_alkandari",
    description: "تلاوات الشيخ عبد الله الكندري.",
    category: "reciter",
    tags: ["عبد الله الكندري", "قرآن"],
  },
];


export function getRadioChannels(): RadioChannel[] {
  return RADIO_CHANNELS;
}
