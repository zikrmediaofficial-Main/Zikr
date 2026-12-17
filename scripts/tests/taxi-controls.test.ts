/**
 * The taxi's two ways out of a dead end, as rules.
 *
 * A child who clips a building must be able to back off it, and a child whose
 * shift has gone wrong must be able to start it again. Both were missing, and
 * both are the kind of absence that only shows up at the worst moment: a
 * passenger still waiting, the shift clock still running, and no way out but
 * closing the page. So the wall here is driven with the same rule the scene
 * uses, and the pause menu is rendered rather than described.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import {
  DRIVE,
  driveInto,
  footprints,
  type DriveInput,
  type DriveState,
} from "../../src/features/kids/components/games/taxi/raml/raml-drive";
import * as hud from "../../src/features/kids/components/games/taxi/raml/raml-shift-hud";

const GAME = "src/features/kids/components/games/taxi/alexandria-taxi-raml.tsx";
const HUD = "src/features/kids/components/games/taxi/raml/raml-shift-hud.tsx";
const DT = 1 / 60;

/** A building whose near wall stands at x = 40, and the car's own radius. */
const WALL = {
  shapes: footprints([{ p: [[40, -20], [80, -20], [80, 20], [40, 20]], h: 12, k: "yes" }]),
  radius: 1.5,
};

const at = (x = 0, z = 0, speed = 0): DriveState => ({ x, z, heading: 0, speed });
const pedals = (input: Partial<DriveInput>): DriveInput => ({ throttle: 0, brake: 0, steer: 0, reverse: 0, ...input });

/** Drive with the scene's own wall rule for a while, and read the car. */
function drive(state: DriveState, input: DriveInput, seconds: number): DriveState {
  let current = state;
  for (let frame = 0; frame < Math.round(seconds / DT); frame += 1) {
    current = driveInto(current, input, DT, false, WALL).state;
  }
  return current;
}

// --- the brake holds the car, it does not drive it backwards -------------------------------

{
  const stopped = drive(at(), pedals({ brake: 1 }), 2);
  assert.ok(
    Math.abs(stopped.speed) < 0.01,
    "the brake holds the car still: held at a kerb it must not roll backwards into the road",
  );
  assert.ok(Math.abs(stopped.x) < 0.05, "a car standing still with the brake on does not move");
}

// --- a wall stops the car, and the car can back off it -------------------------------------

{
  const into = drive(at(), pedals({ throttle: 1 }), 12);
  assert.ok(into.x < 40, "the car never passes through the wall");
  assert.ok(Math.abs(into.speed) < 0.05, "a wall takes the speed");
  // The point of the whole defect: a stopped car against a wall is not a held car.
  const backed = drive(into, pedals({ reverse: 1 }), 3);
  assert.ok(
    backed.x < into.x - 5,
    `reverse backs the car off the wall: it stood at ${into.x.toFixed(1)} m and ended at ${backed.x.toFixed(1)} m`,
  );
  assert.ok(backed.speed < 0, "the car is still rolling backwards at the end of the hold");
}

// --- reverse is a gear, not a shove --------------------------------------------------------

{
  const rolling = drive(at(0, 0, 20), pedals({ reverse: 1 }), 0.5);
  assert.ok(rolling.speed > 0, "reverse does not bite while the car is still moving forwards");
  const held = drive(at(), pedals({ reverse: 1 }), 6);
  assert.ok(held.x < -1, "holding reverse moves the car backwards");
  assert.ok(held.speed >= -DRIVE.reverseSpeed - 0.01, "reverse is capped at the reverse speed");
  assert.ok(Math.abs(held.speed) < DRIVE.maxSpeed / 2, "reverse stays well below the way forward");
}

// --- the pause menu: two doors, both Arabic, both one tap -----------------------------------

{
  const menu = (hud as unknown as { RamlPauseMenu?: (props: { onResume: () => void; onRestart: () => void }) => unknown })
    .RamlPauseMenu;
  assert.equal(typeof menu, "function", "there is a pause menu, so a stuck shift has a door out");
  if (typeof menu !== "function") throw new Error("no pause menu");

  const html = renderToStaticMarkup(createElement(menu as never, { onResume: () => {}, onRestart: () => {} }));
  assert.match(html, /dir="rtl"/, "the pause menu is right to left");
  assert.match(html, /إعادة الشيفت/, "the pause menu offers a restart, in Arabic");
  assert.match(html, /متابعة/, "the pause menu still offers a way back into the shift");
  assert.equal((html.match(/<button/g) ?? []).length, 2, "two doors, not a dialog full of buttons");

  const seen = html.replace(/<[^>]+>/g, " ");
  assert.doesNotMatch(seen, /[A-Za-z]/, "no English anywhere a player sees it");

  // Rendered markup cannot be clicked, so the wiring is read where it is written.
  const menuSource = readFileSync(HUD, "utf8");
  assert.match(menuSource, /onClick=\{onRestart\}/, "the restart is one tap, not a second confirmation screen");
  assert.match(menuSource, /onClick=\{onResume\}/, "the way back is one tap too");

  const gameSource = readFileSync(GAME, "utf8");
  assert.match(gameSource, /<RamlPauseMenu/, "the game draws the pause menu");
  assert.match(
    gameSource,
    /<RamlPauseMenu[\s\S]{0,240}?onRestart=\{onRestart\}/,
    "the pause menu's restart is the restart the shell owns, which rebuilds the shift",
  );
}
