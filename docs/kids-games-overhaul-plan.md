# Kids games: the distinctness overhaul

Status: first branch open (`kids-games/depth-and-pressure`). This file is the plan the rest of the work is held to.

## What this works to

`docs/kids-world.md` is the contract: the registry is the source of truth, verified content stays verified, the Game Shell owns difficulty/pause/result submission, and no runtime may invent religious text. `docs/kids-world-evolution-roadmap.md` holds the phases. Nothing here replaces either.

What neither file said, and what this one adds, is the rule the owner actually asked for: **no two games alike, each one deeper, each one able to be lost.** That is a design constraint with a test attached (`scripts/tests/kids-games-pressure.test.ts`), not a mood.

## What the set is today, one line per game

| Game | What it is | What it teaches | What it spends today | Verdict |
| --- | --- | --- | --- | --- |
| ذِكر رانر / ZIKR Runner | Auto-runner: jump hazards, collect stars, one verified question per checkpoint | Focus and reaction | 5/4/3 lives | Works. Its levels cycle instead of climbing |
| طريق ذِكر / ZIKR Road | The same distance run, the same stars, the same hazards, the same checkpoint questions, no jump | Attention and decision | Nothing: mistakes only cost points | **A duplicate of Runner.** It cannot be lost, so it has no tension to call its own |
| قفزة ذِكر / ZIKR Jump | Vertical platformer: precision jumps between platforms, stars, hazards | Timing and balance | 5/4/3 lives | Distinct control. Levels do not climb |
| طيران الهلال / Hilal Fly | Gravity and lift: hold to rise, release to fall, pass through gaps | Visual coordination | 5/4/3 lives | The only game with continuous physics. Distinct |
| تاكسي الإسكندرية / Alexandria Taxi | 3D Corniche drive, passengers, one road-manners question per ride | Road manners | Mistake limit | The pilot. Owned by another lane, not touched here |
| مغامرة المسجد / Mosque Adventure | Walk a map of stations, one scenario checkpoint per station | Exploration and choice | Nothing | A station map with no risk: you cannot fail a visit |
| ذاكرة ذِكر / ZIKR Memory | Pair everyday situations to verified dhikr | Memory and association | Nothing (the hint costs points) | Now spends chances, and the board grows with the level |
| تحدي الوضوء / Wudu Challenge | Put the nine verified steps in order | Ritual sequencing | Nothing | Now spends water: a wrong step empties the vessel |
| لغز الآية / Verse Puzzle | Arrange the exact words of a verified ayah | Reading and word order | Mistakes, only on hard | Needs its slack budget wired |
| اختبار ذِكر / ZIKR Quiz | Multiple choice from the verified question set | Recall and understanding | Nothing; time only lowers the score | Needs its per-question clock |
| أعمال الخير / Good Deeds | Pick a deed, then tap through its steps | Values and cooperation | Nothing | Every deed is always available, so there is no choice to make |
| ترتيب المكان / Mosque Cleanup | Pick an item, place it in the right zone | Sorting | Nothing | Needs a pace: the room fills while you sort |
| مختبر الحروف / Letter Lab | Name the letter shown among options | Letter recognition | Nothing | Needs the glimpse: see the letter, then lose it |
| تلوين ذِكر / ZIKR Coloring | Paint the regions of a scene | Creative expression | Nothing, on purpose | The one calm game. Keep it calm |

## The three things that made the set feel weak

1. **Nine of fourteen games cannot be lost.** Only Runner, Jump, Fly and Taxi have a way to fail. In the other ten a child can tap to the end of thirty levels without meeting the thing the game teaches.
2. **The thirty levels cycle, they do not climb.** Every learning game sets its target with `base + (levelIndex % 2)`, `% 3` or `% 4`: Memory alternates 3 and 4 pairs forever, Cleanup cycles 5, 6, 7, 8, Quiz alternates, Wudu alternates. The action games are the same: `speedMultiplier = 0.94 + (index % 6) * 0.025` returns to its level-1 value at level 7. The level titles change; the level does not.
3. **Two loops cover fourteen games.** Move-and-collect (Runner, Road, Jump, Fly) and pick-the-right-token (Memory, Wudu, Verse, Quiz, Cleanup, Letter Lab). The artwork differs; the verb does not.

## The rule this branch introduces

Every game spends something, and the thing it spends is what makes it that game. `src/lib/games/level-pressure.ts` is the single place that declares it, and a contract test holds every curve to its bounds.

| Shape | Game | What running out means |
| --- | --- | --- |
| `peeks` | ZIKR Memory | The board is spent. Same cards, one calm retry |
| `water` | Wudu Challenge | The vessel is dry. Same steps, one calm retry |
| `clock` | ZIKR Quiz | A question that is not answered in time counts wrong |
| `throughput` | Mosque Cleanup | The level must be finished before the room fills |
| `glimpse` | Letter Lab | The letter is shown for a moment, then hidden |
| `slack` | Verse Puzzle | A few mistakes are forgiven, then the verse restarts |
| `daylight` | Good Deeds | More deeds are offered than moments to spend, so the level is a choice |
| `route` | Mosque Adventure | A wrong answer lengthens the walk; spares decide how far it goes |
| `calm` | ZIKR Coloring | Nothing. Creative play should not be a test |
| `lives` (in their own rules) | Runner, Road, Jump, Fly, Taxi | A moving game's scarcity is spatial, so it stays in the runtime |

Curves are monotonic and clamped: the goal never shrinks with the level, the allowance never grows, a level that can be lost always allows at least one mistake, and no allowance ever reaches zero.

## What this branch ships

- `src/lib/games/level-pressure.ts`: the declared scarcity for every game, pure and deterministic.
- `scripts/tests/kids-games-pressure.test.ts`: completeness (all 14 games covered), no two learning games sharing a shape, monotonic and clamped curves, hard never more generous than easy.
- `src/features/kids/components/games/level-retry-card.tsx`: the end of a level, not the end of the run. Same board, no score from the spent attempt, earlier levels kept.
- ZIKR Memory: the board size now comes from the curve (3 to 6 pairs) and the level can be lost on chances.
- Wudu Challenge: the step count now comes from the curve (5 to 9) and the vessel can run dry.
- ZIKR Quiz: a countdown per question (26 to 16 seconds on easy, 22 to 13 normal, 18 to 10 hard). A timeout ends the streak, counts the question wrong, and marks the right answer so the moment still teaches.
- Mosque Cleanup: a clock for the room, tightening from 80 to 55 seconds on easy and 50 to 40 on hard, with the item count climbing from 5 to 16. Running out ends the level, not the run.
- Letter Lab: the letter is shown for a moment and then hidden (2.4 seconds down to 1.4 on easy, 1.5 down to 0.8 on hard). This was the weakest game in the set: the target letter sat on screen until it was answered, so the round was matching two identical glyphs rather than recognising one.
- Verse Puzzle: a slack budget instead of a hard-only reset. A wrong word spends a try; when the tries are gone the verse returns to its first word instead of ending the level.
- ZIKR Road: the game it should always have been. It already had three lanes; what it did not have was a reason to care which one you were in. The run now carries lanterns to the mosque, every obstacle that reaches the child breaks one, and the last one ends the run. The road's HUD shows the cargo instead of an abstract mistake count, hazards get denser with the level instead of cycling with a pattern, and the header says what the game is about. That is the difference from Runner: Runner is when you move, Road is where you move.
- Mosque Adventure: the walk has spare steps. A wrong checkpoint answer spends one, the map grows from 5 stations to 7 with the level, and when the spares are gone the visit ends where it is instead of running to the end regardless. Everything reached is kept.
- Letter Lab's registry copy and content manifest follow the interaction: the goal and story now say remember-from-a-glimpse, and the manifest revision moves to 3 to record that the round is recall rather than matching.

## Guards this branch moved, and why

Three existing contracts asserted the *shape* of the code that this branch replaced, not the rule it protected. Each was moved to assert the same rule where it now lives, and none was deleted or loosened:

- `kids-gameplay-difficulty.test.ts` pinned the literal expressions for Memory's pair target, Wudu's step count and Quiz's question count. Those literals are what made the levels cycle. The rule (target rises with difficulty) is now asserted against `getLevelPressure`, with the added assertion that it also climbs with the level.
- `kids-timeout-safety.test.ts` required Letter Lab to call the managed scheduler exactly once. The glimpse needs a second managed timer. The rule (every delayed transition is managed and freeze-able) is now asserted as "at least one, the hide timer among them, and no native timeout".
- `kids-visual-contract.test.ts` matched the Quiz's literal disabled expression. The lock flag is `resolved` now, because a question can be resolved by a timeout as well as by an answer. The assertion still checks that options are disabled while paused.
- `kids-action-games-localization.test.ts` listed the exact HUD labels for the adventure games, including "Mistakes". Mosque Adventure's HUD shows the spare steps now, which is the thing that ends a visit. The assertion still checks that every HUD label is bilingual, with the new label in the list.

## Good Deeds is a gap against the requirement, not a design choice

The owner's requirement is that every kids game has a distinct idea. Good Deeds does not have one: you pick a deed card and tap through three steps, nothing can be wrong, and every deed is always available, so there is no choice and no risk. It is values content with a card grid around it.

**Built since this was written.** Good Deeds is a chain now, on the owner's approval: the deeds open one at a time in the level's order, a rail above the board shows the sequence and fills as it is built, and a line says what the sequence is ("سلسلة اليوم" / "كل عمل يفتح ما بعده"). Nothing can still be lost, and no deed copy changed, because the chain only reorders what already existed. The paragraph below records why it was not built that way first.

It stays calm because the alternative needs an editorial decision nobody has made: for "which deed" to mean anything, a deed has to fit the scene or fail to, and that is a judgement on copy the manifest already records as repository-copy-reviewed. So the honest state is: calm and live, and the one game in the set without a distinct idea.

The mechanic that gave it one, now built: a chain instead of a grid. Only the next deed is open, the ones after it are visibly locked, and the rail fills as the child completes them, so the level is a sequence you build rather than a list you tick, with still nothing to lose. It needed no new copy, only ordering and state, because the deeds already existed.

### The original decision, kept for the record

The curve declares Good Deeds as `daylight`: more deeds offered than moments to spend. It is not wired, on purpose. For "which deed" to be a real choice, a deed has to fit the scene or fail to, and that is an editorial judgement on content the manifest already records as repository-copy-reviewed. Inventing the fit would be a quiet content change, which is the thing this programme has been avoiding everywhere else. A calm, unlosable game is also a defensible design for a values section: not every corner of a children's app should be a test. Do not reopen this as an oversight; reopen it only with a reviewed scene-to-deed mapping.

- Runner, Jump and Fly: the modulo ramps are gone. Runner's speed was `0.94 + (index % 6) * 0.025`, so level 7 was level 1 again; it is `0.94 + min(0.26, index * 0.009)` now, with the same treatment for hazard density and star spacing. Jump's platform count is `9 + min(4, floor(index / 8))` and its gaps widen with the level. Fly's gap scale is `0.92 - min(0.24, index * 0.008)` instead of reopening every sixth level. The gameplay-difficulty contract now fails if any of them drops back.
- `scarcity-meter.tsx`: the thing a game spends, drawn as itself. Chances as hexagon tokens, water as drops, lanterns as lanterns, tries as ticks, and time as a ring that empties. Wired into Memory, Wudu, Quiz, Cleanup, Verse and Road. A child who cannot read the HUD number can see the shape of what is left, which is the point of putting it on screen. Rendered and checked in a browser at phone and desktop widths.

## Art: what is already bespoke, and what is not

Correcting an assumption worth correcting before someone rebuilds what exists. Every game already has its own in-game world: `KidsGameWorld` dispatches to RunnerWorld, MemoryWorld, WuduWorld, VerseWorld, QuizWorld, MosqueWorld, RoadWorld, JumpWorld, FlyWorld, DeedsWorld, CleanupWorld, ColoringWorld and LetterLabWorld, and every game has its own catalog artwork in `kids-game-art.tsx`. The art is not three shared scenes.

What is actually shared:
- three backdrop images reused across games in `asset-manifest.ts` (scene-night-garden, scene-moon-sky, scene-mosque-courtyard);
- RoadWorld is also Alexandria Taxi's world on main, which the 3D pilot branch replaces with its own city;
- until this branch, nothing on screen showed what a game spends. That is the meter now.

## What comes next, in order

1. Runner, Jump and Fly now climb on a monotonic ramp (see below), and `kids-gameplay-difficulty.test.ts` fails if any of the three ever drops back at a level again.
2. Backdrop images: one per game instead of three shared files, and a decision on whether RoadWorld stays shared with Taxi.
3. Play all fourteen, and lose one in each. Nothing above is a claim about how any of it feels.

## Non-goals in this programme

- No new routes, no registry ids, no database migrations. The Kids moves queued behind the games overhaul stay queued behind it.
- No change to the result pipeline: score bounds, XP, offline queue and server validation are untouched. Scarcity is gameplay state and never enters the submitted payload.
- No touching `kids-games/taxi-3d-pilot`, its files, or the `alexandria-taxi` registry entry.
