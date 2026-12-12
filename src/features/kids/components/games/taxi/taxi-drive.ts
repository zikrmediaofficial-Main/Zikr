import type { CityGraph, Route } from "./city-graph";

/**
 * Driving a route by distance.
 *
 * The ride counts metres, not keys: a fare is a distance to cover and the
 * player's speed decides how long it takes. That works the same on a straight
 * line and on a street that turns, as long as something can answer "where am I
 * after 240 metres". This is that something.
 *
 * Everything that sits relative to the taxi, the traffic ahead, the passenger
 * on the kerb, the pothole in the lane, is placed by asking this for the point
 * a few metres further on, so it lands around the corner the taxi is about to
 * take instead of floating in a straight line past it.
 */
export type DrivePoint = {
  x: number;
  z: number;
  /** Radians. Yaw for a model that faces +z, so rotation.y = heading. */
  heading: number;
  /** Index into graph.edges of the street under this point. */
  edge: number;
  /** Metres travelled into that street. */
  into: number;
};

export class RoutePath {
  readonly metres: number;
  private readonly starts: number[] = [];
  private readonly ux: number[] = [];
  private readonly uz: number[] = [];
  private readonly len: number[] = [];
  private readonly ax: number[] = [];
  private readonly az: number[] = [];
  private readonly edgeIds: number[] = [];

  constructor(graph: CityGraph, route: Route) {
    let run = 0;
    for (let i = 0; i < route.edges.length; i += 1) {
      const edge = graph.edges[route.edges[i]];
      // An edge is two-way, so its direction comes from the route's own node
      // order and not from the edge record.
      const from = graph.nodes[route.nodes[i]];
      const to = graph.nodes[route.nodes[i + 1]];
      const dx = to.x - from.x;
      const dz = to.z - from.z;
      const length = Math.hypot(dx, dz) || 1;
      this.starts.push(run);
      this.ax.push(from.x);
      this.az.push(from.z);
      this.ux.push(dx / length);
      this.uz.push(dz / length);
      this.len.push(length);
      this.edgeIds.push(edge.id);
      run += length;
    }
    this.metres = run;
  }

  get streets(): number[] {
    return this.edgeIds.slice();
  }

  /**
   * The point `distance` metres along the route, optionally shifted `lateral`
   * metres to the right of travel (positive is the right-hand lane).
   */
  at(distance: number, lateral = 0): DrivePoint {
    if (this.edgeIds.length === 0) {
      return { x: 0, z: 0, heading: 0, edge: -1, into: 0 };
    }
    const d = Math.max(0, Math.min(this.metres, distance));
    // Past the last street the taxi is still on it, at its end.
    let i = this.edgeIds.length - 1;
    for (let k = 0; k < this.edgeIds.length; k += 1) {
      if (d < this.starts[k] + this.len[k]) {
        i = k;
        break;
      }
    }
    const into = d - this.starts[i];
    const ux = this.ux[i];
    const uz = this.uz[i];
    // Right of travel in a world where +z is inland and +x is east.
    const rx = uz;
    const rz = -ux;
    return {
      x: this.ax[i] + ux * into + rx * lateral,
      z: this.az[i] + uz * into + rz * lateral,
      heading: Math.atan2(ux, uz),
      edge: this.edgeIds[i],
      into,
    };
  }
}
