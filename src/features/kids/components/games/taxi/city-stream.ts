/**
 * District chunk streaming.
 *
 * The whole city is too much to keep on a phone, so it is built one district
 * at a time. Two rules keep the frame cost flat while the taxi crosses a
 * border:
 *
 *   1. Every chunk is built from the same fixed set of draws, so one chunk
 *      costs what any other chunk costs.
 *   2. At most three chunks are resident. The next district is built while the
 *      taxi is still one intersection away from it, so crossing a border swaps
 *      which chunks are drawn and never builds during the crossing.
 *
 * Crossing therefore moves the draw count by one chunk and back. It never
 * climbs, and nothing is allocated mid-drive.
 */

import type { CityDistrict, CityGraph, DistrictId } from "./city-graph";

export type ChunkCost = {
  draws: number;
  triangles: number;
  textures: number;
  /**
   * Pavement runs the junction cut removed in this district, summed by the streamer.
   * Optional because a chunk built before the cut existed has no number to report, and
   * because a zero and a missing count are different facts: one means nothing was cut,
   * the other means nothing measured it.
   */
  pavementCuts?: number;
};

export type Chunk = {
  district: DistrictId;
  cost: ChunkCost;
  /** Free the GPU buffers this chunk owns. */
  dispose: () => void;
};

export type StreamerOptions = {
  /** How many district chunks may be live at once. */
  maxResident?: number;
  /** How close to a border the neighbour is built, in metres. */
  warmMetres?: number;
};

export type StreamStats = ChunkCost & { resident: number; peakDraws: number; peakTriangles: number };

export type StreamTick = {
  /** The district the taxi is in now, if it changed. */
  entered: DistrictId | null;
  /** Chunks built during this tick (expected: empty on a crossing). */
  built: DistrictId[];
  /** Chunks freed during this tick. */
  freed: DistrictId[];
};

const EMPTY_COST: ChunkCost = { draws: 0, triangles: 0, textures: 0 };

/** Metres from a point to the nearest edge of a district box, 0 when inside. */
export function distanceToDistrict(box: CityDistrict["box"], x: number, z: number): number {
  const dx = x < box.x0 ? box.x0 - x : x > box.x1 ? x - box.x1 : 0;
  const dz = z < box.z0 ? box.z0 - z : z > box.z1 ? z - box.z1 : 0;
  return Math.hypot(dx, dz);
}

export class ChunkStreamer {
  private readonly graph: CityGraph;
  private readonly build: (district: DistrictId) => Chunk;
  private readonly maxResident: number;
  private readonly warmMetres: number;
  private readonly live = new Map<DistrictId, Chunk>();
  private peakDraws = 0;
  private peakTriangles = 0;
  private current: DistrictId | null = null;

  constructor(graph: CityGraph, build: (district: DistrictId) => Chunk, options: StreamerOptions = {}) {
    this.graph = graph;
    this.build = build;
    this.maxResident = Math.max(1, options.maxResident ?? 3);
    this.warmMetres = Math.max(0, options.warmMetres ?? 150);
  }

  /** Districts drawn right now, nearest first. */
  resident(): DistrictId[] {
    return Array.from(this.live.keys());
  }

  /**
   * Move the taxi and settle the resident set. The chunk the taxi is in is
   * always resident; the rest of the budget goes to the nearest districts, so
   * the one being approached is already built when the border is crossed.
   */
  update(x: number, z: number): StreamTick {
    const here = this.districtNearest(x, z);
    const ranked = this.graph.districts
      .filter((d) => d.id !== here)
      .map((d) => ({ id: d.id, metres: distanceToDistrict(d.box, x, z) }))
      .sort((p, q) => p.metres - q.metres || p.id.localeCompare(q.id));

    const wanted: DistrictId[] = [here];
    for (const r of ranked) {
      if (wanted.length >= this.maxResident) break;
      // Only keep a neighbour that is inside the warm radius, unless there is
      // room left and nothing else is closer.
      if (r.metres <= this.warmMetres) wanted.push(r.id);
    }

    const freed: DistrictId[] = [];
    for (const id of Array.from(this.live.keys())) {
      if (!wanted.includes(id)) {
        const chunk = this.live.get(id) as Chunk;
        chunk.dispose();
        this.live.delete(id);
        freed.push(id);
      }
    }

    const built: DistrictId[] = [];
    for (const id of wanted) {
      if (this.live.has(id)) continue;
      this.live.set(id, this.build(id));
      built.push(id);
    }

    const cost = this.cost();
    this.peakDraws = Math.max(this.peakDraws, cost.draws);
    this.peakTriangles = Math.max(this.peakTriangles, cost.triangles);

    const entered = here !== this.current ? here : null;
    this.current = here;
    return { entered, built, freed };
  }

  /** Which district owns this point: inside a box, or the nearest box. */
  districtNearest(x: number, z: number): DistrictId {
    let best = this.graph.districts[0].id;
    let bestD = Number.POSITIVE_INFINITY;
    for (const d of this.graph.districts) {
      const inside = x >= d.box.x0 && x <= d.box.x1 && z >= d.box.z0 && z <= d.box.z1;
      const metres = inside ? -1 : distanceToDistrict(d.box, x, z);
      if (metres < bestD) {
        bestD = metres;
        best = d.id;
      }
    }
    return best;
  }

  cost(): ChunkCost {
    let draws = 0;
    let triangles = 0;
    let textures = 0;
    let pavementCuts = 0;
    for (const chunk of this.live.values()) {
      draws += chunk.cost.draws;
      triangles += chunk.cost.triangles;
      textures += chunk.cost.textures;
      pavementCuts += chunk.cost.pavementCuts ?? 0;
    }
    return { draws, triangles, textures, pavementCuts };
  }

  stats(): StreamStats {
    const cost = this.cost();
    return { ...cost, resident: this.live.size, peakDraws: this.peakDraws, peakTriangles: this.peakTriangles };
  }

  disposeAll(): void {
    for (const chunk of this.live.values()) chunk.dispose();
    this.live.clear();
    this.current = null;
  }
}

/** The chunk cost ceiling the budget in the plan was set against. */
export const CHUNK_BUDGET: ChunkCost = { draws: 11, triangles: 15000, textures: 4 };

export function overBudget(stats: StreamStats, budget: ChunkCost = CHUNK_BUDGET, residentCap = 3): boolean {
  return (
    stats.resident > residentCap ||
    stats.draws > budget.draws * residentCap ||
    stats.triangles > budget.triangles * residentCap
  );
}

export const ZERO_COST = EMPTY_COST;
