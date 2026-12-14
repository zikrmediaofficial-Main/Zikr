/**
 * The plaintext export: the file that survives us losing everything.
 *
 * It is the most dangerous artefact the project can produce, so it is built as
 * a pure function with no I/O: the route decides who may have it, this decides
 * what it says, and nothing here can write to a disk, a bucket or a log.
 */

export type ExportEntry = {
  key: string;
  value: string;
  source: "stored" | "environment";
};

/** A value that needs no quoting in an env file. */
const BARE_VALUE = /^[A-Za-z0-9._:/@+,=-]+$/;

export function escapeEnvValue(value: string): string {
  if (value.length > 0 && BARE_VALUE.test(value)) return value;
  const escaped = value
    .replace(/\\/g, "\\\\")
    .replace(/"/g, '\\"')
    .replace(/\r/g, "\\r")
    .replace(/\n/g, "\\n");
  return `"${escaped}"`;
}

/** UTC, second precision, so two exports never collide silently. */
export function exportFilename(at: Date): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `zikr-keys-${at.getUTCFullYear()}${pad(at.getUTCMonth() + 1)}${pad(at.getUTCDate())}-${pad(
    at.getUTCHours(),
  )}${pad(at.getUTCMinutes())}${pad(at.getUTCSeconds())}.txt`;
}

const WARNING = `# =============================================================================
# ZIKR — LIVE CREDENTIALS. TREAT THIS FILE AS A SECRET.
#
# كل مفتاح في هذا الملف حي ويعمل الآن. أي شخص أو برنامج يقرأ الملف يستطيع أن
# يتصرف بصلاحيتك: ينشر، يرفع، يمسح، ويصل إلى قاعدة البيانات.
#
# Anything that reads this file can act as the owner.
#
# Keep it in a password manager, not in a folder, not in a chat, not in an
# email, and not in a repository. If it is ever somewhere else, rotate the keys
# it contains from /admin/secrets.
#
# This is the copy that survives us losing everything: if the site, the host or
# the database is gone, these values are what rebuilds it.
#
# The ZIKR_SECRETS_KEY line is the master key. Without it, the ciphertext in
# admin_secrets cannot be opened, so it is the one line to keep even if every
# other value is rotated.
# =============================================================================`;

/**
 * The file body. `entries` is every key we could read; `generatedAt` is stamped
 * so two downloads are never confused for the same moment.
 */
export function buildSecretsExport(entries: ExportEntry[], generatedAt: Date): string {
  const sorted = [...entries].sort((a, b) => a.key.localeCompare(b.key));
  const fromStore = sorted.filter((entry) => entry.source === "stored");
  const fromHost = sorted.filter((entry) => entry.source === "environment");
  const lines = [
    WARNING,
    "#",
    `# Generated: ${generatedAt.toISOString()}`,
    `# Keys: ${sorted.length} (${fromStore.length} from the encrypted store, ${fromHost.length} from the host environment)`,
    "#",
    "# Format: plain environment file. Every line is KEY=value, nothing else on",
    "# the line, so it can be sourced or pasted into a host as-is.",
    "#",
    "",
    `# ── From the encrypted store (${fromStore.length}) ──`,
    ...fromStore.map((entry) => `${entry.key}=${escapeEnvValue(entry.value)}`),
    "",
    `# ── Only in the host environment (${fromHost.length}) ──`,
    "# These have no copy in the store yet. Signing in to /admin/secrets copies",
    "# them in; until then the host is the only place they exist.",
    ...fromHost.map((entry) => `${entry.key}=${escapeEnvValue(entry.value)}`),
    "",
  ];
  return lines.join("\n");
}
