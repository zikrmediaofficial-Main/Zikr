# Type-checking in a fresh sandbox

`tsx` strips types without checking them. A test that passes under `tsx` has proved that the code
**runs**, not that it **compiles** - and the difference has cost gate cycles repeatedly: a
`assert.deepEqual(flat, [])` inferred `never[]` and poisoned the rest of its function (green under
`tsx`, red at the gate), and on 19 December a moved export was imported from its old module by a
script that then ran fine under `tsx`.

So: run `tsc` too, and say which tool produced a local claim.

## One-time install

From a fresh sandbox, in the repo root:

```bash
pnpm install --frozen-lockfile --ignore-scripts
```

`--ignore-scripts` skips native post-install steps this repo does not need for type-checking and
keeps the install fast. It takes a few seconds when the pnpm store is warm and about a minute cold.

## Type-check

```bash
NODE_OPTIONS=--max-old-space-size=6144 ./node_modules/.bin/tsc --noEmit -p tsconfig.json
```

The heap flag is not optional on a small box: the default heap dies with
`FATAL ERROR: Reached heap limit` part-way through this project. With it, the whole project checks in
roughly 35 s cold and under 10 s warm, and prints nothing on success.

## What this does not cover

- **Runtime behaviour.** `tsc` does not run anything. The suite is still `pnpm test` (see
  `scripts/run-tests.mjs`), and `tsx scripts/tests/<file>.test.ts` still runs one test.
- **The build.** `next build` / `opennextjs-cloudflare build` failures (module resolution, prerender
  data reads) only appear in CI.
- **Anything needing the database or network.** Those tests are marked in `scripts/run-tests.mjs`
  and run in their own CI job.

## When it cannot run

Say so, and say what is missing: "cannot type-check, `node_modules` is empty" is a usable answer;
a green from a run that stripped types is not. If `tsc` reports `Cannot find type definition file
for 'node'`, the install did not complete - rerun it rather than adding `--skipLibCheck` to hide it.
