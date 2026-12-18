/**
 * How much of each street survives the car's collision radius?
 *
 * The car is blocked by a circle of 1.5 m around its centre, so the band it can
 * actually drive in is narrower than the carriageway by 1.5 m on each side. On a
 * narrow street that band can be most of the road, and a player feels it as
 * hitting nothing. This measures the band instead of arguing about it: walk
 * outwards from each centreline sample until a building footprint is hit, on
 * both sides, and report the width that is left.
 */
import chunkJson from "../src/features/kids/components/games/taxi/raml/raml.json";
import { footprints, hitsBuilding, type ChunkRoad, type RamlChunk } from "../src/features/kids/components/games/taxi/raml/raml-drive";

const chunk = chunkJson as unknown as RamlChunk;
const shapes = footprints(chunk.buildings);
const CAR_RADIUS = 1.5;
const STEP = 0.5;
const MAX_REACH = 20;

const driveable = chunk.roads.filter(
  (r: ChunkRoad) => r.p.length > 1 && r.w >= 5 && r.c !== "steps" && r.c !== "footway",
);

type Sample = { road: string; width: number; left: number; right: number; band: number };

const samples: Sample[] = [];
for (const road of driveable) {
  for (let i = 1; i < road.p.length; i += 1) {
    const [ax, az] = road.p[i - 1];
    const [bx, bz] = road.p[i];
    const length = Math.hypot(bx - ax, bz - az);
    const steps = Math.max(1, Math.floor(length / 2));
    for (let s = 0; s < steps; s += 1) {
      const t = s / steps;
      const x = ax + (bx - ax) * t;
      const z = az + (bz - az) * t;
      const ux = length === 0 ? 1 : (bx - ax) / length;
      const uz = length === 0 ? 0 : (bz - az) / length;
      const nx = -uz;
      const nz = ux;
      const reach = (sign: number) => {
        for (let d = STEP; d <= MAX_REACH; d += STEP) {
          if (hitsBuilding(x + nx * d * sign, z + nz * d * sign, shapes, 0)) return d - STEP;
        }
        return MAX_REACH;
      };
      const left = reach(1);
      const right = reach(-1);
      samples.push({
        road: road.n ?? "",
        width: road.w,
        left,
        right,
        band: left + right - 2 * CAR_RADIUS,
      });
    }
  }
}

const band = samples.map((s) => s.band).sort((a, b) => a - b);
const pct = (q: number) => band[Math.min(band.length - 1, Math.floor(band.length * q))];
const share = (limit: number) => Math.round((samples.filter((s) => s.band < limit).length / samples.length) * 1000) / 10;
const byRoad = new Map<string, number[]>();
for (const s of samples) {
  const list = byRoad.get(s.road) ?? [];
  list.push(s.band);
  byRoad.set(s.road, list);
}
const worst = [...byRoad.entries()]
  .map(([road, bands]) => ({
    road,
    samples: bands.length,
    medianBand: Math.round(bands.sort((a, b) => a - b)[Math.floor(bands.length / 2)] * 10) / 10,
  }))
  .sort((a, b) => a.medianBand - b.medianBand)
  .slice(0, 8);

console.log(JSON.stringify({
  roads: driveable.length,
  samples: samples.length,
  carRadius: CAR_RADIUS,
  usableBandMetres: {
    p10: Math.round(pct(0.1) * 10) / 10,
    median: Math.round(pct(0.5) * 10) / 10,
    p90: Math.round(pct(0.9) * 10) / 10,
    max: Math.round(band[band.length - 1] * 10) / 10,
  },
  shareOfStreetBelow: {
    under2m: share(2),
    under1m: share(1),
    under0m: share(0),
  },
  narrowestStreets: worst,
}, null, 2));
