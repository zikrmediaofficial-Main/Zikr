import * as THREE from "three";

import { coastZ, type CityDistrict, type CityEdge, type CityGraph, type DistrictId } from "./city-graph";
import { createSeaTexture } from "./taxi-art";

/**
 * A facade the instance colour can tint. The wall is near-white so a pastel
 * instance colour comes through, the windows are dark, every floor has a sill
 * line, and the bottom eighth is grime, which every street in Alexandria has.
 */
function createFacadeTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 128;
  const context = canvas.getContext("2d") as CanvasRenderingContext2D;
  context.fillStyle = "#f4efe6";
  context.fillRect(0, 0, 128, 128);
  // Floor lines and windows.
  for (let row = 0; row < 4; row += 1) {
    const y = 8 + row * 30;
    context.fillStyle = "rgba(90,80,70,0.22)";
    context.fillRect(0, y + 22, 128, 2);
    for (let column = 0; column < 3; column += 1) {
      const x = 12 + column * 40;
      context.fillStyle = "#3b4a4f";
      context.fillRect(x, y, 20, 21);
      context.fillStyle = "rgba(255,255,255,0.55)";
      context.fillRect(x - 2, y + 21, 24, 2.5);
      // A shutter half down on one window in three.
      if ((row + column) % 3 === 0) {
        context.fillStyle = "rgba(120,110,95,0.75)";
        context.fillRect(x, y, 20, 9);
      }
    }
  }
  // Ground floor: shops, not windows. A dark shopfront with a sign band over it.
  context.fillStyle = "#4b4a46";
  context.fillRect(0, 104, 128, 24);
  for (let i = 0; i < 4; i += 1) {
    context.fillStyle = "rgba(214,206,188,0.5)";
    context.fillRect(4 + i * 32, 106, 24, 18);
  }
  context.fillStyle = "rgba(196,85,63,0.85)";
  context.fillRect(0, 96, 128, 8);
  context.fillStyle = "rgba(240,232,214,0.75)";
  for (let i = 0; i < 3; i += 1) context.fillRect(10 + i * 40, 98, 22, 4);
  // Grime at the base.
  const grime = context.createLinearGradient(0, 128, 0, 108);
  grime.addColorStop(0, "rgba(74,64,54,0.4)");
  grime.addColorStop(1, "rgba(74,64,54,0)");
  context.fillStyle = grime;
  context.fillRect(0, 108, 128, 20);
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** Plain asphalt. The lane lines are geometry, not pixels, so they follow the street. */
function createAsphaltTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 256;
  const context = canvas.getContext("2d") as CanvasRenderingContext2D;
  context.fillStyle = "#3c4147";
  context.fillRect(0, 0, 128, 256);
  for (let i = 0; i < 2200; i += 1) {
    const shade = 46 + Math.floor(Math.random() * 22);
    context.fillStyle = `rgb(${shade},${shade + 3},${shade + 6})`;
    context.fillRect(Math.random() * 128, Math.random() * 256, 2, 2);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

/**
 * One district of the real city, built as geometry.
 *
 * Everything here is drawn from the street graph, so the road the player sees
 * is the road the taxi drives: a street is a quad of the edge's own width, and
 * a junction is where two edges meet. Nothing is a texture standing in for a
 * street.
 *
 * The budget is the reason for the shape of this file. A district is a handful
 * of draws: one merged mesh for the carriageways, one for the markings, one for
 * the kerbs and pavements, one instanced mesh for every building, one for the
 * lamps, one for the parked cars, one for the palms, and the water. Buildings
 * and props are instances of one box, so a hundred buildings cost one draw.
 */

export type ChunkCost = { draws: number; triangles: number; textures: number };

/** Faded pastel walls: ochre, dusty pink, pale green, cream, faded blue. */
const PALETTE = [0xd9b98a, 0xd8b0a6, 0xb9c7a6, 0xe8dfc8, 0xa9bcc9, 0xc08a6a, 0xcfc3a4, 0xc9a9b0];

/** Awnings and laundry: the colour a street gets from cloth, not paint. */
const PROP_COLOURS = [0xc4553f, 0x2f6f63, 0xd98324, 0x2c5f8a, 0xd9d3c4, 0xa8543f];

export type BuiltChunk = {
  id: DistrictId;
  group: THREE.Group;
  cost: ChunkCost;
  dispose: () => void;
};

export type BuildOptions = {
  quality?: "high" | "low";
  /** Nothing is parked inside this circle: the taxi has to be able to stand there. */
  clearAround?: { x: number; z: number; radius: number };
};

/** Where a drive starts, so the tram line is laid through it and not past it. */
const START_DISTRICT: DistrictId = "manshiya";

const ROAD_WIDTH = { corniche: 21, artery: 14, street: 9 } as const;
const PAVEMENT = 4.2;
const LANE_MARK = 0.18;

/** Small deterministic generator, so a district looks the same every time. */
function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a += 0x6d2b79f5;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Accumulates flat quads and triangles into one buffer. */
class MeshBuilder {
  positions: number[] = [];
  normals: number[] = [];
  uvs: number[] = [];
  colors: number[] = [];
  indices: number[] = [];

  quad(
    a: [number, number, number],
    b: [number, number, number],
    c: [number, number, number],
    d: [number, number, number],
    normal: [number, number, number],
    uv: [number, number, number, number],
    color = 0xffffff,
  ): void {
    const base = this.positions.length / 3;
    for (const p of [a, b, c, d]) this.positions.push(p[0], p[1], p[2]);
    for (let i = 0; i < 4; i += 1) this.normals.push(normal[0], normal[1], normal[2]);
    this.uvs.push(uv[0], uv[1], uv[2], uv[3], uv[2], uv[1], uv[0], uv[3]);
    const tint = new THREE.Color(color);
    for (let i = 0; i < 4; i += 1) this.colors.push(tint.r, tint.g, tint.b);
    // Wound so the face looks up the way the normal points.
    this.indices.push(base, base + 2, base + 1, base, base + 3, base + 2);
  }

  /** A quad whose winding is fixed up to face the way its normal points. */
  face(
    a: [number, number, number],
    b: [number, number, number],
    c: [number, number, number],
    d: [number, number, number],
    normal: [number, number, number],
    color = 0xffffff,
  ): void {
    const u = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const v = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const cross = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const facing = cross[0] * normal[0] + cross[1] * normal[1] + cross[2] * normal[2];
    if (facing >= 0) this.quad(a, b, c, d, normal, [0, 0, 1, 1], color);
    else this.quad(b, a, d, c, normal, [0, 0, 1, 1], color);
  }

  /**
   * Copy another builder's geometry into this one, turned about Y and moved.
   * This is what lets every prop in a district share one draw call: they are
   * stamped into one buffer with their own colour instead of instanced.
   */
  stamp(source: MeshBuilder, x: number, y: number, z: number, angle: number, color: number): void {
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const base = this.positions.length / 3;
    for (let i = 0; i < source.positions.length; i += 3) {
      const px = source.positions[i];
      const py = source.positions[i + 1];
      const pz = source.positions[i + 2];
      this.positions.push(px * cos + pz * sin + x, py + y, -px * sin + pz * cos + z);
    }
    for (let i = 0; i < source.normals.length; i += 3) {
      const nx = source.normals[i];
      const ny = source.normals[i + 1];
      const nz = source.normals[i + 2];
      this.normals.push(nx * cos + nz * sin, ny, -nx * sin + nz * cos);
    }
    const tint = new THREE.Color(color);
    const count = source.positions.length / 3;
    for (let i = 0; i < count; i += 1) this.colors.push(tint.r, tint.g, tint.b);
    this.uvs.push(...source.uvs);
    for (const index of source.indices) this.indices.push(base + index);
  }

  geometry(): THREE.BufferGeometry {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute("normal", new THREE.Float32BufferAttribute(this.normals, 3));
    geometry.setAttribute("uv", new THREE.Float32BufferAttribute(this.uvs, 2));
    geometry.setAttribute("color", new THREE.Float32BufferAttribute(this.colors, 3));
    geometry.setIndex(this.indices);
    geometry.computeBoundingSphere();
    return geometry;
  }

  get triangles(): number {
    return this.indices.length / 3;
  }

  get empty(): boolean {
    return this.indices.length === 0;
  }
}

/**
 * A car body with a slight taper: the roof is narrower than the sills, which is
 * what stops a car reading as a crate.
 */
function carBodyBuilder(wBottom: number, wTop: number, h: number, d: number, y0: number): MeshBuilder {
  const b = new MeshBuilder();
  const xb = wBottom / 2;
  const xt = wTop / 2;
  const z = d / 2;
  const y1 = y0 + h;
  const low = [
    [-xb, y0, -z],
    [xb, y0, -z],
    [xb, y0, z],
    [-xb, y0, z],
  ] as Array<[number, number, number]>;
  const high = [
    [-xt, y1, -z],
    [xt, y1, -z],
    [xt, y1, z],
    [-xt, y1, z],
  ] as Array<[number, number, number]>;
  b.face(low[2], low[3], high[3], high[2], [0, 0, 1]);
  b.face(low[1], low[0], high[0], high[1], [0, 0, -1]);
  b.face(low[1], low[2], high[2], high[1], [1, 0, 0]);
  b.face(low[3], low[0], high[0], high[3], [-1, 0, 0]);
  b.face(high[2], high[3], high[0], high[1], [0, 1, 0]);
  b.face(low[3], low[2], low[1], low[0], [0, -1, 0]);
  return b;
}

/** A wheel shell where it sits on the car: outer face plus the two you see. */
function wheelBuilder(side: 1 | -1, along: 1 | -1): MeshBuilder {
  const b = new MeshBuilder();
  const w = 0.15;
  const z = 0.31;
  const top = 0.64;
  const x = side * 0.83;
  const zc = along * 1.32;
  b.face([x, 0, zc + z], [x, 0, zc - z], [x, top, zc - z], [x, top, zc + z], [side, 0, 0]);
  b.face([x - w, 0, zc + z], [x + w, 0, zc + z], [x + w, top, zc + z], [x - w, top, zc + z], [0, 0, 1]);
  b.face([x + w, 0, zc - z], [x - w, 0, zc - z], [x - w, top, zc - z], [x + w, top, zc - z], [0, 0, -1]);
  return b;
}

/** A box as a builder, so it can be stamped into the shared prop mesh. */
function boxBuilder(w: number, h: number, d: number, y0: number): MeshBuilder {
  const b = new MeshBuilder();
  const x0 = -w / 2;
  const x1 = w / 2;
  const z0 = -d / 2;
  const z1 = d / 2;
  const y1 = y0 + h;
  b.face([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1]);
  b.face([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1]);
  b.face([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0]);
  b.face([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0]);
  b.face([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0]);
  b.face([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0]);
  return b;
}

type Point = { x: number; z: number };

function edgeGeometry(edge: CityEdge, graph: CityGraph, width: number, y: number, inset: number): [Point, Point, Point, Point] {
  const a = graph.nodes[edge.a];
  const b = graph.nodes[edge.b];
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const len = Math.hypot(dx, dz) || 1;
  const ux = dx / len;
  const uz = dz / len;
  // Pull each end in by the inset so a junction is not two roads crossing.
  const ax = a.x + ux * inset;
  const az = a.z + uz * inset;
  const bx = b.x - ux * inset;
  const bz = b.z - uz * inset;
  const nx = -uz;
  const nz = ux;
  const half = width / 2;
  return [
    { x: ax + nx * half, z: az + nz * half },
    { x: ax - nx * half, z: az - nz * half },
    { x: bx - nx * half, z: bz - nz * half },
    { x: bx + nx * half, z: bz + nz * half },
  ];
}

/** Building height ranges per district: downtown tall and tight, suburbs low. */
function heightRange(id: DistrictId): [number, number] {
  if (id === "manshiya" || id === "raml") return [15, 24];
  if (id === "anfushi" || id === "komeldikka" || id === "karmouz") return [12, 19];
  if (id === "shatbi" || id === "stanley") return [13, 21];
  if (id === "sidibishr") return [11, 17];
  return [9, 14];
}

export function buildDistrictChunk(
  graph: CityGraph,
  districtId: DistrictId,
  options: BuildOptions = {},
): BuiltChunk {
  const district = graph.districts.find((d) => d.id === districtId) as CityDistrict;
  const edges = graph.edges.filter((e) => e.district === districtId);
  const quality = options.quality ?? "high";
  const group = new THREE.Group();
  group.name = `district-${districtId}`;
  const rand = seeded(hash(districtId));
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];
  let triangles = 0;

  const add = (mesh: THREE.Mesh, tris: number): THREE.Mesh => {
    group.add(mesh);
    triangles += tris;
    return mesh;
  };

  // --- carriageways -------------------------------------------------------
  const road = new MeshBuilder();
  for (const e of edges) {
    const w = ROAD_WIDTH[e.street];
    const [p0, p1, p2, p3] = edgeGeometry(e, graph, w, 0, 0);
    const v = e.length / 9;
    // A hair of height per edge keeps two overlapping junction quads from
    // fighting over the same depth.
    const y = (e.id % 5) * 0.002;
    road.quad([p0.x, y, p0.z], [p1.x, y, p1.z], [p2.x, y, p2.z], [p3.x, y, p3.z], [0, 1, 0], [0, 0, 1, v]);
  }
  // Tyre wear: two darker bands where the wheels run, and the odd repair patch.
  const wear = new MeshBuilder();
  for (const e of edges) {
    const w = ROAD_WIDTH[e.street];
    for (const lane of [-1, 1] as const) {
      const [p0, p1, p2, p3] = edgeGeometry(e, graph, 2.4, 0, 0);
      const a = graph.nodes[e.a];
      const b = graph.nodes[e.b];
      const len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      const nx = -(b.z - a.z) / len;
      const nz = (b.x - a.x) / len;
      const off = lane * (w / 4);
      wear.quad(
        [p0.x + nx * off, 0.008, p0.z + nz * off],
        [p1.x + nx * off, 0.008, p1.z + nz * off],
        [p2.x + nx * off, 0.008, p2.z + nz * off],
        [p3.x + nx * off, 0.008, p3.z + nz * off],
        [0, 1, 0],
        [0, 0, 1, 1],
      );
    }
  }
  if (!wear.empty) {
    const material = new THREE.MeshLambertMaterial({ color: 0x66696c });
    materials.push(material);
    const geometry = wear.geometry();
    geometries.push(geometry);
    add(new THREE.Mesh(geometry, material), wear.triangles);
  }

  if (!road.empty) {
    const material = new THREE.MeshLambertMaterial({ color: 0x7b7e81 });
    materials.push(material);
    const geometry = road.geometry();
    geometries.push(geometry);
    add(new THREE.Mesh(geometry, material), road.triangles);
  }

  // --- markings: the dashes down the middle of every street ----------------
  const marks = new MeshBuilder();
  for (const e of edges) {
    const a = graph.nodes[e.a];
    const b = graph.nodes[e.b];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len = Math.hypot(dx, dz) || 1;
    const ux = dx / len;
    const uz = dz / len;
    const nx = -uz;
    const nz = ux;
    for (let d = 4; d < len - 4; d += 9) {
      const cx = a.x + ux * d;
      const cz = a.z + uz * d;
      const hx = ux * 1.6;
      const hz = uz * 1.6;
      const mx = nx * LANE_MARK;
      const mz = nz * LANE_MARK;
      marks.quad(
        [cx - hx + mx, 0.03, cz - hz + mz],
        [cx - hx - mx, 0.03, cz - hz - mz],
        [cx + hx - mx, 0.03, cz + hz - mz],
        [cx + hx + mx, 0.03, cz + hz + mz],
        [0, 1, 0],
        [0, 0, 1, 1],
      );
    }
  }
  if (!marks.empty) {
    const material = new THREE.MeshBasicMaterial({ color: 0xe8e2d2 });
    materials.push(material);
    const geometry = marks.geometry();
    geometries.push(geometry);
    add(new THREE.Mesh(geometry, material), marks.triangles);
  }

  // --- kerbs and pavements -------------------------------------------------
  const kerb = new MeshBuilder();
  for (const e of edges) {
    const w = ROAD_WIDTH[e.street];
    for (const side of [1, -1] as const) {
      const [p0, p1, p2, p3] = edgeGeometry(e, graph, w, 0, w * 0.5 + PAVEMENT);
      // The two long sides of the carriageway are p0-p3 and p1-p2.
      const inner0 = side === 1 ? p0 : p1;
      const inner1 = side === 1 ? p3 : p2;
      const ox = (inner0.x - inner1.x) === 0 && (inner0.z - inner1.z) === 0 ? 0 : 0;
      void ox;
      const a = graph.nodes[e.a];
      const b = graph.nodes[e.b];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const len = Math.hypot(dx, dz) || 1;
      const nx = (-dz / len) * side;
      const nz = (dx / len) * side;
      const x0 = inner0.x;
      const z0 = inner0.z;
      const x1 = inner1.x;
      const z1 = inner1.z;
      // Kerb face.
      kerb.quad(
        [x0, 0, z0],
        [x1, 0, z1],
        [x1, 0.16, z1],
        [x0, 0.16, z0],
        [nx, 0, nz],
        [0, 0, 1, 1],
      );
      // Pavement, sloping away from the road.
      const px0 = x0 + nx * PAVEMENT;
      const pz0 = z0 + nz * PAVEMENT;
      const px1 = x1 + nx * PAVEMENT;
      const pz1 = z1 + nz * PAVEMENT;
      kerb.quad(
        [x0, 0.16, z0],
        [x1, 0.16, z1],
        [px1, 0.16, pz1],
        [px0, 0.16, pz0],
        [0, 1, 0],
        [0, 0, 1, 1],
      );
    }
  }
  if (!kerb.empty) {
    const material = new THREE.MeshLambertMaterial({ color: 0xc9bda6, side: THREE.DoubleSide });
    materials.push(material);
    const geometry = kerb.geometry();
    geometries.push(geometry);
    add(new THREE.Mesh(geometry, material), kerb.triangles);
  }

  // --- buildings: one instanced box for the whole district ------------------
  const [low, high] = heightRange(districtId);
  type Lot = { x: number; z: number; w: number; d: number; h: number; rot: number; fx: number; fz: number };
  const lots: Lot[] = [];
  const taken = new Set<string>();
  const claim = (x: number, z: number, w: number, d: number): boolean => {
    const cells: string[] = [];
    for (let i = -1; i <= 1; i += 1) {
      for (let j = -1; j <= 1; j += 1) {
        cells.push(`${Math.round((x + (i * w) / 2) / 7)}|${Math.round((z + (j * d) / 2) / 7)}`);
      }
    }
    if (cells.some((c) => taken.has(c))) return false;
    for (const c of cells) taken.add(c);
    return true;
  };

  // A building on both sides of every street: that is what makes a canyon
  // rather than a field with blocks in it.
  for (const e of edges) {
    const a = graph.nodes[e.a];
    const b = graph.nodes[e.b];
    const len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    const ux = (b.x - a.x) / len;
    const uz = (b.z - a.z) / len;
    const nx = -uz;
    const nz = ux;
    const front = ROAD_WIDTH[e.street] / 2 + PAVEMENT + 0.4;
    for (const side of [1, -1] as const) {
      let along = 2;
      while (along < len - 2 && lots.length < 900) {
        const frontage = 7 + rand() * 8;
        const depth = 9 + rand() * 9;
        const h = low + rand() * (high - low);
        const cx = a.x + ux * (along + frontage / 2) + nx * side * (front + depth / 2);
        const cz = a.z + uz * (along + frontage / 2) + nz * side * (front + depth / 2);
        const inside =
          cx > district.box.x0 + 2 && cx < district.box.x1 - 2 && cz > district.box.z0 + 2 && cz < district.box.z1 - 2;
        const offCoast = district.box.z0 !== 0 || cz > coastZ(cx) + 6;
        if (inside && offCoast && claim(cx, cz, frontage, depth)) {
          lots.push({ x: cx, z: cz, w: frontage, d: depth, h, rot: Math.atan2(uz, ux), fx: -nx * side, fz: -nz * side });
        }
        along += frontage + 1.4;
      }
    }
  }
  if (lots.length) {
    const box = new THREE.BoxGeometry(1, 1, 1);
    box.translate(0, 0.5, 0);
    geometries.push(box);
    const facade = createFacadeTexture();
    facade.repeat.set(1, 1);
    textures.push(facade);
    const material = new THREE.MeshLambertMaterial({ map: facade });
    materials.push(material);
    const mesh = new THREE.InstancedMesh(box, material, lots.length);
    const matrix = new THREE.Matrix4();
    const quat = new THREE.Quaternion();
    const pos = new THREE.Vector3();
    const scale = new THREE.Vector3();
    const colour = new THREE.Color();
    const up = new THREE.Vector3(0, 1, 0);
    lots.forEach((lot, i) => {
      pos.set(lot.x, 0, lot.z);
      quat.setFromAxisAngle(up, -lot.rot);
      scale.set(lot.w, lot.h, lot.d);
      matrix.compose(pos, quat, scale);
      mesh.setMatrixAt(i, matrix);
      colour.setHex(PALETTE[Math.floor(rand() * PALETTE.length)]);
      const shade = 0.9 + rand() * 0.2;
      colour.multiplyScalar(shade);
      mesh.setColorAt(i, colour);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    add(mesh, lots.length * 12);
  }


  // --- props: what makes a wall an Alexandria wall --------------------------
  const balconies: Array<{ x: number; z: number; y: number; rot: number; tint: number }> = [];
  const awnings: Array<{ x: number; z: number; y: number; rot: number; tint: number }> = [];
  const dishes: Array<{ x: number; z: number; y: number; rot: number }> = [];
  const laundry: Array<{ x: number; z: number; y: number; rot: number; tint: number }> = [];
  // One buffer for every prop in the district, so props cost one draw call.
  const props = new MeshBuilder();
  for (const lot of lots) {
    const floors = Math.max(2, Math.floor(lot.h / 3.2));
    const frontX = lot.fx;
    const frontZ = lot.fz;
    const sideX = -frontZ;
    const sideZ = frontX;
    for (let f = 1; f < floors; f += 1) {
      if (rand() > 0.28) continue;
      const y = f * 3.2;
      const along = (rand() - 0.5) * Math.max(0, lot.w - 2.8);
      const bx = lot.x + frontX * (lot.d / 2 + 0.55) + sideX * along;
      const bz = lot.z + frontZ * (lot.d / 2 + 0.55) + sideZ * along;
      const rot = Math.atan2(frontZ, frontX);
      balconies.push({ x: bx, z: bz, y, rot, tint: rand() });
      if (rand() > 0.62) laundry.push({ x: bx, z: bz, y: y + 0.55, rot, tint: rand() });
    }
    if (lot.h > 8 && rand() > 0.55) {
      dishes.push({
        x: lot.x + sideX * (rand() - 0.5) * lot.w * 0.5 + frontX * lot.d * 0.1,
        z: lot.z + sideZ * (rand() - 0.5) * lot.w * 0.5 + frontZ * lot.d * 0.1,
        y: lot.h + 0.2,
        rot: Math.atan2(frontZ, frontX),
      });
    }
    // An awning over the shop at street level, on most buildings.
    if (rand() > 0.35) {
      awnings.push({
        x: lot.x + frontX * (lot.d / 2 + 0.9),
        z: lot.z + frontZ * (lot.d / 2 + 0.9),
        y: 3.0,
        rot: Math.atan2(frontZ, frontX),
        tint: rand(),
      });
    }
  }

  const instanced = (
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    list: Array<{ x: number; z: number; y: number; rot: number }>,
    tris: number,
    tinted: boolean,
  ): void => {
    if (!list.length) return;
    geometries.push(geometry);
    materials.push(material);
    const mesh = new THREE.InstancedMesh(geometry, material, list.length);
    const matrix = new THREE.Matrix4();
    const quat = new THREE.Quaternion();
    const pos = new THREE.Vector3();
    const scale = new THREE.Vector3(1, 1, 1);
    const up = new THREE.Vector3(0, 1, 0);
    const colour = new THREE.Color();
    list.forEach((item, i) => {
      pos.set(item.x, item.y, item.z);
      quat.setFromAxisAngle(up, -item.rot);
      matrix.compose(pos, quat, scale);
      mesh.setMatrixAt(i, matrix);
      if (tinted) {
        const tint = (item as { tint?: number }).tint ?? 0.5;
        colour.setHex(PROP_COLOURS[Math.floor(tint * PROP_COLOURS.length) % PROP_COLOURS.length]);
        mesh.setColorAt(i, colour);
      }
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    add(mesh, list.length * tris);
  };

  // Balcony: a slab and three rail bars, eight triangles each.
  {
    const balcony = new MeshBuilder();
    // Slab with thickness: from the street you look at the soffit, and a slab
    // drawn as one flat plane vanishes.
    const T = 0.18;
    balcony.quad([-1.3, 0, -0.5], [1.3, 0, -0.5], [1.3, 0, 0.5], [-1.3, 0, 0.5], [0, 1, 0], [0, 0, 1, 1]);
    balcony.quad([-1.3, -T, 0.5], [1.3, -T, 0.5], [1.3, -T, -0.5], [-1.3, -T, -0.5], [0, -1, 0], [0, 0, 1, 1]);
    balcony.quad([-1.3, -T, 0.5], [1.3, -T, 0.5], [1.3, 0, 0.5], [-1.3, 0, 0.5], [0, 0, 1], [0, 0, 1, 1]);
    balcony.quad([-1.3, 0.85, -0.5], [1.3, 0.85, -0.5], [1.3, 1.0, -0.5], [-1.3, 1.0, -0.5], [0, 0, -1], [0, 0, 1, 1]);
    for (const x of [-1.2, 0, 1.2]) {
      balcony.quad([x - 0.04, 0, -0.5], [x + 0.04, 0, -0.5], [x + 0.04, 1.0, -0.5], [x - 0.04, 1.0, -0.5], [0, 0, -1], [0, 0, 1, 1]);
    }
    for (const item of balconies) props.stamp(balcony, item.x, item.y, item.z, -item.rot, 0x9a9184);
  }
  // Laundry: a bright cloth over the rail.
  {
    const cloth = new MeshBuilder();
    cloth.quad([-0.9, -0.6, 0], [0.9, -0.6, 0], [0.9, 0, 0], [-0.9, 0, 0], [0, 0, -1], [0, 0, 1, 1]);
    for (const item of laundry) {
      const tint = PROP_COLOURS[Math.floor(item.tint * PROP_COLOURS.length) % PROP_COLOURS.length];
      props.stamp(cloth, item.x, item.y, item.z, -item.rot, tint);
    }
  }
  // Awning: one slanted canvas over the shopfront.
  {
    const awning = new MeshBuilder();
    awning.quad([-1.9, 0, 0], [1.9, 0, 0], [1.9, -0.9, 1.5], [-1.9, -0.9, 1.5], [0, 0.7, -0.7], [0, 0, 1, 1]);
    for (const item of awnings) {
      const tint = PROP_COLOURS[Math.floor(item.tint * PROP_COLOURS.length) % PROP_COLOURS.length];
      props.stamp(awning, item.x, item.y, item.z, -item.rot, tint);
    }
  }
  // Satellite dish on the roof.
  {
    const dish = new MeshBuilder();
    const segments = 4;
    for (let i = 0; i < segments; i += 1) {
      const a0 = (i / segments) * Math.PI * 2;
      const a1 = ((i + 1) / segments) * Math.PI * 2;
      dish.face(
        [0, 0, 0],
        [Math.cos(a0) * 0.55, Math.sin(a0) * 0.55, 0],
        [Math.cos(a1) * 0.55, Math.sin(a1) * 0.55, 0],
        [Math.cos(a1) * 0.55, Math.sin(a1) * 0.55, 0],
        [0, 0, 1],
      );
    }
    for (const item of dishes) props.stamp(dish, item.x, item.y, item.z, -item.rot, 0xd9d5cc);
  }

  // --- the tram: rails down one whole street, one car on them ---------------
  // The line is chosen from the whole graph, not from this district, so the
  // rails run through the districts as one street instead of stopping at each
  // boundary, and only one car exists on it.
  {
    const rows = new Map<number, CityEdge[]>();
    for (const e of graph.edges) {
      if (e.street === "corniche") continue;
      if (Math.abs(Math.sin((e.heading * Math.PI) / 180)) > 0.35) continue;
      const key = Math.round(graph.nodes[e.a].z / 3);
      const list = rows.get(key) ?? [];
      list.push(e);
      rows.set(key, list);
    }
    let line: CityEdge[] = [];
    let bestLength = 0;
    for (const list of rows.values()) {
      // The line has to pass through the district the player starts in, or the
      // tram is a rumour on the far side of the city.
      if (!list.some((e) => e.district === START_DISTRICT)) continue;
      const total = list.reduce((n, e) => n + e.length, 0);
      if (total > bestLength) {
        bestLength = total;
        line = list;
      }
    }
    const mine = line.filter((e) => e.district === districtId);
    if (bestLength > 90 && mine.length > 0) {
      const rails = new MeshBuilder();
      const bed = new MeshBuilder();
      for (const e of mine) {
        const a = graph.nodes[e.a];
        const b = graph.nodes[e.b];
        const len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
        const ux = (b.x - a.x) / len;
        const uz = (b.z - a.z) / len;
        const nx = -uz;
        const nz = ux;
        // The track bed is what reads from far down the street; the two steel
        // lines are what read when the tram is close.
        const bw = 1.35;
        bed.quad(
          [a.x - nx * bw, 0.012, a.z - nz * bw],
          [b.x - nx * bw, 0.012, b.z - nz * bw],
          [b.x + nx * bw, 0.012, b.z + nz * bw],
          [a.x + nx * bw, 0.012, a.z + nz * bw],
          [0, 1, 0],
          [0, 0, 1, 1],
        );
        for (const side of [-0.75, 0.75]) {
          // The rail runs along the street, so its width goes across it.
          const x0 = a.x + nx * side;
          const z0 = a.z + nz * side;
          const x1 = b.x + nx * side;
          const z1 = b.z + nz * side;
          const w = 0.18;
          rails.quad(
            [x0 - nx * w, 0.035, z0 - nz * w],
            [x1 - nx * w, 0.035, z1 - nz * w],
            [x1 + nx * w, 0.035, z1 + nz * w],
            [x0 + nx * w, 0.035, z0 + nz * w],
            [0, 1, 0],
            [0, 0, 1, 1],
          );
        }
      }
      props.stamp(bed, 0, 0, 0, 0, 0x3c3f43);
      props.stamp(rails, 0, 0, 0, 0, 0xcdd2d6);

      // One car, on the longest stretch of the line in the start district.
      const longest = line
        .filter((e) => e.district === START_DISTRICT)
        .sort((a, b) => b.length - a.length)[0];
      if (longest && longest.district === districtId) {
        const a = graph.nodes[longest.a];
        const b = graph.nodes[longest.b];
        const len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
        const ux = (b.x - a.x) / len;
        const uz = (b.z - a.z) / len;
        const cx2 = a.x + (b.x - a.x) * 0.5;
        const cz2 = a.z + (b.z - a.z) * 0.5;
        const yaw = -Math.atan2(uz, ux) + Math.PI / 2;
        // Skirt, body, window band, roof: four boxes are enough for a tram to
        // read as a tram from the road, and the band is what does it. They are
        // stamped into the prop buffer, so the car costs no draw call of its own.
        const parts: Array<[MeshBuilder, number, number]> = [
          [boxBuilder(2.5, 0.55, 13.4, 0), 0x2b2f33, 0],
          [boxBuilder(2.6, 2.4, 13.5, 0.55), 0xe8e0c8, 0],
          [boxBuilder(2.62, 0.85, 13.52, 1.95), 0x263840, 0],
          [boxBuilder(2.5, 0.3, 13.2, 3.05), 0x2f5f7a, 0],
        ];
        for (const [part, color] of parts) props.stamp(part, cx2, 0, cz2, yaw, color);
        group.userData.tram = { x: cx2, z: cz2 };
      }
    }
  }

  // --- lamps: one instanced draw down the streets ---------------------------
  if (quality === "high") {
    const pole = new MeshBuilder();
    const h = 7.2;
    pole.quad([-0.09, 0, -0.09], [0.09, 0, -0.09], [0.09, h, -0.09], [-0.09, h, -0.09], [0, 0, -1], [0, 0, 1, 1]);
    pole.quad([-0.09, 0, 0.09], [0.09, 0, 0.09], [0.09, h, 0.09], [-0.09, h, 0.09], [0, 0, 1], [0, 0, 1, 1]);
    pole.quad([-0.6, h, -0.18], [0.6, h, -0.18], [0.6, h, 0.18], [-0.6, h, 0.18], [0, -1, 0], [0, 0, 1, 1]);
    const poleGeometry = pole.geometry();
    geometries.push(poleGeometry);
    const material = new THREE.MeshLambertMaterial({ color: 0x4a5258 });
    materials.push(material);
    const spots: Array<{ x: number; z: number; rot: number }> = [];
    for (const e of edges) {
      if (e.street === "street" && rand() > 0.55) continue;
      const a = graph.nodes[e.a];
      const b = graph.nodes[e.b];
      const len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      const ux = (b.x - a.x) / len;
      const uz = (b.z - a.z) / len;
      const nx = -uz;
      const nz = ux;
      const side = rand() > 0.5 ? 1 : -1;
      for (let d = 12; d < len - 6; d += 34) {
        const w = ROAD_WIDTH[e.street] / 2 + 1.6;
        spots.push({ x: a.x + ux * d + nx * w * side, z: a.z + uz * d + nz * w * side, rot: Math.atan2(uz, ux) });
      }
    }
    if (spots.length) {
      const mesh = new THREE.InstancedMesh(poleGeometry, material, spots.length);
      const matrix = new THREE.Matrix4();
      const quat = new THREE.Quaternion();
      const pos = new THREE.Vector3();
      const scale = new THREE.Vector3(1, 1, 1);
      spots.forEach((s, i) => {
        pos.set(s.x, 0.16, s.z);
        quat.setFromAxisAngle(new THREE.Vector3(0, 1, 0), -s.rot);
        matrix.compose(pos, quat, scale);
        mesh.setMatrixAt(i, matrix);
      });
      mesh.instanceMatrix.needsUpdate = true;
      add(mesh, spots.length * 4);
    }
  }

  // --- parked cars: two instanced draws -------------------------------------
  const parked: Array<{ x: number; z: number; rot: number; tint: number }> = [];
  for (const e of edges) {
    const a = graph.nodes[e.a];
    const b = graph.nodes[e.b];
    const len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    if (len < 30) continue;
    const ux = (b.x - a.x) / len;
    const uz = (b.z - a.z) / len;
    const nx = -uz;
    const nz = ux;
    for (let d = 12; d < len - 10; d += 12) {
      if (rand() > 0.32) continue;
      const px0 = a.x + ux * d + nx * (ROAD_WIDTH[e.street] / 2 - 1.25) * 1;
      void px0;
      const side = rand() > 0.5 ? 1 : -1;
      const w = ROAD_WIDTH[e.street] / 2 - 1.25;
      const px = a.x + ux * d + nx * w * side;
      const pz = a.z + uz * d + nz * w * side;
      const clear = options.clearAround;
      if (clear && Math.hypot(px - clear.x, pz - clear.z) < clear.radius) continue;
      parked.push({
        x: px,
        z: pz,
        // The body's long axis is z, so a car parked along the street turns a quarter turn.
        rot: Math.atan2(uz, ux) + Math.PI / 2 + (rand() > 0.5 ? Math.PI : 0),
        tint: rand(),
      });
    }
  }
  if (parked.length) {
    // A car is a tapered body, a glass house narrower than it, a roof in the
    // body's colour and four wheels standing it off the road.
    const body = carBodyBuilder(1.86, 1.72, 0.62, 4.3, 0.4);
    const glass = boxBuilder(1.58, 0.4, 2.45, 1.02);
    const roof = boxBuilder(1.52, 0.08, 2.45, 1.42);
    const wheels = [wheelBuilder(-1, -1), wheelBuilder(1, -1), wheelBuilder(-1, 1), wheelBuilder(1, 1)];
    const palette = [0xd8d2c4, 0x9fb8c4, 0xc9a6a6, 0x8fa48c, 0xd9c48a];
    for (const car of parked) {
      const tint = palette[Math.floor(car.tint * palette.length) % palette.length];
      props.stamp(body, car.x, 0, car.z, -car.rot, tint);
      props.stamp(glass, car.x, 0, car.z, -car.rot, 0x1f2c33);
      props.stamp(roof, car.x, 0, car.z, -car.rot, tint);
      for (const wheel of wheels) props.stamp(wheel, car.x, 0, car.z, -car.rot, 0x1b1e21);
    }
  }

  // --- palms on the sea front ----------------------------------------------
  if (district.box.z0 === 0) {
    const trunk = new THREE.CylinderGeometry(0.24, 0.34, 6.4, 5);
    trunk.translate(0, 3.2, 0);
    const crown = new THREE.ConeGeometry(2.1, 2.6, 7, 1, true);
    crown.translate(0, 7.1, 0);
    geometries.push(trunk, crown);
    const trunkMaterial = new THREE.MeshLambertMaterial({ color: 0x8a6a44 });
    const crownMaterial = new THREE.MeshLambertMaterial({ color: 0x2f6f3f, side: THREE.DoubleSide });
    materials.push(trunkMaterial, crownMaterial);
    const spots: Array<{ x: number; z: number }> = [];
    for (let x = district.box.x0 + 20; x < district.box.x1 - 10; x += 26) {
      spots.push({ x, z: coastZ(x) + 8 });
    }
    if (spots.length) {
      const trunkMesh = new THREE.InstancedMesh(trunk, trunkMaterial, spots.length);
      const crownMesh = new THREE.InstancedMesh(crown, crownMaterial, spots.length);
      const matrix = new THREE.Matrix4();
      spots.forEach((s, i) => {
        matrix.makeTranslation(s.x, 0, s.z);
        trunkMesh.setMatrixAt(i, matrix);
        crownMesh.setMatrixAt(i, matrix);
      });
      trunkMesh.instanceMatrix.needsUpdate = true;
      crownMesh.instanceMatrix.needsUpdate = true;
      add(trunkMesh, spots.length * 30);
      add(crownMesh, spots.length * 14);
    }

    // The water and the sand: two quads per coastal district.
    const seaTexture = createSeaTexture();
    textures.push(seaTexture);
    const seaMaterial = new THREE.MeshLambertMaterial({ map: seaTexture });
    materials.push(seaMaterial);
    const sea = new THREE.PlaneGeometry(district.box.x1 - district.box.x0 + 60, 420);
    sea.rotateX(-Math.PI / 2);
    geometries.push(sea);
    const seaMesh = new THREE.Mesh(sea, seaMaterial);
    seaMesh.position.set((district.box.x0 + district.box.x1) / 2, -0.45, coastZ((district.box.x0 + district.box.x1) / 2) - 210);
    add(seaMesh, 2);

    const sand = new MeshBuilder();
    for (let x = district.box.x0; x < district.box.x1; x += 40) {
      const x1 = Math.min(district.box.x1, x + 40);
      const z0 = coastZ(x) - 14;
      const z1 = coastZ(x + 40) - 14;
      const z2 = coastZ(x + 40) + 0.5;
      const z3 = coastZ(x) + 0.5;
      sand.quad([x, -0.05, z0], [x1, -0.05, z1], [x1, -0.05, z2], [x, -0.05, z3], [0, 1, 0], [0, 0, 1, 1]);
    }
    if (!sand.empty) {
      const material = new THREE.MeshLambertMaterial({ color: 0xd9c9a3 });
      materials.push(material);
      const geometry = sand.geometry();
      geometries.push(geometry);
      add(new THREE.Mesh(geometry, material), sand.triangles);
    }
  }

  // --- every prop in the district in one draw ------------------------------
  // Stamped last, because the cars, the tram and the rails are all stamped
  // into this buffer as their own sections run.
  group.userData.counts = {
    balconies: balconies.length,
    awnings: awnings.length,
    dishes: dishes.length,
    laundry: laundry.length,
    parked: parked.length,
    propTriangles: props.triangles,
  };
  if (!props.empty) {
    const material = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    materials.push(material);
    const geometry = props.geometry();
    geometries.push(geometry);
    add(new THREE.Mesh(geometry, material), props.triangles);
  }

  group.userData.lots = lots.length;
  const cost: ChunkCost = { draws: group.children.length, triangles, textures: textures.length };

  return {
    id: districtId,
    group,
    cost,
    dispose: () => {
      for (const geometry of geometries) geometry.dispose();
      for (const material of materials) material.dispose();
      for (const texture of textures) texture.dispose();
      group.clear();
    },
  };
}
