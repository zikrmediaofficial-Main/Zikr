/**
 * When a finished film's master may be deleted.
 *
 * A rule that deletes after N days is a countdown, not a policy: it destroys work
 * on a timer. The rule here deletes only when both of these hold: the film is
 * confirmed somewhere else (a YouTube id), and its record is complete enough to
 * rebuild it from scratch. If a field is missing, the film is kept and the reason
 * is reported, because an incomplete record is a defect in whatever wrote it, not
 * a licence to lose the film.
 *
 * Plain JS so the nightly job can import it without a build step; the contract
 * test in scripts/tests/video-master-retention.test.ts proves it.
 */

/** Default age before a confirmed film's master may go. */
export const DEFAULT_MASTER_RETENTION_DAYS = 30;

/** The fields a film must carry before its master can be destroyed and rebuilt. */
export const REBUILD_REQUIRED_FIELDS = [
  "sourceId",
  "category",
  "voice",
  "template",
  "palette",
  "durationSeconds",
  "text",
  "timingSource",
];

function present(value) {
  if (typeof value === "string") return value.trim().length > 0;
  if (typeof value === "number") return Number.isFinite(value) && value > 0;
  return false;
}

/** The rebuild fields this record does not carry, in a stable order. */
export function missingRebuildFields(record) {
  const missing = [];
  for (const field of REBUILD_REQUIRED_FIELDS) {
    const value = record?.[field];
    if (field === "timingSource") {
      // "none" means no timing was ever recorded, which cannot be rebuilt exactly.
      if (typeof value !== "string" || !value.trim() || value.trim() === "none") missing.push(field);
      continue;
    }
    if (!present(value)) missing.push(field);
  }
  return missing;
}

export function decideMasterRetention({ record, youtubeId, hasMaster, createdAt, now, retentionDays }) {
  const ageDays = (() => {
    if (!createdAt) return null;
    const created = Date.parse(createdAt);
    if (!Number.isFinite(created)) return null;
    return Math.floor((now.getTime() - created) / 86_400_000);
  })();

  // A film that is not confirmed somewhere else is never deleted, whatever its age.
  // This is the rule working, not a gap: an unpublished film's master is the only
  // copy that exists, so it is kept forever. Do not "fix" this by purging them.
  if (typeof youtubeId !== "string" || !youtubeId.trim()) {
    return { action: "skip", reason: "not-confirmed-on-youtube", missing: [], ageDays };
  }
  if (!hasMaster) return { action: "skip", reason: "no-master", missing: [], ageDays };

  const missing = missingRebuildFields(record);
  if (missing.length) return { action: "skip", reason: "record-incomplete", missing, ageDays };

  if (ageDays === null) return { action: "skip", reason: "unknown-age", missing: [], ageDays };
  const window = Number.isFinite(retentionDays) && retentionDays > 0
    ? Math.trunc(retentionDays)
    : DEFAULT_MASTER_RETENTION_DAYS;
  if (ageDays < window) return { action: "skip", reason: "younger-than-retention", missing: [], ageDays };

  return { action: "purge", reason: "purged", missing: [], ageDays };
}

export function summarizeMasterRetention(decisions) {
  const summary = { purge: 0, skipped: {}, incompleteFields: {} };
  for (const decision of decisions) {
    if (decision.action === "purge") {
      summary.purge += 1;
      continue;
    }
    summary.skipped[decision.reason] = (summary.skipped[decision.reason] ?? 0) + 1;
    for (const field of decision.missing) {
      summary.incompleteFields[field] = (summary.incompleteFields[field] ?? 0) + 1;
    }
  }
  return summary;
}
