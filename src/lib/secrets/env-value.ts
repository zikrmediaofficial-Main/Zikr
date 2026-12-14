/**
 * Reading one variable from the hosting environment.
 *
 * Kept in its own module so the vault's pieces can share it without importing
 * each other: the resolver, the REST client and the master-key seal all need
 * this one function, and a cycle between them would be invisible until a Worker
 * cold start.
 */
export function envValue(name: string): string | null {
  const raw = process.env[name];
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : null;
}
