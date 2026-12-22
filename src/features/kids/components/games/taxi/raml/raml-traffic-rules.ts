/**
 * The two places traffic behaved like scenery rather than traffic.
 *
 * Both were found reading the scene, not on a frame, and both are small enough
 * to state as arithmetic and test without a renderer:
 *
 *   1. A car that cannot enter a junction stopped exactly at the end of its road,
 *      which puts it across the mouth of the street it is turning into. It should
 *      hold short of the junction, the way a driver does.
 *   2. A car that reached a dead end turned round where it stood, in the travel
 *      lane, so the U-turn happened across the middle of the road. It should turn
 *      at the kerb, which is where a car can actually come about.
 *
 * The scene calls these; the tests in scripts/tests/taxi-traffic-rules.test.ts
 * measure them. No state, no renderer, no three.js.
 */

/** How far short of a junction a car waits when it cannot enter. */
export const JUNCTION_HOLD_METRES = 7;

/** The lane a car keeps to, given a road width: never over the kerb. */
export function laneOffset(roadWidth: number): number {
  return Math.max(1.1, Math.min(roadWidth / 4, roadWidth / 2 - 1.15));
}

/**
 * Where a car waits when the junction it wanted is busy.
 *
 * `atEnd` is 1 for the far end of the road, 0 for the near one. The result is
 * always inside the road, and never closer to the junction than the hold
 * distance unless the road is too short to hold anything at all - a twenty-metre
 * street cannot have a car waiting seven metres back and still be a street.
 */
export function holdShortDistance(atEnd: 0 | 1, length: number, hold: number = JUNCTION_HOLD_METRES): number {
  const road = Math.max(0, length);
  const back = Math.min(hold, road / 2);
  return atEnd === 1 ? Math.max(0, road - back) : Math.min(road, back);
}

/**
 * The offset a car takes when it turns round at a dead end: the kerb side of the
 * lane it is about to travel in, not the middle of the road.
 */
export function kerbTurnOffset(direction: 1 | -1, roadWidth: number): number {
  const lane = laneOffset(roadWidth);
  // The widest a car can sit without putting a wheel over the kerb.
  const kerb = Math.max(lane, roadWidth / 2 - 1.2);
  return (direction === 1 ? -1 : 1) * kerb;
}
