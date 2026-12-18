/**
 * A shift, driven headless.
 *
 * No browser, no renderer, no clock of its own: the chunk, the drive model, the
 * collision, the shift rules and a route-following robot driver, stepped at a
 * fixed 60 Hz. The point is to measure the loop rather than to watch it: how
 * many fares settle, how long a fare takes, and what fraction of passengers
 * give up before the taxi reaches them.
 *
 *   node --import tsx scripts/taxi-shift-sim.ts --shifts 100 --difficulty easy
 *
 * The driver is a robot: it follows the scene's own road route to the marker
 * with pure pursuit. It is not a model of a child, and its numbers are the
 * floor a child is measured against, not a prediction of one.
 */
import chunkJson from "../src/features/kids/components/games/taxi/raml/raml.json";
import {
  driveInto,
  footprints,
  hitsBuilding,
  nearestRoad,
  startOf,
  type ChunkRoad,
  type DriveInput,
  type DriveState,
  type RamlChunk,
} from "../src/features/kids/components/games/taxi/raml/raml-drive";
import { routeBetween } from "../src/features/kids/components/games/taxi/raml/raml-places";
import { resolvePlaces } from "../src/features/kids/components/games/taxi/raml/places";
import { RamlShift, type ShiftEvent } from "../src/features/kids/components/games/taxi/raml/passengers";

const chunk = chunkJson as unknown as RamlChunk;
const shapes = footprints(chunk.buildings);
const places = resolvePlaces(chunk);
const DT = 1 / 60;

const placeOf = (p: { x: number; z: number }, id: string) =>
  ({ id, nameAr: "", kind: "corner" as const, x: p.x, z: p.z, heading: 0, street: "" });

const routeMetres = (from: { x: number; z: number }, to: { x: number; z: number }) => {
  const route = routeBetween(chunk, placeOf(from, "from"), placeOf(to, "to"));
  return route && route.metres > 0 ? route.metres : null;
};

type ShiftResult = {
  seed: number;
  delivered: number;
  missed: number;
  planned: number;
  cash: number;
  target: number;
  success: boolean;
  seconds: number;
  fareSeconds: number[];
  lost: Record<string, number>;
  stuckRecoveries: number;
  blockedTicks: number;
  /** Times the route-follower entered a loop it could not close, per shift. */
  orbitIncidents: number;
  /** Seconds the car spent deliberately stopped rather than stuck. */
  stoppedByDesign: number;
  /** Ticks spent blocked, by whatever blocked the car. */
  blockedBy: Record<string, number>;
};

function runShift(seed: number, difficulty: "easy" | "normal" | "hard"): ShiftResult {
  let state: DriveState = startOf(chunk.roads);
  let damage = 0;
  let blockedTicks = 0;
  const blockedBy: Record<string, number> = {};
  let recoveries = 0;
  const lost: Record<string, number> = {};
  const fareSeconds: number[] = [];
  const shift = new RamlShift({ places, start: state, difficulty, seed, routeMetres });

  let input: DriveInput = { throttle: 0, brake: 0, steer: 0 };
  let route: { points: Array<[number, number]> } | null = null;
  let routeKey = "";
  let target = shift.target;
  let stuckT = 0;
  let revT = 0;
  let lastX = state.x;
  let lastZ = state.z;
  let lastArc = 0;
  let offRouteSince = 0;
  let regressions = 0;
  let orbitIncidents = 0;
  let inOrbit = false;
  let stoppedByDesign = 0;
  let simT = 0;
  let fareStart = 0;
  let nextRouteAt = 0;
  let progressIdx = 0;

  const maxT = 900;
  while (simT < maxT && shift.stage !== "over") {
    const nextTarget = shift.target;
    // The shift hands back a fresh object every call, so identity is not a
    // change: comparing objects here rebuilt the route every tick, from the
    // car's current position, and a route that is rebuilt every tick from a car
    // that is off the road is a car that circles.
    const sameTarget = target && nextTarget
      ? Math.abs(nextTarget.x - target.x) < 0.5 && Math.abs(nextTarget.z - target.z) < 0.5
      : target === nextTarget;
    if (!sameTarget) {
      target = nextTarget;
      route = null;
      routeKey = "";
      if (shift.stage === "onboard") fareStart = simT;
    }
    const phase = shift.stage;

    if (phase === "settling" || !target) {
      input = { throttle: 0, brake: 1, steer: 0 };
    } else {
      const key = target.x.toFixed(1) + "," + target.z.toFixed(1);
      let off = 0;
      if (route && route.points.length > 1) {
        let bd = 1e9;
        for (let i = 1; i < route.points.length; i += 1) {
          const ax = route.points[i - 1][0];
          const az = route.points[i - 1][1];
          const bx = route.points[i][0];
          const bz = route.points[i][1];
          const dx = bx - ax;
          const dz = bz - az;
          const len2 = dx * dx + dz * dz;
          const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((state.x - ax) * dx + (state.z - az) * dz) / len2));
          const d = Math.hypot(state.x - (ax + t * dx), state.z - (az + t * dz));
          if (d < bd) bd = d;
        }
        off = bd;
      }
      if (!route || key !== routeKey || (off > 12 && simT >= nextRouteAt)) {
        nextRouteAt = simT + 2;
        const r = routeBetween(chunk, placeOf({ x: state.x, z: state.z }, "from"), placeOf(target, "to"));
        route = r && r.points.length > 1 ? r : null;
        routeKey = key;
        progressIdx = 0;
      }
      if (!route) {
        input = { throttle: 0.4, brake: 0, steer: 0 };
      } else {
        const pts = route.points;
        const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
        let segIndex = 0;
        let best = Number.POSITIVE_INFINITY;
        let projT = 0;
        for (let i = 0; i < pts.length - 1; i += 1) {
          const ax = pts[i][0];
          const az = pts[i][1];
          const bx = pts[i + 1][0];
          const bz = pts[i + 1][1];
          const dx = bx - ax;
          const dz = bz - az;
          const len2 = dx * dx + dz * dz;
          const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((state.x - ax) * dx + (state.z - az) * dz) / len2));
          const px = ax + t * dx;
          const pz = az + t * dz;
          const d = Math.hypot(state.x - px, state.z - pz);
          if (d < best) { best = d; segIndex = i; projT = t; }
        }
        const segA = pts[segIndex];
        const segB = pts[segIndex + 1];
        const startX = segA[0] + (segB[0] - segA[0]) * projT;
        const startZ = segA[1] + (segB[1] - segA[1]) * projT;
        const lookahead = Math.max(5, Math.min(25, 0.9 * Math.abs(state.speed)));
        let remain = lookahead;
        let aimX = startX;
        let aimZ = startZ;
        let cursorX = startX;
        let cursorZ = startZ;
        let cursorT = projT;
        let cursorIndex = segIndex;
        for (let guard = 0; guard < 400; guard += 1) {
          const ax = pts[cursorIndex][0];
          const az = pts[cursorIndex][1];
          const bx = pts[cursorIndex + 1][0];
          const bz = pts[cursorIndex + 1][1];
          const dx = bx - ax;
          const dz = bz - az;
          const len = Math.hypot(dx, dz);
          const leftOnSegment = (1 - cursorT) * len;
          if (remain <= leftOnSegment || cursorIndex >= pts.length - 2) {
            const step = Math.min(remain, Math.max(0, leftOnSegment));
            const unitX = len === 0 ? 0 : dx / len;
            const unitZ = len === 0 ? 0 : dz / len;
            aimX = cursorX + unitX * step;
            aimZ = cursorZ + unitZ * step;
            break;
          }
          remain -= leftOnSegment;
          cursorIndex += 1;
          cursorX = pts[cursorIndex][0];
          cursorZ = pts[cursorIndex][1];
          cursorT = 0;
        }
        const desired = Math.atan2(aimZ - state.z, aimX - state.x);
        const err = wrap(desired - state.heading);
        const remaining = Math.hypot(pts[pts.length - 1][0] - state.x, pts[pts.length - 1][1] - state.z);

        let vT = 15;
        {
          const turnRate = 0.9;
          const latAccel = 4.5;
          const brakeDecel = 6;
          let dist = Math.hypot(pts[segIndex][0] - state.x, pts[segIndex][1] - state.z);
          for (let i = Math.max(1, segIndex); i < pts.length - 1; i += 1) {
            const a1 = Math.atan2(pts[i][1] - pts[i - 1][1], pts[i][0] - pts[i - 1][0]);
            const a2 = Math.atan2(pts[i + 1][1] - pts[i][1], pts[i + 1][0] - pts[i][0]);
            const theta = Math.abs(wrap(a2 - a1));
            const l1 = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
            const l2 = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
            if (theta > 0.02) {
              const radius = Math.max(3, ((l1 + l2) / 2) / (2 * Math.sin(theta / 2)));
              const vVertex = Math.min(15, turnRate * radius * 0.8, Math.sqrt(latAccel * radius));
              vT = Math.min(vT, Math.sqrt(vVertex * vVertex + 2 * brakeDecel * dist));
            }
            dist += l2;
            if (dist > 120) break;
          }
        }
        if (Math.abs(err) > 0.5) vT = Math.min(vT, 6);
        if (remaining < 45) vT = Math.min(vT, 8);
        if (remaining < 26) vT = Math.min(vT, 5.5);
        if (remaining < 12) vT = 0;

        // Progress is measured ALONG the route, not by distance to it: a car
        // driving straight down a street keeps a constant distance to its own
        // route, so distance-to-route calls every straight line an orbit.
        let arc = 0;
        for (let i = 0; i < segIndex; i += 1) arc += Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
        arc += projT * Math.hypot(pts[segIndex + 1][0] - pts[segIndex][0], pts[segIndex + 1][1] - pts[segIndex][1]);
        if (arc > lastArc + 0.5) { lastArc = arc; offRouteSince = simT; }
        // The anti-orbit guard: a car that stops closing on its route for a
        // full second is orbiting, and an orbit is a failure the harness names
        // rather than a number somebody has to interpret.
        // Three states, not one: stopped by design (at the kerb), stopped by a
        // wall, and not closing on the route while moving. Only the third is a
        // fault, and a car stopped to pick somebody up is doing its job.
        const moving = Math.abs(state.speed) > 1;
        if (!moving) {
          if (remaining < 25) stoppedByDesign += DT;
          inOrbit = false;
        } else if (simT - offRouteSince > 1) {
          regressions += 1;
          if (!inOrbit) { orbitIncidents += 1; inOrbit = true; }
        } else {
          inOrbit = false;
        }

        const moved = Math.hypot(state.x - lastX, state.z - lastZ);
        if (moved > 0.8) { lastX = state.x; lastZ = state.z; stuckT = 0; } else stuckT += DT;
        if (stuckT > 3 && revT <= 0) { revT = 1.2; stuckT = 0; recoveries += 1; }

        let steer = 0;
        if (revT > 0) {
          revT -= DT;
          steer = err > 0 ? -1 : 1;
          input = { throttle: 0, brake: 0, steer, reverse: 1 };
        } else {
          // Proportional steering, not full lock: the keyboard can only send
          // -1, 0 or 1, but the wheel is continuous, and a bang-bang wheel at
          // 0.9 rad/s swings the car across the street on a two-degree error.
          steer = Math.max(-1, Math.min(1, err * 3));
          // Hold the target speed instead of coasting past it: the drag is
          // 0.3/s, so a car let off the throttle at 8 m/s takes five seconds and
          // thirty-five metres to reach 5.5, which is how it used to arrive at
          // the kerb too fast to take the passenger.
          if (state.speed < vT - 0.4) input = { throttle: 1, brake: 0, steer };
          else if (state.speed > vT + 0.5) input = { throttle: 0, brake: 1, steer };
          else if (vT === 0) input = { throttle: 0, brake: 1, steer };
          else input = { throttle: 0, brake: 0, steer };
        }
      }
    }

    if (process.env.SIM_DEBUG && Math.floor(simT * 0.5) !== Math.floor((simT - DT) * 0.5)) console.error("t", Math.round(simT), shift.stage, "v", state.speed.toFixed(1), "x", state.x.toFixed(1), "z", state.z.toFixed(1), "clr", Math.round(nearestRoad(state.x, state.z, chunk.roads).clearance * 100) / 100, "cash", shift.view().cash, "route", route ? route.points.length : -1);
    const contact = nearestRoad(state.x, state.z, chunk.roads);
    const step = driveInto(state, input, DT, contact.clearance < -0.6, { shapes, radius: 1.5 });
    if (step.blocked) {
      blockedTicks += 1;
      if (process.env.SIM_BLOCKED) {
        const near = chunk.buildings.find((b) => hitsBuilding(state.x, state.z, footprints([b]), 1.5));
        const label = near ? `${near.k}:${near.n ?? "unnamed"}` : "none";
        blockedBy[label] = (blockedBy[label] ?? 0) + 1;
      }
      if (state.speed > 0.5) damage += Math.min(12, step.impact * 0.5);
    }
    state = step.state;
    simT += DT;
    const events: ShiftEvent[] = shift.update(
      { x: state.x, z: state.z, speed: state.speed, heading: state.heading, damage },
      DT,
    );
    for (const event of events) {
      if (event.kind === "pay") fareSeconds.push(simT - fareStart);
      if (process.env.SIM_DEBUG && event.kind !== "board" && event.kind !== "pay") console.error("event", Math.round(simT), event.kind, event.textAr);
      if (event.kind === "lost" || event.kind === "late" || event.kind === "quit" || event.kind === "rough") {
        lost[event.kind] = (lost[event.kind] ?? 0) + 1;
      }
    }
  }

  const view = shift.view();
  const report = view.report;
  return {
    seed,
    delivered: view.delivered,
    missed: view.missed,
    planned: view.faresTotal,
    cash: view.cash,
    target: view.target,
    success: report ? report.success : false,
    seconds: Math.round(simT),
    fareSeconds,
    lost,
    stuckRecoveries: recoveries,
    orbitIncidents,
    stoppedByDesign: Math.round(stoppedByDesign),
    blockedTicks,
    blockedBy,
  };
}

const arg = (name: string, fallback: number) => {
  const i = process.argv.indexOf("--" + name);
  return i > 0 ? Number(process.argv[i + 1]) : fallback;
};
const count = arg("shifts", 100);
const difficulty = (process.argv.includes("--difficulty")
  ? process.argv[process.argv.indexOf("--difficulty") + 1]
  : "easy") as "easy" | "normal" | "hard";

const t0 = Date.now();
const results: ShiftResult[] = [];
for (let seed = 1; seed <= count; seed += 1) results.push(runShift(seed, difficulty));
const elapsed = (Date.now() - t0) / 1000;

const median = (xs: number[]) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const fares = results.flatMap((r) => r.fareSeconds);
const lostAll: Record<string, number> = {};
for (const r of results) for (const [k, v] of Object.entries(r.lost)) lostAll[k] = (lostAll[k] ?? 0) + v;
const planned = results.reduce((s, r) => s + r.planned, 0);
const delivered = results.reduce((s, r) => s + r.delivered, 0);

const summary = {
  difficulty,
  shifts: count,
  secondsPerShift: Math.round((elapsed / count) * 1000) / 1000,
  plannedFares: planned,
  settledFares: delivered,
  settledPct: Math.round((delivered / Math.max(1, planned)) * 1000) / 10,
  faresWithAPassenger: fares.length,
  medianFareSeconds: median(fares),
  p90FareSeconds: fares.length ? [...fares].sort((a, b) => a - b)[Math.floor(fares.length * 0.9)] : null,
  lostReasons: lostAll,
  shiftsMeetingTarget: results.filter((r) => r.success).length,
  targetHitPct: Math.round((results.filter((r) => r.success).length / count) * 1000) / 10,
  medianShiftSeconds: median(results.map((r) => r.seconds)),
  medianCash: median(results.map((r) => r.cash)),
  target: results[0]?.target ?? null,
  stuckRecoveriesTotal: results.reduce((s, r) => s + r.stuckRecoveries, 0),
  notClosingIncidentsTotal: results.reduce((s, r) => s + r.orbitIncidents, 0),
  stoppedByDesignSecondsTotal: results.reduce((s, r) => s + r.stoppedByDesign, 0),
  blockedTicksTotal: results.reduce((s, r) => s + r.blockedTicks, 0),
};

const blockedTotals: Record<string, number> = {};
for (const r of results) for (const [k, v] of Object.entries(r.blockedBy ?? {})) blockedTotals[k] = (blockedTotals[k] ?? 0) + v;
const blockedTop = Object.entries(blockedTotals).sort((a, b) => b[1] - a[1]).slice(0, 8);
console.log(JSON.stringify({ ...summary, blockedByTop: blockedTop }, null, 2));
if (process.argv.includes("--detail")) {
  console.log(JSON.stringify(results.slice(0, 5), null, 2));
}
