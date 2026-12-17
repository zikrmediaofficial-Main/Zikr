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
    ]
  }
] as const;

/** The host each approved source's audio may come from, derived from the source's own URL. */
export const APPROVED_AUDIO_HOSTS = [
  "commons.wikimedia.org"
] as const;

/** One digest per register field, so a drift can be named rather than described. */
export const APPROVED_SOURCES_FIELD_DIGESTS = {
  "version": "6b86b273ff34fce1",
  "sources": "021fa5f46bbce84f",
  "sourceHosts": "5ca0f8573e2a5a3f"
} as const;

export type ApprovedRecitationSourceId = (typeof APPROVED_RECITATION_SOURCES)[number]["id"];
