/**
 * The two guards the offline pack needs, and why they are two.
 *
 * On 2026-12-19 the pack was merged with a 100,763,092-byte hadith.json and broke every
 * Cloudflare build: the platform refuses a single static file over 25 MiB. A size ceiling catches
 * that.
 *
 * A size ceiling would NOT have caught the defect underneath it. The pack the app had been
 * shipping since 3 December held 2,964 of 36,296 published hadiths - 8 percent of the corpus,
 * spread across all nine books, so it looked like a pack. It was 13.1 MiB and every size check
 * ever written would have passed it. Size and completeness are different questions and each has
 * its own way of being silently wrong, so each gets its own guard.
 *
 * Both are pure so they can be proven to fail: a guard that has never gone red on the input it was
 * written for is not a guard, it is a line of code that runs.
 */

/** Cloudflare Pages and Workers static assets both refuse a single file over 25 MiB. */
export const PLATFORM_FILE_CEILING_BYTES = 25 * 1024 * 1024;

/**
 * What this repository allows, which is deliberately below the platform's ceiling: a file at 24 MiB
 * passes the platform and leaves no room for the corpus to grow before a deploy fails again. The
 * hadith corpus is the one that reached 100 MiB, so the cap has to be a decision rather than
 * whatever the platform happens to refuse today.
 */
export const MAX_DATASET_BYTES = 20 * 1024 * 1024;

export function formatBytes(bytes) {
  if (!Number.isFinite(bytes)) return String(bytes);
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MiB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)} KiB`;
  return `${bytes} B`;
}

/**
 * Fail when one written dataset is larger than this repository will ship as a single file.
 *
 * The message names the file, its size, the cap and the platform's own ceiling, because the person
 * reading it is looking at a red deploy and needs to know which of the three numbers was exceeded.
 */
export function assertDatasetWithinSizeCeiling(dataset, bytes, cap = MAX_DATASET_BYTES) {
  if (!Number.isFinite(bytes)) {
    throw new Error(`Offline export could not measure ${dataset}: its size is not a number (${bytes}). A size guard that cannot read its input must fail rather than pass.`);
  }
  if (bytes > cap) {
    throw new Error(
      `Offline export refused ${dataset}: ${formatBytes(bytes)} exceeds the ${formatBytes(cap)} per-file ceiling this repository ships (the platform itself refuses anything over ${formatBytes(PLATFORM_FILE_CEILING_BYTES)}). Chunk the dataset rather than raising the cap.`,
    );
  }
}

/**
 * Fail when a dataset's exported row count is not the row count the database reports for the same
 * predicate.
 *
 * `expected` must be a number. A count the exporter could not read is not permission to write the
 * pack: it is the one case where the guard cannot do its job, and it has to say so rather than
 * pass silently - which is exactly how the 2,964-row pack shipped for two weeks.
 */
export function assertPackComplete(dataset, exported, expected) {
  if (!Number.isInteger(expected)) {
    throw new Error(
      `Offline export could not read the expected row count for ${dataset} (got ${JSON.stringify(expected)}). Refusing to write a pack whose completeness cannot be checked.`,
    );
  }
  if (!Number.isInteger(exported)) {
    throw new Error(`Offline export produced a non-integer row count for ${dataset} (${JSON.stringify(exported)}).`);
  }
  if (exported !== expected) {
    const missing = expected - exported;
    throw new Error(
      `Offline export refused ${dataset}: exported ${exported} rows but the database holds ${expected} for the same predicate (${missing > 0 ? `${missing} missing` : `${-missing} extra`}). A short pack is a content defect that looks like a small file, so this is an error rather than a warning.`,
    );
  }
}
