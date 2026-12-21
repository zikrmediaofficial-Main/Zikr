#!/usr/bin/env node
/**
 * Do the chunk's buildings stand in the road?
 *
 * Two questions, and the strict one is the one that decides it:
 *   1. how many footprints contain a drivable road CENTRE-LINE - a centre-line
 *      inside a footprint is not a shared edge, the carriageway is blocked;
 *   2. how many intersect the SWEPT carriageway (centre-line plus half width),
 *      and how deep, because a footprint touching the kerb is normal and a
 *      building two metres into a six-metre street is not.
 *
 * Usage: node scripts/measure-raml-carriageway-overlap.mjs <raml.json>
 * Prints the numbers and exits non-zero if any footprint contains a centre-line.
 */
import { readFileSync } from "node:fs";

const chunk = JSON.parse(readFileSync(process.argv[2] ?? "src/features/kids/components/games/taxi/raml/raml.json", "utf8"));

const driveable = (r) => r.p.length > 1 && r.w >= 4 && r.c !== "steps" && r.c !== "footway";
const roads = chunk.roads.filter(driveable);
const segs = [];
for (const r of roads) {
  for (let i = 1; i < r.p.length; i += 1) {
    const [ax, az] = r.p[i - 1];
    const [bx, bz] = r.p[i];
    segs.push({ ax, az, bx, bz, half: r.w / 2, name: r.n ?? "" });
  }
}

function distanceToSegment(px, pz, s) {
  const dx = s.bx - s.ax;
  const dz = s.bz - s.az;
  const lengthSquared = dx * dx + dz * dz;
  const t = lengthSquared === 0 ? 0 : Math.max(0, Math.min(1, ((px - s.ax) * dx + (pz - s.az) * dz) / lengthSquared));
  return Math.hypot(px - (s.ax + dx * t), pz - (s.az + dz * t));
}

function inside(x, z, poly) {
  let hit = false;
  for (let i = 0, n = poly.length; i < n; i += 1) {
    const [x1, z1] = poly[i];
    const [x2, z2] = poly[(i + 1) % n];
    if ((z1 > z) !== (z2 > z) && x < ((x2 - x1) * (z - z1)) / ((z2 - z1) || 1e-12) + x1) hit = !hit;
  }
  return hit;
}

const bands = (rows) => ({
  ">=0.25": rows.filter((v) => v >= 0.25).length,
  ">=0.5": rows.filter((v) => v >= 0.5).length,
  ">=1": rows.filter((v) => v >= 1).length,
  ">=2": rows.filter((v) => v >= 2).length,
  ">=4": rows.filter((v) => v >= 4).length,
  ">=6": rows.filter((v) => v >= 6).length,
});

const centre = [];
const swept = [];
for (const b of chunk.buildings) {
  const poly = b.p;
  if (!poly || poly.length < 3) continue;
  const infill = b.e === 1;
  // 1. a drivable centre-line inside the footprint
  let onCentre = 0;
  for (const s of segs) {
    const length = Math.hypot(s.bx - s.ax, s.bz - s.az);
    const steps = Math.max(1, Math.ceil(length));
    for (let k = 0; k <= steps; k += 1) {
      const t = k / steps;
      if (inside(s.ax + (s.bx - s.ax) * t, s.az + (s.bz - s.az) * t, poly)) onCentre += 1;
    }
  }
  if (onCentre > 0) centre.push({ infill, road: "", metres: 0 });
  // 2. the deepest the footprint reaches inside a carriageway edge
  const xs = poly.map((p) => p[0]);
  const zs = poly.map((p) => p[1]);
  const [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
  const step = Math.max(0.5, Math.sqrt(Math.max(1, (x1 - x0) * (z1 - z0)) / 400));
  let worst = 0;
  let worstRoad = "";
  for (let x = x0; x <= x1; x += step) {
    for (let z = z0; z <= z1; z += step) {
      if (!inside(x, z, poly)) continue;
      let best = Infinity;
      let bestSeg = null;
      for (const s of segs) {
        const d = distanceToSegment(x, z, s) - s.half;
        if (d < best) { best = d; bestSeg = s; }
      }
      if (bestSeg && -best > worst) { worst = -best; worstRoad = bestSeg.name; }
    }
  }
  if (worst > 0) swept.push({ infill, metres: worst, road: worstRoad });
}

const infill = swept.filter((r) => r.infill);
const mapped = swept.filter((r) => !r.infill);
const report = {
  roads: roads.length,
  buildings: chunk.buildings.length,
  centreLineInside: { total: centre.length, infill: centre.filter((r) => r.infill).length, mapped: centre.filter((r) => !r.infill).length },
  sweptCarriageway: {
    total: swept.length,
    infill: { count: infill.length, depth: bands(infill.map((r) => r.metres)) },
    mapped: { count: mapped.length, depth: bands(mapped.map((r) => r.metres)) },
    worst: swept.sort((a, b) => b.metres - a.metres).slice(0, 8).map((r) => ({ metres: Math.round(r.metres * 100) / 100, infill: r.infill, road: r.road })),
  },
};
console.log(JSON.stringify(report, null, 2));
process.exit(report.centreLineInside.total === 0 ? 0 : 1);
