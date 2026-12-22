/**
 * The kids slugs that are public content, named one by one.
 *
 * This is an allowlist and it is deliberately not derived at runtime. /kids/<slug> is one wildcard
 * route whose siblings include screens that render a child's own state, and the two possible
 * mistakes are not comparable: refusing a public slug costs one uncached page, while admitting a
 * private one puts a child's page in a shared cache and serves it to a stranger. So the rule is
 * that an unrecognised kids slug is NOT cached, and a new public item has to earn an entry here
 * before it earns a cache.
 *
 * It replaced a list of six slug prefixes on 2026-12-22, which had the failure direction backwards:
 * /kids/wudu-steps is a bundled item served to readers, and it started with none of the six, so it
 * paid a Worker invocation for every visitor for a reason nobody chose.
 *
 * "Earn an entry" is not a thing someone has to remember: scripts/tests/kids-public-slugs-match-
 * content.test.ts recomputes this set from the bundled content and the game registry and fails in
 * both directions - a slug here that the content does not have, and a content slug missing here.
 * Adding a kids item therefore turns the suite red until it is listed on purpose.
 */
export const KIDS_PUBLIC_SLUGS: readonly string[] = [
  "activity-family-shukr-journal", "activity-wudu-science-safe", "alexandria-taxi", "faith-pillars",
  "game-kindness-spinner", "game-matching-dua-times", "game-memory-dhikr-cards", "game-scenario-smart-choice",
  "good-deeds", "hilal-fly", "inspire-helping", "inspire-honesty",
  "inspire-patience", "islam-pillars", "letter-lab", "memorize-ayat-al-kursi-review",
  "memorize-fatiha", "memorize-ikhlas-falaq-nas", "mosque-adventure", "mosque-cleanup",
  "names-of-allah-kids", "prayer-before-sleep", "prayer-eating", "prayer-home",
  "quiz-akhlaq", "quiz-akhlaq-adventure", "quiz-akhlaq-daily-life", "quiz-islamic-basics-plus",
  "quiz-pillars", "quiz-prophets", "quiz-wudu", "ramadan-kids",
  "salah-kids", "story-anas-clean-planet", "story-ibrahim", "story-luqman-kind-words",
  "story-muhammad-childhood", "story-musa", "story-nuh", "story-safaa-sharing-lunch",
  "story-yunus", "verse-puzzle", "video-prayer-learn", "video-quran-basics",
  "video-wudu-learn", "wudu-challenge", "wudu-steps", "zikr-coloring",
  "zikr-jump", "zikr-memory", "zikr-quiz", "zikr-road",
  "zikr-runner",
];
