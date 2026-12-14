/**
 * Where a street's pavement is, in two dimensions.
 *
 * The city builds pavements as rectangles along each edge, and edges do not know
 * about each other, so a pavement can land on another street's carriageway: on
 * the Corniche route that happened at 670 m and again at 1,190 m, where the
 * surface under the carriageway measured pavement height. This module is the one
 * description of where a pavement is, used by the scene builder and by the
 * assertion that checks no pavement sits on a road.
 */

export type Point2 = { x: number; z: number };

export type Segment2 = { ax: number; az: number; bx: number; bz: number; halfWidth: number };

/**
 * The pavement rectangle along one side of an edge, from the kerb line outward.
 *
 * `side` is 1 or -1 and follows the same convention the builder uses: the normal
 * is the edge direction turned a quarter turn, multiplied by the side.
 */
export function pavementQuad(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  halfWidth: number,
  pavementWidth: number,
  side: 1 | -1,
): [Point2, Point2, Point2, Point2] {
  const dx = bx - ax;
  const dz = bz - az;
  const length = Math.hypot(dx, dz) || 1;
  const nx = (-dz / length) * side;
  const nz = (dx / length) * side;
  const px0 = ax + nx * pavementWidth;
  const pz0 = az + nz * pavementWidth;
  const px1 = bx + nx * pavementWidth;
  const pz1 = bz + nz * pavementWidth;
  return [
    { x: ax, z: az },
    { x: bx, z: bz },
    { x: px1, z: pz1 },
    { x: px0, z: pz0 },
  ];
}

/** Whether a point lies inside a convex polygon, edges inclusive. */
export function pointInConvex(p: Point2, polygon: Point2[]): boolean {
  let area = 0;
  for (let i = 0; i < polygon.length; i += 1) {
    const j = (i + 1) % polygon.length;
    area += polygon[i].x * polygon[j].z - polygon[j].x * polygon[i].z;
  }
  const sign = area >= 0 ? 1 : -1;
  for (let i = 0; i < polygon.length; i += 1) {
    const a = polygon[i];
    const b = polygon[(i + 1) % polygon.length];
    if (sign * ((b.x - a.x) * (p.z - a.z) - (b.z - a.z) * (p.x - a.x)) < 0) return false;
  }
  return true;
}

/** The four corners of a carriageway rectangle around a segment. */
export function carriagewayQuad(edge: { a: Point2; b: Point2; halfWidth: number }): [Point2, Point2, Point2, Point2] {
  const dx = edge.b.x - edge.a.x;
  const dz = edge.b.z - edge.a.z;
  const length = Math.hypot(dx, dz) || 1;
  const nx = (-dz / length) * edge.halfWidth;
  const nz = (dx / length) * edge.halfWidth;
  return [
    { x: edge.a.x + nx, z: edge.a.z + nz },
    { x: edge.a.x - nx, z: edge.a.z - nz },
    { x: edge.b.x - nx, z: edge.b.z - nz },
    { x: edge.b.x + nx, z: edge.b.z + nz },
  ];
}

/** Whether two convex polygons share any area. */
export function convexPolygonsOverlap(a: Point2[], b: Point2[]): boolean {
  for (const p of a) if (pointInConvex(p, b)) return true;
  for (const p of b) if (pointInConvex(p, a)) return true;
  // Neither contains a corner of the other: the edges may still cross.
  const crosses = (p: Point2, q: Point2, r: Point2, s: Point2): boolean => {
    const d1 = (q.x - p.x) * (r.z - p.z) - (q.z - p.z) * (r.x - p.x);
    const d2 = (q.x - p.x) * (s.z - p.z) - (q.z - p.z) * (s.x - p.x);
    const d3 = (s.x - r.x) * (p.z - r.z) - (s.z - r.z) * (p.x - r.x);
    const d4 = (s.x - r.x) * (q.z - r.z) - (s.z - r.z) * (q.x - r.x);
    return ((d1 > 0) !== (d2 > 0)) && ((d3 > 0) !== (d4 > 0));
  };
  for (let i = 0; i < a.length; i += 1) {
    const p = a[i];
    const q = a[(i + 1) % a.length];
    for (let j = 0; j < b.length; j += 1) {
      const r = b[j];
      const s = b[(j + 1) % b.length];
      if (crosses(p, q, r, s)) return true;
    }
  }
  return false;
}

/**
 * Every pavement in the city that overlaps a carriageway.
 *
 * A pavement is allowed to touch the carriageway it belongs to: it starts at
 * that kerb line. What it may not do is lie on any street's road, including its
 * own, which is what happens at an acute junction when the rectangle along one
 * edge crosses the rectangle of another.
 */
export function pavementsOnCarriageways(
  edges: Array<{ a: Point2; b: Point2; halfWidth: number }>,
  pavementWidth: number,
): Array<{ edge: number; side: 1 | -1 }> {
  const roads = edges.map(carriagewayQuad);
  const found: Array<{ edge: number; side: 1 | -1 }> = [];
  for (let i = 0; i < edges.length; i += 1) {
    const e = edges[i];
    for (const side of [1, -1] as const) {
      const pavement = pavementQuad(e.a.x, e.a.z, e.b.x, e.b.z, e.halfWidth, pavementWidth, side);
      // Shrink the pavement by a hair so touching the kerb it belongs to does
      // not count as lying on the road.
      const inset = pavement.map((p, k) => {
        const centre = pavement.reduce((sum, q) => ({ x: sum.x + q.x / 4, z: sum.z + q.z / 4 }), { x: 0, z: 0 });
        const t = 0.05 / (Math.hypot(p.x - centre.x, p.z - centre.z) || 1);
        void k;
        return { x: p.x + (centre.x - p.x) * t, z: p.z + (centre.z - p.z) * t };
      });
      for (let j = 0; j < roads.length; j += 1) {
        if (j === i) continue;
        if (convexPolygonsOverlap(inset, roads[j])) {
          found.push({ edge: i, side });
          break;
        }
      }
    }
  }
  return found;
}
