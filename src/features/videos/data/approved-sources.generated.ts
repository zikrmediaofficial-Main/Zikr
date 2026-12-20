/**
 * Generated from scripts/clay-series/recitation/approved-sources.json by scripts/generate-approved-sources.mjs. Do not edit by hand.
 *
 * The register is the source of truth; this module exists so the publish path can read it at runtime, where
 * a Worker cannot reach the build directory. scripts/tests/approved-sources-drift.test.ts compares this
 * file to the register field by field and names the field that drifted, and the generator's --check mode
 * fails a build where they disagree.
 */
export const APPROVED_SOURCES_REGISTER_PATH = "scripts/clay-series/recitation/approved-sources.json";

export const APPROVED_RECITATION_SOURCES = [
  {
    "id": "aqib-azeez-cc0",
    "name": "Aaqib Azeez (عاقب عزيز)",
    "licence": "CC0 1.0 Universal (public domain dedication)",
    "licenceUrl": "https://creativecommons.org/publicdomain/zero/1.0/deed.en",
    "sourceUrl": "https://commons.wikimedia.org/wiki/Category:Recitations_of_the_Qur%27an_by_Aaqib_Azeez",
    "coverage": "chapters",
    "aliases": [
      "wikimedia-commons-bundled",
      "bundled-quran://"
    ],
    "workTitle": "Qur'an recitation, murattal Hafs an Asim, by Aaqib Azeez",
    "usableChapters": [
      [
        1,
        2
      ],
      [
        4,
        7
      ],
      [
        33,
        66
      ],
      [
        68,
        114
      ]
    ],
    "audioHosts": [
      "commons.wikimedia.org",
      "upload.wikimedia.org"
    ]
  },
  {
    "id": "quran-foundation-abdulbaset-murattal",
    "name": "Quran Foundation, verses.quran.com (provider; first reciter AbdulBaset murattal)",
    "licence": "Quran Foundation Developer Terms of Service, last updated 2026-11-20",
    "licenceUrl": "https://api-docs.quran.foundation/legal/developer-terms/",
    "sourceUrl": "https://verses.quran.com/AbdulBaset/Murattal/mp3/",
    "coverage": "verses",
    "aliases": [],
    "workTitle": "Qur'an recitation, murattal Hafs an Asim, by AbdulBaset AbdulSamad (عبد الباسط عبد الصمد)",
    "usableChapters": [
      [
        1,
        114
      ]
    ],
    "audioHosts": [
      "verses.quran.com",
      "everyayah.com",
      "quranicaudio.com",
      "download.quranicaudio.com"
    ]
  }
] as const;

/** The host each approved source's audio may come from, derived from the source's own URL. */
export const APPROVED_AUDIO_HOSTS = [
  "commons.wikimedia.org",
  "verses.quran.com"
] as const;

/** One digest per register field, so a drift can be named rather than described. */
export const APPROVED_SOURCES_FIELD_DIGESTS = {
  "version": "d4735e3a265e16ee",
  "sources": "9c83dcdcf78df670",
  "sourceHosts": "649f51cd7637c775",
  "audioHosts": "4e7329d6ca3188e8"
} as const;

export type ApprovedRecitationSourceId = (typeof APPROVED_RECITATION_SOURCES)[number]["id"];
