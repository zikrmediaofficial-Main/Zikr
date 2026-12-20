/**
 * The class of a migration file, read from its header.
 *
 * A migration's SQL is not the only thing a checker needs to know about it. Two classes of file
 * cannot be replayed the way the rest are:
 *
 *   -- migration: concurrent    cannot run inside a transaction block, so the replay drops the
 *                              keyword and says so (handled in scripts/validate-migrations.mjs).
 *   -- migration: requires-row  asserts on rows that exist. Its guard raises unless the row it
 *                              names is present, so a replay against an empty database fails by
 *                              design. Skipping it is correct; weakening the guard is not.
 *
 * The marker has to be in the file's header - inside the leading comment block, before the first
 * statement. A marker further down is prose that mentions it, not a declaration, and is ignored.
 */

export const REQUIRES_ROW_MARKER = /^--\s*migration:\s*requires-row\b/;
export const MIGRATION_NAME = /^\d{14}_[a-z0-9_]+\.sql$/;

/** True when the file declares itself as one that asserts on existing rows, in its header. */
export function declaresRequiresRow(source) {
  for (const line of String(source).split(/\r?\n/)) {
    const trimmed = line.trim();
    if (trimmed === '') continue;
    if (!trimmed.startsWith('--')) return false;
    if (REQUIRES_ROW_MARKER.test(trimmed)) return true;
  }
  return false;
}

/**
 * What a marked file still owes the checker: a name that is a migration, and a rollback beside the
 * others in supabase/rollbacks/. `rollbacks` is the list of filenames in that directory.
 */
export function requiresRowProblems(file, rollbacks) {
  const problems = [];
  if (!MIGRATION_NAME.test(file)) {
    problems.push(`${file} declares requires-row but is not <14 digits>_<name>.sql`);
  }
  const rollback = `${String(file).replace(/\.sql$/, '')}.rollback.sql`;
  if (!rollbacks.includes(rollback)) {
    problems.push(`${file} declares requires-row but supabase/rollbacks/${rollback} does not exist`);
  }
  return problems;
}
