// The ffmpeg PATH setup belongs to the process that spawns ffmpeg, not to a module the public
// Worker's handler loads.
//
// It used to live at module scope in src/lib/supabase/server.ts. That module is in the deployed
// public Worker's startup graph - the minified PATH rewrite is in the served bundle - so every
// isolate init resolved a path against process.cwd() and rewrote process.env.PATH for a binary a
// Worker can never spawn. The repo already documents the module's startup cost in
// src/features/spiritual-ai/services/phase-one-library.ts. These assertions keep it out.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");

const server = read("src/lib/supabase/server.ts");
assert.ok(
  !server.includes("process.env.PATH"),
  "src/lib/supabase/server.ts must not rewrite PATH at module scope: it is in the public Worker's startup graph",
);
assert.ok(
  !/"vendor"/.test(server),
  "src/lib/supabase/server.ts must not resolve the ffmpeg vendor directory",
);

const setup = read("src/lib/ffmpeg-path.ts");
assert.match(setup, /process\.env\.PATH/, "the PATH setup still exists, in its own module");
assert.match(setup, /try \{/, "and it is guarded, so a runtime without a working directory cannot throw during module init");
assert.match(setup, /node:path/, "and it resolves the vendor directory the same way the renderer expects");

const renderer = read("scripts/jobs/template-video-automation.ts");
assert.match(
  renderer,
  /import "\.\.\/\.\.\/src\/lib\/ffmpeg-path";/,
  "the renderer, which spawns ffmpeg by name, must import the PATH setup",
);

console.log("ffmpeg path: setup stays on the renderer, off the public graph");
