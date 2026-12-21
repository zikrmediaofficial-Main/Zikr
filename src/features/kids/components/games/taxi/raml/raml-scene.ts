import * as THREE from "three";
import {
  createTaxiModel,
  trafficCarGeometries,
  walkerGeometry,
} from "../taxi-art";
import {
  SUN_DIRECTION,
  asphaltSurface,
  buildBalconies,
  buildRooftops,
  buildShopfronts,
  buildStreetProps,
  environmentFromSky,
  facadeAtlasReal,
  kerbSurface,
  pavementSurface,
  realPavements,
  realRoads,
  realTrafficCarGeometries,
  realWalkerGeometry,
  seaAndQuay,
  skyDomeReal,
  type CoastLine,
  type Shop,
} from "./raml-real";
import shopData from "./shops.json";
import { buildPlaces, routeBetween, type Place, type Route } from "./raml-places";
import { CAR_BUDGET, carsForRoad } from "./raml-traffic-density";
import { holdShortDistance, kerbTurnOffset } from "./raml-traffic-rules";
import { carriagewayUnder, roadsNear } from "@/lib/games/taxi-walkers";
import { createDamageMarks, type DamageMarks } from "./raml-damage";
import buildingData from "./buildings.json";
import {
  dayTarget,
  deliver,
  reportOf,
  startOfDay,
  type Economy,
  type Mission,
} from "@/lib/games/taxi-loop";
import {
  DRIVE,
  CAR_CONTACT_SLOW,
  PINCH_SECONDS,
  PINCH_SPEED,
  SHOVE_INTERVAL_MS,
  WALKER_CONTACT_SLOW,
  contactTakesSpeed,
  escapeFrom,
  shouldShovePinned,
  pushOut,
  destinations,
  driveInto,
  footprints,
  hitsBuilding,
  railBarriers,
  metresBetween,
  nearestRoad,
  startOf,
  type ChunkRoad,
  type Destination,
  type DriveInput,
  type DriveState,
  type RamlChunk,
} from "./raml-drive";

/**
 * Raml, drawn from OpenStreetMap.
 *
 * Every footprint and every centre-line in here came out of `raml.json`, which
 * `scripts/build-osm-chunk.mjs` produced from an Overpass extract. Nothing is
 * invented: a building that is not in the file is not on the screen, and a
 * street the player is told to drive to is a street in the file with a name.
 *
 * The whole chunk is four draw calls: ground, roads, buildings, rails. That is
 * the budget the plan sets per chunk (60), spent almost entirely on nothing, so
 * there is room for traffic and street life later.
 */

/** One simulation step. 60 Hz is the rate the drive model was tuned at. */
const FIXED_STEP = 1 / 60;
/** Most steps one frame may take, so a slow frame cannot spiral. */
const MAX_STEPS_PER_FRAME = 8;
/** A frame longer than this is a stall, not a frame: its time is not caught up. */
const MAX_FRAME_SECONDS = 0.25;
/** How far the car may drive before the street's fronts are rebuilt around it. */
const STREET_DETAIL_METRES = 70;

export type RamlHud = {
  money: number;
  damage: number;
  seconds: number;
  street: string;
  destination: string;
  bearing: number;
  distance: number;
  delivered: number;
  district: string;
  /** What the day asks for, so the count on screen is a fraction of a real target. */
  target: number;
  fuel: number;
  cruise: number | null;
  /** Metres per second, so the cruise control can be set to what the car is doing. */
  speed: number;
};

export type RamlCallbacks = {
  onHud: (hud: RamlHud) => void;
  onReady: () => void;
  onError: (message: string) => void;
  onArrived: (fare: number) => void;
  onDayReport: (report: ReturnType<typeof reportOf>) => void;
};

const PALETTE = {
  ground: 0xcdc4a8,
  asphalt: 0x6a6f77,
  asphaltMinor: 0x74797f,
  rail: 0x54575d,
  kerb: 0xbdb49a,
  buildings: {
    block: 0xd8c8a4,
    residential: 0xcdbb95,
    shop: 0xd9c08d,
    office: 0xc9bfa6,
    worship: 0xe3d2ad,
    landmark: 0xe8d8b2,
  } as Record<string, number>,
};

/** world = chunk local, with +z north. */
function worldOf(point: [number, number]): [number, number] {
  return [point[0], point[1]];
}

function buildGround(chunk: RamlChunk) {
  const [width, depth] = chunk.size;
  const geometry = new THREE.PlaneGeometry(width * 1.6, depth * 1.6);
  geometry.rotateX(-Math.PI / 2);
  // Dust and swept sand between the blocks: it is the ground the pavement sits
  // on, not a beach, so it is darker than the stone and never the brightest
  // thing in a frame.
  const surface = pavementSurface();
  surface.map.repeat.set(90, 90);
  if (surface.normal) surface.normal.repeat.set(90, 90);
  const mesh = new THREE.Mesh(
    geometry,
    new THREE.MeshStandardMaterial({ map: surface.map, normalMap: surface.normal ?? undefined, color: 0x7d7566, roughness: 1.0 }),
  );
  mesh.position.y = -0.02;
  mesh.receiveShadow = true;
  return mesh;
}

const HORIZON = 0xd3c6ae;

function skyDome() {
  const canvas = document.createElement("canvas");
  canvas.width = 2;
  canvas.height = 256;
  const context = canvas.getContext("2d");
  if (context) {
    const gradient = context.createLinearGradient(0, 0, 0, 256);
    gradient.addColorStop(0, "#5f93b4");   // overhead
    gradient.addColorStop(0.55, "#9fc0d0");
    gradient.addColorStop(1, "#dfe6e4");   // at the horizon
    context.fillStyle = gradient;
    context.fillRect(0, 0, 2, 256);
  }
  const texture = new THREE.CanvasTexture(canvas);
  const geometry = new THREE.SphereGeometry(380, 16, 12);
  const material = new THREE.MeshBasicMaterial({ map: texture, side: THREE.BackSide, fog: false, depthWrite: false });
  const dome = new THREE.Mesh(geometry, material);
  dome.renderOrder = -1;
  return dome;
}

function asphaltTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 128;
  const context = canvas.getContext("2d");
  if (context) {
    context.fillStyle = "#d8d8d8";
    context.fillRect(0, 0, 128, 128);
    // Grain: without it a road is a grey ribbon with no size.
    for (let speck = 0; speck < 2600; speck += 1) {
      const x = (speck * 71) % 128;
      const y = (speck * 37) % 128;
      const shade = 180 + ((speck * 13) % 60);
      context.fillStyle = `rgb(${shade},${shade + 2},${shade + 5})`;
      context.fillRect(x, y, 2, 2);
    }
    // The two wheel tracks, polished lighter by traffic.
    context.fillStyle = "rgba(255,255,255,0.16)";
    context.fillRect(26, 0, 22, 128);
    context.fillRect(80, 0, 22, 128);
    // A few darker patches where the surface has been dug up and patched.
    context.fillStyle = "rgba(0,0,0,0.10)";
    context.fillRect(8, 40, 34, 18);
    context.fillRect(70, 92, 46, 14);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 4;
  return texture;
}

function buildRoads(roads: ChunkRoad[]) {
  const positions: number[] = [];
  const colours: number[] = [];
  const uvs: number[] = [];
  let along = 0;
  const push = (x: number, y: number, z: number, colour: number, u: number, v: number) => {
    positions.push(x, y, z);
    const c = new THREE.Color(colour);
    colours.push(c.r, c.g, c.b);
    uvs.push(u, v);
  };

  for (const road of roads) {
    const colour = road.w >= 8 ? PALETTE.asphalt : PALETTE.asphaltMinor;
    const halfWidth = road.w / 2;
    for (let index = 1; index < road.p.length; index += 1) {
      const [ax, az] = worldOf(road.p[index - 1]);
      const [bx, bz] = worldOf(road.p[index]);
      const dx = bx - ax;
      const dz = bz - az;
      const length = Math.hypot(dx, dz);
      if (length < 0.2) continue;
      const nx = (-dz / length) * halfWidth;
      const nz = (dx / length) * halfWidth;
      // Two triangles per segment, at a hair above the ground so it never z-fights.
      const y = 0.04;
      const v0 = along / 8;
      const v1 = (along + length) / 8;
      push(ax + nx, y, az + nz, colour, 0, v0);
      push(bx + nx, y, bz + nz, colour, 0, v1);
      push(bx - nx, y, bz - nz, colour, 1, v1);
      push(ax + nx, y, az + nz, colour, 0, v0);
      push(bx - nx, y, bz - nz, colour, 1, v1);
      push(ax - nx, y, az - nz, colour, 1, v0);
      along += length;
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colours, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.computeVertexNormals();
  const material = new THREE.MeshLambertMaterial({ vertexColors: true, map: asphaltTexture(), side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.renderOrder = 1;
  return mesh;
}

/**
 * The facade atlas: sixteen bays, drawn once.
 *
 * One window tile was the reason the city read as boxes with a pattern on them.
 * Alexandrian facades are shutters, balcony rails, air-conditioning units,
 * laundry, satellite dishes and a shopfront at street level, so the atlas is
 * those, sixteen variants, and each building picks one by its own index. The
 * base is near-white because the vertex colour multiplies it - one material,
 * sixteen looks, one draw call.
 */
const FACADE_VARIANTS = 16;
/** Two families, sixteen bays each: rows 0-3 and rows 4-7 of the atlas. */
const FACADE_ROWS = 4;

const FACADE_INK = {
  cream: "#e6dcc2",
  creamShade: "#cfc3a4",
  ochre: "#d3bd90",
  ochreShade: "#b8a077",
  gold: "#f2c14e",
  darkGold: "#a97c22",
  charcoal: "#26282c",
  slate: "#3c4148",
  glassTop: "#7fa2b0",
  glassBase: "#33454d",
  reveal: "#5a4a2e",
  shutter: "#4a5a44",
};

export function facadeAtlas() {
  const tile = 256;
  const canvas = document.createElement("canvas");
  canvas.width = tile * 4;
  canvas.height = tile * FACADE_ROWS;
  const context = canvas.getContext("2d");
  if (!context) return new THREE.CanvasTexture(canvas);

  // Deterministic, so the atlas is the same every load and a frame can be
  // compared with the last one.
  const hash = (n: number) => {
    const x = Math.sin(n * 12.9898) * 43758.5453;
    return x - Math.floor(x);
  };

  const storeys = 4;
  const storey = tile / storeys;

  const bay = (variant: number, family: 0 | 1) => {
    const wall = family === 0 ? FACADE_INK.cream : FACADE_INK.ochre;
    const wallShade = family === 0 ? FACADE_INK.creamShade : FACADE_INK.ochreShade;

    // The wall, lit from above: a gradient rather than a fill, because a flat
    // fill is exactly what made these read as painted boxes.
    const gradient = context.createLinearGradient(0, 0, 0, tile);
    gradient.addColorStop(0, wall);
    gradient.addColorStop(1, wallShade);
    context.fillStyle = gradient;
    context.fillRect(0, 0, tile, tile);
    for (let speck = 0; speck < 260; speck += 1) {
      const x = (speck * 97 + variant * 31) % tile;
      const y = (speck * 61 + variant * 17) % tile;
      context.fillStyle = speck % 3 === 0 ? "rgba(60,45,20,0.05)" : "rgba(255,255,255,0.05)";
      context.fillRect(x, y, 2, 2);
    }

    for (let floor = 0; floor < storeys; floor += 1) {
      const top = floor * storey;
      const ground = floor === storeys - 1;

      // Floor slab: a cream band with the shadow it casts on the wall below.
      context.fillStyle = "rgba(255,255,255,0.5)";
      context.fillRect(0, top, tile, 5);
      context.fillStyle = "rgba(70,52,24,0.22)";
      context.fillRect(0, top + 5, tile, 3);

      if (ground) {
        // Street level. A shopfront under an awning, or a plain doorway with a
        // gold number plate - the two things a Raml ground floor actually is.
        const shop = hash(variant * 7.3) > 0.45;
        if (shop) {
          context.fillStyle = FACADE_INK.charcoal;
          context.fillRect(8, top + 26, tile - 16, storey - 30);
          // The gold band with the shop's name, which is the brightest thing on
          // the street and the thing that reads at forty metres.
          context.fillStyle = FACADE_INK.gold;
          context.fillRect(10, top + 28, tile - 20, 20);
          context.fillStyle = FACADE_INK.charcoal;
          for (let letter = 0; letter < 7; letter += 1) {
            context.fillRect(26 + letter * 30, top + 33, 18, 10);
          }
          // Awning above it, scalloped, with a shadow on the wall.
          context.fillStyle = "rgba(60,45,20,0.25)";
          context.fillRect(4, top + 6, tile - 8, 6);
          context.fillStyle = family === 0 ? FACADE_INK.darkGold : FACADE_INK.gold;
          context.fillRect(4, top + 10, tile - 8, 14);
          for (let scallop = 0; scallop < 8; scallop += 1) {
            context.beginPath();
            context.arc(20 + scallop * 30, top + 24, 15, 0, Math.PI);
            context.fill();
          }
          context.fillStyle = "rgba(0,0,0,0.35)";
          context.fillRect(60, top + 52, 136, storey - 58);
        } else {
          context.fillStyle = "rgba(70,52,24,0.3)";
          context.fillRect(88, top + 20, 80, storey - 26);
          context.fillStyle = FACADE_INK.reveal;
          context.fillRect(94, top + 26, 68, storey - 32);
          context.fillStyle = FACADE_INK.darkGold;
          context.fillRect(94, top + 30, 68, 6);
        }
        continue;
      }

      const wide = 120 + Math.round(hash(variant * 3.1 + floor) * 26);
      const x = (tile - wide) / 2;
      const y = top + 14;
      const h = storey - 26;
      const arched = family === 1 && hash(variant * 5.7 + floor) > 0.55;

      // Reveal: the hole is dark, the jamb nearest the light is bright, and the
      // sill throws a shadow. That contrast is what gives the window depth.
      context.fillStyle = "rgba(60,45,20,0.45)";
      context.fillRect(x - 6, y - 6, wide + 14, h + 14);
      context.fillStyle = FACADE_INK.reveal;
      context.fillRect(x, y, wide, h);
      context.fillStyle = "rgba(255,255,255,0.35)";
      context.fillRect(x - 6, y - 6, 6, h + 12);
      context.fillRect(x - 6, y - 6, wide + 12, 6);

      const glass = context.createLinearGradient(0, y, 0, y + h);
      glass.addColorStop(0, FACADE_INK.glassTop);
      glass.addColorStop(0.55, FACADE_INK.glassBase);
      glass.addColorStop(1, "#243038");
      context.fillStyle = glass;
      if (arched) {
        context.beginPath();
        context.moveTo(x + 8, y + h);
        context.lineTo(x + 8, y + h * 0.45);
        context.quadraticCurveTo(x + wide / 2, y - h * 0.28, x + wide - 8, y + h * 0.45);
        context.lineTo(x + wide - 8, y + h);
        context.closePath();
        context.fill();
      } else {
        context.fillRect(x + 8, y + 8, wide - 16, h - 8);
      }
      // Mullion and one lit pane, so the glass is not a single flat colour.
      context.fillStyle = "rgba(255,255,255,0.16)";
      context.fillRect(x + wide / 2 - 2, y + 10, 4, h - 14);
      context.fillStyle = "rgba(255,255,255,0.10)";
      context.fillRect(x + 12, y + 12, wide * 0.3, h * 0.4);

      // Sill, and the shadow it throws down the wall.
      context.fillStyle = "rgba(70,52,24,0.28)";
      context.fillRect(x - 12, y + h + 6, wide + 24, 5);
      context.fillStyle = "#efe7d2";
      context.fillRect(x - 12, y + h, wide + 24, 7);

      const roll = hash(variant * 11.3 + floor);
      if (roll > 0.62) {
        // Shutters, half open: louvres in two panels.
        for (const panel of [0, 1]) {
          const px = panel === 0 ? x + 4 : x + wide - 40;
          context.fillStyle = FACADE_INK.shutter;
          context.fillRect(px, y + 6, 36, h - 8);
          for (let slat = 0; slat < Math.floor((h - 12) / 8); slat += 1) {
            context.fillStyle = slat % 2 ? "#55654f" : "#3a4837";
            context.fillRect(px + 3, y + 10 + slat * 8, 30, 4);
          }
        }
      } else if (roll > 0.3) {
        // A balcony: slab, rail, and the shadow the slab throws on the wall.
        context.fillStyle = "rgba(70,52,24,0.3)";
        context.fillRect(x - 26, y + h + 8, wide + 52, 6);
        context.fillStyle = "#ded2b4";
        context.fillRect(x - 26, y + h + 2, wide + 52, 8);
        context.fillStyle = FACADE_INK.slate;
        for (let bar = 0; bar < 18; bar += 1) {
          context.fillRect(x - 22 + bar * 9, y + h - 24, 3, 26);
        }
        context.fillRect(x - 24, y + h - 26, wide + 48, 4);
      }

      // Air-conditioning box, with its own shadow: the detail that says this is
      // a lived-in building and not a drawing of one.
      if (hash(variant * 13.7 + floor) > 0.55) {
        const ax = x + wide - 34;
        const ay = y + h - 26;
        context.fillStyle = "rgba(0,0,0,0.3)";
        context.fillRect(ax + 3, ay + 3, 30, 20);
        context.fillStyle = "#b9bdb6";
        context.fillRect(ax, ay, 30, 20);
        context.fillStyle = "#8d938c";
        context.fillRect(ax + 4, ay + 4, 22, 4);
      }
    }
  };

  for (let variant = 0; variant < FACADE_VARIANTS; variant += 1) {
    const family = variant < FACADE_VARIANTS / 2 ? 0 : 1;
    const ox = (variant % 4) * tile;
    const oy = Math.floor(variant / 4) * tile;
    context.save();
    context.translate(ox, oy);
    context.beginPath();
    context.rect(0, 0, tile, tile);
    context.clip();
    bay(variant, family as 0 | 1);
    context.restore();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function buildBuildings(chunk: RamlChunk, streetRecords: Map<number, { facade: string }>) {
  const positions: number[] = [];
  const colours: number[] = [];
  const uvs: number[] = [];
  let triangles = 0;

  const vertex = (x: number, y: number, z: number, colour: THREE.Color, u = 0, v = 0) => {
    positions.push(x, y, z);
    colours.push(colour.r, colour.g, colour.b);
    uvs.push(u, v);
  };

  /** One ring of walls, between two heights, on one polygon. */
  const walls = (
    points: Array<[number, number]>,
    y0: number,
    y1: number,
    colour: THREE.Color,
    variant: number,
    uvBase: number,
  ) => {
    const tileU = (variant % 4) / 4 + 0.004;
    const tileV = 1 - (Math.floor(variant / 4) + 1) / FACADE_ROWS;
    const spanU = 1 / 4 - 0.008;
    const spanV = 1 / FACADE_ROWS;
    // One bay is 3.6 m wide and 12.8 m tall, so a wall has to be cut into
    // pieces of that size. It used to be one quad per edge with the U advanced
    // by the edge's length, which wrapped the coordinate instead of repeating
    // the texture: a thirty-metre wall showed a third of one bay stretched
    // across the whole face, and read as a flat painted box up close.
    const BAY_W = 3.6;
    const BAY_H = 12.8;
    let run = uvBase;
    for (let edge = 0; edge < points.length; edge += 1) {
      const [ax, az] = points[edge];
      const [bx, bz] = points[(edge + 1) % points.length];
      const length = Math.hypot(bx - ax, bz - az);
      if (length < 0.2) continue;
      const columns = Math.max(1, Math.round(length / BAY_W));
      for (let column = 0; column < columns; column += 1) {
        const t0 = column / columns;
        const t1 = (column + 1) / columns;
        const x0 = ax + (bx - ax) * t0;
        const z0 = az + (bz - az) * t0;
        const x1 = ax + (bx - ax) * t1;
        const z1 = az + (bz - az) * t1;
        const u0 = tileU;
        const u1 = tileU + spanU;
        // Cut the wall exactly at bay heights, and map each band into the bay:
        // the first 12.8 m gets the whole bay including the shopfront, every
        // band above it gets the windows only. Adding a flat 0.25 per row used
        // to push tall walls past v = 1, where the texture clamps to the blank
        // wall at the top of the bay - which is why the tallest building in the
        // last frame was a pale slab with no windows.
        const cuts: number[] = [];
        let cut = y0;
        while (cut < y1) {
          cuts.push(cut);
          const nextBay = (Math.floor(cut / BAY_H) + 1) * BAY_H;
          cut = Math.min(nextBay, y1);
        }
        cuts.push(y1);
        const vAt = (y: number) => {
          // Clamped just short of the tile's edge: at exactly 1.0 the sampler
          // reads the neighbouring bay, and the neighbour's bottom row is its
          // shopfront band - the gold stripe that appeared along the roofline
          // of the tall building in the last frame.
          if (y < BAY_H) return Math.min(0.98, y / BAY_H);
          return Math.min(0.98, 0.25 + (((y - BAY_H) % BAY_H) / BAY_H) * 0.75);
        };
        for (let row = 0; row < cuts.length - 1; row += 1) {
          const ry0 = cuts[row];
          const ry1 = cuts[row + 1];
          const v0 = tileV + vAt(ry0) * spanV;
          const v1 = tileV + vAt(ry1) * spanV;
          vertex(x0, ry0, z0, colour, u0, v0);
          vertex(x1, ry0, z1, colour, u1, v0);
          vertex(x1, ry1, z1, colour, u1, v1);
          vertex(x0, ry0, z0, colour, u0, v0);
          vertex(x1, ry1, z1, colour, u1, v1);
          vertex(x0, ry1, z0, colour, u0, v1);
          triangles += 2;
        }
      }
      run += length / BAY_W;
    }
    return run;
  };

  /** A roof, as a fan from the centroid. */
  const roofOf = (points: Array<[number, number]>, y: number, colour: THREE.Color) => {
    let cx = 0;
    let cz = 0;
    for (const [x, z] of points) {
      cx += x;
      cz += z;
    }
    cx /= points.length;
    cz /= points.length;
    for (let index = 0; index < points.length; index += 1) {
      const [ax, az] = points[index];
      const [bx, bz] = points[(index + 1) % points.length];
      vertex(cx, y, cz, colour, 0.02, 0.02);
      vertex(ax, y, az, colour, 0.02, 0.02);
      vertex(bx, y, bz, colour, 0.02, 0.02);
      triangles += 1;
    }
    return { cx, cz };
  };

  /** The roof clutter that makes this skyline read as this city. */
  const clutter = (cx: number, cz: number, y: number, size: number, seed: number) => {
    const tank = new THREE.Color(0x2f3a40);
    const bulkhead = new THREE.Color(0xb7ac93);
    const box = (bx: number, by: number, bz: number, sx: number, sy: number, sz: number, colour: THREE.Color) => {
      const corners: Array<[number, number, number]> = [
        [-sx / 2, 0, -sz / 2], [sx / 2, 0, -sz / 2], [sx / 2, 0, sz / 2], [-sx / 2, 0, sz / 2],
        [-sx / 2, sy, -sz / 2], [sx / 2, sy, -sz / 2], [sx / 2, sy, sz / 2], [-sx / 2, sy, sz / 2],
      ];
      const faces = [[0, 1, 2], [0, 2, 3], [4, 6, 5], [4, 7, 6], [0, 4, 5], [0, 5, 1], [1, 5, 6], [1, 6, 2], [2, 6, 7], [2, 7, 3], [3, 7, 4], [3, 4, 0]];
      for (const face of faces) {
        for (const corner of face) {
          const [ox, oy, oz] = corners[corner];
          vertex(bx + ox, by + oy, bz + oz, colour, 0.5, 0.5);
        }
        triangles += 1;
      }
    };
    const spread = Math.max(1.2, size * 0.35);
    box(cx - spread * 0.4, y, cz - spread * 0.3, 1.5, 2.2, 1.5, bulkhead);
    box(cx + spread * 0.45, y, cz + spread * 0.35, 1.1, 1.0, 1.1, tank);
    if (seed % 2 === 0) box(cx + spread * 0.1, y, cz - spread * 0.55, 0.9, 0.8, 0.9, tank);
  };

  let index = 0;
  for (const building of chunk.buildings) {
    index += 1;
    // The atlas carries the plaster colour; a second colour on the vertices
    // multiplied the two together and turned every wall olive. The vertex
    // colour is now a near-white jitter, which is all it was ever for.
    // Records are keyed by the 0-based chunk index; this loop counts from 1.
    const record = streetRecords.get(index - 1);
    const base = new THREE.Color(record?.facade ?? 0xffffff);
    const jitter = 0.92 + (((index * 37) % 11) / 11) * 0.14;
    base.multiplyScalar(jitter);
    const roofColour = base.clone().multiplyScalar(1.08);
    const plinth = base.clone().multiplyScalar(0.86);
    const points = building.p.map(worldOf);
    const height = building.h;
    const plinthHeight = Math.min(3.2, height * 0.45);
    const variant = (index * 5) % FACADE_VARIANTS;

    // A setback on every third block: the upper floors step back, which is what
    // breaks a row of boxes into a skyline.
    const setback = index % 3 === 0 && height > 11;
    const splitHeight = setback ? height * 0.62 : height;
    let cx = 0;
    let cz = 0;
    for (const [x, z] of points) {
      cx += x;
      cz += z;
    }
    cx /= points.length;
    cz /= points.length;

    walls(points, 0, plinthHeight, plinth, variant, 0);
    walls(points, plinthHeight, splitHeight, base, variant, 0.37);

    if (setback) {
      const inner = points.map(([x, z]) => [cx + (x - cx) * 0.86, cz + (z - cz) * 0.86] as [number, number]);
      walls(inner, splitHeight, height, base, variant, 0.71);
      roofOf(inner, height, roofColour);
      clutter(cx, cz, height, Math.max(...inner.map(([x]) => Math.abs(x - cx))) * 2, index);
    } else {
      roofOf(points, height, roofColour);
      if (height > 8) clutter(cx, cz, height, Math.max(2, Math.min(9, height / 2)), index);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colours, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.computeVertexNormals();
  const atlas = facadeAtlasReal();
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    map: atlas.map,
    bumpMap: atlas.bump ?? undefined,
    bumpScale: 0.35,
    roughness: 0.94,
    metalness: 0.0,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = "buildings";
  mesh.renderOrder = 2;
  mesh.userData.triangles = triangles;
  return mesh;
}

function buildRails(chunk: RamlChunk) {
  const positions: number[] = [];
  for (const rail of chunk.rails) {
    for (let index = 1; index < rail.p.length; index += 1) {
      const [ax, az] = worldOf(rail.p[index - 1]);
      const [bx, bz] = worldOf(rail.p[index]);
      const dx = bx - ax;
      const dz = bz - az;
      const length = Math.hypot(dx, dz);
      if (length < 0.2) continue;
      const nx = (-dz / length) * 1.4;
      const nz = (dx / length) * 1.4;
      const y = 0.06;
      positions.push(ax + nx, y, az + nz, bx + nx, y, bz + nz, bx - nx, y, bz - nz);
      positions.push(ax + nx, y, az + nz, bx - nx, y, bz - nz, ax - nx, y, az - nz);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  return new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({ color: PALETTE.rail, side: THREE.DoubleSide }));
}

/**
 * The kerb, painted in stones rather than poured in one colour.
 *
 * Alexandria paints its kerbstones - cream and dark gold, the same pair the
 * buildings use - and at speed that alternation is what tells the eye how fast
 * the car is moving and where the road ends. One stone is 1.2 m, so the tile
 * carries two of them and the U coordinate counts metres, not tiles.
 */
function kerbTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 64;
  const context = canvas.getContext("2d");
  if (!context) return new THREE.CanvasTexture(canvas);
  const stones = ["#ded5b8", "#a97c22"];
  for (let stone = 0; stone < 2; stone += 1) {
    const x = stone * 64;
    context.fillStyle = stones[stone];
    context.fillRect(x, 0, 64, 64);
    // Wear: the paint is never clean, and a flat stone reads as plastic.
    for (let speck = 0; speck < 60; speck += 1) {
      const px = x + ((speck * 37) % 64);
      const py = (speck * 53) % 64;
      context.fillStyle = speck % 3 === 0 ? "rgba(40,30,12,0.10)" : "rgba(255,255,255,0.07)";
      context.fillRect(px, py, 2, 2);
    }
    // The joint between two stones, and the shadow it holds.
    context.fillStyle = "rgba(35,26,12,0.45)";
    context.fillRect(x, 0, 3, 64);
    context.fillStyle = "rgba(255,255,255,0.22)";
    context.fillRect(x + 3, 0, 2, 64);
    // The top edge catches the light.
    context.fillStyle = "rgba(255,255,255,0.3)";
    context.fillRect(x, 0, 64, 3);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

/**
 * The kerb, the centre line, and the lamps.
 *
 * A road reads as a road at speed because of its edges, not its surface: a strip
 * of asphalt on sand is a path. These three are drawn from the same centre-line
 * and width the collision and the drive already use, so the line the player sees
 * and the line the car obeys are one line.
 */
function buildKerbs(roads: ChunkRoad[]) {
  const positions: number[] = [];
  const colours: number[] = [];
  const uvs: number[] = [];
  const colour = new THREE.Color(0xffffff);
  // U counts metres: two painted stones per 2.4 m tile.
  const push = (x: number, y: number, z: number, u = 0, v = 0) => {
    positions.push(x, y, z);
    colours.push(colour.r, colour.g, colour.b);
    uvs.push(u, v);
  };

  for (const road of roads) {
    if (road.w < 5) continue;
    const half = road.w / 2;
    let run = 0;
    for (let index = 1; index < road.p.length; index += 1) {
      const [ax, az] = road.p[index - 1];
      const [bx, bz] = road.p[index];
      const dx = bx - ax;
      const dz = bz - az;
      const length = Math.hypot(dx, dz);
      if (length < 0.5) continue;
      const ux = dx / length;
      const uz = dz / length;
      const nx = -uz;
      const nz = ux;
      const top = 0.16;
      const u0 = run / 2.4;
      const u1 = (run + length) / 2.4;
      for (const side of [1, -1]) {
        const inner = half;
        const outer = half + 0.55;
        const ax1 = ax + nx * side * inner;
        const az1 = az + nz * side * inner;
        const ax2 = ax + nx * side * outer;
        const az2 = az + nz * side * outer;
        const bx1 = bx + nx * side * inner;
        const bz1 = bz + nz * side * inner;
        const bx2 = bx + nx * side * outer;
        const bz2 = bz + nz * side * outer;
        // The kerb top, raised above the asphalt.
        push(ax1, top, az1, u0, 0); push(bx1, top, bz1, u1, 0); push(bx2, top, bz2, u1, 1);
        push(ax1, top, az1, u0, 0); push(bx2, top, bz2, u1, 1); push(ax2, top, az2, u0, 1);
        // Its face, down to the road: the edge that reads at a grazing angle.
        push(ax1, 0.04, az1, u0, 1); push(bx1, 0.04, bz1, u1, 1); push(bx1, top, bz1, u1, 0);
        push(ax1, 0.04, az1, u0, 1); push(bx1, top, bz1, u1, 0); push(ax1, top, az1, u0, 0);
        // The gutter shadow just inside it.
        const gx1 = ax + nx * side * (half - 0.35);
        const gz1 = az + nz * side * (half - 0.35);
        const gx2 = bx + nx * side * (half - 0.35);
        const gz2 = bz + nz * side * (half - 0.35);
        push(ax1, 0.05, az1, u0, 0); push(bx1, 0.05, bz1, u1, 0); push(gx2, 0.05, gz2, u1, 0.2);
        push(ax1, 0.05, az1, u0, 0); push(gx2, 0.05, gz2, u1, 0.2); push(gx1, 0.05, gz1, u0, 0.2);
      }
      run += length;
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colours, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.computeVertexNormals();
  const kerbMesh = new THREE.Mesh(
    geometry,
    new THREE.MeshStandardMaterial({ vertexColors: true, map: kerbSurface(), roughness: 0.88, metalness: 0.0, side: THREE.DoubleSide }),
  );
  kerbMesh.name = "kerbs";
  return kerbMesh;
}

/** Dashed centre line, on the streets wide enough to have one. */
function buildMarkings(roads: ChunkRoad[]) {
  const positions: number[] = [];
  const colours: number[] = [];
  // Worn paint, not fresh paint. At a hundred and thirty metres a bright line
  // stops being road paint and becomes the brightest thing in the frame: it
  // sits on the last row of road before the horizon, and every pixel above it
  // is a building, so the eye reads a white dash drawn across a wall. The paint
  // is a third of the way to the asphalt, which is what it looks like on a real
  // street anyway.
  const colour = new THREE.Color(0xb4ae9a);
  const push = (x: number, y: number, z: number) => {
    positions.push(x, y, z);
    colours.push(colour.r, colour.g, colour.b);
  };

  for (const road of roads) {
    if (road.w < 8) continue;
    for (let index = 1; index < road.p.length; index += 1) {
      const [ax, az] = road.p[index - 1];
      const [bx, bz] = road.p[index];
      const dx = bx - ax;
      const dz = bz - az;
      const length = Math.hypot(dx, dz);
      if (length < 4) continue;
      const ux = dx / length;
      const uz = dz / length;
      const nx = -uz * 0.08;
      const nz = ux * 0.08;
      const y = 0.05;
      for (let along = 2; along < length - 3; along += 9) {
        const sx = ax + ux * along;
        const sz = az + uz * along;
        const ex = ax + ux * (along + 3.4);
        const ez = az + uz * (along + 3.4);
        push(sx + nx, y, sz + nz); push(ex + nx, y, ez + nz); push(ex - nx, y, ez - nz);
        push(sx + nx, y, sz + nz); push(ex - nx, y, ez - nz); push(sx - nx, y, sz - nz);
      }
    }
  }
  const markings = meshOf(positions, colours);
  markings.name = "markings";
  return markings;
}

/** Lamp posts along the main streets: the thing that says "city" at dusk. */
function buildLamps(roads: ChunkRoad[]) {
  const positions: number[] = [];
  const colours: number[] = [];
  const post = new THREE.Color(0x3c4148);
  const bulb = new THREE.Color(0xf2e3b6);

  const box = (cx: number, cy: number, cz: number, sx: number, sy: number, sz: number, colour: THREE.Color) => {
    const corners: Array<[number, number, number]> = [
      [-sx / 2, -sy / 2, -sz / 2], [sx / 2, -sy / 2, -sz / 2], [sx / 2, sy / 2, -sz / 2], [-sx / 2, sy / 2, -sz / 2],
      [-sx / 2, -sy / 2, sz / 2], [sx / 2, -sy / 2, sz / 2], [sx / 2, sy / 2, sz / 2], [-sx / 2, sy / 2, sz / 2],
    ];
    const faces = [
      [0, 1, 2], [0, 2, 3], [4, 6, 5], [4, 7, 6], [0, 4, 5], [0, 5, 1],
      [1, 5, 6], [1, 6, 2], [2, 6, 7], [2, 7, 3], [3, 7, 4], [3, 4, 0],
    ];
    for (const face of faces) {
      for (const index of face) {
        const [ox, oy, oz] = corners[index];
        positions.push(cx + ox, cy + oy, cz + oz);
        colours.push(colour.r, colour.g, colour.b);
      }
    }
  };

  for (const road of roads) {
    if (road.w < 9) continue;
    for (let index = 1; index < road.p.length; index += 1) {
      const [ax, az] = road.p[index - 1];
      const [bx, bz] = road.p[index];
      const dx = bx - ax;
      const dz = bz - az;
      const length = Math.hypot(dx, dz);
      if (length < 30) continue;
      const ux = dx / length;
      const uz = dz / length;
      const nx = -uz;
      const nz = ux;
      for (let along = 20; along < length - 10; along += 42) {
        const px = ax + ux * along + nx * (road.w / 2 + 0.9);
        const pz = az + uz * along + nz * (road.w / 2 + 0.9);
        box(px, 2.6, pz, 0.16, 5.2, 0.16, post);
        box(px, 5.1, pz, 0.5, 0.12, 0.5, bulb);
      }
    }
  }
  return meshOf(positions, colours);
}

/**
 * Shopfront signs.
 *
 * The plan's street is «فول وطعمية، عصير قصب، حلواني، صيدلية، مكتبة، ورشة سمكرة».
 * They are drawn into one atlas and hung on the facade nearest the street, one
 * quad per shop, so the whole street of signs is a single draw call.
 */
const SHOP_NAMES = ["فول وطعمية", "عصير قصب", "حلواني", "صيدلية", "مكتبة", "ورشة سمكرة"];
const SIGN_COLOURS = ["#c8a24a", "#3f7f5c", "#b45a4a", "#3f6f96", "#6a5a8c", "#8a6a3a"];

function signAtlas() {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 384;
  const context = canvas.getContext("2d");
  if (context) {
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, 512, 384);
    SHOP_NAMES.forEach((name, index) => {
      const y = index * 64;
      context.fillStyle = SIGN_COLOURS[index];
      context.fillRect(0, y + 6, 512, 52);
      context.fillStyle = "#fdf6e3";
      context.font = "bold 34px sans-serif";
      context.textAlign = "center";
      context.textBaseline = "middle";
      context.direction = "rtl";
      context.fillText(name, 256, y + 33);
    });
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.anisotropy = 2;
  return texture;
}

function buildSigns(chunk: RamlChunk) {
  const positions: number[] = [];
  const uvs: number[] = [];

  const nearest = (point: [number, number]) => {
    let best = Number.POSITIVE_INFINITY;
    let road: ChunkRoad | null = null;
    for (const candidate of chunk.roads) {
      if (candidate.w < 6) continue;
      for (const [px, pz] of candidate.p) {
        const distance = Math.hypot(px - point[0], pz - point[1]);
        if (distance < best) {
          best = distance;
          road = candidate;
        }
      }
    }
    return { distance: best, road };
  };

  chunk.buildings.forEach((building, index) => {
    const cx = building.p.reduce((sum, point) => sum + point[0], 0) / building.p.length;
    const cz = building.p.reduce((sum, point) => sum + point[1], 0) / building.p.length;
    const { distance, road } = nearest([cx, cz]);
    // Only the buildings that actually face a street get a sign.
    if (!road || distance > road.w / 2 + 26) return;

    // The edge closest to that road is the shopfront.
    let bestEdge = 0;
    let bestScore = Number.POSITIVE_INFINITY;
    for (let edge = 0; edge < building.p.length; edge += 1) {
      const a = building.p[edge];
      const b = building.p[(edge + 1) % building.p.length];
      const mx = (a[0] + b[0]) / 2;
      const mz = (a[1] + b[1]) / 2;
      let score = Number.POSITIVE_INFINITY;
      for (const [px, pz] of road.p) score = Math.min(score, Math.hypot(px - mx, pz - mz));
      if (score < bestScore) {
        bestScore = score;
        bestEdge = edge;
      }
    }

    const a = building.p[bestEdge];
    const b = building.p[(bestEdge + 1) % building.p.length];
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (length < 4) return;
    const width = Math.min(4.2, length * 0.55);
    const t0 = 0.5 - width / (2 * length);
    const t1 = 0.5 + width / (2 * length);
    const p0 = [a[0] + (b[0] - a[0]) * t0, a[1] + (b[1] - a[1]) * t0];
    const p1 = [a[0] + (b[0] - a[0]) * t1, a[1] + (b[1] - a[1]) * t1];
    // Push it a hand's width off the wall, outward from the building's own
    // centre. The edge direction alone cannot tell you which side is outside,
    // and a sign hung 6 cm inside the wall is a sign nobody sees.
    const midX = (p0[0] + p1[0]) / 2;
    const midZ = (p0[1] + p1[1]) / 2;
    const outLength = Math.hypot(midX - cx, midZ - cz) || 1;
    const nx = ((midX - cx) / outLength) * 0.9;
    const nz = ((midZ - cz) / outLength) * 0.9;

    const y0 = 3.4;
    const y1 = 4.4;
    const tile = index % SHOP_NAMES.length;
    const v0 = 1 - (tile + 1) / SHOP_NAMES.length;
    const v1 = 1 - tile / SHOP_NAMES.length;

    positions.push(p0[0] + nx, y0, p0[1] + nz, p1[0] + nx, y0, p1[1] + nz, p1[0] + nx, y1, p1[1] + nz);
    uvs.push(0, v1, 1, v1, 1, v0);
    positions.push(p0[0] + nx, y0, p0[1] + nz, p1[0] + nx, y1, p1[1] + nz, p0[0] + nx, y1, p0[1] + nz);
    uvs.push(0, v1, 1, v0, 0, v0);
  });

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.computeVertexNormals();
  // Unlit: a painted sign reads at any hour, and it costs one draw call.
  return new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ map: signAtlas(), side: THREE.DoubleSide }));
}

function meshOf(positions: number[], colours: number[]) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colours, 3));
  geometry.computeVertexNormals();
  return new THREE.Mesh(
    geometry,
    new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.9, metalness: 0.0 }),
  );
}

/**
 * Street life: traffic in the lanes and people on the pavement.
 *
 * They are not decoration that stands still - a street where nothing moves is a
 * photograph. Each actor walks a road at a fixed speed and wraps at the end, and
 * the traffic keeps to its side. This is deliberately not a traffic simulation:
 * they do not see the player, they do not queue, and a car will pass through a
 * taxi rather than stop for it. That is the next thing, not this one.
 */
type StreetActor = {
  road: ChunkRoad;
  distance: number;
  speed: number;
  offset: number;
  length: number;
  /** Which way along the road the actor travels: 1 with the centre-line, -1 against. */
  direction: 1 | -1;
  /** Metres the actor has swerved away from its lane since the last contact. */
  swerve?: number;
  /** When this actor last billed the player for a knock, in ms. */
  lastHitAt?: number;
};

type WalkerActor = StreetActor & {
  look: number;
  /**
   * The roads this walker could ever stand in: its own, and any within a
   * pavement's reach of it. Computed once per road at spawn so the per-frame
   * question is asked of a handful of streets rather than the whole chunk.
   */
  guards: ChunkRoad[];
};
function roadPointAt(road: ChunkRoad, target: number) {
  let travelled = 0;
  for (let index = 1; index < road.p.length; index += 1) {
    const [ax, az] = road.p[index - 1];
    const [bx, bz] = road.p[index];
    const length = Math.hypot(bx - ax, bz - az);
    if (travelled + length >= target || index === road.p.length - 1) {
      const t = length === 0 ? 0 : Math.max(0, Math.min(1, (target - travelled) / length));
      return {
        x: ax + (bx - ax) * t,
        z: az + (bz - az) * t,
        heading: Math.atan2(bz - az, bx - ax),
      };
    }
    travelled += length;
  }
  const [x, z] = road.p[0];
  return { x, z, heading: 0 };
}

function roadLength(road: ChunkRoad) {
  let total = 0;
  for (let index = 1; index < road.p.length; index += 1) {
    total += Math.hypot(road.p[index][0] - road.p[index - 1][0], road.p[index][1] - road.p[index - 1][1]);
  }
  return total;
}

/**
 * The darkening at the foot of every building.
 *
 * A wall meets the ground with a line, not a seam. Without this the pavement and
 * the wall are the same value where they touch, and a street of flat-lit blocks
 * reads as cut-outs no matter what is drawn on the facades. One instanced quad
 * per footprint: one draw call for the whole city.
 */
function buildingGroundShade(chunk: RamlChunk) {
  const geometry = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const material = new THREE.MeshBasicMaterial({
    map: contactShadeTexture(),
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    opacity: 0.38,
  });
  const mesh = new THREE.InstancedMesh(geometry, material, chunk.buildings.length);
  const spot = new THREE.Object3D();
  chunk.buildings.forEach((building, index) => {
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const [x, z] of building.p) {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (z < minZ) minZ = z;
      if (z > maxZ) maxZ = z;
    }
    spot.position.set((minX + maxX) / 2, 0.17, (minZ + maxZ) / 2);
    spot.rotation.set(0, 0, 0);
    spot.scale.set((maxX - minX) * 1.12 + 1.5, 1, (maxZ - minZ) * 1.12 + 1.5);
    spot.updateMatrix();
    mesh.setMatrixAt(index, spot.matrix);
  });
  mesh.frustumCulled = false;
  mesh.name = "building-shade";
  return mesh;
}

/** A soft dark ellipse, laid flat, for the contact shadow under a vehicle. */
function contactShadeTexture() {
  const size = 64;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext("2d");
  if (context) {
    const gradient = context.createRadialGradient(size / 2, size / 2, 1, size / 2, size / 2, size / 2);
    gradient.addColorStop(0, "rgba(0,0,0,0.62)");
    gradient.addColorStop(0.5, "rgba(0,0,0,0.34)");
    gradient.addColorStop(1, "rgba(0,0,0,0)");
    context.fillStyle = gradient;
    context.fillRect(0, 0, size, size);
  }
  return new THREE.CanvasTexture(canvas);
}

/** One quad, already lying in the ground plane, one metre square. */
function contactShadeGeometry() {
  return new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
}

function contactShadeMaterial() {
  return new THREE.MeshBasicMaterial({
    map: contactShadeTexture(),
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    opacity: 0.9,
  });
}

export class RamlScene {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly taxi: THREE.Group;
  /** Scuffs and cracks on the car, shown as the damage climbs. */
  private readonly damageMarks: DamageMarks = createDamageMarks();
  private readonly sun: THREE.DirectionalLight;
  private readonly carActors: StreetActor[] = [];
  private readonly walkerActors: WalkerActor[] = [];
  private carPaint: THREE.InstancedMesh | null = null;
  private carDark: THREE.InstancedMesh | null = null;
  private carShade: THREE.InstancedMesh | null = null;
  private readonly shadeSpot = new THREE.Object3D();
  private readonly walkerMeshes: THREE.InstancedMesh[] = [];
  private readonly spot = new THREE.Object3D();
  private carHits = 0;
  private personHits = 0;
  /**
   * The last few person contacts, each with where the body stood and whose road
   * it was standing in. Without the position a contact is only a count, and a
   * count cannot tell a junction configuration from a second defect elsewhere.
   */
  private readonly personContacts: Array<{
    x: number;
    z: number;
    road: string;
    offset: number;
    onCarriageway: string | null;
    speed: number;
  }> = [];
  /** Every road the street may be populated on: the set the walkers are held to. */
  private driveableRoads: ChunkRoad[] = [];
  private actorMs = 0;
  private honkedAt = 0;
  private deepest = 0;
  /** When the taxi first dropped to walking pace or below, so a traffic car cannot hold it there. */
  private pinnedSince: number | null = null;
  /** When the car was last shoved out of a pinch, so it creeps rather than jumps. */
  private lastShoveAt = 0;
  private readonly callbacks: RamlCallbacks;
  private readonly chunk: RamlChunk;
  private readonly destinations: Destination[];
  private state: DriveState;
  private shapes: ReturnType<typeof footprints>;
  /** Guardrails and the like: they stop the car, and they are tuned apart from the buildings. */
  private barriers: ReturnType<typeof railBarriers>;
  private input: DriveInput = { throttle: 0, brake: 0, steer: 0, reverse: 0 };
  /** The last setInput() call, for telling a broken binding from a car that cannot turn. */
  private inputAccepted = "(none)";
  private inputAcceptedAt = 0;
  private inputAcceptedCount = 0;
  private destination: Destination | null = null;
  private seconds = 0;
  private damage = 0;
  private economy: Economy = startOfDay(dayTarget(0, 1));
  /** Metres driven since the last drop-off: the fuel bill is per kilometre. */
  private legMetres = 0;
  private lastX: number;
  private lastZ: number;
  /** Damage taken on this leg, charged at the workshop when the fare settles. */
  private pendingDamage = 0;
  private lastFrame = 0;
  private accumulator = 0;
  /** The fronts, props and balconies around the car, rebuilt as it moves. */
  private detail: THREE.Group | null = null;
  private detailAt = { x: Number.NaN, z: Number.NaN };
  private frame = 0;
  private running = false;
  private hudClock = 0;
  private drawCalls = 0;
  private triangles = 0;
  private hits = 0;
  private blocked = false;
  private cruise: number | null = null;
  private placesCache: Place[] | null = null;
  /** The built-in placeholder fare; off when another lane owns the fares. */
  private autoFares = true;
  private passengerMarker: THREE.Object3D | null = null;
  private destinationMarker: THREE.Object3D | null = null;

  constructor(options: {
    canvas: HTMLCanvasElement;
    chunk: RamlChunk;
    callbacks: RamlCallbacks;
  }) {
    this.chunk = options.chunk;
    this.callbacks = options.callbacks;
    this.destinations = destinations(options.chunk.roads);
    this.lastX = 0;
    this.lastZ = 0;
    this.shapes = footprints(options.chunk.buildings, options.chunk.roads);
    this.barriers = railBarriers(options.chunk.rails);
    this.state = startOf(options.chunk.roads, {
      shapes: this.shapes,
      barriers: this.barriers,
      radius: 1.5,
    });
    this.lastX = this.state.x;
    this.lastZ = this.state.z;

    this.renderer = new THREE.WebGLRenderer({
      canvas: options.canvas,
      antialias: true,
      powerPreference: "high-performance",
    });
    // Filmic tone mapping and a linear-to-sRGB output: without these the sun
    // clips to white and every wall in shade goes the same flat grey. This is
    // the change that makes the street read as photographed rather than as
    // painted, and it costs nothing per frame.
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.9;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    // Shadows are the thing that puts a building on the ground rather than on
    // top of it. One directional light, one shadow map, a frustum that follows
    // the car so the near street is sharp and the far one is haze anyway.
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    // A phone at 390 does not need 3x pixels; the plan's budget assumes this cap.
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));

    this.scene = new THREE.Scene();
    // The sky is a gradient and the fog matches its horizon, so distance pulls
    // the far blocks into the sky instead of stopping at a flat wall of colour.
    this.scene.background = new THREE.Color(HORIZON);
    this.scene.fog = new THREE.Fog(HORIZON, 60, 1400);
    this.scene.add(skyDomeReal());
    // The sky above is also the light in the shade: a pre-filtered environment
    // map from the same dome. Without it a wall facing away from the sun is lit
    // by a constant, which is what makes flat-shaded scenes look like toys.
    this.scene.environment = environmentFromSky(this.renderer);
    this.scene.environmentIntensity = 0.55;

    this.camera = new THREE.PerspectiveCamera(62, 1, 0.5, 2200);
    this.camera.position.set(0, 6, 12);

    this.scene.add(new THREE.HemisphereLight(0xf4f0e2, 0x8d8468, 0.18));
    this.sun = new THREE.DirectionalLight(0xffdfb4, 3.3);
    this.sun.position.copy(SUN_DIRECTION).multiplyScalar(260);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.camera.near = 10;
    this.sun.shadow.camera.far = 340;
    this.sun.shadow.camera.left = -62;
    this.sun.shadow.camera.right = 62;
    this.sun.shadow.camera.top = 62;
    this.sun.shadow.camera.bottom = -62;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.05;
    // The bounds above are set after the camera is constructed; without this the
    // shadow pass keeps the default five-metre frustum and shadows nothing.
    this.sun.shadow.camera.updateProjectionMatrix();
    this.scene.add(this.sun);
    this.scene.add(this.sun.target);

    const ground = buildGround(options.chunk);
    ground.receiveShadow = true;
    this.scene.add(ground);
    // The carriageway and the pavement, with their own materials: asphalt with
    // a normal map, slabs with joints that catch the low sun.
    const asphalt = asphaltSurface();
    const roadMaterial = new THREE.MeshStandardMaterial({
      map: asphalt.map,
      normalMap: asphalt.normal ?? undefined,
      normalScale: new THREE.Vector2(0.8, 0.8),
      roughness: 0.94,
      metalness: 0.0,
      // Sunlit asphalt, not shadowed asphalt: at 0x3b albedo the road was so dark
      // that a car's shadow on it had nothing to darken.
      color: 0xd6d6d6,
    });
    // The sea edge comes from the road, not from an OSM coastline way: the
    // coastline in this extract is the harbour edge, and offsetting it put the
    // water across the carriageway. seaEdge is the Corniche centreline offset to
    // the side with no buildings on it, so the wall follows the road the player
    // actually drives and the water cannot cover it.
    const coast = (options.chunk as { coast?: CoastLine[]; beaches?: CoastLine[]; seaEdge?: CoastLine[] });
    const edge = coast.seaEdge?.length ? coast.seaEdge : coast.coast;
    if (edge?.length) {
      this.scene.add(seaAndQuay(edge, coast.beaches ?? []));
    }
    // The carriageway has to receive the shadow pass. It did not, and that is why
    // every car in the street sat on a road with no shadow under it: the shadow
    // was being cast, and there was no surface taking it.
    //
    // UNVERIFIED on real hardware: after this fix the software renderer used for
    // these frames still draws no cast shadow at three sun azimuths, under both
    // PCF and basic shadow maps, with every material rebuilt. The contact quads
    // below are insurance and are NOT evidence that the shadow pass works. Until
    // a frame from a GPU shows a shadow, treat cast shadows as broken.
    const roadMesh = realRoads(options.chunk.roads, roadMaterial);
    roadMesh.receiveShadow = true;
    this.scene.add(roadMesh);
    const pavement = pavementSurface();
    const pavementMaterial = new THREE.MeshStandardMaterial({
      map: pavement.map,
      normalMap: pavement.normal ?? undefined,
      normalScale: new THREE.Vector2(0.6, 0.6),
      roughness: 0.9,
      metalness: 0.0,
    });
    const pavementMesh = realPavements(options.chunk.roads, pavementMaterial);
    pavementMesh.receiveShadow = true;
    this.scene.add(pavementMesh);
    const kerbs = buildKerbs(options.chunk.roads);
    kerbs.receiveShadow = true;
    this.scene.add(kerbs);
    this.scene.add(buildMarkings(options.chunk.roads));
    const lamps = buildLamps(options.chunk.roads);
    lamps.castShadow = true;
    this.scene.add(lamps);
    const buildings = buildBuildings(options.chunk, new Map((buildingData as { buildings: Array<{ index: number; facade: string }> }).buildings.map((record) => [record.index, record])));
    buildings.castShadow = true;
    buildings.receiveShadow = true;
    this.scene.add(buildings);
    this.scene.add(buildingGroundShade(options.chunk));
    this.scene.add(buildRails(options.chunk));
    // The four shops from the verified list, on the fronts nearest the start.
    const ramlShops = (shopData as { shops: Shop[] }).shops.filter((shop) => shop.district === "raml");
    // The street's fronts are built around the car and rebuilt as it moves, not
    // once at the spawn: built once, the shopfronts, awnings, signs, balconies
    // and props were all left behind at the start, and every street the player
    // drove to - including the one the first fare sends him to - was bare
    // extruded boxes. That is what "it does not look like Alexandria" was.
    this.buildStreetDetail();
    // The street's own building records: rooflines and water tanks, and the
    // per-building facade colour below.
    const records = (buildingData as { buildings: Array<{ index: number; height_m: number }> }).buildings;
    this.scene.add(buildRooftops(options.chunk, records));

    this.taxi = createTaxiModel();
    this.taxi.scale.setScalar(1.02);
    this.taxi.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        child.castShadow = true;
        child.receiveShadow = true;
      }
    });
    // A rear screen and a roof line, so the back of the car reads as a car in
    // silhouette at 390 rather than a box with two red rectangles on it.
    const glass = new THREE.Mesh(
      new THREE.BoxGeometry(1.42, 0.5, 0.08),
      new THREE.MeshLambertMaterial({ color: 0x33454e }),
    );
    glass.position.set(0, 1.06, 1.52);
    glass.rotation.x = -0.22;
    this.taxi.add(glass);
    const roof = new THREE.Mesh(
      new THREE.BoxGeometry(1.5, 0.12, 1.05),
      new THREE.MeshLambertMaterial({ color: 0x2a2c30 }),
    );
    roof.position.set(0, 1.32, 0.15);
    this.taxi.add(roof);
    this.taxi.add(this.damageMarks.group);
    this.scene.add(this.taxi);

    this.populateStreet();
    this.pickDestination();
    this.resize();
    this.applyCamera();
  }

  /**
   * Traffic and people are solid.
   *
   * A car the taxi can drive through is the thing a player tries first and
   * believes least, so the actors are treated as bodies on their lanes and the
   * taxi is pushed out of them. Two circles down the taxi's length rather than
   * one at its centre, because a taxi is a box: one circle leaves the nose and
   * the boot able to pass through a bumper.
   *
   * The other driver leans on the horn and swerves, which is what this street
   * would do, and the taxi loses most of its speed but is not stopped dead.
   * Alexandria, not a driving test.
   */
  private resolveActors(dt: number) {
    const started = performance.now();
    const forwardX = Math.cos(this.state.heading);
    const forwardZ = Math.sin(this.state.heading);
    const taxi = [
      { x: this.state.x + forwardX * 1.25, z: this.state.z + forwardZ * 1.25, r: 1.0 },
      { x: this.state.x - forwardX * 1.25, z: this.state.z - forwardZ * 1.25, r: 1.0 },
    ];
    const speedAtImpact = Math.abs(this.state.speed);

    const hit = (
      bodies: Array<{ x: number; z: number; r: number }>,
      onHit: (nx: number, nz: number, depth: number) => void,
    ) => {
      for (const body of bodies) {
        for (const part of taxi) {
          const dx = part.x - body.x;
          const dz = part.z - body.z;
          const reach = part.r + body.r;
          const distance = Math.hypot(dx, dz);
          if (distance >= reach || distance < 1e-4) continue;
          const nx = dx / distance;
          const nz = dz / distance;
          this.deepest = Math.min(this.deepest, distance - reach);
          onHit(nx, nz, reach - distance);
          return true;
        }
      }
      return false;
    };

    const pushOut = (nx: number, nz: number, depth: number) => {
      this.state = {
        ...this.state,
        x: this.state.x + nx * depth,
        z: this.state.z + nz * depth,
      };
      for (const part of taxi) {
        part.x += nx * depth;
        part.z += nz * depth;
      }
    };

    const pinnedNow = performance.now();
    if (Math.abs(this.state.speed) < PINCH_SPEED) {
      if (this.pinnedSince === null) this.pinnedSince = pinnedNow;
    } else {
      this.pinnedSince = null;
    }
    // A pinned taxi is not shoved out of the way by the thing touching it: the
    // push, not the speed cut, is what held it against traffic. Measured on the
    // live build after the speed fix: 13 carHits, speed 0, and the car moved one
    // metre in forty-five seconds with the throttle held - the actor's body push
    // was cancelling every step the drive made.
    const pinnedFrame = this.pinnedSince !== null && (pinnedNow - this.pinnedSince) / 1000 >= PINCH_SECONDS;

    for (const actor of this.carActors) {
      const point = roadPointAt(actor.road, actor.distance);
      const nx = -Math.sin(point.heading);
      const nz = Math.cos(point.heading);
      const cx = point.x + nx * (actor.offset + (actor.swerve ?? 0));
      const cz = point.z + nz * (actor.offset + (actor.swerve ?? 0));
      if (Math.hypot(cx - this.state.x, cz - this.state.z) > 14) continue;
      const fx = Math.cos(point.heading) * 1.3;
      const fz = Math.sin(point.heading) * 1.3;
      const bodies = [
        { x: cx + fx, z: cz + fz, r: 1.05 },
        { x: cx - fx, z: cz - fz, r: 1.05 },
      ];
      const touched = hit(bodies, (nxOut, nzOut, depth) => {
        // The push happens every frame - that is what keeps the bodies apart -
        // but the knock is billed once per contact, not sixty times a second.
        // When the taxi is pinned the push moves the OTHER car instead.
        if (!pinnedFrame) pushOut(nxOut, nzOut, depth + 0.02);
        // Away from the lane it was in: the other driver swerves toward the
        // kerb on its own side rather than stopping in the road.
        actor.swerve = (actor.swerve ?? 0) + Math.sign(actor.offset || 1) * (pinnedFrame ? 2.2 : 0.55);
        // The other driver leaning on the horn belongs here; this scene has no
        // audio attached yet, so the honk waits for that rather than being faked.
        this.honkedAt = performance.now();
      });
      if (touched) {
        const now = performance.now();
        if (now - (actor.lastHitAt ?? 0) > 500) {
          actor.lastHitAt = now;
          this.carHits += 1;
          const cost = Math.min(10, speedAtImpact * 0.35);
          this.damage += cost;
          this.pendingDamage += cost;
          const pinned = this.pinnedSince === null ? 0 : (now - this.pinnedSince) / 1000;
          if (contactTakesSpeed(this.state.speed, pinned)) {
            this.state = { ...this.state, speed: this.state.speed * CAR_CONTACT_SLOW };
          } else {
            // Pinned: the player keeps the damage but not the immobility. The
            // other car goes round instead of holding the taxi against the wall.
            actor.swerve = (actor.swerve ?? 0) + Math.sign(actor.offset || 1) * 2.2;
          }
        }
      }
    }

    for (const actor of this.walkerActors) {
      const point = roadPointAt(actor.road, actor.distance);
      const nx = -Math.sin(point.heading);
      const nz = Math.cos(point.heading);
      const cx = point.x + nx * (actor.offset + (actor.swerve ?? 0));
      const cz = point.z + nz * (actor.offset + (actor.swerve ?? 0));
      if (Math.hypot(cx - this.state.x, cz - this.state.z) > 10) continue;
      const touched = hit([{ x: cx, z: cz, r: 0.42 }], (nxOut, nzOut, depth) => {
        if (!pinnedFrame) pushOut(nxOut, nzOut, depth + 0.02);
        // A person steps back onto the pavement rather than being shoved along
        // the road: the swerve is outward, away from the centre-line.
        actor.swerve = (actor.swerve ?? 0) + Math.sign(actor.offset || 1) * (pinnedFrame ? 2.5 : 0.9);
      });
      if (touched) {
        const now = performance.now();
        if (now - (actor.lastHitAt ?? 0) > 500) {
          actor.lastHitAt = now;
          this.personHits += 1;
          this.logPersonContact(actor, cx, cz);
          const pinned = this.pinnedSince === null ? 0 : (now - this.pinnedSince) / 1000;
          if (contactTakesSpeed(this.state.speed, pinned)) {
            this.state = { ...this.state, speed: this.state.speed * WALKER_CONTACT_SLOW };
          } else {
            // Pinned: the player keeps the damage, but a person may not hold a
            // taxi still. The walker steps much further aside than the 0.9 m it
            // takes when the taxi is moving.
            actor.swerve = (actor.swerve ?? 0) + Math.sign(actor.offset || 1) * 2.5;
          }
        }
      }
    }

    // The swerve and the step-aside relax back to the lane once the taxi is past.
    const relax = (actor: StreetActor) => {
      const swerve = actor.swerve ?? 0;
      if (swerve === 0) return;
      const next = Math.abs(swerve) < 0.02 ? 0 : swerve - Math.sign(swerve) * dt * 1.4;
      actor.swerve = next;
    };
    for (const actor of this.carActors) relax(actor);
    for (const actor of this.walkerActors) relax(actor);

    this.actorMs = Math.round((performance.now() - started) * 100) / 100;
  }

  /**
   * Where a body was when it was touched, and whose road it was standing in.
   *
   * The junction configuration is a hypothesis until a contact names it: with
   * the position and the road under it, the first run either confirms that
   * hypothesis or finds a second one somewhere else on the map.
   */
  private logPersonContact(actor: WalkerActor, x: number, z: number) {
    if (this.personContacts.length >= 40) this.personContacts.shift();
    const under = carriagewayUnder(x, z, actor.guards.length ? actor.guards : this.driveableRoads);
    this.personContacts.push({
      x: Math.round(x * 10) / 10,
      z: Math.round(z * 10) / 10,
      road: actor.road.n ?? "",
      offset: Math.round(actor.offset * 10) / 10,
      onCarriageway: under ? under.n ?? "" : null,
      speed: Math.round(Math.abs(this.state.speed) * 10) / 10,
    });
  }

  /** What the collision pass did, and what it cost, in numbers. */
  collisionStats() {
    return {
      carHits: this.carHits,
      personHits: this.personHits,
      msPerFrame: this.actorMs,
      deepestPenetration: Math.round(this.deepest * 100) / 100,
      drawCalls: this.drawCalls,
      damage: Math.round(this.damage * 10) / 10,
      speed: Math.round(this.state.speed * 10) / 10,
      // The last ten contacts, each with the body's position: the evidence the
      // junction hypothesis is confirmed or replaced by.
      personContacts: this.personContacts.slice(-10),
      personContactsLogged: this.personContacts.length,
    };
  }

  /**
   * The scene's state, for verification rather than for the game. A claim about
   * collision that is only a screenshot is a claim that passes when nothing
   * happened at all, so the tests read the numbers instead.
   */
  snapshot() {
    const contact = nearestRoad(this.state.x, this.state.z, this.chunk.roads);
    return {
      x: Math.round(this.state.x * 100) / 100,
      z: Math.round(this.state.z * 100) / 100,
      heading: this.state.heading,
      speed: Math.round(this.state.speed * 100) / 100,
      damage: Math.round(this.damage * 100) / 100,
      hits: this.hits,
      clearance: Math.round(contact.clearance * 100) / 100,
      street: contact.name,
      destination: this.destination ? { x: this.destination.x, z: this.destination.z, name: this.destination.name } : null,
      delivered: this.economy.delivered,
      target: this.economy.target,
      cash: this.economy.cash,
      // What the scene was last told, and how long ago. A car that will not turn reads the same
      // from the outside whether the input never arrived or the physics ignored it; these fields
      // are the difference, and their absence is why a stuck car cost four sessions.
      input: {
        throttle: this.input.throttle,
        brake: this.input.brake,
        steer: this.input.steer,
        reverse: this.input.reverse ?? 0,
      },
      inputAccepted: this.inputAccepted,
      inputAgeMs: Math.round(
        (typeof performance !== "undefined" ? performance.now() : 0) - this.inputAcceptedAt,
      ),
      inputAcceptedCount: this.inputAcceptedCount,
    };
  }

  /**
   * What is on the street in front of the car, in metres, so a claim about
   * street life can be checked as a number instead of read off a frame.
   */
  streetReport(range = 60) {
    const ahead = (actor: StreetActor) => {
      const point = roadPointAt(actor.road, actor.distance);
      const nx = -Math.sin(point.heading);
      const nz = Math.cos(point.heading);
      const dx = point.x + nx * actor.offset - this.state.x;
      const dz = point.z + nz * actor.offset - this.state.z;
      return {
        x: Math.round((point.x + nx * actor.offset) * 10) / 10,
        z: Math.round((point.z + nz * actor.offset) * 10) / 10,
        heading: Math.round(point.heading * 1000) / 1000,
        ahead: Math.round((dx * Math.cos(this.state.heading) + dz * Math.sin(this.state.heading)) * 10) / 10,
        lateral: Math.round((-dx * Math.sin(this.state.heading) + dz * Math.cos(this.state.heading)) * 10) / 10,
        width: actor.road.w,
      };
    };
    const near = (actors: StreetActor[]) =>
      actors
        .map(ahead)
        .filter((a) => a.ahead > 0 && a.ahead < range && Math.abs(a.lateral) < 14)
        .sort((a, b) => a.ahead - b.ahead);
    const walkersAhead = near(this.walkerActors);
    // The split the pedestrian fix is judged by: people in view, and how many of
    // them are standing in a carriageway. One number alone cannot tell "nobody
    // near the road" from "people near the road but not being hit", which is
    // the difference between a fix and a coincidence.
    const standing = this.walkerActors.map((actor) => {
      const point = roadPointAt(actor.road, actor.distance);
      const nx = -Math.sin(point.heading);
      const nz = Math.cos(point.heading);
      const offset = actor.offset + (actor.swerve ?? 0);
      const x = point.x + nx * offset;
      const z = point.z + nz * offset;
      const under = carriagewayUnder(x, z, actor.guards.length ? actor.guards : this.driveableRoads);
      return {
        x: Math.round(x * 10) / 10,
        z: Math.round(z * 10) / 10,
        road: actor.road.n ?? "",
        onCarriageway: under ? under.n ?? "" : null,
      };
    });
    const inRoad = standing.filter((walker) => walker.onCarriageway !== null);
    return {
      cars: this.carActors.length,
      walkers: this.walkerActors.length,
      walkersInView: walkersAhead.length,
      walkersOnCarriageway: inRoad.length,
      walkersOnCarriagewayList: inRoad.slice(0, 8),
      carsAhead: near(this.carActors),
      walkersAhead,
      firstCar: near(this.carActors)[0] ?? null,
      firstWalker: walkersAhead[0] ?? null,
      drawCalls: this.drawCalls,
    };
  }

  /** What is drawn at a screen point, nearest first. Used to chase artefacts. */
  pick(ndcX: number, ndcY: number) {
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(ndcX, ndcY), this.camera);
    return ray.intersectObjects(this.scene.children, true).slice(0, 5).map((hit) => {
      const mesh = hit.object as THREE.Mesh;
      const material = mesh.material as THREE.MeshLambertMaterial | undefined;
      return {
        distance: Math.round(hit.distance * 10) / 10,
        y: Math.round(hit.point.y * 100) / 100,
        x: Math.round(hit.point.x * 10) / 10,
        z: Math.round(hit.point.z * 10) / 10,
        mapped: Boolean(material?.map),
        name: mesh.name || "(unnamed)",
        renderOrder: mesh.renderOrder,
      };
    });
  }

  /** Is this point inside a wall? The tests ask the scene, not a copy of it. */
  probe(x: number, z: number) {
    return hitsBuilding(x, z, this.shapes, 0);
  }

  /** Clear the damage counters so each test starts from zero. */
  resetStats() {
    this.damage = 0;
    this.hits = 0;
    this.blocked = false;
    this.personHits = 0;
    this.carHits = 0;
    this.personContacts.length = 0;
  }

  /** Metres along a road to the point on it nearest (x, z). */
  private distanceAlong(road: ChunkRoad, x: number, z: number) {
    let best = 0;
    let bestDistance = Number.POSITIVE_INFINITY;
    let run = 0;
    for (let index = 1; index < road.p.length; index += 1) {
      const [ax, az] = road.p[index - 1];
      const [bx, bz] = road.p[index];
      const length = Math.hypot(bx - ax, bz - az);
      if (length < 0.001) continue;
      const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / (length * length)));
      const px = ax + (bx - ax) * t;
      const pz = az + (bz - az) * t;
      const distance = Math.hypot(x - px, z - pz);
      if (distance < bestDistance) {
        bestDistance = distance;
        best = run + length * t;
      }
      run += length;
    }
    return best;
  }

  /** Traffic and walkers on the ten roads nearest the car. */
  private populateStreet() {
    this.clearStreet();
    const driveable = this.chunk.roads.filter((road) => road.w >= 6 && roadLength(road) > 40);
    this.driveableRoads = driveable;
    // Where a body on this road could stand, and which carriageways that reach:
    // asked once per road, because the answer depends on the street rather than
    // on the person.
    const guardCache = new Map<ChunkRoad, ChunkRoad[]>();
    const guardsFor = (road: ChunkRoad) => {
      let found = guardCache.get(road);
      if (!found) {
        found = roadsNear(road, driveable) as ChunkRoad[];
        guardCache.set(road, found);
      }
      return found;
    };
    // A body at a distance along a road, standing `offset` metres off the
    // centre-line - the same arithmetic the draw and the contact test use.
    const standAt = (road: ChunkRoad, distance: number, offset: number) => {
      const point = roadPointAt(road, distance);
      const nx = -Math.sin(point.heading);
      const nz = Math.cos(point.heading);
      return { x: point.x + nx * offset, z: point.z + nz * offset };
    };
    const onCarriageway = (road: ChunkRoad, distance: number, offset: number) => {
      const at = standAt(road, distance, offset);
      return carriagewayUnder(at.x, at.z, guardsFor(road)) !== null;
    };
    // Near means near the car, not near the chunk's origin: a street full of
    // traffic two hundred metres behind the player is an empty street.
    const near = driveable
      .map((road) => {
        const length = roadLength(road);
        let best = Number.POSITIVE_INFINITY;
        let bestAt = 0;
        for (let at = 0; at < length; at += 8) {
          const point = roadPointAt(road, at);
          const distance = Math.hypot(point.x - this.state.x, point.z - this.state.z);
          if (distance < best) {
            best = distance;
            bestAt = at;
          }
        }
        return { road, length, distance: best, at: bestAt };
      })
      .filter((entry) => entry.distance < 140)
      .sort((a, b) => a.distance - b.distance);

    // The chunk's roads are short OSM runs - sixty to a hundred metres - so the
    // player is off the road they started on within five seconds. Filling only
    // that road put six walkers behind the camera by the time the frame was
    // taken. Fill every road within sight instead, nearest first, until the
    // plan's street budget is spent. Cars are spaced per road, so the budget is
    // large enough that the roads in sight are filled before it runs out - see
    // raml-traffic-density.ts for why 16 m and 110, and for the reading that
    // decides whether those numbers are right.
    const CARS = CAR_BUDGET;
    const WALKERS = 60;
    const carCount = { total: 0 };
    const walkerCount = { total: 0 };

    near.forEach((entry, roadIndex) => {
      // A lane centre, not a fraction of the width: on a narrow street w/4 puts
      // the car over the kerb, which is what the last frame showed.
      const lane = Math.max(1.1, Math.min(entry.road.w / 4, entry.road.w / 2 - 1.15));
      const walkers = Math.min(
        // Six metres of pavement per person is what a Raml pavement holds. This
        // used to be three on the nearest band, which put up to thirty people on
        // a hundred-metre road around the spawn: a player who starts the shift
        // and immediately collides ten times with pedestrians is being told the
        // game is broken before touching the wheel.
        Math.max(4, Math.round(entry.length / (entry.distance < 30 ? 6 : entry.distance < 60 ? 8 : 10))),
        WALKERS - walkerCount.total,
      );
      const cars = carsForRoad(entry.length, CARS - carCount.total);

      for (let k = 0; k < cars; k += 1) {
        let distance = (entry.length * (k + 0.5)) / cars;
        // Nothing spawns on top of the player, and nothing spawns in the road
        // ahead of him either. This used to push a car 18 m up the street, which
        // put it exactly where the player was about to drive: the first thing
        // the shift did was collide with a car that had been placed there by the
        // rule meant to avoid a collision. Cars near the spawn now move half a
        // road along, and are dropped rather than left in front of the car.
        const point = roadPointAt(entry.road, distance);
        if (Math.hypot(point.x - this.state.x, point.z - this.state.z) < 30) {
          distance = (distance + entry.length / 2) % entry.length;
          const moved = roadPointAt(entry.road, distance);
          if (Math.hypot(moved.x - this.state.x, moved.z - this.state.z) < 30) continue;
        }
        this.carActors.push({
          road: entry.road,
          distance,
          // One speed per road: cars at different speeds in the same lane
          // catch each other up and end up drawn through one another.
          speed: 6 + (roadIndex % 3) * 1.5,
          offset: (k % 2 === 0 ? 1 : -1) * lane,
          length: entry.length,
          // Egypt drives on the right. The offset normal is the left-hand side
          // of the heading, so the left lane is the oncoming one: without this
          // every car drove the wrong way down its own lane.
          direction: k % 2 === 0 ? -1 : 1,
        });
      }
      carCount.total += cars;

      for (let k = 0; k < walkers; k += 1) {
        const distance = (entry.length * (k + 0.5)) / walkers;
        const offset = (k % 2 === 0 ? 1 : -1) * (entry.road.w / 2 + 1.3);
        // A person placed on their own pavement at a junction is standing in the
        // other street's carriageway: the offset is measured from the road the
        // walker belongs to, and at a junction that line is inside another road.
        // The position is rejected and the next one on the pavement is tried,
        // rather than the road being skipped: the street keeps its people, it
        // loses the three or four metres of pavement that is really a road.
        if (onCarriageway(entry.road, distance, offset)) continue;
        this.walkerActors.push({
          road: entry.road,
          distance,
          speed: 1.1 + ((roadIndex + k) % 3) * 0.2,
          offset,
          length: entry.length,
          look: (roadIndex * 7 + k) % 4,
          direction: k % 2 === 0 ? -1 : 1,
          guards: guardsFor(entry.road),
        });
        walkerCount.total += 1;
      }
    });

    // People where the camera is looking. The spawner below fills every road
    // within sight evenly, which is right for a city and wrong for a frame: at
    // any pose most of the crowd is behind the car. These go on the pavement of
    // whatever road is in front of the lens - 4 to 50 m ahead, in ones and twos
    // on both sides - so the street the player is looking down has people on it.
    const forwardX = Math.cos(this.state.heading);
    const forwardZ = Math.sin(this.state.heading);
    let placedAhead = 0;
    for (const entry of near) {
      if (placedAhead >= 12) break;
      for (let index = 1; index < entry.road.p.length; index += 1) {
        const [ax, az] = entry.road.p[index - 1];
        const [bx, bz] = entry.road.p[index];
        const mx = (ax + bx) / 2;
        const mz = (az + bz) / 2;
        const dx = mx - this.state.x;
        const dz = mz - this.state.z;
        const ahead = dx * forwardX + dz * forwardZ;
        const sideways = Math.abs(dx * forwardZ - dz * forwardX);
        if (ahead < 4 || ahead > 50 || sideways > 7) continue;
        const side = placedAhead % 2 === 0 ? 1 : -1;
        const distance = Math.min(entry.length - 0.5, Math.max(0.5, this.distanceAlong(entry.road, mx, mz)));
        const offset = side * (entry.road.w / 2 + 1.2);
        // Same test as the spawner: a body the camera is looking at is still a
        // body, and this group was placed on the pavement by the same rule that
        // put people in the junction.
        if (onCarriageway(entry.road, distance, offset)) continue;
        this.walkerActors.push({
          road: entry.road,
          distance,
          speed: 0.85 + (placedAhead % 3) * 0.2,
          offset,
          length: entry.length,
          look: placedAhead % 4,
          direction: side > 0 ? -1 : 1,
          guards: guardsFor(entry.road),
        });
        placedAhead += 1;
      }
    }

    const colours = [0xd9d3c4, 0x8fb7a6, 0xb8875f, 0x6f8fb0, 0xc9a6a6, 0xa8b7c9, 0x5a6470, 0x7d9a6b];
    const { paint, dark } = realTrafficCarGeometries();
    this.carPaint = new THREE.InstancedMesh(
      paint,
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.38, metalness: 0.35 }),
      this.carActors.length,
    );
    this.carDark = new THREE.InstancedMesh(
      dark,
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.38, metalness: 0.35 }),
      this.carActors.length,
    );
    // A soft dark patch under every vehicle. Not a shadow map: at 390 px on a
    // phone the thing that sells contact is the dark line under the sill, and a
    // quad costs nothing where a second shadow map costs a pass.
    this.carShade = new THREE.InstancedMesh(contactShadeGeometry(), contactShadeMaterial(), this.carActors.length + 1);
    this.carShade.frustumCulled = false;
    this.scene.add(this.carShade);

    const tint = new THREE.Color();
    for (const mesh of [this.carPaint, this.carDark]) {
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      // Instances move every frame; a bounding sphere computed once at the
      // origin would cull the whole street as soon as the camera left it.
      mesh.frustumCulled = false;
      this.scene.add(mesh);
    }
    this.carActors.forEach((_, index) => {
      this.carPaint?.setColorAt(index, tint.set(colours[index % colours.length]));
    });

    for (let look = 0; look < 4; look += 1) {
      const members = this.walkerActors.filter((actor) => actor.look === look);
      if (!members.length) continue;
      const mesh = new THREE.InstancedMesh(
        realWalkerGeometry(look),
        new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.38, metalness: 0.35 }),
        members.length,
      );
      mesh.castShadow = true;
      mesh.frustumCulled = false;
      this.scene.add(mesh);
      this.walkerMeshes.push(mesh);
    }

    this.moveStreet(0);
  }

  /**
   * The street detail around the car: shopfronts, signs, awnings, balconies and
   * props. Rebuilt when the car has moved far enough that the old ones are
   * behind it, and the old geometry is disposed so a long shift does not leak.
   */
  private buildStreetDetail() {
    const moved = Math.hypot(this.state.x - this.detailAt.x, this.state.z - this.detailAt.z);
    if (this.detail && moved < STREET_DETAIL_METRES) return;
    if (this.detail) {
      this.scene.remove(this.detail);
      this.detail.traverse((child) => {
        const mesh = child as THREE.Mesh;
        if (!mesh.isMesh) return;
        mesh.geometry.dispose();
        const material = mesh.material;
        if (Array.isArray(material)) material.forEach((entry) => entry.dispose());
        else material.dispose();
      });
      this.detail = null;
    }
    const group = new THREE.Group();
    const ramlShops = (shopData as { shops: Shop[] }).shops.filter((shop) => shop.district === "raml");
    const near: [number, number] = [this.state.x, this.state.z];
    group.add(buildShopfronts(this.chunk, ramlShops, near));
    group.add(buildStreetProps(this.chunk, near));
    group.add(buildBalconies(this.chunk, near, 4));
    this.detail = group;
    this.detailAt = { x: this.state.x, z: this.state.z };
    this.scene.add(group);
  }

  private clearStreet() {
    for (const mesh of [this.carPaint, this.carDark, this.carShade, ...this.walkerMeshes]) {
      if (!mesh) continue;
      this.scene.remove(mesh);
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
      mesh.dispose();
    }
    this.carPaint = null;
    this.carDark = null;
    this.walkerMeshes.length = 0;
    this.carActors.length = 0;
    this.walkerActors.length = 0;
  }

  /**
   * Where the roads meet, so a car can leave one street for the next.
   *
   * The ends are joined the same way the router joins them - within nine metres
   * of each other - because that is what a junction looks like in this extract.
   * Built once per chunk.
   */
  private junctionMap: Map<ChunkRoad, Array<{ road: ChunkRoad; at: number; direction: 1 | -1; fromEnd: 0 | 1 }>> | null = null;

  /**
   * Where a car can go when it runs out of street.
   *
   * Two roads meet either end to end or, far more often in an OSM extract, when
   * one road's end lands in the middle of another - a side street meeting a main
   * one. Joining only end to end left the network in 45 pieces with a largest
   * piece of eight roads, so a car had nowhere to go but back the way it came.
   * Here an end joins any point of any driveable road within nine metres, which
   * is what a T-junction is.
   */
  private junctions() {
    if (this.junctionMap) return this.junctionMap;
    const roads = this.chunk.roads.filter((road) => road.w >= 5);
    const map = new Map<ChunkRoad, Array<{ road: ChunkRoad; at: number; direction: 1 | -1; fromEnd: 0 | 1 }>>();
    for (const road of roads) {
      const list: Array<{ road: ChunkRoad; at: number; direction: 1 | -1; fromEnd: 0 | 1 }> = [];
      for (const fromEnd of [0, 1] as const) {
        const [ex, ez] = fromEnd === 0 ? road.p[0] : road.p[road.p.length - 1];
        for (const other of roads) {
          if (other === road) continue;
          let travelled = 0;
          for (let index = 1; index < other.p.length; index += 1) {
            const [ax, az] = other.p[index - 1];
            const [bx, bz] = other.p[index];
            const dx = bx - ax;
            const dz = bz - az;
            const lengthSquared = dx * dx + dz * dz;
            const t = lengthSquared === 0 ? 0 : Math.max(0, Math.min(1, ((ex - ax) * dx + (ez - az) * dz) / lengthSquared));
            const px = ax + t * dx;
            const pz = az + t * dz;
            const gap = Math.hypot(px - ex, pz - ez);
            const at = travelled + t * Math.sqrt(lengthSquared);
            if (gap <= 9) {
              list.push({ road: other, at, direction: 1, fromEnd });
              list.push({ road: other, at, direction: -1, fromEnd });
            }
            travelled += Math.sqrt(lengthSquared);
          }
        }
      }
      map.set(road, list);
    }
    this.junctionMap = map;
    return map;
  }

  /**
   * The next street for a car that has run out of its own.
   *
   * Before this the car was put back at the other end of the street it was on:
   * with 40 cars on a median street of 115 m at 6 m/s that is two cars a second
   * vanishing somewhere in the city and appearing somewhere else, and a car that
   * appears at the end of the street the player is looking down reads as a car
   * driving out of a wall.
   */
  private handOverCar(actor: StreetActor, past: number): boolean {
    const atEnd: 0 | 1 = past > actor.length ? 1 : 0;
    const lane = Math.abs(actor.offset);
    const travel = actor.direction === 1 ? this.headingOf(actor.road, actor.distance) : this.headingOf(actor.road, actor.distance) + Math.PI;
    const options = (this.junctions().get(actor.road) ?? []).filter((option) => option.fromEnd === atEnd);
    let best: { road: ChunkRoad; at: number; direction: 1 | -1 } | null = null;
    let bestDot = -2;
    for (const option of options) {
      const segment = this.headingOf(option.road, option.at) + (option.direction === 1 ? 0 : Math.PI);
      const dot = Math.cos(segment) * Math.cos(travel) + Math.sin(segment) * Math.sin(travel);
      if (dot > bestDot) {
        bestDot = dot;
        best = { road: option.road, at: option.at, direction: option.direction };
      }
    }
    if (best && bestDot > -0.2) {
      const entry = roadPointAt(best.road, best.at);
      const heading = entry.heading + (best.direction === 1 ? 0 : Math.PI);
      // Nothing drives into the side of a car that is already there.
      const busy = this.carActors.some((other) => {
        if (other === actor) return false;
        const point = roadPointAt(other.road, other.distance);
        if (Math.hypot(point.x - entry.x, point.z - entry.z) >= 8) return false;
        // Only a car going the same way blocks the entry: two cars meeting at a
        // junction from different streets would otherwise hold each other for
        // ever, which is a worse defect than the one being fixed.
        const theirs = point.heading + (other.direction < 0 ? Math.PI : 0);
        return Math.cos(theirs - heading) > 0;
      });
      if (busy) {
        // A car that cannot enter the junction holds short of it rather than
        // stopping across the mouth of the street it is turning into, which read
        // as a car parked in the middle of the junction.
        actor.distance = holdShortDistance(atEnd, actor.length);
        return false;
      }
      actor.road = best.road;
      actor.length = roadLength(best.road);
      actor.distance = best.at;
      actor.direction = best.direction;
      actor.offset = (actor.direction === 1 ? -1 : 1) * lane;
      return true;
    }
    // A dead end: turn round in the street rather than teleport across the map,
    // and turn at the kerb rather than across the middle of the road.
    actor.direction = (actor.direction === 1 ? -1 : 1) as 1 | -1;
    actor.offset = kerbTurnOffset(actor.direction, actor.road.w);
    actor.distance = atEnd === 1 ? actor.length : 0;
    return false;
  }

  /** The centre-line heading at a distance along a road. */
  private headingOf(road: ChunkRoad, distance: number) {
    return roadPointAt(road, distance).heading;
  }

  private moveStreet(dt: number) {
    const place = (actor: StreetActor, y: number, scale = 1) => {
      const isCar = this.carActors.includes(actor);
      const walker = isCar ? null : (actor as WalkerActor);
      const from = actor.distance;
      actor.distance += actor.speed * scale * dt * actor.direction;
      if (actor.distance > actor.length || actor.distance < 0) {
        if (isCar) {
          this.handOverCar(actor, actor.distance);
        } else {
          // A walker turns round at the end of the pavement rather than
          // teleporting to the other end of the street.
          actor.direction = (actor.direction === 1 ? -1 : 1) as 1 | -1;
          actor.distance = Math.max(0, Math.min(actor.length, actor.distance));
        }
      }
      // A walker stops at the corner rather than stepping off its pavement into
      // the street that crosses it: the pavement it is walking on ends where
      // that carriageway begins, and a body in the road is what the taxi hit.
      if (walker && walker.guards.length && actor.distance !== from) {
        const ahead = roadPointAt(actor.road, actor.distance);
        const ax = -Math.sin(ahead.heading);
        const az = Math.cos(ahead.heading);
        const offset = actor.offset + (actor.swerve ?? 0);
        if (carriagewayUnder(ahead.x + ax * offset, ahead.z + az * offset, walker.guards)) {
          // Held, and turned round: a body that walks into the kerb of a street
          // it may not cross paces the pavement instead of standing still.
          actor.distance = from;
          actor.direction = (actor.direction === 1 ? -1 : 1) as 1 | -1;
        }
      }
      const point = roadPointAt(actor.road, actor.distance);
      const nx = -Math.sin(point.heading);
      const nz = Math.cos(point.heading);
      const swerve = actor.swerve ?? 0;
      this.spot.position.set(point.x + nx * (actor.offset + swerve), y, point.z + nz * (actor.offset + swerve));
      // The models face -z, so a heading of 0 (east) is a quarter turn back.
      this.spot.rotation.set(0, -(point.heading + Math.PI / 2) + (actor.direction < 0 ? Math.PI : 0), 0);
      this.spot.updateMatrix();
    };

    // Where every car is right now, so a car can see what is in front of it.
    // Before this the street's cars drove through the player's taxi and through
    // each other, which is what "the collisions are broken" looks like from the
    // driver's seat: traffic that cannot be hit and cannot hit you.
    const here = this.carActors.map((actor) => {
      const point = roadPointAt(actor.road, actor.distance);
      const nx = -Math.sin(point.heading);
      const nz = Math.cos(point.heading);
      const heading = point.heading + (actor.direction < 0 ? Math.PI : 0);
      return { x: point.x + nx * (actor.offset + (actor.swerve ?? 0)), z: point.z + nz * (actor.offset + (actor.swerve ?? 0)), heading };
    });
    const blocked = this.carActors.map((actor, index) => {
      const me = here[index];
      const forwardTo = (x: number, z: number) => {
        const dx = x - me.x;
        const dz = z - me.z;
        return { ahead: dx * Math.cos(me.heading) + dz * Math.sin(me.heading), side: Math.abs(-dx * Math.sin(me.heading) + dz * Math.cos(me.heading)) };
      };
      const taxi = forwardTo(this.state.x, this.state.z);
      // 2.4 m was half a 6-6.5 m carriageway, so a taxi keeping to its own side still
      // froze the oncoming lane, and the 7 m car rule stacked a queue behind every
      // car it froze: measured on 49679f94, 13 cars within 60 m of the taxi at
      // byte-identical positions across 12 s. 1.6 m is a lane's width, not the
      // street's, so a taxi that keeps right leaves the oncoming car running.
      if (taxi.ahead > 0 && taxi.ahead < 9 && taxi.side < 1.6) return true;
      for (let other = 0; other < here.length; other += 1) {
        if (other === index) continue;
        const seen = forwardTo(here[other].x, here[other].z);
        if (seen.ahead > 0 && seen.ahead < 7 && seen.side < 2) return true;
      }
      return false;
    });
    this.carActors.forEach((actor, index) => {
      place(actor, 0, blocked[index] ? 0 : 1);
      this.carPaint?.setMatrixAt(index, this.spot.matrix);
      this.carDark?.setMatrixAt(index, this.spot.matrix);
    });
    if (this.carPaint) this.carPaint.instanceMatrix.needsUpdate = true;
    if (this.carDark) this.carDark.instanceMatrix.needsUpdate = true;

    if (this.carShade) {
      const shade = (index: number, px: number, pz: number, yaw: number, width: number, length: number) => {
        this.shadeSpot.position.set(px, 0.02, pz);
        this.shadeSpot.rotation.set(0, yaw, 0);
        this.shadeSpot.scale.set(width, 1, length);
        this.shadeSpot.updateMatrix();
        this.carShade?.setMatrixAt(index, this.shadeSpot.matrix);
      };
      this.carActors.forEach((actor, index) => {
        const point = roadPointAt(actor.road, actor.distance);
        const nx = -Math.sin(point.heading);
        const nz = Math.cos(point.heading);
        const swerve = actor.swerve ?? 0;
        shade(
          index,
          point.x + nx * (actor.offset + swerve),
          point.z + nz * (actor.offset + swerve),
          -(point.heading + Math.PI / 2),
          2.2,
          4.7,
        );
      });
      shade(this.carActors.length, this.state.x, this.state.z, -(this.state.heading + Math.PI / 2), 2.0, 4.4);
      this.carShade.instanceMatrix.needsUpdate = true;
    }

    // Walkers stand on the kerb, not in the gutter: the pavement top is at 0.16.
    for (let look = 0; look < this.walkerMeshes.length; look += 1) {
      const mesh = this.walkerMeshes[look];
      let slot = 0;
      for (const actor of this.walkerActors) {
        if (actor.look !== look) continue;
        place(actor, 0.16);
        mesh.setMatrixAt(slot, this.spot.matrix);
        slot += 1;
      }
      mesh.instanceMatrix.needsUpdate = true;
    }
  }

  /** Radians from where the car points to where the drop-off is; positive is right. */
  private bearingTo(target: { x: number; z: number }) {
    const wanted = Math.atan2(target.z - this.state.z, target.x - this.state.x);
    let delta = wanted - this.state.heading;
    while (delta > Math.PI) delta -= Math.PI * 2;
    while (delta < -Math.PI) delta += Math.PI * 2;
    return delta;
  }

  /**
   * Put the car somewhere on purpose. Used by the collision tests.
   *
   * Named placeCar, not place: place(id) below is the gameplay lookup, and two
   * methods with one name made the whole file fail to type-check.
   */
  placeCar(next: Partial<DriveState>) {
    this.state = { ...this.state, speed: 0, ...next };
    this.applyCamera();
  }

  /**
   * Where the shopfront boards ended up, and where the car starts.
   *
   * A shopfront that is real but two hundred metres off camera is the failure
   * this reports on: the numbers say whether the street in the frame is the
   * street the shops are on.
   */
  shopReport() {
    const boards: Array<{ name: string; x: number; y: number; z: number; distance: number }> = [];
    this.scene.traverse((child) => {
      if (!child.name.startsWith("shop-sign")) return;
      const point = child.getWorldPosition(new THREE.Vector3());
      boards.push({
        name: child.name,
        x: Math.round(point.x * 10) / 10,
        y: Math.round(point.y * 10) / 10,
        z: Math.round(point.z * 10) / 10,
        distance: Math.round(Math.hypot(point.x - this.state.x, point.z - this.state.z) * 10) / 10,
      });
    });
    return {
      count: boards.length,
      named: boards.filter((board) => board.name.includes(":")).length,
      boards,
      start: { x: Math.round(this.state.x * 10) / 10, z: Math.round(this.state.z * 10) / 10, heading: Math.round(this.state.heading * 100) / 100 },
    };
  }

  /**
   * The light, for a frame that claims a shadow.
   *
   * A claim that the shadow frustum follows the car is worth nothing without the
   * numbers it follows with, so they are read out of the scene rather than
   * described.
   */
  lightReport() {
    const shadow = this.sun.shadow.camera;
    return {
      sun: {
        x: Math.round(this.sun.position.x * 10) / 10,
        y: Math.round(this.sun.position.y * 10) / 10,
        z: Math.round(this.sun.position.z * 10) / 10,
      },
      target: {
        x: Math.round(this.sun.target.position.x * 10) / 10,
        y: Math.round(this.sun.target.position.y * 10) / 10,
        z: Math.round(this.sun.target.position.z * 10) / 10,
      },
      elevation_deg: Math.round((Math.asin(SUN_DIRECTION.y) * 180) / Math.PI * 10) / 10,
      azimuth_deg: Math.round((Math.atan2(SUN_DIRECTION.z, SUN_DIRECTION.x) * 180) / Math.PI * 10) / 10,
      shadowCamera: { left: shadow.left, right: shadow.right, top: shadow.top, bottom: shadow.bottom, near: shadow.near, far: shadow.far },
      mapSize: this.sun.shadow.mapSize.x,
      castShadow: this.sun.castShadow,
      car: { x: Math.round(this.state.x * 10) / 10, z: Math.round(this.state.z * 10) / 10 },
    };
  }

  /**
   * Where the triangles are, by object name.
   *
   * A total is not an answer to "what did the realism cost": this splits it, so
   * a number can be attributed to a change instead of argued about.
   */
  meshReport() {
    const rows: Array<{ name: string; triangles: number; instances: number }> = [];
    this.scene.traverse((child) => {
      const mesh = child as THREE.Mesh;
      if (!mesh.isMesh || !mesh.geometry) return;
      const geometry = mesh.geometry as THREE.BufferGeometry;
      const count = geometry.index ? geometry.index.count : geometry.attributes.position?.count ?? 0;
      const triangles = Math.round((count / 3) * ((mesh as THREE.InstancedMesh).count ?? 1));
      if (!triangles) return;
      rows.push({ name: mesh.name || child.type, triangles, instances: (mesh as THREE.InstancedMesh).count ?? 1 });
    });
    rows.sort((a, b) => b.triangles - a.triangles);
    return { total: rows.reduce((sum, row) => sum + row.triangles, 0), top: rows.slice(0, 12) };
  }

  /* ------------------------------------------------------- gameplay api -- */
  /* The surface another lane builds missions against. Nothing here reads the */
  /* scene's geometry: a place is a name and a position, a route is points on */
  /* real carriageways, and a marker is drawn when the scene is told to.      */
  /*                                                                          */
  /* NAMES: placeCar(next) puts the CAR somewhere (drive state, for scripted   */
  /* capture); place(id) looks up a PLACE (gameplay). They were one name once  */
  /* and a script calling place({x,z}) got null back with no error - the car   */
  /* simply did not move. Anything that drives the scene by script calls       */
  /* placeCar.                                                                 */

  /** Every place a fare can start or end at. Built once, then cached. */
  places(): Place[] {
    if (!this.placesCache) {
      this.placesCache = buildPlaces(this.chunk, (shopData as { shops: Array<{ name_ar: string; district: string; address: string | null }> }).shops);
    }
    return this.placesCache;
  }

  /**
   * The place id for an Arabic name, or null.
   *
   * For a lane that holds its own names: this is the one mapping it needs, done
   * here against the same list place() reads, instead of string-matching names
   * against ids somewhere else and breaking when a name gains a space.
   */
  placeIdFor(nameAr: string): string | null {
    const wanted = nameAr.trim();
    if (!wanted) return null;
    const exact = this.places().find((place) => place.nameAr === wanted);
    if (exact) return exact.id;
    const loose = this.places().find((place) => place.nameAr.trim() === wanted || place.id.endsWith(`:${wanted}`));
    return loose?.id ?? null;
  }

  /** One place by id, or null. */
  place(id: string): Place | null {
    return this.places().find((place) => place.id === id) ?? null;
  }

  /** The road route between two place ids, or null if either is unknown. */
  route(fromId: string, toId: string): Route | null {
    const from = this.place(fromId);
    const to = this.place(toId);
    if (!from || !to) return null;
    return routeBetween(this.chunk, from, to);
  }

  /** Mark where a passenger is waiting. Replaces any previous passenger mark. */
  setPassenger(placeId: string) {
    this.passengerMarker = this.marker(placeId, 0xf2c14e, "passenger", this.passengerMarker);
    return this.passengerMarker !== null;
  }

  /** Mark a destination. Replaces any previous destination mark. */
  setDestination(placeId: string) {
    this.destinationMarker = this.marker(placeId, 0x4fc3d9, "destination", this.destinationMarker);
    return this.destinationMarker !== null;
  }

  /** Remove both marks. */
  clearMarkers() {
    for (const marker of [this.passengerMarker, this.destinationMarker]) {
      if (!marker) continue;
      this.scene.remove(marker);
      marker.traverse((child) => {
        const mesh = child as THREE.Mesh;
        if (mesh.isMesh) {
          mesh.geometry.dispose();
          (mesh.material as THREE.Material).dispose();
        }
      });
    }
    this.passengerMarker = null;
    this.destinationMarker = null;
  }

  /**
   * A world position for a place id, or null.
   *
   * The id space is this file's own: the ids buildPlaces() makes, e.g.
   * "landmark:شتيجنبرجر سيسيل الإسكندرية", "shop:جاد فرع محطة الرمل",
   * "corner:شارع سيزوستريس|شارع كنيسه الاقباط". Another lane that keeps its own
   * list has to map its ids onto these, or read positions with worldPosition()
   * and drive the markers with the position forms below.
   */
  worldPosition(placeId: string): { x: number; z: number } | null {
    const place = this.place(placeId);
    return place ? { x: place.x, z: place.z } : null;
  }

  /** Mark a passenger at a raw position rather than at a place id. */
  setPassengerAt(point: { x: number; z: number }) {
    this.passengerMarker = this.markerAt(point, 0xf2c14e, "passenger", this.passengerMarker);
    return this.passengerMarker !== null;
  }

  /** Mark a destination at a raw position rather than at a place id. */
  setDestinationAt(point: { x: number; z: number }) {
    this.destinationMarker = this.markerAt(point, 0x4fc3d9, "destination", this.destinationMarker);
    return this.destinationMarker !== null;
  }

  /**
   * The road route between two raw positions.
   *
   * The metres are measured along the road graph - the same Dijkstra that
   * route() uses - not the straight line between the points. A fare priced from
   * a straight line is priced short: 300 m as the crow flies is 450 m of
   * driving on this grid, and the driver is the one who pays for the difference.
   */
  routeBetweenPoints(from: { x: number; z: number }, to: { x: number; z: number }): Route | null {
    const place = (point: { x: number; z: number }, id: string): Place => ({
      id,
      nameAr: "",
      kind: "corner",
      x: point.x,
      z: point.z,
      heading: 0,
      street: "",
    });
    return routeBetween(this.chunk, place(from, "point:from"), place(to, "point:to"));
  }

  /**
   * Put an object in the scene and get back the function that takes it out
   * again. The remove function disposes the geometries and materials it finds,
   * so a marker created and dropped every fare does not leak.
   */
  mount(object: THREE.Object3D): () => void {
    this.scene.add(object);
    let mounted = true;
    return () => {
      if (!mounted) return;
      mounted = false;
      this.scene.remove(object);
      object.traverse((child) => {
        const mesh = child as THREE.Mesh;
        if (!mesh.isMesh) return;
        mesh.geometry.dispose();
        const material = mesh.material;
        if (Array.isArray(material)) material.forEach((entry) => entry.dispose());
        else material.dispose();
      });
    };
  }

  /**
   * Turn the built-in placeholder fare on or off. Off is for a lane that runs
   * its own fares: the scene's own destination picker then never starts behind
   * it and never calls onArrived for a fare nobody asked for.
   */
  setAutoFares(enabled: boolean) {
    this.autoFares = enabled;
    if (!enabled) this.destination = null;
  }

  private marker(placeId: string, colour: number, kind: string, previous: THREE.Object3D | null) {
    const place = this.place(placeId);
    if (!place) return previous;
    return this.markerAt(place, colour, kind, previous);
  }

  private markerAt(point: { x: number; z: number }, colour: number, kind: string, previous: THREE.Object3D | null) {
    if (previous) {
      this.scene.remove(previous);
      previous.traverse((child) => {
        const mesh = child as THREE.Mesh;
        if (mesh.isMesh) {
          mesh.geometry.dispose();
          (mesh.material as THREE.Material).dispose();
        }
      });
    }
    const group = new THREE.Group();
    group.name = `marker:${kind}:${Math.round(point.x)},${Math.round(point.z)}`;
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(1.5, 2.1, 24),
      new THREE.MeshBasicMaterial({ color: colour, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(point.x, 0.3, point.z);
    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(1.5, 1.5, 7, 16, 1, true),
      new THREE.MeshBasicMaterial({ color: colour, transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false }),
    );
    beam.position.set(point.x, 3.5, point.z);
    group.add(ring, beam);
    // A marker is a signpost, not scenery: at close range the open cylinder
    // fills the view and turns into a wash over the windscreen. It fades out as
    // the car arrives, and it is gone once the car is on top of it.
    group.userData.fade = {
      point,
      kind,
      ring: ring.material as THREE.MeshBasicMaterial,
      beam: beam.material as THREE.MeshBasicMaterial,
      ringOpacity: 0.85,
      beamOpacity: 0.16,
    };
    this.scene.add(group);
    return group;
  }

  /** What the frame cost: draw calls and triangles, read off the renderer. */
  cost() {
    return {
      calls: this.drawCalls,
      triangles: this.triangles,
      textures: this.renderer.info.memory.textures,
      geometries: this.renderer.info.memory.geometries,
      programs: this.renderer.info.programs?.length ?? 0,
      buildings: this.chunk.buildings.length,
      roads: this.chunk.roads.length,
      shadowMap: this.sun.shadow.mapSize.x,
    };
  }

  /**
   * Cruise control: hold this speed until a pedal or the brake says otherwise.
   * `null` releases it.
   */
  setCruise(target: number | null) {
    this.cruise = target;
  }

  setInput(input: Partial<DriveInput>) {
    if (input.throttle || input.brake || input.reverse) this.cruise = null;
    this.input = { ...this.input, ...input };
    // Stamped so snapshot() can answer "did the input arrive?" separately from "did the car
    // turn?". Those two questions look identical from outside the car and need different fixes:
    // one is a binding, the other is the physics or a constraint.
    this.inputAccepted = Object.keys(input).join("+") || "(empty)";
    this.inputAcceptedAt = typeof performance !== "undefined" ? performance.now() : 0;
    this.inputAcceptedCount += 1;
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.lastFrame = performance.now();
    this.callbacks.onReady();
    // A fixed step with an accumulator, so the car drives the same on every
    // device. The loop used to pass the frame time straight through, clamped at
    // 0.05 s: on a phone below 20 fps that made the whole world run in slow
    // motion - three quarters speed at 15 fps, half speed at 10 - which reads as
    // a slow car rather than as a slow phone.
    const loop = (now: number) => {
      if (!this.running) return;
      const frame = Math.min(MAX_FRAME_SECONDS, (now - this.lastFrame) / 1000);
      this.lastFrame = now;
      this.accumulator += frame;
      let steps = 0;
      while (this.accumulator >= FIXED_STEP && steps < MAX_STEPS_PER_FRAME) {
        this.tick(FIXED_STEP);
        this.accumulator -= FIXED_STEP;
        steps += 1;
      }
      // A frame that cannot be caught up (a backgrounded tab, a stall) drops its
      // time instead of banking it and then lurching to catch up.
      if (steps === MAX_STEPS_PER_FRAME) this.accumulator = 0;
      // Drawn once per frame, not once per step. The render used to live inside
      // tick(), so a frame that ran the full eight catch-up steps drew the whole
      // city eight times: on a slow device the cost of one frame grew with the
      // number of steps it was catching up, which is a spiral - the slower the
      // frame, the more it had to draw. Measured on the deployed build at 0.54
      // fps, a frame was 1.85 s, and the physics in those eight steps is 0.1 ms
      // each; the rest was the same city drawn eight times.
      this.draw();
      this.frame = requestAnimationFrame(loop);
    };
    this.frame = requestAnimationFrame(loop);
  }

  dispose() {
    this.running = false;
    cancelAnimationFrame(this.frame);
    this.damageMarks.dispose();
    this.renderer.dispose();
  }

  private pickDestination() {
    if (!this.autoFares) return;
    const options = this.destinations.filter((candidate) => metresBetween(candidate, this.state) > 60);
    this.destination = options[Math.floor(Math.random() * options.length)] ?? this.destinations[0] ?? null;
  }

  /**
   * Marker opacity by distance from the car: full past 25 m, nothing by 8 m.
   *
   * The ring and the beam both go, and the group is hidden rather than left
   * transparent so it costs no draw call once the player has arrived.
   */
  private fadeMarkers() {
    const NEAR = 8;
    const FAR = 25;
    for (const marker of [this.passengerMarker, this.destinationMarker]) {
      const fade = marker?.userData?.fade as
        | { point: { x: number; z: number }; kind: string; ring: THREE.MeshBasicMaterial; beam: THREE.MeshBasicMaterial; ringOpacity: number; beamOpacity: number }
        | undefined;
      if (!marker || !fade) continue;
      const distance = Math.hypot(this.state.x - fade.point.x, this.state.z - fade.point.z);
      const t = Math.max(0, Math.min(1, (distance - NEAR) / (FAR - NEAR)));
      fade.beam.opacity = fade.beamOpacity * t;
      // The pickup ring stays whole while the passenger is waiting: the pickup
      // radius is 16 m, so a ring that is gone by 25 m would vanish while the
      // player is still inside it - the one moment the cue has to be there.
      // The beam still fades, because that is the part that fills the view.
      // The destination mark fades as a whole: arriving is what clears it.
      fade.ring.opacity = fade.kind === "passenger" ? fade.ringOpacity : fade.ringOpacity * t;
      marker.visible = fade.kind === "passenger" || t > 0.001;
    }
  }

  private tick(dt: number) {
    // The shadow frustum follows the car. A map fixed at the world origin
    // shadows the first eighty metres of the chunk and nothing else, which is
    // why the street away from the start had no shadows on it at all.
    this.sun.target.position.set(this.state.x, 0, this.state.z);
    this.sun.target.updateMatrixWorld();
    this.sun.position.set(
      this.state.x + SUN_DIRECTION.x * 140,
      SUN_DIRECTION.y * 140,
      this.state.z + SUN_DIRECTION.z * 140,
    );
    this.sun.updateMatrixWorld();
    this.fadeMarkers();
    const contact = nearestRoad(this.state.x, this.state.z, this.chunk.roads);
    const offRoad = contact.clearance < -0.6;
    // Cruise control nudges the pedals rather than replacing them: it is a
    // hand off the throttle, not a different car.
    let input = this.input;
    if (this.cruise !== null && !this.input.brake && !this.input.reverse) {
      const error = this.cruise - this.state.speed;
      input = {
        throttle: Math.max(0, Math.min(1, error * 0.35)),
        brake: Math.max(0, Math.min(1, -error * 0.25)),
        steer: this.input.steer,
        reverse: 0,
      };
    }
    // A wall stops the car. It costs damage and it costs the speed, which is
    // the whole reason the kerb and the building line matter on a real street.
    const step = driveInto(this.state, input, dt, offRoad, { shapes: this.shapes, barriers: this.barriers, radius: 1.5 });
    if (step.blocked) {
      // One impact, not one per frame: a car held against a wall must not bill
      // the player sixty times a second for standing still. And an impact below
      // the floor is a touch, not a hit: damage is for hitting something.
      if (!this.blocked && step.impact >= DRIVE.damageImpactFloor) {
        this.hits += 1;
        const hit = Math.min(12, step.impact * 0.5);
        this.damage += hit;
        this.pendingDamage += hit;
      }
      this.blocked = true;
    } else {
      this.blocked = false;
    }
    this.state = step.state;
    // Contact can hold a car that is not out of grip: measured on production, full
    // lock and reverse moved the heading twelve degrees in ten seconds with the
    // throttle down. When the player is asking it to move and it has not for half
    // a second, push it out of the contact a few centimetres per frame until it is
    // clear. Reverse is not enough on its own.
    if (step.blocked && Math.abs(this.state.speed) < PINCH_SPEED && (input.throttle > 0 || (input.reverse ?? 0) > 0)) {
      if (this.pinnedSince === null) this.pinnedSince = performance.now();
      else if ((performance.now() - this.pinnedSince) / 1000 >= 0.5) {
        const out = pushOut(this.state, { shapes: this.shapes, barriers: this.barriers, radius: 1.5 });
        if (out) this.state = out;
      }
    }
    // A car that has been at walking pace for a second with the throttle down is
    // not stuck on a wall: a wall refuses the step, and that case is handled
    // above. It is stuck on something the geometry cannot see - a pedestrian in
    // front of it - so it is shoved out along the free line that gets farthest
    // from the buildings. "Free" was the wrong question; "moving" is the right one.
    const pinnedSeconds = this.pinnedSince === null ? 0 : (performance.now() - this.pinnedSince) / 1000;
    // Reverse counts as asking to move: a player stopped nose-first against a wall
    // holds reverse, and the shove used to require the throttle, so that was the
    // one case it never fired for.
    const demand = Math.max(input.throttle, input.reverse ?? 0);
    if (shouldShovePinned(pinnedSeconds, demand, performance.now() - this.lastShoveAt)) {
      const out = escapeFrom(this.state, { shapes: this.shapes, barriers: this.barriers, radius: 1.5 });
      if (out) {
        this.state = { ...out, speed: this.state.speed };
        this.lastShoveAt = performance.now();
        this.pinnedSince = null;
      }
    }
    this.seconds += dt;

    this.legMetres += Math.hypot(this.state.x - this.lastX, this.state.z - this.lastZ);
    this.lastX = this.state.x;
    this.lastZ = this.state.z;

    if (this.destination) {
      const distance = metresBetween(this.state, this.destination);
      if (distance < 18) {
        const mission: Mission = {
          id: `${this.chunk.id}-fare`,
          district: this.chunk.id,
          family: "ride",
          from: this.chunk.nameAr,
          to: this.destination.name,
          distance: Math.round(this.legMetres),
          budget: Math.round(this.legMetres / 7 + 25),
        };
        const settled = deliver(this.economy, mission, this.seconds, this.legMetres, this.pendingDamage);
        this.economy = settled.economy;
        this.callbacks.onArrived(settled.fare);
        this.seconds = 0;
        this.legMetres = 0;
        this.pendingDamage = 0;
        if (this.economy.delivered >= this.economy.target) {
          this.destination = null;
          this.callbacks.onDayReport(reportOf(this.economy));
        } else {
          this.populateStreet();
    this.pickDestination();
        }
      }
    }

    this.moveStreet(dt);
    this.buildStreetDetail();
    this.resolveActors(dt);

    this.hudClock += dt;
    if (this.hudClock > 0.1) {
      this.hudClock = 0;
      this.callbacks.onHud({
        money: this.economy.cash,
        damage: Math.round(this.damage),
        seconds: Math.round(this.seconds),
        street: contact.name,
        destination: this.destination?.name ?? "",
        bearing: this.destination ? this.bearingTo(this.destination) : 0,
        distance: this.destination ? Math.round(metresBetween(this.state, this.destination)) : 0,
        delivered: this.economy.delivered,
        district: this.chunk.nameAr,
        target: this.economy.target,
        fuel: Math.round(this.economy.fuel),
      cruise: this.cruise,
      speed: Math.round(this.state.speed * 10) / 10,
      });
    }
  }

  /** The camera and the one draw this frame gets, after every step has landed. */
  private draw() {
    this.applyCamera();
    this.renderer.render(this.scene, this.camera);
    this.drawCalls = this.renderer.info.render.calls;
    this.triangles = this.renderer.info.render.triangles;
  }

  private applyCamera() {
    const forwardX = Math.cos(this.state.heading);
    const forwardZ = Math.sin(this.state.heading);
    this.taxi.position.set(this.state.x, 0, this.state.z);
    // The model's nose points at -z, so a heading of 0 (east) is a quarter turn back.
    this.taxi.rotation.y = -(this.state.heading + Math.PI / 2);
    // The same damage the HUD reports, drawn on the car. setDamage is a no-op
    // when the number has not moved, so this costs nothing on a clean run.
    this.damageMarks.setDamage(this.damage);

    const back = 7.2;
    const height = 2.55;
    this.camera.position.set(
      this.state.x - forwardX * back,
      height,
      this.state.z - forwardZ * back,
    );
    this.camera.lookAt(this.state.x + forwardX * 15, 1.35, this.state.z + forwardZ * 15);
  }

  resize() {
    const canvas = this.renderer.domElement;
    const width = canvas.clientWidth || 390;
    const height = canvas.clientHeight || 520;
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }
}

export { DRIVE };
