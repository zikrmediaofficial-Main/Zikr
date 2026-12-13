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

/**
 * The licence window for a film whose audio is Quran Foundation recitation.
 *
 * Their Developer Terms of Service (2026-11-20, §3.1) allow a recording file kept
 * on a developer's servers for no longer than one week, and a recitation video
 * stored on our storage and served by our app counts as a recording file. A master
 * older than this must go whether or not the film is confirmed elsewhere: the
 * licence is not ours to renegotiate, while "never purge an unconfirmed film" is
 * our own safety rule and gives way to it.
 *
 * A film purged this way is not lost: the spec is written on the row when the film
 * is made, so the film can be re-rendered when its confirmation finally arrives.
 * That is why the decision says whether the record was complete enough to rebuild.
 */
export const RECITATION_LICENCE_DAYS = 7;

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

export function decideMasterRetention({ record, youtubeId, hasMaster, createdAt, now, retentionDays, licenceBound = false }) {
  const ageDays = (() => {
    if (!createdAt) return null;
    const created = Date.parse(createdAt);
    if (!Number.isFinite(created)) return null;
    return Math.floor((now.getTime() - created) / 86_400_000);
  })();

  // The licence window comes first, because it applies whatever the confirmation
  // state is. A recitation film's master past one week is a retained recording.
  if (licenceBound && hasMaster && ageDays !== null && ageDays >= RECITATION_LICENCE_DAYS) {
    const missing = missingRebuildFields(record);
    return { action: "purge", reason: "licence-window", missing, rebuildable: missing.length === 0, ageDays };
  }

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
  const summary = { purge: 0, licencePurge: 0, unrebuildable: 0, skipped: {}, incompleteFields: {} };
  for (const decision of decisions) {
    if (decision.action === "purge") {
      summary.purge += 1;
      if (decision.reason === "licence-window") {
        summary.licencePurge += 1;
        // A licence purge of a record that cannot be rebuilt loses the film. It is
        // still the right call, and it must be visible rather than buried in a count.
        if (decision.rebuildable === false) summary.unrebuildable += 1;
      }
      continue;
    }
    summary.skipped[decision.reason] = (summary.skipped[decision.reason] ?? 0) + 1;
    for (const field of decision.missing) {
      summary.incompleteFields[field] = (summary.incompleteFields[field] ?? 0) + 1;
    }
  }
  return summary;
}
