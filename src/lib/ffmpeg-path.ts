/**
 * Put the pinned FFmpeg binary on PATH, for the processes that actually run it.
 *
 * The production renderer spawns `ffmpeg` by name (execFile("ffmpeg", ...)), and
 * `node scripts/ensure-ffmpeg.mjs` unpacks the pinned static build into ./vendor during
 * prebuild. This adds that directory to PATH so the name resolves.
 *
 * It lives here, in a module only a Node process imports, because it used to live at module
 * scope in src/lib/supabase/server.ts - a module the public Worker's handler loads. There it
 * ran `resolve(process.cwd(), "vendor")` and rewrote process.env.PATH on every isolate init,
 * for a binary a Worker can never spawn. src/features/spiritual-ai/services/phase-one-library.ts
 * already documents the cost of that module's startup work ("765 KB of startup weight: that
 * module pulls @supabase/ssr, touches next/headers and rewrites process.env.PATH at module
 * scope"), and a path resolved against a cwd the runtime does not have is a landmine.
 *
 * Import this from a Node entry point that spawns ffmpeg, never from a module that can reach
 * the edge runtime.
 */
import { delimiter, resolve } from "node:path";

try {
  const vendor = resolve(process.cwd(), "vendor");
  process.env.PATH = [vendor, process.env.PATH].filter(Boolean).join(delimiter);
} catch {
  // A runtime without a working directory cannot spawn a process either; leaving PATH alone is
  // the only safe answer, and it must not throw while a module is initialising.
}
