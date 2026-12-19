/**
 * The measurement surface for the deployed build.
 *
 * Every number in a report about this scene comes from snapshot(),
 * collisionStats(), cost() and streetReport(), and none of them could be read from the deployed
 * build - which is why the draw-call count, the cause of a stall and the missing
 * shadow have all been inference on production rather than measurement.
 *
 * With ?debug=1 the page attaches those three methods to window.__taxi. It is
 * what the scene already computes, nothing new, and no state is added to the
 * client. Without the flag this returns before it touches anything: no object
 * attached, nothing called, no frame cost. It lives in its own file so a test
 * can prove that without loading three.js and the whole chunk.
 */
export type DebugScene = {
  snapshot: () => unknown;
  collisionStats: () => unknown;
  cost: () => unknown;
  streetReport: (range?: number) => unknown;
};

export type DebugTarget = { __taxi?: unknown };

export function attachDebugHook(
  scene: DebugScene,
  search: string,
  target: DebugTarget = globalThis as unknown as DebugTarget,
): boolean {
  // Exactly debug=1: debug=10, debug=0 and a missing flag all leave the page alone.
  if (!/(?:^|[?&])debug=1(?:&|$)/.test(search)) return false;
  target.__taxi = {
    snapshot: () => scene.snapshot(),
    collisionStats: () => scene.collisionStats(),
    cost: () => scene.cost(),
    // What is in view: cars and walkers ahead of the car on the road it is on,
    // within the range a player can see, rather than a count inside a radius that
    // includes streets behind buildings. Density is decided from this number.
    street: (range?: number) => scene.streetReport(range),
  };
  return true;
}
