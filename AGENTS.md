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
