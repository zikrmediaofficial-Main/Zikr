/**
 * Types for admin-page-shape.mjs.
 *
 * The rule lives in plain JavaScript so both the .mjs and the .ts guards can import it under node
 * without a loader. Without this declaration those imports are an implicit any, and a guard that
 * typechecks by being untyped is a guard nobody is checking - the same shape as the stripComments
 * declaration next door.
 */
export function redirectTarget(source: string): string | null;
export function assertVideoReadDoor(args: {
  route: string;
  source: string;
  read: (path: string) => string;
  permission?: string;
}): "page" | "alias";
export function aliasRoutes(routes: readonly string[], read: (path: string) => string): Set<string>;

export function assertHubReachability(args: {
  placed: Set<string>;
  viaHub: Record<string, { hub: string; reason: string }>;
  read: (path: string) => string | null;
}): { reachedThroughHubs: string[]; chains: Record<string, string[]> };
