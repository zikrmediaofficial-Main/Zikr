// Types for the heartbeat script, so a test can import it under `tsc --noEmit`.
//
// `.d.mts`, not `.d.ts`: the script is ESM (`heartbeat.mjs`), and TypeScript looks for the
declaration beside an .mjs as .d.mts. A .d.ts beside an .mjs is silently ignored and the import
stays `any` - which is exactly how the first version of this file failed the gate.
//
// The script is plain ESM because a workflow runs it with `node` and nothing else; the test that
// exercises its rule is TypeScript, and an untyped .mjs import is an error in this project's
// strict configuration. Declaring the two functions the test uses is the whole surface it needs.

export type HeartbeatRecord = {
  name: string;
  lastRunAt: string;
  workflow?: string | null;
  runId?: string | null;
  runUrl?: string | null;
  conclusion?: string | null;
};

export type ParsedHeartbeat =
  | { ok: true; record: HeartbeatRecord; lastRunAt: number }
  | { ok: false; reason: string };

export type Staleness =
  | { stale: true; ageMinutes: number | null; reason: string; record?: HeartbeatRecord }
  | { stale: false; ageMinutes: number; reason: string; record?: HeartbeatRecord };

export function parseHeartbeat(text: string): ParsedHeartbeat;
export function staleness(text: string | null | undefined, nowMs: number, maxAgeMinutes: number): Staleness;
