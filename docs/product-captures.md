# Product captures, and the grounds they sit on

A promo advertises the product. So the part of a promo picture that shows the product has to be a
capture of the real thing, and only the part that is not the product may be generated.

Two kinds of asset, stored apart so nobody mixes them up later:

- **Captures** - real screenshots of the real site and app, in their important states, at the viewports
  that matter. Proof, not art. Worthless the moment they stop matching the product, so every capture
  carries the deploy it was taken against and is re-taken when that changes.
- **Grounds and plates** - generated, and the only thing generated here: the surface a capture sits on,
  the framing, the texture, the light, the abstract shape behind a headline. Brand colour and texture,
  not places.

The composition is capture over ground. The generated part never pretends to be the product, because a
generated picture of our own interface would be a picture of something that does not exist: it would
look like us, drift from us within a week, and be a lie in an advertisement.

This is the family's rule, and it is why promo plates are grounds rather than places. A promo frame has
to carry a title, a hook, a screenshot and a character; a place behind that fights the type, and a
generated interface behind it is fiction. `tools/promo-renderer` already draws its grounds
deterministically in code (green and cream brand grounds, gold rules, screenshot placement), which is
better than a generated ground on both counts: free, and stable.

## a. How a capture is taken

There is already a headless browser in the pipeline. `playwright` (^1.49.1) is a dependency, and five
workflows install chromium: `contrast-nightly`, `preview-contrast`, `live-chrome-nightly`,
`deploy-cloudflare` and `ramadan-streams-nightly`. So this needs no new dependency: a capture job
reuses the same install step and the same pattern those jobs already use.

What it does need is a **target**. Captures must be taken against a known build, not against whatever
is live at the moment the job runs, or two captures of the same route can disagree for reasons nobody
can reconstruct. So the capture job takes a base URL plus the deploy sha that URL is serving, and
refuses to run if the page's own build marker does not match the sha it was told.

## b. Inventory

Routes come from `src/app`: the Arabic site under `(ar)`, the English mirror under `en`, plus the app
surfaces. 246 page routes exist; a promo will never want most of them. The inventory below is the set
worth capturing, grouped by what a promo would show, with the states that matter. Counts are per
viewport; two viewports (phone portrait 390x844, desktop 1280x800) are the default, and a route that
only matters on one says so.

| # | Surface | States worth capturing | Views |
|---|---------|------------------------|-------|
| 1 | Home | signed out, signed in | 2 x 2 |
| 2 | Quran index (surah list) | default, scrolled | 2 x 2 |
| 3 | Surah reader | default, with tafsir open, night mode | 2 x 3 |
| 4 | Audio player | playing, paused mid-verse, queue open | phone only, 3 |
| 5 | Search | results, no results, recent searches | 2 x 3 |
| 6 | Adhkar | morning list, counter mid-count, completed | phone only, 3 |
| 7 | Tasbeeh | counting, target reached | phone only, 2 |
| 8 | Prayer times | today, month view | 2 x 2 |
| 9 | Dua | index, a dua page | 2 x 2 |
| 10 | Hadith / stories | index, an article | 2 x 2 |
| 11 | Seerah timeline | default, a chapter | 2 x 2 |
| 12 | Prophets / companions | index, a page | 2 x 2 |
| 13 | Kids area | home, a story, a game screen | phone only, 3 |
| 14 | Library | index, a shelf, a knowledge entry | 2 x 3 |
| 15 | Radio | playing | phone only, 1 |
| 16 | Ramadan | hub | 2 x 1 |
| 17 | Zakat calculator | empty, filled | 2 x 2 |
| 18 | Profile / settings | default, appearance settings | 2 x 2 |
| 19 | Offline library | empty, populated | phone only, 2 |
| 20 | Auth | sign in, reset | phone only, 2 |
| 21 | Competitions | index | 2 x 1 |
| 22 | Occasions | index | 2 x 1 |

That is 22 surfaces, 54 captures. A promo needs perhaps a dozen of them; the rest are the reserve that
keeps a second promo from showing the same four screens.

Not in this list and deliberately so: every admin route (the admin surface is never advertised), every
`[slug]` page as a class (capture the three or four that a promo would actually show, not all of them),
and the API.

**A new surface enters this table in the same commit that ships it, and that rule is enforced rather than
stated.** A stated rule rots; the check is the rule. The shape is the one the cookie test already uses:
`scripts/tests/verify-capture-manifest.test.mjs` walks the app's own route table, compares it with the
manifest, and fails on a route that is not classified - either captured, or explicitly listed as
`not-promotable` with a reason (admin routes, API routes, `[slug]` classes). A route that is simply
missing from both is a red build, not a note in a doc.

## c. How a capture knows it is stale

Two facts per capture, because they answer different questions:

1. **The deploy sha it was taken against.** This is the primary key of freshness: a capture whose sha is
   not the current production sha is *unverified*, not necessarily wrong. Most deploys do not change
   most pages.
2. **A hash of the rendered pixels** (`sha256` of the PNG), plus a perceptual hash. The exact hash proves
   the file is the one that was measured. The perceptual hash is what detects *visual* change: a deploy
   that touched an unrelated page leaves the home screen pixel-identical, and a deploy that changed one
   button moves the perceptual hash.

Staleness is then a comparison, not a guess: a job lists every capture whose sha is older than the
current deploy and whose perceptual hash differs from a fresh render of the same route and viewport.
Those are stale and get re-taken. A capture that is older but perceptually identical is marked
`verified against <new sha>` and its `verifiedAt` moves forward. Nothing is deleted: a superseded capture
keeps its row, so a video that used an old one can still be traced to what it showed.

The failure this prevents is the one that matters: a promo published in six weeks showing a screen that
was redesigned last month, discovered by eye after it shipped. A capture that cannot prove which build
it came from is not evidence and should not be used in a promo at all.

## d. Taking captures automatically after a deploy

Yes, and cheaply. `deploy-cloudflare` already installs chromium; a post-deploy step can run the capture
job against the production URL once the deploy is green, with the sha it just deployed.

What it needs:

- **A capture account, and it does not exist yet.** Signed-in states (home signed in, profile, offline library) need a login. That
  is a dedicated account, credentials in the vault, and the job logging in with Playwright storage
  state rather than a password in the workflow. Signed-out states need nothing.

  Precondition, so nobody shortcuts it later by borrowing the owner's account: the account is created
  as its own identity with the narrowest role that can see the surfaces in the table, its reachable
  routes are reviewed and written down **before** it exists, and the vault entry is the only place its
  credentials live. A capture job that runs as the owner is a job that can do everything the owner can,
  which is not a price worth paying for a screenshot.
- **Representative data, never lorem.** The account is seeded with real-looking data: a few surahs read,
  a few adhkar counted, a shelf with entries. A capture of an empty state is honest and useful, but it
  must be an *intentional* empty state, not an account nobody set up.
- **A time budget.** 54 captures at roughly 2-4 seconds each, plus one browser start, is about three
  minutes. That fits after a deploy; it does not need its own schedule.
- **Storage.** The manifest is a contract, so it carries `"version": 1` from the first row; a reader
  that meets a version it does not know refuses rather than guessing. Cloudinary under `product/captures/<sha>/<route>-<viewport>.png`, with the manifest
  (`route`, `viewport`, `sha`, `capturedAt`, `pngSha256`, `perceptualHash`, `supersedes`) committed to
  the repo. The manifest is the thing a promo reads; the images are the payload.

## The pairing a promo asks for

When both halves exist, a promo asks for a composition rather than a picture: a capture of a named
route at a named viewport, and a ground from the grounds family, and it gets back the manifest entry
plus the ground's id - `{ capture: { route, viewport, sha }, ground: { id, family: "promo-grounds" } }` -
never a rendered file. The renderer composes them, because the composition is layout and layout belongs
to the renderer; the store supplies the two parts and the proof of where each came from. That is the same
split the film store already uses: the recipe is the artefact, the render is the output.

The cost is one job and one account. The alternative - capturing by hand when someone remembers - is how
the set goes stale, and a stale capture in a promo is worse than no capture, because it advertises a
product that no longer exists.
