<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## Arabic numerals: a split by kind, decided on 2026-12-12

Quantities and dates are Arabic-Indic (`toLocaleString("ar-EG")`).

Ayah, surah and hadith numbers stay in Latin digits, because they are references a reader may type or match, and because the same labels are published to YouTube. This is a decision, not an oversight: do not change reference numbers to Arabic-Indic digits, and do not introduce Latin digits into counters or dates.

The video studio's description label, `quranAyahLabel`, the public ayah page title and the automation descriptions all follow this rule.

## Tests: assert the rule, not the shape, decided on 2026-12-12

`pnpm test` is one command, `node scripts/run-tests.mjs`, and that runner finds its tests in `scripts/tests`: `*.test.ts` runs under `tsx`, `*.test.mjs` under `node`, `*_test.py` under `python3`. Adding a test is adding a file. A file that needs a different command goes in `RUNNERS`, and a file that must not run goes in `SKIP` with the reason, and `test-chain-coverage.test.mjs` fails if either list is incomplete.

It used to be a 316-entry chain written into `package.json`. Every new test edited that one line, so every merge to main conflicted with every open pull request, which cost a rebase and two workflow runs per merge. Worse, the chain had drifted: 41 test files sat in `scripts/tests` that it never ran, so nothing checked them for months.

That drift is the same mistake three of this week's failures shared. A test that pins a **shape** breaks when the thing it describes grows, and it breaks in a way that looks like the code is wrong:

- a **count**: "245 pages exist" failed the moment a route was added, though nothing was broken. Assert what a route must have, not how many routes there are.
- a **literal list**: the enumerated test chain, and a page's exact markup (`<VideoRightsDisclosure />` when the page passes a tone). Assert that the thing is rendered, not the characters it was rendered with.
- an **import**: a test that imported a component to reach a pure function pulled a server-only module into the test and threw before any assertion ran. Import the pure module; if a component is what you need, assert it from source text or render it, do not import it into Node.

So: a test should fail when a rule is broken and keep passing when unrelated things are added. If a guard needs a number or a list to pass, that number or list is the thing that will next break, and it belongs in the code as a rule instead.

## Running a test file directly

Most test files run with `tsx scripts/tests/<file>.test.ts`, and the `.mjs` ones with `node scripts/tests/<file>.test.mjs`.

A test that imports a server-only module fails on import, not on an assertion, with "This module cannot be imported from a Client Component module". Run it the way the repository runs those: `node --conditions=react-server --import tsx scripts/tests/<file>.test.ts`. `youtube-oauth-actor` and `youtube-oauth-credentials` both need this, and the error message does not say so.


