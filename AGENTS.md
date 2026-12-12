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

## Running a test file directly

Most test files run with `tsx scripts/tests/<file>.test.ts`, and the `.mjs` ones with `node scripts/tests/<file>.test.mjs`.

A test that imports a server-only module fails on import, not on an assertion, with "This module cannot be imported from a Client Component module". Run it the way the repository runs those: `node --conditions=react-server --import tsx scripts/tests/<file>.test.ts`. `youtube-oauth-actor` and `youtube-oauth-credentials` both need this, and the error message does not say so.

A test file that is on disk but absent from the `test` script runs nowhere, so a stale assertion in it stays invisible. If you add a test, wire it in the same commit.
