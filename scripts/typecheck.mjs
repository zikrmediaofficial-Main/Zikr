// The type check, with the memory it needs and an honest answer when it cannot run.
//
// `tsc --noEmit` on this repo needs more than the default V8 heap. When it runs out it does not
// print a type error - it dies with "Ineffective mark-compacts near heap limit" and a native stack
// trace, which reads to a person scanning CI output exactly like a failed check. So a red type
// check becomes ambiguous between "there is a type error" and "the checker never got to look", and
// the next person spends an hour on the wrong one.
//
// This wrapper does two things: it gives the compiler the heap it needs, and if it still dies of
// memory it says so in one line and exits 2, so a memory failure can never be read as a type error.
//
// Same lesson as the contrast sampler and the source-text stripper: an instrument that cannot
// distinguish "failed" from "could not run" will be read as failed.

import { spawn } from "node:child_process";
import { existsSync } from "node:fs";

const HEAP_MB = Number(process.env.TYPECHECK_HEAP_MB ?? 4096);
const TSC = "node_modules/typescript/bin/tsc";

if (!existsSync(TSC)) {
  console.error(`typecheck: cannot run - ${TSC} is missing. Run the package install first.`);
  process.exit(2);
}

const child = spawn(
  process.execPath,
  [`--max-old-space-size=${HEAP_MB}`, TSC, "--noEmit", ...process.argv.slice(2)],
  { stdio: ["ignore", "inherit", "pipe"], env: process.env },
);

let stderr = "";
child.stderr.on("data", (chunk) => {
  stderr += chunk.toString();
  process.stderr.write(chunk);
});

child.on("close", (code, signal) => {
  // Two ways to run out of memory, and only one of them is polite: V8 throws and says so, or the
  // kernel kills the process outright (SIGKILL / exit 137) and nothing is printed at all. Both mean
  // the compiler never got to look at the code, and neither is a type error.
  const killed = signal === "SIGKILL" || code === 137;
  const v8OutOfMemory = /heap out of memory|Ineffective mark-compacts|Allocation failed/i.test(stderr);
  const outOfMemory = killed || v8OutOfMemory;
  if (outOfMemory) {
    console.error(
      `typecheck: could not run - the compiler ran out of memory at a ${HEAP_MB} MB heap${killed ? " (killed by the kernel)" : ""}.\n` +
        "typecheck: this is NOT a type error. Raise TYPECHECK_HEAP_MB or give the runner more memory.",
    );
    process.exit(2);
  }
  process.exit(code ?? 1);
});
