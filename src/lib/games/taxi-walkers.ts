/**
 * Where a person may stand.
 *
 * A walker used to be placed at ±(its own road's half width + 1.3 m) from its
 * own centre-line, which is the right place on a street that runs alone and the
 * wrong place where two streets meet: the pavement line of one street lies
 * inside the carriageway of the other, so a person standing correctly on their
 * own pavement is standing in the middle of the road the taxi is driving down.
 * Measured against the game's own road graph on the spawn stretch, the car
 * passed within reach of another road's walker line on 5 of 20 samples, all of
 * them on the junction.
 *
 * So the rule is a test rather than a placement: a position is rejected if it
 * falls inside ANY drivable road's width, not just its own. "Pedestrians belong
 * off the carriageway" cannot be implemented as "put them at the road edge",
 * because that is exactly what the code already did.
 *
 * This module is that test, in one place, so the spawner, the walker that walks
 * along the pavement afterwards, and the debug count all ask the same question
 * and cannot disagree.
 */

export type WalkerRoad = {
  /** Centre-line, in metres, from the chunk origin. */
  p: Array<[number, number]>;
  /** Carriageway width in metres. */
  w: number;
  n?: string;
};

/**
 * How far outside a carriageway a person stands.
 *
 * The contact test is two circles of radius 1.0 on the taxi's centre-line
 * against a body of radius 0.42, so the reach is 1.42 m. A taxi can put a wheel
 * on the kerb with its centre 1.0 m inside the kerb line, which leaves 0.42 m
 * of the reach unaccounted for - so a body standing exactly on the kerb line is
 * still touchable. 0.75 m clears the reach by 0.33 m and leaves the pavement
 * 1.3 m out on its own road (the offset the walkers already use) comfortably
 * outside the test, so the street does not empty to satisfy it.
 */
export const PERSON_KERB_CLEARANCE = 0.75;

/** Metres from (x, z) to the nearest point of a road's centre-line. */
export function distanceToRoad(x: number, z: number, road: WalkerRoad): number {
  let best = Number.POSITIVE_INFINITY;
  for (let index = 1; index < road.p.length; index += 1) {
    const [ax, az] = road.p[index - 1];
    const [bx, bz] = road.p[index];
    const dx = bx - ax;
    const dz = bz - az;
    const lengthSquared = dx * dx + dz * dz;
    const t = lengthSquared === 0 ? 0 : Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / lengthSquared));
    const distance = Math.hypot(x - (ax + dx * t), z - (az + dz * t));
    if (distance < best) best = distance;
  }
  return best;
}

/**
 * The road whose carriageway (plus a person's standing clearance) covers this
 * point, or null when the point is off every road.
 *
 * It returns the road rather than a boolean because the report has to say which
 * street a body was standing in: "a walker on a carriageway" that does not name
 * the carriageway is a number nobody can act on.
 */
export function carriagewayUnder(
  x: number,
  z: number,
  roads: WalkerRoad[],
  clearance = PERSON_KERB_CLEARANCE,
): WalkerRoad | null {
  for (const road of roads) {
    if (road.p.length < 2) continue;
    if (distanceToRoad(x, z, road) < road.w / 2 + clearance) return road;
  }
  return null;
}

/**
 * The roads a walker on this road could ever stand in.
 *
 * A walker never leaves its own road's pavement, so the only carriageways it can
 * fall inside are the ones within a pavement's reach of that road. Narrowing the
 * set once, at spawn, keeps the per-frame question to a handful of roads instead
 * of every road in the chunk.
 */
export function roadsNear(road: WalkerRoad, roads: WalkerRoad[], within = 45, step = 8): WalkerRoad[] {
  const near: WalkerRoad[] = [];
  // Sampled along the road, not at its corners: an OSM run is often two points
  // sixty metres apart, so its ends say nothing about what crosses it midway.
  const samples: Array<[number, number]> = [];
  for (let index = 1; index < road.p.length; index += 1) {
    const [ax, az] = road.p[index - 1];
    const [bx, bz] = road.p[index];
    const length = Math.hypot(bx - ax, bz - az);
    const steps = Math.max(1, Math.ceil(length / step));
    for (let k = 0; k <= steps; k += 1) {
      const t = k / steps;
      samples.push([ax + (bx - ax) * t, az + (bz - az) * t]);
    }
  }
  if (samples.length === 0) return near;
  for (const candidate of roads) {
    if (candidate.p.length < 2) continue;
    let closest = Number.POSITIVE_INFINITY;
    for (const [x, z] of samples) {
      const distance = distanceToRoad(x, z, candidate);
      if (distance < closest) closest = distance;
      if (closest <= within) break;
    }
    if (closest <= within) near.push(candidate);
  }
  return near;
}
