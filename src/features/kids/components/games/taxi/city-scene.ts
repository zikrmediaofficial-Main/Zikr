import * as THREE from "three";

import { coastZ, type CityDistrict, type CityEdge, type CityGraph, type DistrictId, type LandmarkKind } from "./city-graph";
import { createSeaTexture } from "./taxi-art";
import { ChunkStreamer } from "./city-stream";

/**
 * A facade the instance colour can tint. The wall is near-white so a pastel
 * instance colour comes through, the windows are dark, every floor has a sill
 * line, and the bottom eighth is grime, which every street in Alexandria has.
 */
/**
 * One palm frond, on a transparent card: a rib with leaflets either side, pale
 * at the tip. Eight of these on a bent trunk is the silhouette everyone knows.
 */
function createFrondTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 64;
  const context = canvas.getContext("2d") as CanvasRenderingContext2D;
  context.clearRect(0, 0, 64, 64);
  for (let i = 0; i < 16; i += 1) {
    const x = 6 + i * 3.4;
    const spread = 26 * Math.sin((Math.PI * (x - 4)) / 60);
    context.strokeStyle = i % 2 === 0 ? "#3d7a3c" : "#4c8f45";
    context.lineWidth = 2.2;
    context.beginPath();
    context.moveTo(x, 32);
    context.lineTo(x + 9, 32 - spread);
    context.stroke();
    context.beginPath();
    context.moveTo(x, 32);
    context.lineTo(x + 9, 32 + spread);
    context.stroke();
  }
  context.strokeStyle = "#5b8a3e";
  context.lineWidth = 2.6;
  context.beginPath();
  context.moveTo(2, 32);
  context.lineTo(62, 32);
  context.stroke();
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/**
 * A facade, drawn rather than generated from a box.
 *
 * Flat colour is what made the city read as a blockout, so each variant is a
 * real wall: plaster with its staining, an arched window with a frame and
 * shutters half closed, a sill with the dirt that runs off it, an
 * air-conditioning box, a satellite dish, and a shopfront band along the bottom
 * with a fascia and a steel shutter. The geometry stays a box and the wall reads
 * as a building.
 *
 * A normal map is derived from the same drawing, so the reveals and the frames
 * catch the sun instead of lying flat.
 */
function createFacade(variant: number): { map: THREE.CanvasTexture; normal: THREE.CanvasTexture } {
  const W = 512;
  const H = 512;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const c = canvas.getContext("2d") as CanvasRenderingContext2D;
  const base = ["#e8dfc9", "#d9c9a4", "#c9a15a", "#b98a6a", "#a9bfa4", "#cfbfa2"][variant % 6];
  const trim = ["#f3ecda", "#e8dcc2", "#d8b878", "#c99a7c", "#bcd0b6", "#ddcfb4"][variant % 6];
  c.fillStyle = base;
  c.fillRect(0, 0, W, H);

  for (let i = 0; i < 900; i += 1) {
    const x = Math.random() * W;
    const y = Math.random() * H;
    const r = 2 + Math.random() * 16;
    c.fillStyle = `rgba(${Math.floor(90 + Math.random() * 60)},${Math.floor(80 + Math.random() * 50)},${Math.floor(60 + Math.random() * 40)},${0.02 + Math.random() * 0.04})`;
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.fill();
  }
  for (let i = 0; i < 26; i += 1) {
    const x = Math.random() * W;
    const w = 6 + Math.random() * 26;
    const h = 60 + Math.random() * 260;
    const top = Math.random() * (H - h);
    const g = c.createLinearGradient(0, top, 0, top + h);
    g.addColorStop(0, "rgba(70,58,42,0.16)");
    g.addColorStop(1, "rgba(70,58,42,0)");
    c.fillStyle = g;
    c.fillRect(x, top, w, h);
  }

  const bandTop = H - 104;
  // A lit shopfront, not a black band. At 2.5 m the ground floor is what the
  // driver actually looks at, and a dark strip along the bottom of every
  // building is the difference between a street and a row of slabs.
  c.fillStyle = "#5a4f42";
  c.fillRect(0, bandTop, W, 104);
  c.fillStyle = trim;
  c.fillRect(0, bandTop, W, 22);
  c.fillStyle = "rgba(30,24,18,0.25)";
  c.fillRect(0, bandTop + 20, W, 4);
  for (let i = 0; i < 4; i += 1) {
    const x = 8 + i * 128;
    const shuttered = (i + variant) % 4 === 0;
    if (shuttered) {
      c.fillStyle = "#6d6a62";
      c.fillRect(x, bandTop + 26, 112, 70);
      for (let y = bandTop + 30; y < bandTop + 96; y += 6) {
        c.fillStyle = "rgba(40,38,34,0.35)";
        c.fillRect(x, y, 112, 2);
      }
    } else {
      // Glass with a shop lit behind it: a warm gradient, goods on the shelf
      // line, and a door at one end.
      const glow = c.createLinearGradient(0, bandTop + 26, 0, bandTop + 96);
      glow.addColorStop(0, "#f4dda6");
      glow.addColorStop(0.55, "#e2bd7e");
      glow.addColorStop(1, "#a9884f");
      c.fillStyle = glow;
      c.fillRect(x, bandTop + 26, 112, 70);
      c.fillStyle = "rgba(60,44,28,0.5)";
      c.fillRect(x + 6, bandTop + 74, 100, 6);
      for (let g = 0; g < 5; g += 1) {
        c.fillStyle = `rgba(${90 + g * 18},${60 + g * 12},${40 + g * 8},0.45)`;
        c.fillRect(x + 10 + g * 18, bandTop + 56 + (g % 2) * 4, 14, 18);
      }
      c.fillStyle = "rgba(255,255,255,0.22)";
      c.fillRect(x + 4, bandTop + 30, 44, 10);
      c.fillStyle = "rgba(20,18,16,0.45)";
      c.fillRect(x + 54, bandTop + 26, 5, 70);
    }
  }

  // The sign over the shop, painted on the fascia: a colour band and a row of
  // letter shapes, which at this distance is what a sign reads as.
  const signColours = ["#c8452f", "#2f6f8f", "#d8a12a", "#3f7d52"];
  for (let i = 0; i < 4; i += 1) {
    const x = 8 + i * 128;
    c.fillStyle = signColours[(i + variant) % signColours.length];
    c.fillRect(x, bandTop + 2, 112, 20);
    c.fillStyle = "rgba(248,242,226,0.86)";
    for (let l = 0; l < 7; l += 1) {
      const lx = x + 8 + l * 14;
      c.fillRect(lx, bandTop + 8, 8, 3);
      c.fillRect(lx, bandTop + 13, 8, 2);
    }
  }

  const floorH = bandTop / 4;
  for (let f = 0; f < 4; f += 1) {
    const top = f * floorH;
    const sillY = top + floorH * 0.62;
    c.fillStyle = "rgba(120,105,84,0.28)";
    c.fillRect(0, top + floorH - 4, W, 3);
    for (let col = 0; col < 3; col += 1) {
      const wx = 42 + col * 148;
      const ww = 78;
      const wh = floorH * 0.52;
      const wy = top + floorH * 0.16;
      c.fillStyle = "rgba(60,50,38,0.35)";
      c.fillRect(wx - 5, wy - 5, ww + 10, wh + 10);
      c.fillStyle = "#2f4147";
      c.fillRect(wx, wy + 14, ww, wh - 14);
      c.beginPath();
      c.arc(wx + ww / 2, wy + 14, ww / 2, Math.PI, 0);
      c.fill();
      c.strokeStyle = trim;
      c.lineWidth = 4;
      c.beginPath();
      c.arc(wx + ww / 2, wy + 14, ww / 2 - 2, Math.PI, 0);
      c.stroke();
      c.strokeRect(wx + 2, wy + 14, ww - 4, wh - 16);
      c.beginPath();
      c.moveTo(wx + ww / 2, wy + 2);
      c.lineTo(wx + ww / 2, wy + wh);
      c.moveTo(wx, wy + wh * 0.55);
      c.lineTo(wx + ww, wy + wh * 0.55);
      c.stroke();
      if ((f + col + variant) % 3 !== 0) {
        c.fillStyle = "rgba(96,74,48,0.92)";
        c.fillRect(wx - 18, wy + 6, 16, wh - 4);
        c.fillStyle = "rgba(96,74,48,0.7)";
        c.fillRect(wx + ww + 2, wy + 6, 16, ((wh - 4) * (((f + col) % 2) + 1)) / 2);
      }
      c.fillStyle = trim;
      c.fillRect(wx - 8, wy + wh, ww + 16, 6);
      const dirt = c.createLinearGradient(0, wy + wh + 6, 0, wy + wh + 30);
      dirt.addColorStop(0, "rgba(70,58,42,0.30)");
      dirt.addColorStop(1, "rgba(70,58,42,0)");
      c.fillStyle = dirt;
      c.fillRect(wx - 8, wy + wh + 6, ww + 16, 24);
      if ((f * 3 + col + variant) % 3 === 0) {
        const ax = wx + ww - 26;
        const ay = sillY + 6;
        c.fillStyle = "#b9b6ad";
        c.fillRect(ax, ay, 34, 22);
        c.fillStyle = "rgba(60,60,58,0.5)";
        for (let k = 0; k < 4; k += 1) c.fillRect(ax + 3, ay + 4 + k * 5, 28, 2);
        c.fillStyle = "rgba(30,28,24,0.35)";
        c.fillRect(ax + 2, ay + 22, 30, 4);
      }
    }
    if ((f + variant) % 2 === 0) {
      const railY = top + floorH * 0.72;
      c.fillStyle = "rgba(38,34,30,0.75)";
      c.fillRect(0, railY, W, 3);
      c.fillRect(0, railY + 26, W, 4);
      for (let x = 4; x < W; x += 11) c.fillRect(x, railY, 2, 26);
    }
  }

  if (variant % 2 === 0) {
    c.fillStyle = "#cfd2cf";
    c.beginPath();
    c.ellipse(430, 42, 26, 20, -0.4, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = "rgba(60,60,60,0.5)";
    c.beginPath();
    c.ellipse(430, 42, 14, 10, -0.4, 0, Math.PI * 2);
    c.fill();
  }

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.ClampToEdgeWrapping;
  map.anisotropy = 8;

  const data = c.getImageData(0, 0, W, H).data;
  const lum = new Float32Array(W * H);
  for (let i = 0; i < W * H; i += 1) {
    lum[i] = (data[i * 4] * 0.299 + data[i * 4 + 1] * 0.587 + data[i * 4 + 2] * 0.114) / 255;
  }
  const normalCanvas = document.createElement("canvas");
  normalCanvas.width = W;
  normalCanvas.height = H;
  const nc = normalCanvas.getContext("2d") as CanvasRenderingContext2D;
  const image = nc.createImageData(W, H);
  const strength = 2.6;
  for (let y = 0; y < H; y += 1) {
    for (let x = 0; x < W; x += 1) {
      const at = (px: number, py: number) => lum[Math.min(H - 1, Math.max(0, py)) * W + Math.min(W - 1, Math.max(0, px))];
      const dx = (at(x + 1, y - 1) + 2 * at(x + 1, y) + at(x + 1, y + 1)) - (at(x - 1, y - 1) + 2 * at(x - 1, y) + at(x - 1, y + 1));
      const dy = (at(x - 1, y + 1) + 2 * at(x, y + 1) + at(x + 1, y + 1)) - (at(x - 1, y - 1) + 2 * at(x, y - 1) + at(x + 1, y - 1));
      let nx = -dx * strength;
      let ny = -dy * strength;
      let nz = 1;
      const len = Math.hypot(nx, ny, nz) || 1;
      nx /= len;
      ny /= len;
      nz /= len;
      const i = (y * W + x) * 4;
      image.data[i] = Math.round((nx * 0.5 + 0.5) * 255);
      image.data[i + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      image.data[i + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      image.data[i + 3] = 255;
    }
  }
  nc.putImageData(image, 0, 0);
  const normal = new THREE.CanvasTexture(normalCanvas);
  normal.wrapS = THREE.RepeatWrapping;
  normal.wrapT = THREE.ClampToEdgeWrapping;
  normal.anisotropy = 4;
  return { map, normal };
}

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

export type ChunkCost = {
  draws: number;
  triangles: number;
  textures: number;
  /**
   * Pavement runs the cut removed at junctions in this district.
   *
   * A pavement legitimately meets a crossing street's carriageway at every
   * junction, so the raw rectangles always overlap; this counts how many of them
   * had to be cut before they could be drawn. It is a health number rather than a
   * pass: a district that suddenly reports forty has had its graph changed.
   */
  pavementCuts?: number;
};

/** Faded pastel walls: ochre, dusty pink, pale green, cream, faded blue. */
// Alexandria, not a generic city: weathered cream, ochre, faded terracotta,
// pale green, dusty pink and sand. No blue-grey and no pastel mint: those are
// what made the frames look like anywhere.
const PALETTE = [0xe6dcc4, 0xd9c9a6, 0xc9a15a, 0xc27a55, 0xa9bfa4, 0xc9a79a, 0xded0b4, 0xbfae8e];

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
const START_DISTRICT: DistrictId = "shatbi";

export const ROAD_WIDTH = { corniche: 14, artery: 14, street: 9 } as const;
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

  /**
   * A convex polygon as a triangle fan.
   *
   * Pavements are clipped against other streets' carriageways before they are
   * drawn, and a clipped rectangle is not a rectangle any more, so the result
   * comes in here rather than through `quad`.
   */
  polygon(points: Array<[number, number, number]>, normal: [number, number, number], color: number): void {
    if (points.length < 3) return;
    const base = this.positions.length / 3;
    const tint = new THREE.Color(color);
    for (const p of points) {
      this.positions.push(p[0], p[1], p[2]);
      this.normals.push(normal[0], normal[1], normal[2]);
      this.uvs.push(0, 0, 1, 1);
      this.colors.push(tint.r, tint.g, tint.b);
    }
    for (let i = 1; i < points.length - 1; i += 1) this.indices.push(base, base + i, base + i + 1);
  }

  /**
   * A quad with its own corner UVs.
   *
   * `quad` takes one uv box and lays it over the corners in its own order, which
   * is right for a picture pasted on a wall. It is wrong for a surface whose
   * tile has to follow the surface: the carriageway runs tens of metres along
   * the street and nine across it, so the two axes have to be given their own
   * scales, corner by corner, or the tile is laid diagonally across the road and
   * the asphalt smears into lengthwise streaks.
   */
  quadUVs(
    a: [number, number, number],
    b: [number, number, number],
    c: [number, number, number],
    d: [number, number, number],
    normal: [number, number, number],
    ua: [number, number],
    ub: [number, number],
    uc: [number, number],
    ud: [number, number],
    color = 0xffffff,
  ): void {
    const base = this.positions.length / 3;
    for (const p of [a, b, c, d]) this.positions.push(p[0], p[1], p[2]);
    for (let i = 0; i < 4; i += 1) this.normals.push(normal[0], normal[1], normal[2]);
    this.uvs.push(ua[0], ua[1], ub[0], ub[1], uc[0], uc[1], ud[0], ud[1]);
    const tint = new THREE.Color(color);
    for (let i = 0; i < 4; i += 1) this.colors.push(tint.r, tint.g, tint.b);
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
    // The tint multiplies the source's own colours instead of replacing them.
    // Replacing them is why every landmark in the city came out the same white:
    // the fort was built in stone courses and then stamped flat.
    const tint = new THREE.Color(color);
    const count = source.positions.length / 3;
    for (let i = 0; i < count; i += 1) {
      this.colors.push(source.colors[i * 3] * tint.r, source.colors[i * 3 + 1] * tint.g, source.colors[i * 3 + 2] * tint.b);
    }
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

function pointInConvex(p: Point, poly: Point[]): boolean {
  let area = 0;
  for (let i = 0; i < poly.length; i += 1) {
    const j = (i + 1) % poly.length;
    area += poly[i].x * poly[j].z - poly[j].x * poly[i].z;
  }
  const sign = area >= 0 ? 1 : -1;
  for (let i = 0; i < poly.length; i += 1) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    if (sign * ((b.x - a.x) * (p.z - a.z) - (b.z - a.z) * (p.x - a.x)) < 0) return false;
  }
  return true;
}

function crossingPoint(p: Point, q: Point, a: Point, b: Point): Point {
  const r = { x: q.x - p.x, z: q.z - p.z };
  const s = { x: b.x - a.x, z: b.z - a.z };
  const denominator = r.x * s.z - r.z * s.x;
  if (Math.abs(denominator) < 1e-9) return { x: q.x, z: q.z };
  const t = ((a.x - p.x) * s.z - (a.z - p.z) * s.x) / denominator;
  return { x: p.x + r.x * t, z: p.z + r.z * t };
}

/** Building height ranges per district: downtown tall and tight, suburbs low. */
function heightRange(id: DistrictId): [number, number] {
  // Three to five storeys over a continuous shopfront band, which is the
  // vertical rhythm of the real city. Towers are what made it read as a
  // downtown anywhere.
  if (id === "manshiya" || id === "raml") return [11.5, 16.5];
  if (id === "anfushi" || id === "komeldikka" || id === "karmouz") return [10, 15];
  if (id === "shatbi" || id === "campchezar" || id === "ibrahimiya") return [11, 16];
  if (id === "sporting" || id === "cleopatra" || id === "sanstefano") return [11, 16.5];
  if (id === "sidibishr" || id === "sidigaber") return [9.5, 14.5];
  if (id === "montazah") return [9, 13];
  return [9.5, 13.5];
}

/**
 * The city as the ride's world.
 *
 * The ride engine already knows how to hold a world: it calls update() every
 * frame and dispose() when the fare ends. This puts the city behind that same
 * shape, so swapping the old straight-line scenery for Alexandria is a change
 * of construction and of the two numbers passed in, not a rewrite of the ride.
 *
 * The ride still counts metres; the caller turns those into a world position
 * with the path cursor and hands it here, because the city streams by where the
 * taxi is standing, not by how far it has driven.
 */
export type CityScenery = {
  update: (x: number, z: number) => void;
  dispose: () => void;
  /** Where the taxi is in city coordinates, for anything else that needs it. */
  stats: () => { resident: number; draws: number; triangles: number; pavementCuts: number };
};

export function createCityScenery(scene: THREE.Scene, graph: CityGraph): CityScenery {
  const root = new THREE.Group();
  root.name = "city";
  scene.add(root);
  scene.fog = new THREE.Fog(0xe4dccb, 240, 560);

  // Sky: the horizon is the fog colour, so the far street fades into the sky
  // instead of stopping against it.
  const skyCanvas = document.createElement("canvas");
  skyCanvas.width = 4;
  skyCanvas.height = 256;
  const context = skyCanvas.getContext("2d") as CanvasRenderingContext2D;
  const gradient = context.createLinearGradient(0, 0, 0, 256);
  gradient.addColorStop(0, "#5d9ec4");
  gradient.addColorStop(0.34, "#8fbdd4");
  gradient.addColorStop(0.5, "#e4dccb");
  gradient.addColorStop(0.62, "#e4dccb");
  gradient.addColorStop(1, "#d3c9b6");
  context.fillStyle = gradient;
  context.fillRect(0, 0, 4, 256);
  const skyTexture = new THREE.CanvasTexture(skyCanvas);
  skyTexture.colorSpace = THREE.SRGBColorSpace;
  // Inside the ride's far plane (760 m) and outside the water (460 m), so the
  // sea ends in haze instead of against the inside of the sky.
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(620, 24, 14),
    new THREE.MeshBasicMaterial({ map: skyTexture, side: THREE.BackSide, fog: false, depthWrite: false }),
  );
  root.add(sky);

  // One warm sun, cool sky fill, cold bounce off the sea: the street has a
  // shaded side, and the shade still shows the wall's colour.
  root.add(new THREE.HemisphereLight(0xbcd2e0, 0x9a8f7c, 1.5));
  const sun = new THREE.DirectionalLight(0xffe8c8, 2.1);
  sun.position.set(-160, 130, -80);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -90;
  sun.shadow.camera.right = 90;
  sun.shadow.camera.top = 90;
  sun.shadow.camera.bottom = -90;
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 420;
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.6;
  root.add(sun);
  root.add(sun.target);
  const fill = new THREE.DirectionalLight(0x9fb8c8, 0.3);
  fill.position.set(180, 60, 140);
  root.add(fill);

  // One ground for the whole city: two triangles, and the horizon never opens.
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(4000, 4000), new THREE.MeshLambertMaterial({ color: 0x8f8878 }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(1300, -0.08, 400);
  root.add(ground);

  let spawn = { x: 0, z: 0 };
  // Two districts, not three. The camera looks down the street, so the third
  // district is almost always the one behind the taxi, and on the straight
  // Corniche it was the far city that the haze already hides. Dropping it is
  // the one frame saving that costs nothing anyone can see.
  const streamer = new ChunkStreamer(graph, (id) => {
    const built = buildDistrictChunk(graph, id, { clearAround: { x: spawn.x, z: spawn.z, radius: 14 } });
    root.add(built.group);
    return {
      district: id,
      cost: built.cost,
      dispose: () => {
        root.remove(built.group);
        built.dispose();
      },
    };
  }, { maxResident: 3 });

  return {
    update(x: number, z: number) {
      spawn = { x, z };
      sky.position.set(x, 0, z);
      streamer.update(x, z);
    },
    dispose() {
      streamer.disposeAll();
      scene.remove(root);
      skyTexture.dispose();
      sky.geometry.dispose();
      (sky.material as THREE.Material).dispose();
      ground.geometry.dispose();
      (ground.material as THREE.Material).dispose();
    },
    stats() {
      const cost = streamer.stats();
      return { resident: cost.resident, draws: cost.draws, triangles: cost.triangles, pavementCuts: cost.pavementCuts ?? 0 };
    },
  };
}

/**
 * People on the pavement.
 *
 * Not models: an atlas of figures, each one two crossed quads, so a whole
 * district's crowd is one draw call and about eight triangles a person. What
 * makes it read as Alexandria is the mix, not the drawing: a gallabiya beside
 * a hijab and a pair of jeans beside a work shirt. One kind of person on a
 * street reads as a set; the mix reads as a street.
 *
 * Eight archetypes, four poses each, drawn once into one 256x256 atlas.
 */
const PEOPLE: Array<{ robe: string; trouser: string; skin: string; head: string; hair: string }> = [
  { robe: "#dfd8c4", trouser: "#3a3a42", skin: "#b98a5f", head: "#dfd8c4", hair: "#2b2b2b" }, // gallabiya
  { robe: "#2f2f38", trouser: "#2f2f38", skin: "#b98a5f", head: "#2f2f38", hair: "#1d1d1d" }, // abaya
  { robe: "#7d5a86", trouser: "#4a4a55", skin: "#c19168", head: "#7d5a86", hair: "#2b2b2b" }, // hijab, long coat
  { robe: "#cfd6dd", trouser: "#41556e", skin: "#b98a5f", head: "#cfd6dd", hair: "#2b2b2b" }, // jeans and t-shirt
  { robe: "#9fb2c4", trouser: "#4b4a48", skin: "#c19168", head: "#9fb2c4", hair: "#2b2b2b" }, // work shirt
  { robe: "#c8b27a", trouser: "#5a4f42", skin: "#a87a52", head: "#c8b27a", hair: "#2b2b2b" }, // older man, cap
  { robe: "#8fa79b", trouser: "#3f4a52", skin: "#b98a5f", head: "#8fa79b", hair: "#2b2b2b" }, // boy, short
  { robe: "#d9a9a0", trouser: "#54545e", skin: "#c19168", head: "#d9a9a0", hair: "#2b2b2b" }, // girl in a dress
];

/**
 * The prop atlas: things too small to model and too common to skip.
 *
 * A balcony railing is nine bars in geometry and one textured quad as a picture.
 * From a car the picture wins every time, and it is what pays for the crowd:
 * the railing, the dish and the laundry sheet are all one quad each here.
 */
/**
 * Shop signs, shaped by the browser rather than by me.
 *
 * Arabic does not store its letter shapes: the same letter is written
 * differently at the start, middle and end of a word, and letters join
 * depending on their neighbours. Placing letter shapes from a sheet produces
 * disconnected letters that read as a child's scrawl to anyone who reads
 * Arabic. So each sign is drawn once with fillText and a real Arabic font, the
 * browser shapes it correctly, and the result is packed into one atlas so a
 * district's shopfronts still cost a single draw call.
 *
 * Real trades, ordinary shop names, no chains: a street in Alexandria says
 * بقالة and صيدلية, and it does not advertise somebody's brand for free.
 */
const SHOP_SIGNS: Array<{ trade: string; name: string; ink: string; paper: string }> = [
  { trade: "بقالة", name: "بقالة النور", ink: "#f2ead6", paper: "#1d5b45" },
  { trade: "صيدلية", name: "صيدلية الشفاء", ink: "#ffffff", paper: "#1d3f6b" },
  { trade: "كشري", name: "كشري التحرير", ink: "#2a2118", paper: "#e6c34a" },
  { trade: "فول وطعمية", name: "فول وطعمية الأمانة", ink: "#f2ead6", paper: "#7a2b25" },
  { trade: "موبايلات", name: "موبايلات السلام", ink: "#ffffff", paper: "#20232a" },
  { trade: "حلاق", name: "حلاق الأناقة", ink: "#20232a", paper: "#dfe4e8" },
  { trade: "حلواني", name: "حلواني الفردوس", ink: "#f7efdc", paper: "#6b3a1f" },
  { trade: "عصير قصب", name: "عصير قصب الأسمر", ink: "#20361f", paper: "#b7d36b" },
  { trade: "جزار", name: "جزار الأمانة", ink: "#ffffff", paper: "#8c1f1f" },
  { trade: "مطعم سمك", name: "مطعم سمك البحر", ink: "#f2ead6", paper: "#12556b" },
  { trade: "مخبز", name: "مخبز العيش البلدي", ink: "#2a2118", paper: "#e8dcc0" },
  { trade: "مقهى", name: "مقهى النجمة", ink: "#f2ead6", paper: "#3b3a36" },
];

const SIGN_COLUMNS = 4;

function signAtlas(): THREE.CanvasTexture {
  // Cells are 512x128 for a 3.9 x 0.82 m fascia: about 130 px per metre, which
  // keeps the lettering crisp a metre from the glass. Resolution is a texture
  // cost, not a triangle cost, so this buys sharpness for memory alone.
  const cellW = 512;
  const cellH = 128;
  const rows = Math.ceil(SHOP_SIGNS.length / SIGN_COLUMNS);
  const el = document.createElement("canvas");
  el.width = cellW * SIGN_COLUMNS;
  el.height = cellH * rows;
  const context = el.getContext("2d") as CanvasRenderingContext2D;
  context.clearRect(0, 0, el.width, el.height);
  SHOP_SIGNS.forEach((sign, i) => {
    const x = (i % SIGN_COLUMNS) * cellW;
    const y = Math.floor(i / SIGN_COLUMNS) * cellH;
    context.fillStyle = sign.paper;
    context.fillRect(x, y, cellW, cellH);
    // A painted border, because a bare rectangle reads as a placeholder.
    context.strokeStyle = sign.ink;
    context.globalAlpha = 0.45;
    context.lineWidth = 4;
    context.strokeRect(x + 6, y + 6, cellW - 12, cellH - 12);
    context.globalAlpha = 1;
    context.fillStyle = sign.ink;
    context.direction = "rtl";
    context.textAlign = "right";
    context.textBaseline = "middle";
    context.font = "bold 52px 'Noto Sans Arabic', 'Noto Kufi Arabic', 'Geeza Pro', sans-serif";
    context.fillText(sign.trade, x + cellW - 24, y + 46);
    context.font = "34px 'Noto Sans Arabic', 'Geeza Pro', sans-serif";
    context.globalAlpha = 0.9;
    context.fillText(sign.name, x + cellW - 24, y + 94);
    context.globalAlpha = 1;
  });
  const texture = new THREE.CanvasTexture(el);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.anisotropy = 4;
  return texture;
}

/**
 * Asphalt, one 9 m tile of it: the same length the road quads repeat on, so a
 * dash lands every 9 m down the street without a single extra triangle. Wear
 * bands sit at a quarter and three quarters of the width, which is where the
 * wheels actually run.
 *
 * The tile is deliberately soft. Fine grain smears into long streaks at a
 * grazing angle, which reads as speed lines on the tarmac; broad blotches and a
 * smooth surface do not.
 */
function roadTexture(): THREE.CanvasTexture {
  const w = 512;
  const h = 512;
  const el = document.createElement("canvas");
  el.width = w;
  el.height = h;
  const context = el.getContext("2d") as CanvasRenderingContext2D;
  context.fillStyle = "#5a5d61";
  context.fillRect(0, 0, w, h);
  // Grain, fine and even: broad blotches read as stains on a road that has none.
  for (let i = 0; i < 14000; i += 1) {
    const shade = 78 + Math.floor(Math.random() * 34);
    context.fillStyle = `rgba(${shade},${shade + 2},${shade + 4},${0.25 + Math.random() * 0.4})`;
    context.fillRect(Math.random() * w, Math.random() * h, 2, 2);
  }
  // Repair seams and a few faint patches, the width of a hand's breadth.
  for (let i = 0; i < 7; i += 1) {
    context.strokeStyle = `rgba(52,54,57,${0.05 + Math.random() * 0.05})`;
    context.lineWidth = 0.7 + Math.random() * 0.8;
    context.beginPath();
    const x = Math.random() * w;
    context.moveTo(x, Math.random() * h);
    context.bezierCurveTo(x + 30, Math.random() * h, x - 30, Math.random() * h, x + 10, Math.random() * h);
    context.stroke();
  }
  // Wheel bands, soft, where the tyres actually polish the tarmac.
  for (const centre of [0.22, 0.44, 0.56, 0.78]) {
    const band = context.createLinearGradient((centre - 0.06) * w, 0, (centre + 0.06) * w, 0);
    band.addColorStop(0, "rgba(70,72,76,0)");
    band.addColorStop(0.5, "rgba(70,72,76,0.35)");
    band.addColorStop(1, "rgba(70,72,76,0)");
    context.fillStyle = band;
    context.fillRect((centre - 0.06) * w, 0, 0.12 * w, h);
  }
  // Lane dashes: 3 m of paint in a 9 m tile, 0.16 m wide. Anything wider reads as
  // a slab of concrete lying in the road rather than as paint.
  context.fillStyle = "#e2dcc8";
  const dashW = Math.max(3, Math.round((0.16 / 21) * w));
  for (const centre of [0.34, 0.66]) {
    context.fillRect(Math.round(centre * w) - dashW / 2, 0, dashW, h * (3 / 9));
  }
  const texture = new THREE.CanvasTexture(el);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.anisotropy = 16;
  return texture;
}

/**
 * Street clutter: the things that live on a pavement in front of a shop and
 * that nobody draws, but whose absence makes a street read as a set. Each one
 * is a picture on a quad, drawn once into an atlas at startup, so a district's
 * crates, carts, bins and cylinders cost one draw call and two triangles each.
 */
const CLUTTER: Array<{ name: string; w: number; h: number }> = [
  { name: "crates", w: 1.1, h: 1.15 },
  { name: "cart", w: 1.5, h: 1.25 },
  { name: "bin", w: 0.7, h: 0.95 },
  { name: "cylinders", w: 0.9, h: 1.0 },
  { name: "cafe", w: 1.5, h: 1.1 },
  { name: "bread", w: 1.0, h: 1.2 },
  { name: "sacks", w: 1.1, h: 1.0 },
  { name: "cooler", w: 0.7, h: 1.15 },
  { name: "shisha", w: 1.0, h: 1.15 },
  { name: "bicycle", w: 1.3, h: 1.0 },
];

const CLUTTER_CELL = 128;

function clutterAtlas(): THREE.CanvasTexture {
  const cols = 5;
  const rows = Math.ceil(CLUTTER.length / cols);
  const el = document.createElement("canvas");
  el.width = CLUTTER_CELL * cols;
  el.height = CLUTTER_CELL * rows;
  const c = el.getContext("2d") as CanvasRenderingContext2D;
  c.clearRect(0, 0, el.width, el.height);
  const cell = (i: number): [number, number] => [
    (i % cols) * CLUTTER_CELL,
    Math.floor(i / cols) * CLUTTER_CELL,
  ];
  const box = (x: number, y: number, w: number, h: number, fill: string, r = 3) => {
    c.fillStyle = fill;
    c.beginPath();
    c.moveTo(x + r, y);
    c.lineTo(x + w - r, y);
    c.quadraticCurveTo(x + w, y, x + w, y + r);
    c.lineTo(x + w, y + h - r);
    c.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    c.lineTo(x + r, y + h);
    c.quadraticCurveTo(x, y + h, x, y + h - r);
    c.lineTo(x, y + r);
    c.quadraticCurveTo(x, y, x + r, y);
    c.fill();
  };
  const disc = (x: number, y: number, r: number, fill: string) => {
    c.fillStyle = fill;
    c.beginPath();
    c.ellipse(x, y, r, r, 0, 0, Math.PI * 2);
    c.fill();
  };

  // Crates: a stack of four wooden boxes, seen slightly off square.
  {
    const [cx, cy] = cell(0);
    const wood = "#9c6f3f";
    const dark = "#6f4c2a";
    box(cx + 14, cy + 92, 46, 26, dark);
    box(cx + 62, cy + 90, 46, 28, wood);
    box(cx + 20, cy + 62, 48, 28, wood);
    box(cx + 66, cy + 60, 44, 28, dark);
    c.strokeStyle = "rgba(40,28,16,0.55)";
    c.lineWidth = 2;
    for (const y of [70, 100]) {
      c.beginPath();
      c.moveTo(cx + 16, cy + y);
      c.lineTo(cx + 112, cy + y);
      c.stroke();
    }
  }
  // Fruit cart: a body on two wheels with a heap of produce on top.
  {
    const [cx, cy] = cell(1);
    box(cx + 18, cy + 74, 92, 22, "#7d5a34");
    disc(cx + 34, cy + 100, 13, "#2b2b2b");
    disc(cx + 96, cy + 100, 13, "#2b2b2b");
    disc(cx + 34, cy + 100, 5, "#8a8a8a");
    disc(cx + 96, cy + 100, 5, "#8a8a8a");
    for (let i = 0; i < 16; i += 1) {
      const colours = ["#d8622a", "#e0b02c", "#6f9a35", "#b8332a"];
      disc(cx + 24 + (i % 8) * 10, cy + 66 - Math.floor(i / 8) * 12, 7, colours[i % colours.length]);
    }
  }
  // Bin: a dark drum with a lid.
  {
    const [cx, cy] = cell(2);
    box(cx + 46, cy + 46, 36, 66, "#4a4f4a", 6);
    disc(cx + 64, cy + 46, 19, "#5b615b");
    box(cx + 40, cy + 40, 48, 8, "#3a3f3a", 4);
    c.strokeStyle = "rgba(20,22,20,0.6)";
    c.lineWidth = 2;
    for (const y of [64, 82, 100]) {
      c.beginPath();
      c.moveTo(cx + 47, cy + y);
      c.lineTo(cx + 81, cy + y);
      c.stroke();
    }
  }
  // Gas cylinders: three butane bottles, the orange ones.
  {
    const [cx, cy] = cell(3);
    for (const [dx, h, colour] of [[20, 62, "#c9722a"], [50, 72, "#c9722a"], [80, 56, "#b8562a"]] as const) {
      box(cx + dx, cy + 112 - h, 28, h, colour, 7);
      box(cx + dx + 9, cy + 104 - h, 10, 8, "#8d8d8d", 2);
    }
  }
  // Cafe: two plastic chairs and a table outside the shop.
  {
    const [cx, cy] = cell(4);
    const chair = (x: number, colour: string) => {
      box(x, cy + 74, 26, 8, colour, 3);
      box(x + 2, cy + 44, 6, 32, colour, 2);
      box(x + 18, cy + 44, 6, 32, colour, 2);
      box(x + 2, cy + 44, 22, 6, colour, 3);
      box(x + 2, cy + 82, 5, 24, colour, 2);
      box(x + 19, cy + 82, 5, 24, colour, 2);
    };
    chair(cx + 12, "#cfd6d9");
    chair(cx + 92, "#c9542e");
    disc(cx + 64, cy + 76, 22, "#8f8f88");
    box(cx + 61, cy + 76, 6, 32, "#6d6d66", 2);
  }
  // Bread: a rack of trays outside the bakery.
  {
    const [cx, cy] = cell(5);
    box(cx + 26, cy + 40, 8, 74, "#6f6a60", 2);
    box(cx + 94, cy + 40, 8, 74, "#6f6a60", 2);
    for (const y of [48, 70, 92]) {
      box(cx + 26, cy + y, 76, 6, "#8a8578", 2);
      for (let i = 0; i < 5; i += 1) disc(cx + 36 + i * 14, cy + y - 3, 7, "#d8a95a");
    }
  }
  // Sacks: rice and flour stacked against the wall.
  {
    const [cx, cy] = cell(6);
    for (const [dx, y, w] of [[14, 78, 50], [62, 76, 52], [24, 44, 54], [70, 46, 44]] as const) {
      c.fillStyle = "#cfc3a2";
      c.beginPath();
      c.ellipse(cx + dx + w / 2, cy + y + 14, w / 2, 17, 0, 0, Math.PI * 2);
      c.fill();
      c.strokeStyle = "rgba(90,80,55,0.5)";
      c.lineWidth = 2;
      c.stroke();
    }
  }
  // Water cooler: the blue bottle on its stand.
  {
    const [cx, cy] = cell(7);
    box(cx + 44, cy + 62, 40, 52, "#d9d5c8", 4);
    c.fillStyle = "#4f9dd0";
    c.beginPath();
    c.ellipse(cx + 64, cy + 44, 20, 24, 0, 0, Math.PI * 2);
    c.fill();
    box(cx + 58, cy + 16, 12, 14, "#8fc4e2", 3);
    disc(cx + 64, cy + 76, 5, "#3a3a3a");
  }
  // Shisha: two water pipes by the cafe door.
  {
    const [cx, cy] = cell(8);
    for (const [dx, h] of [[26, 54], [70, 62]] as const) {
      disc(cx + dx, cy + 104, 12, "#b8862c");
      box(cx + dx - 5, cy + 104 - h, 10, h, "#c9a45a", 4);
      box(cx + dx - 2, cy + 34 - h + 54, 4, 18, "#8d8d8d", 2);
      disc(cx + dx, cy + 30, 6, "#7a5a22");
    }
  }
  // Bicycle: leaning on the wall.
  {
    const [cx, cy] = cell(9);
    c.strokeStyle = "#2f3336";
    c.lineWidth = 5;
    for (const dx of [34, 94]) {
      c.beginPath();
      c.arc(cx + dx, cy + 88, 22, 0, Math.PI * 2);
      c.stroke();
    }
    c.lineWidth = 4;
    c.beginPath();
    c.moveTo(cx + 34, cy + 88);
    c.lineTo(cx + 62, cy + 56);
    c.lineTo(cx + 94, cy + 88);
    c.moveTo(cx + 62, cy + 56);
    c.lineTo(cx + 70, cy + 88);
    c.stroke();
    c.beginPath();
    c.moveTo(cx + 56, cy + 50);
    c.lineTo(cx + 74, cy + 50);
    c.stroke();
  }

  const texture = new THREE.CanvasTexture(el);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.anisotropy = 4;
  return texture;
}

function propTexture(): THREE.CanvasTexture {
  const el = document.createElement("canvas");
  el.width = 64;
  el.height = 64;
  const context = el.getContext("2d") as CanvasRenderingContext2D;
  context.clearRect(0, 0, 64, 64);
  // Left cell: railing bars, transparent between them.
  context.fillStyle = "#3b3a36";
  context.fillRect(0, 6, 32, 3);
  context.fillRect(0, 52, 32, 3);
  for (let x = 2; x < 32; x += 5) context.fillRect(x, 6, 1.6, 50);
  // Right cell: a satellite dish seen face on.
  context.fillStyle = "#d9d5cc";
  context.beginPath();
  context.ellipse(48, 32, 13, 13, 0, 0, Math.PI * 2);
  context.fill();
  context.fillStyle = "#9c9890";
  context.beginPath();
  context.ellipse(48, 32, 6, 6, 0, 0, Math.PI * 2);
  context.fill();
  const texture = new THREE.CanvasTexture(el);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  return texture;
}

function peopleTexture(): THREE.CanvasTexture {
  const cell = 32;
  const canvasEl = document.createElement("canvas");
  canvasEl.width = cell * PEOPLE.length;
  canvasEl.height = cell * 4;
  const context = canvasEl.getContext("2d") as CanvasRenderingContext2D;
  context.clearRect(0, 0, canvasEl.width, canvasEl.height);
  PEOPLE.forEach((look, i) => {
    for (let frame = 0; frame < 4; frame += 1) {
      const x = i * cell;
      const y = frame * cell;
      const cx = x + cell / 2;
      const swing = frame === 0 ? 0 : frame === 1 ? 2.2 : frame === 2 ? 0 : -2.2;
      // Legs first, so the robe covers their tops.
      context.fillStyle = look.trouser;
      context.fillRect(cx - 4 + swing * 0.4, y + 22, 3.4, 9);
      context.fillRect(cx + 1 - swing * 0.4, y + 22, 3.4, 9);
      // Body: a robe reaches the ankles, a shirt stops at the hip.
      context.fillStyle = look.robe;
      const hem = look.robe === look.trouser ? 30 : i === 3 || i === 4 ? 24 : 30;
      context.beginPath();
      context.moveTo(cx - 6.5, y + 11);
      context.lineTo(cx + 6.5, y + 11);
      context.lineTo(cx + 7.5, y + hem);
      context.lineTo(cx - 7.5, y + hem);
      context.closePath();
      context.fill();
      // Arms, swinging opposite the legs.
      context.fillStyle = look.robe;
      context.fillRect(cx - 8.4, y + 12 + swing * 0.5, 2.2, 8);
      context.fillRect(cx + 6.2, y + 12 - swing * 0.5, 2.2, 8);
      // Head and head covering.
      context.fillStyle = look.skin;
      context.beginPath();
      context.arc(cx, y + 7.5, 3.6, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = look.head;
      context.beginPath();
      context.arc(cx, y + 6.2, 3.9, Math.PI * 0.95, Math.PI * 2.05);
      context.fill();
      if (look.head === look.robe) {
        // A head covering falls to the shoulders.
        context.fillRect(cx - 4.4, y + 6, 1.6, 7);
        context.fillRect(cx + 2.8, y + 6, 1.6, 7);
      }
    }
  });
  const texture = new THREE.CanvasTexture(canvasEl);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.LinearFilter;
  // No mipmaps: a figure is a few pixels wide at 30 m, and averaged mip levels
  // take the alpha below the cut-out threshold and make the street empty again.
  texture.minFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  return texture;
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
    // u crosses the carriageway once, v runs along it a tile every 9 m. The
    // corners are given their UVs one by one because p0 and p1 are the two
    // sides of the road at the same end, not a corner and its opposite.
    road.quadUVs(
      [p0.x, y, p0.z],
      [p1.x, y, p1.z],
      [p2.x, y, p2.z],
      [p3.x, y, p3.z],
      [0, 1, 0],
      [0, 0],
      [1, 0],
      [1, v],
      [0, v],
    );
  }
  if (!road.empty) {
    // The carriageway texture repeats every 9 m along the edge, so the centre
    // dashes and the wheel-polished bands come out of the tile instead of out of
    // geometry. That was 2,164 triangles a district of flat paint.
    const asphalt = roadTexture();
    textures.push(asphalt);
    const material = new THREE.MeshLambertMaterial({ map: asphalt });
    materials.push(material);
    const geometry = road.geometry();
    geometries.push(geometry);
    add(new THREE.Mesh(geometry, material), road.triangles);
  }

  // --- kerbs and pavements -------------------------------------------------
  // Every edge in the graph, not just this district's: the pavement that landed
  // on a road at 1,190 m belongs to one district and the road it covered belongs
  // to another, so a district that only checks its own streets cannot see it.
  let pavementCuts = 0;
  const carriagewayPolys = graph.edges.map((e) => {
    const [q0, q1, q2, q3] = edgeGeometry(e, graph, ROAD_WIDTH[e.street], 0, 0);
    return { poly: [q0, q1, q2, q3] };
  });
  const kerb = new MeshBuilder();
  for (const e of edges) {
    const w = ROAD_WIDTH[e.street];
    for (const side of [1, -1] as const) {
      // The inset used to be w/2 + PAVEMENT, 11.2 m at each end, so the kerb and
      // the pavement stopped 11 m short of every junction. That is the gap a
      // passenger standing near a corner stands in: the ray from his feet hit the
      // road ribbon at y 0 while the pavement mesh sat at y 0.16 thirteen metres
      // back. A kerb that stops short of the corner is wrong everywhere, so it
      // runs nearly the full edge and the crossing street's own kerb meets it.
      // No end inset. A 1.2 m inset at each end leaves a 2.4 m hole in the
      // pavement wherever the graph splits a straight street at a node, and a
      // passenger stop that lands on that node stands in the hole: measured at
      // 1,196 m, pavement at 0.16 four metres either side and bare road at 0.008
      // exactly on the stop. The kerbs now meet at the node instead.
      const [p0, p1, p2, p3] = edgeGeometry(e, graph, w, 0, 0);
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
        0xc9bda6,
      );
      // Pavement, sloping away from the road.
      const px0 = x0 + nx * PAVEMENT;
      const pz0 = z0 + nz * PAVEMENT;
      const px1 = x1 + nx * PAVEMENT;
      const pz1 = z1 + nz * PAVEMENT;
      // Where this pavement would lie on another street's carriageway it is cut
      // out of it. The rectangles are drawn per edge and edges do not know about
      // each other, so at an acute junction one street's paving lands on the
      // other's road: measured at 670 m and 1,190 m, the surface under the
      // carriageway was pavement at y 0.16. Only the pavements that actually
      // cross a road are cut; the rest are still one quad each.
      const corners = [
        { x: x0, z: z0 },
        { x: x1, z: z1 },
        { x: px1, z: pz1 },
        { x: px0, z: pz0 },
      ];
      const crossed = carriagewayPolys.filter(
        (road) =>
          corners.some((c) => pointInConvex(c, road.poly)) ||
          road.poly.some((c) => pointInConvex(c, corners)) ||
          corners.some((c, i) => pointInConvex({ x: (c.x + corners[(i + 1) % 4].x) / 2, z: (c.z + corners[(i + 1) % 4].z) / 2 }, road.poly)),
      );
      if (crossed.length === 0) {
        kerb.quad(
          [x0, 0.16, z0],
          [x1, 0.16, z1],
          [px1, 0.16, pz1],
          [px0, 0.16, pz0],
          [0, 1, 0],
          [0, 0, 1, 1],
          0xc9bda6,
        );
      } else {
        pavementCuts += 1;
        // Cut only where it crosses: walk the pavement's length in short steps
        // and emit one quad per run that is clear of every carriageway. A grid
        // over the whole pavement was the first attempt and it took the district's
        // props buffer from 13,940 vertices to 785,292, which is not a trade a
        // phone should pay for a kerb.
        const at = (u: number, v: number): [number, number, number] => {
          const ax = x0 + (x1 - x0) * u;
          const az = z0 + (z1 - z0) * u;
          const bx = px0 + (px1 - px0) * u;
          const bz = pz0 + (pz1 - pz0) * u;
          return [ax + (bx - ax) * v, 0.16, az + (bz - az) * v];
        };
        const steps = Math.max(2, Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 0.5));
        let runStart: number | null = null;
        for (let i = 0; i <= steps; i += 1) {
          const u = i / steps;
          const middle = at(u, 0.5);
          const blocked = crossed.some((road) => pointInConvex({ x: middle[0], z: middle[2] }, road.poly));
          if (!blocked && runStart === null) runStart = u;
          if ((blocked || i === steps) && runStart !== null) {
            const runEnd = blocked ? u : 1;
            if (runEnd - runStart > 1e-4) {
              kerb.quad(at(runStart, 0), at(runEnd, 0), at(runEnd, 1), at(runStart, 1), [0, 1, 0], [0, 0, 1, 1], 0xc9bda6);
            }
            runStart = null;
          }
        }
      }
    }
  }
  // The kerb and the waterline go into the same vertex-coloured buffer as the
  // dressing: same material family, so a draw each was a draw for nothing in a
  // frame that is calls-bound.
  const mergeInto = (into: MeshBuilder, from: MeshBuilder): void => {
    const base = into.positions.length / 3;
    // Loops, not spreads: `push(...array)` puts every element on the call stack
    // as an argument, and a district's buffers are large enough to overflow it.
    // Measured: with clipped pavements the spread threw "Maximum call stack size
    // exceeded" and the whole district failed to build.
    for (let i = 0; i < from.positions.length; i += 1) into.positions.push(from.positions[i]);
    for (let i = 0; i < from.normals.length; i += 1) into.normals.push(from.normals[i]);
    for (let i = 0; i < from.uvs.length; i += 1) into.uvs.push(from.uvs[i]);
    for (let i = 0; i < from.colors.length; i += 1) into.colors.push(from.colors[i]);
    for (const i of from.indices) into.indices.push(i + base);
  };


  // --- people on the pavement ------------------------------------------------
  // Two crossed quads each, so a figure reads from any street angle without
  // turning to face the camera every frame.
  const crowd = new MeshBuilder();
  // Density by sightline, not by area. The driver sees about 40 m ahead and 10
  // either side, so every street gets its share of the district's people, and
  // the junctions get a cluster on top of that: a corner with nobody on it
  // reads as a film set no matter how many people exist elsewhere.
  const BUDGET = 240;
  const totalLen = edges.reduce((n, e) => n + e.length, 0) || 1;
  const place = (px: number, pz: number) => {
    const look = Math.floor(rand() * PEOPLE.length);
    const frame = Math.floor(rand() * 4);
    const u0 = look / PEOPLE.length;
    const u1 = (look + 1) / PEOPLE.length;
    const v0 = frame / 4;
    const v1 = (frame + 1) / 4;
    const h = 1.34 + rand() * 0.58;
    const half = 0.45;
    for (const angle of [Math.PI / 4, -Math.PI / 4]) {
      const ax = Math.cos(angle) * half;
      const az = Math.sin(angle) * half;
      crowd.quad(
        [px - ax, 0.16, pz - az],
        [px + ax, 0.16 + h, pz + az],
        [px + ax, 0.16, pz + az],
        [px - ax, 0.16 + h, pz - az],
        [Math.sin(angle), 0, Math.cos(angle)],
        [u0, v0, u1, v1],
      );
    }
  };
  for (const e of edges) {
    const a = graph.nodes[e.a];
    const b = graph.nodes[e.b];
    const len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    const ux = (b.x - a.x) / len;
    const uz = (b.z - a.z) / len;
    const nx = -uz;
    const nz = ux;
    const walk = ROAD_WIDTH[e.street] * 0.5 + PAVEMENT * (0.34 + rand() * 0.52);
    const share = Math.max(1, Math.round((len / totalLen) * BUDGET));
    for (let k = 0; k < share; k += 1) {
      const along = 4 + ((k + 0.5) / share) * Math.max(1, len - 8);
      const side = rand() > 0.5 ? 1 : -1;
      place(a.x + ux * along + nx * walk * side, a.z + uz * along + nz * walk * side);
    }
  }
  // A cluster at every junction in the district, and one or two stepping off the
  // kerb: the corner is where the player looks before turning.
  for (const node of graph.districtNodes[districtId]) {
    const at = graph.nodes[node];
    const near = graph.adjacency[node]
      .map((id) => graph.edges[id])
      .filter((e) => e.district === districtId)
      .slice(0, 2);
    if (near.length === 0) continue;
    for (let k = 0; k < 3; k += 1) {
      const e = near[k % near.length];
      const other = graph.nodes[e.a === node ? e.b : e.a];
      const len = Math.hypot(other.x - at.x, other.z - at.z) || 1;
      const ux = (other.x - at.x) / len;
      const uz = (other.z - at.z) / len;
      const walk = ROAD_WIDTH[e.street] * 0.5 + PAVEMENT * 0.5;
      const side = k % 2 === 0 ? 1 : -1;
      const along = 5 + rand() * 6;
      place(
        at.x + ux * along + -uz * walk * side,
        at.z + uz * along + ux * walk * side,
      );
    }
    // Three stepping across the road at the junction. These are the ones the
    // driver actually sees, and the ones that make the street feel used.
    const across = near[0];
    const far = graph.nodes[across.a === node ? across.b : across.a];
    const alen = Math.hypot(far.x - at.x, far.z - at.z) || 1;
    const aux = (far.x - at.x) / alen;
    const auz = (far.z - at.z) / alen;
    const half = ROAD_WIDTH[across.street] * 0.5;
    // On the kerb line, not in the middle of the carriageway. A figure standing
    // in the road with nothing moving reads as a bug, not as a crossing.
    const kerbs = [-0.94, 0.94, -0.78];
    for (let k = 0; k < 3; k += 1) {
      const at2 = 7 + k * 3.5;
      const lateral = kerbs[k] * half;
      place(
        at.x + aux * at2 - auz * lateral,
        at.z + auz * at2 + aux * lateral,
      );
    }
  }
  if (!crowd.empty) {
    const peopleMap = peopleTexture();
    textures.push(peopleMap);
    const material = new THREE.MeshLambertMaterial({
      map: peopleMap,
      transparent: true,
      alphaTest: 0.22,
      side: THREE.DoubleSide,
    });
    materials.push(material);
    const geometry = crowd.geometry();
    geometries.push(geometry);
    add(new THREE.Mesh(geometry, material), crowd.triangles);
  }

  // --- buildings: one instanced box for the whole district ------------------
  const [low, high] = heightRange(districtId);
  type Lot = { x: number; z: number; w: number; d: number; h: number; rot: number; fx: number; fz: number; plain?: boolean };
  const lots: Lot[] = [];
  const taken = new Set<string>();
  const cellsOf = (x: number, z: number, w: number, d: number): string[] => {
    const cells: string[] = [];
    for (let i = -1; i <= 1; i += 1) {
      for (let j = -1; j <= 1; j += 1) {
        cells.push(`${Math.round((x + (i * w) / 2) / 7)}|${Math.round((z + (j * d) / 2) / 7)}`);
      }
    }
    return cells;
  };
  const free = (x: number, z: number, w: number, d: number): boolean =>
    !cellsOf(x, z, w, d).some((cell) => taken.has(cell));
  const claim = (x: number, z: number, w: number, d: number): void => {
    for (const cell of cellsOf(x, z, w, d)) taken.add(cell);
  };

  // Every carriageway in the city, rasterised at 2 m, so a building is never
  // put on a road. A lot is laid along one street and has depth; at a junction
  // that depth reaches across the next street, and a wall standing in the
  // carriageway is a wall the taxi drives into. Blocks that would cover a road
  // are simply not built, which is also what opens up a junction.
  const MASK = 2;
  const maskPad = 0.8;
  const blocked = new Set<number>();
  const cellKey = (gx: number, gz: number): number => gx * 8192 + gz;
  // The coastal districts also mask the strip between their box and the sea,
  // because the Corniche and the streets that meet it run through it.
  const maskZ0 = district.box.z0 === 0 ? -210 : district.box.z0;
  for (const e of graph.edges) {
    const a = graph.nodes[e.a];
    const b = graph.nodes[e.b];
    const reach = ROAD_WIDTH[e.street] / 2 + maskPad + 28;
    if (
      Math.max(a.x, b.x) < district.box.x0 - reach ||
      Math.min(a.x, b.x) > district.box.x1 + reach ||
      Math.max(a.z, b.z) < maskZ0 - reach ||
      Math.min(a.z, b.z) > district.box.z1 + reach
    ) {
      continue;
    }
    const half = ROAD_WIDTH[e.street] / 2 + maskPad;
    const steps = Math.max(1, Math.ceil(e.length / (MASK * 0.5)));
    const radius = Math.ceil(half / MASK);
    for (let i = 0; i <= steps; i += 1) {
      const t = i / steps;
      const x = a.x + (b.x - a.x) * t;
      const z = a.z + (b.z - a.z) * t;
      const gx = Math.floor(x / MASK);
      const gz = Math.floor(z / MASK);
      for (let dx = -radius; dx <= radius; dx += 1) {
        for (let dz = -radius; dz <= radius; dz += 1) {
          const cx = (gx + dx + 0.5) * MASK;
          const cz = (gz + dz + 0.5) * MASK;
          if (Math.hypot(cx - x, cz - z) <= half) blocked.add(cellKey(gx + dx, gz + dz));
        }
      }
    }
  }
  /**
   * True when every corner of a footprint stands inside the district.
   *
   * The coastal districts own the strip between their box and the sea, because
   * the Corniche runs through it: the box starts at z = 0 and the coast road
   * runs out to 170 m seaward of that, so without the allowance the sea road
   * had no buildings on its inland side for its whole length. The allowance
   * only reaches the coast line itself; the sea side stays empty.
   */
  const inDistrict = (cx: number, cz: number, w: number, d: number, rot: number, coastAllow = false): boolean => {
    const cos = Math.cos(rot);
    const sin = Math.sin(rot);
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const lx = (sx * w) / 2;
        const lz = (sz * d) / 2;
        const px = cx + lx * cos - lz * sin;
        const pz = cz + lx * sin + lz * cos;
        if (px < district.box.x0 + 2 || px > district.box.x1 - 2) return false;
        const floor = coastAllow && district.box.z0 === 0 ? Math.min(district.box.z0 + 2, coastZ(px) + 6) : district.box.z0 + 2;
        if (pz < floor || pz > district.box.z1 - 2) return false;
      }
    }
    return true;
  };

  /** True when any part of a lot's footprint would stand on a carriageway. */
  const onRoad = (cx: number, cz: number, w: number, d: number, rot: number): boolean => {
    const cos = Math.cos(rot);
    const sin = Math.sin(rot);
    for (let i = -2; i <= 2; i += 1) {
      for (let j = -2; j <= 2; j += 1) {
        const lx = (i * w) / 5;
        const lz = (j * d) / 5;
        const px = cx + lx * cos - lz * sin;
        const pz = cz + lx * sin + lz * cos;
        if (blocked.has(cellKey(Math.floor(px / MASK), Math.floor(pz / MASK)))) return true;
      }
    }
    return false;
  };

  // The smallest thing still worth calling a building: a two-window shop unit.
  const MIN_FRONTAGE = 5.6;
  const MIN_DEPTH = 3.2;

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
      // On a coastal district the seaward side of the Corniche has no frontage
      // row. A shop between the road and the water is a wall where the harbour
      // should be: it hides Qaitbay on its spit, it hides the sea, and it turns
      // the one street in the city that opens onto water into an inland street
      // with a view through a gap. The seaward side still gets the sea wall, the
      // boats, the kiosks and the cafes on the pavement, which are props and not
      // buildings, so the district reads as a place rather than as a road with
      // nothing beside it.
      if (district.box.z0 === 0 && side * nz < -0.35) continue;
      let along = 2;
      while (along < len - 2 && lots.length < 350) {
        const frontage = 7 + rand() * 8;
        const depth = 9 + rand() * 9;
        const h = low + rand() * (high - low);
        const rot = -Math.atan2(uz, ux);
        // The facade line is fixed: it stands just outside the pavement of the
        // street the lot belongs to, and it does not move. What gives way is the
        // back and the ends. A block that meets a crossing street, or the edge
        // of the district, is built smaller rather than left as a hole: a narrow
        // building is normal on a real street, a gap in the skyline is what
        // stops a street reading as a place.
        const spot = (w: number, d: number): { x: number; z: number } | null => {
          const cx = a.x + ux * (along + w / 2) + nx * side * (front + d / 2);
          const cz = a.z + uz * (along + w / 2) + nz * side * (front + d / 2);
          if (district.box.z0 === 0 && cz <= coastZ(cx) + 6) return null;
          if (!inDistrict(cx, cz, w, d, rot, true)) return null;
          if (onRoad(cx, cz, w, d, rot)) return null;
          if (!free(cx, cz, w, d)) return null;
          return { x: cx, z: cz };
        };
        let fitted: { x: number; z: number; w: number; d: number; plain?: boolean } | null = null;
        let area = 0;
        for (const frontageShare of [1, 0.86, 0.72, 0.58, 0.44]) {
          for (const depthShare of [1, 0.82, 0.64, 0.48, 0.34]) {
            const w = Math.max(MIN_FRONTAGE, frontage * frontageShare);
            const d = Math.max(MIN_DEPTH, depth * depthShare);
            if (w * d <= area) continue;
            const found = spot(w, d);
            if (found) {
              area = w * d;
              fitted = { ...found, w, d };
            }
          }
        }
        if (!fitted) {
          // A street that runs along the edge of its district has no lots on
          // the outer side, because a lot there would be outside the box the
          // district owns. That is what left one side of a boundary street as
          // open ground. A shallow unit on the far kerb closes the skyline
          // without reaching into the next district's own building line.
          for (const d of [7, 5.5, 4.2]) {
            const w = Math.max(MIN_FRONTAGE, Math.min(frontage, 9));
            const cx = a.x + ux * (along + w / 2) + nx * side * (front + d / 2);
            const cz = a.z + uz * (along + w / 2) + nz * side * (front + d / 2);
            if (district.box.z0 === 0 && cz <= coastZ(cx) + 6) continue;
            if (onRoad(cx, cz, w, d, rot)) continue;
            if (!free(cx, cz, w, d)) continue;
            const out = Math.max(district.box.x0 - cx, cx - district.box.x1, district.box.z0 - cz, cz - district.box.z1);
            if (out > front + d + 4) continue;
            // A plain unit: walls and a shopfront line, no balcony stack, no
            // awning, no laundry. It is the skyline that these are for, and the
            // dressing is what the frame budget would have paid for.
            fitted = { x: cx, z: cz, w, d, plain: true };
            break;
          }
        }
        if (fitted) {
          claim(fitted.x, fitted.z, fitted.w, fitted.d);
          lots.push({
            x: fitted.x,
            z: fitted.z,
            w: fitted.w,
            d: fitted.d,
            h,
            rot: Math.atan2(uz, ux),
            fx: -nx * side,
            fz: -nz * side,
            plain: fitted.plain,
          });
        }
        along += frontage;
      }
    }
  }
  const solidLots = lots.filter((lot) => !lot.plain);
  const cardLots = lots.filter((lot) => lot.plain);
  if (solidLots.length || cardLots.length) {
    const box = new THREE.BoxGeometry(1, 1, 1);
    box.translate(0, 0.5, 0);
    geometries.push(box);
    // Four wall variants, each with its own albedo and normal map. A district's
    // buildings become four draws instead of one, which the budget can carry,
    // and the street stops repeating one window down its whole length.
    const variants = [0, 1, 2, 3].map((variant) => {
      const facade = createFacade(variant);
      textures.push(facade.map, facade.normal);
      const wall = new THREE.MeshLambertMaterial({
        map: facade.map,
        normalMap: facade.normal,
        normalScale: new THREE.Vector2(0.9, 0.9),
      });
      materials.push(wall);
      return wall;
    });
    const material = variants[0];
    const matrix = new THREE.Matrix4();
    const quat = new THREE.Quaternion();
    const pos = new THREE.Vector3();
    const scale = new THREE.Vector3();
    const colour = new THREE.Color();
    const up = new THREE.Vector3(0, 1, 0);
    const tint = (i: number, mesh: THREE.InstancedMesh) => {
      colour.setHex(PALETTE[Math.floor(rand() * PALETTE.length)]);
      colour.multiplyScalar(0.9 + rand() * 0.2);
      mesh.setColorAt(i, colour);
    };
    if (solidLots.length) {
      const buckets: Array<typeof solidLots> = variants.map(() => []);
      solidLots.forEach((lot, i) => buckets[i % variants.length].push(lot));
      buckets.forEach((bucket, which) => {
        if (!bucket.length) return;
        const mesh = new THREE.InstancedMesh(box, variants[which], bucket.length);
        bucket.forEach((lot, i) => {
          pos.set(lot.x, 0, lot.z);
          quat.setFromAxisAngle(up, -lot.rot);
          scale.set(lot.w, lot.h, lot.d);
          matrix.compose(pos, quat, scale);
          mesh.setMatrixAt(i, matrix);
          tint(i, mesh);
        });
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        add(mesh, bucket.length * 12);
      });
    }
    if (cardLots.length) {
      // The plain units on a boundary kerb are a skyline, not a building anyone
      // walks past: one facade card at the front line does the job of a box for
      // a tenth of the triangles, and it is one extra draw for the whole city.
      const card = new THREE.PlaneGeometry(1, 1);
      card.translate(0, 0.5, 0);
      geometries.push(card);
      const mesh = new THREE.InstancedMesh(card, material, cardLots.length);
      cardLots.forEach((lot, i) => {
        pos.set(lot.x + lot.fx * (lot.d / 2), 0, lot.z + lot.fz * (lot.d / 2));
        quat.setFromAxisAngle(up, Math.atan2(lot.fx, lot.fz));
        scale.set(lot.w, Math.min(lot.h, 8.5), 1);
        matrix.compose(pos, quat, scale);
        mesh.setMatrixAt(i, matrix);
        tint(i, mesh);
      });
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      add(mesh, cardLots.length * 2);
    }
  }


  // --- props: what makes a wall an Alexandria wall --------------------------
  const balconies: Array<{ x: number; z: number; y: number; rot: number; tint: number }> = [];
  const awnings: Array<{ x: number; z: number; y: number; rot: number; tint: number }> = [];
  const dishes: Array<{ x: number; z: number; y: number; rot: number }> = [];
  const laundry: Array<{ x: number; z: number; y: number; rot: number; tint: number }> = [];
  const signSpots: Array<{ x: number; z: number; y: number; rot: number; which: number }> = [];
  const clutterSpots: Array<{ x: number; z: number; y: number; rot: number; which: number }> = [];
  // One buffer for every prop in the district, so props cost one draw call.
  const props = new MeshBuilder();
  if (!kerb.empty) mergeInto(props, kerb);
  // Props that are a picture rather than a shape: railings and dishes.
  const textured = new MeshBuilder();
  for (const lot of lots) {
    if (lot.plain) continue;
    const floors = Math.max(2, Math.floor(lot.h / 3.2));
    const frontX = lot.fx;
    const frontZ = lot.fz;
    const sideX = -frontZ;
    const sideZ = frontX;
    for (let f = 1; f < floors; f += 1) {
      // Balconies belong where a player sees them: the bottom three floors. A
      // stack on the seventh floor of a block is six triangles nobody can pick
      // out from a car, and the dressings are where the triangles come from.
      if (f >= 4) continue;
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
    // Clutter outside the shop: crates, a cart, a bin, a stack of gas
    // cylinders. Every shopfront is a candidate, not only the awnings, because
    // the shops without an awning are where the pavement otherwise stays bare.
    if (rand() > 0.58) {
      const side = rand() > 0.5 ? 1 : -1;
      const along = (0.9 + rand() * 1.9) * side;
      // A shop keeps its things in a cluster, not one item at a time, so a spot
      // is one to three things standing together.
      const many = 1 + Math.floor(rand() * 3);
      for (let k = 0; k < many; k += 1) {
        clutterSpots.push({
          x: lot.x + frontX * (lot.d / 2 + 0.85 + k * 0.12) + sideX * (along + k * 0.62 * side),
          z: lot.z + frontZ * (lot.d / 2 + 0.85 + k * 0.12) + sideZ * (along + k * 0.62 * side),
          y: 0.16,
          rot: Math.atan2(frontZ, frontX),
          which: Math.floor(rand() * CLUTTER.length),
        });
      }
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
      // The shop's own sign, painted on the fascia above the awning.
      if (rand() > 0.2) {
        signSpots.push({
          x: lot.x + frontX * (lot.d / 2 + 0.06),
          z: lot.z + frontZ * (lot.d / 2 + 0.06),
          y: 3.06,
          rot: Math.atan2(frontZ, frontX),
          which: Math.floor(rand() * SHOP_SIGNS.length),
        });
      }
    }
  }

  // Thin the clutter evenly across the district instead of stopping when a
  // count is reached: a cap filled lot by lot leaves the last streets bare, and
  // the last streets are where the route runs.
  // Thin the clutter by frontage, not by district: a random cut leaves a street
  // evenly tidy, and clutter is the signal that a shop is used. Clutter nearest
  // a shopfront stays, clutter on a stretch with no shop on it goes.
  const CLUTTER_CAP = 140;
  if (clutterSpots.length > CLUTTER_CAP) {
    // An awning is a shopfront. A sign is not: a pharmacy sign on a bare stretch
    // of wall would pull clutter to a place with no shop under it, so signs are
    // only the fallback when a district has no awnings at all.
    const anchors = awnings.length
      ? awnings.map((a) => ({ x: a.x, z: a.z }))
      : signSpots.map((spot) => ({ x: spot.x, z: spot.z }));
    const distanceToShop = (spot: { x: number; z: number }): number => {
      let best = Number.POSITIVE_INFINITY;
      for (const anchor of anchors) {
        const d = Math.hypot(anchor.x - spot.x, anchor.z - spot.z);
        if (d < best) best = d;
      }
      return best;
    };
    clutterSpots.sort((left, right) => distanceToShop(left) - distanceToShop(right));
    clutterSpots.length = CLUTTER_CAP;
  }

  // Balcony: the slab in geometry, the railing as one textured quad. The bars
  // were nine quads a balcony, which is a fifth of the district's triangles for
  // something nobody can count from a moving car.
  {
    const balcony = new MeshBuilder();
    const T = 0.18;
    balcony.quad([-1.3, 0, -0.5], [1.3, 0, -0.5], [1.3, 0, 0.5], [-1.3, 0, 0.5], [0, 1, 0], [0, 0, 1, 1]);
    balcony.quad([-1.3, -T, 0.5], [1.3, -T, 0.5], [1.3, 0, 0.5], [-1.3, 0, 0.5], [0, 0, 1], [0, 0, 1, 1]);
    for (const item of balconies) props.stamp(balcony, item.x, item.y, item.z, -item.rot, 0x9a9184);
    const rail = new MeshBuilder();
    rail.quad([-1.3, 0, -0.5], [1.3, 1.0, -0.5], [1.3, 0, -0.5], [-1.3, 1.0, -0.5], [0, 0, -1], [0, 0, 0.5, 1]);
    for (const item of balconies) textured.stamp(rail, item.x, item.y, item.z, -item.rot, 0xffffff);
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
  // Shop signs: one quad each, all of them in one atlas, so a district's
  // lettering is a single draw call.
  if (signSpots.length > 0) {
    const rows = Math.ceil(SHOP_SIGNS.length / SIGN_COLUMNS);
    const signs = new MeshBuilder();
    for (const spot of signSpots) {
      const u0 = (spot.which % SIGN_COLUMNS) / SIGN_COLUMNS;
      const u1 = u0 + 1 / SIGN_COLUMNS;
      const v0 = 1 - (Math.floor(spot.which / SIGN_COLUMNS) + 1) / rows;
      const v1 = v0 + 1 / rows;
      const quad = new MeshBuilder();
      quad.quad([-1.95, 0, 0], [1.95, 0.82, 0], [1.95, 0, 0], [-1.95, 0.82, 0], [0, 0, 1], [u0, v0, u1, v1]);
      signs.stamp(quad, spot.x, spot.y, spot.z, -spot.rot, 0xffffff);
    }
    const signMap = signAtlas();
    textures.push(signMap);
    const material = new THREE.MeshLambertMaterial({ map: signMap });
    materials.push(material);
    const geometry = signs.geometry();
    geometries.push(geometry);
    add(new THREE.Mesh(geometry, material), signs.triangles);
  }

  // Street clutter: one quad per thing, all of it in one atlas.
  if (clutterSpots.length > 0) {
    const rows = Math.ceil(CLUTTER.length / 5);
    const bits = new MeshBuilder();
    for (const spot of clutterSpots) {
      const item = CLUTTER[spot.which];
      const u0 = (spot.which % 5) / 5;
      const u1 = u0 + 1 / 5;
      const v0 = 1 - (Math.floor(spot.which / 5) + 1) / rows;
      const v1 = v0 + 1 / rows;
      const half = (item.w * 1.3) / 2;
      const quad = new MeshBuilder();
      quad.quad([-half, 0, 0], [half, item.h * 1.3, 0], [half, 0, 0], [-half, item.h * 1.3, 0], [0, 0, 1], [u0, v0, u1, v1]);
      bits.stamp(quad, spot.x, spot.y, spot.z, -spot.rot, 0xffffff);
    }
    const clutterMap = clutterAtlas();
    textures.push(clutterMap);
    // Lifted a little: a shopfront's own shadow is where clutter lives, and
    // without this it disappears into the wall behind it.
    const material = new THREE.MeshLambertMaterial({
      map: clutterMap,
      emissive: 0x4a4a46,
      emissiveMap: clutterMap,
      transparent: true,
      alphaTest: 0.5,
      side: THREE.DoubleSide,
    });
    materials.push(material);
    const geometry = bits.geometry();
    geometries.push(geometry);
    add(new THREE.Mesh(geometry, material), bits.triangles);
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
  // Satellite dish on the roof: one textured quad, not a fan of triangles.
  {
    const dish = new MeshBuilder();
    dish.quad([-0.55, -0.55, 0], [0.55, 0.55, 0], [0.55, -0.55, 0], [-0.55, 0.55, 0], [0, 0, 1], [0.5, 0, 1, 1]);
    for (const item of dishes) textured.stamp(dish, item.x, item.y, item.z, -item.rot, 0xffffff);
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
    // The line runs on the first street behind the Corniche, which is where the
    // Raml tram actually runs, and where the player passes it on the coastal
    // route instead of never seeing it.
    let line: CityEdge[] = [];
    let bestLength = 0;
    let nearestCoast = Number.POSITIVE_INFINITY;
    for (const list of rows.values()) {
      const mine0 = list.filter((e) => e.district === START_DISTRICT);
      if (mine0.length < 2) continue;
      const z = graph.nodes[mine0[0].a].z;
      if (z < nearestCoast) {
        nearestCoast = z;
        line = list;
        bestLength = list.reduce((n, e) => n + e.length, 0);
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
        // Measured off a photograph of an Alexandria tram at Raml station and
        // the published figures for the K-1E6: 2.2 m wide, a 0.95 m window band
        // whose sill sits 1.45 m above the rail, cream body, blue skirt and blue
        // band. A short single car, 14.5 m, because the blue cars are short.
        const parts: Array<[MeshBuilder, number, number]> = [
          [boxBuilder(2.16, 0.4, 14.4, 0), 0x1d4a80, 0],
          [boxBuilder(2.2, 2.7, 14.5, 0.4), 0xe8e0c8, 0],
          [boxBuilder(2.26, 0.95, 14.1, 1.45), 0x1d4a80, 0],
          [boxBuilder(2.12, 0.2, 14.2, 3.1), 0xd6cfba, 0],
        ];
        for (const [part, color] of parts) props.stamp(part, cx2, 0, cz2, yaw, color);
        // The ends are what a player following the tram sees most, so they get
        // glass and a destination sign instead of a blank slab.
        // One builder per colour: a stamp tints everything it holds, so nesting
        // builders in different colours would paint them all the same.
        const endGlass = new MeshBuilder();
        const endSign = new MeshBuilder();
        for (const end of [7.26, -7.26]) {
          endGlass.stamp(boxBuilder(1.74, 0.88, 0.1, 1.48), 0, 0, end, 0, 0x1b3550);
          endSign.stamp(boxBuilder(1.16, 0.26, 0.09, 2.62), 0, 0, end, 0, 0x22262a);
        }
        props.stamp(endGlass, cx2, 0, cz2, yaw, 0x1b3550);
        props.stamp(endSign, cx2, 0, cz2, yaw, 0x22262a);
        // Door seams, below the glass only: a pale panel across the window band
        // would break the run of windows and read as an extra-wide pillar.
        const doors = new MeshBuilder();
        for (const side of [-1, 1]) {
          for (const along of [-4.95, -4.05, 4.05, 4.95]) {
            doors.stamp(boxBuilder(0.06, 0.92, 0.07, 0.52), side * 1.12, 0, along, 0, 0);
          }
        }
        props.stamp(doors, cx2, 0, cz2, yaw, 0xc4bca6);
        // The pantograph is the cheapest thing that says tram and not bus: two
        // arms off the roof and a contact bar at the top of them.
        const pant = new MeshBuilder();
        const armUp = 0.75 / 1.25;
        const armDn = 0.8 / 1.05;
        pant.quad([-0.45, 3.3, -1.3], [0.45, 3.3, -1.3], [0.45, 4.5, 0.3], [-0.45, 4.5, 0.3], [0, -armUp, 0.66], [0, 0, 1, 1]);
        pant.quad([0.45, 3.3, -1.3], [-0.45, 3.3, -1.3], [-0.45, 4.5, 0.3], [0.45, 4.5, 0.3], [0, armUp, -0.66], [0, 0, 1, 1]);
        pant.quad([-0.45, 4.5, 0.3], [0.45, 4.5, 0.3], [0.45, 3.3, 1.35], [-0.45, 3.3, 1.35], [0, armDn, 0.72], [0, 0, 1, 1]);
        pant.quad([0.45, 4.5, 0.3], [-0.45, 4.5, 0.3], [-0.45, 3.3, 1.35], [0.45, 3.3, 1.35], [0, -armDn, -0.72], [0, 0, 1, 1]);
        pant.stamp(boxBuilder(1.5, 0.07, 0.16, 4.5), 0, 0, 0.3, 0, 0);
        pant.stamp(boxBuilder(0.9, 0.16, 0.3, 3.24), 0, 0, 0, 0, 0);
        props.stamp(pant, cx2, 0, cz2, yaw, 0x3a3f45);
        // Window pillars: without them the band is a painted stripe, not glass.
        const pillar = boxBuilder(0.09, 0.95, 0.06, 0);
        const pillars = new MeshBuilder();
        // The car's length runs along its local z, so the pillars march along z
        // and stand on the two sides at local x. Alexandria's cars have long
        // windows and thin pillars; wide pillars read as a bus with a stripe.
        for (let along = -6.3; along <= 6.3; along += 1.8) {
          // No pillar at a door: the doorway is one wide opening of glass.
          if (Math.abs(Math.abs(along) - 4.5) < 0.7) continue;
          for (const side of [-1, 1]) pillars.stamp(pillar, side * 1.14, 1.45, along, 0, 0xe8e0c8);
        }
        props.stamp(pillars, cx2, 0, cz2, yaw, 0xe8e0c8);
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
      for (const spot of spots) props.stamp(pole, spot.x, 0.16, spot.z, -spot.rot, 0x4a5258);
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

  // --- the landmark the district is known by -------------------------------
  // A player who knows this city should be able to name where he is from the
  // shape over the rooftops: Qaitbay's keep, the casino at Shatbi, the palace at
  // Montazah. One per district, stamped into the props buffer so it costs no
  // draw call, and placed on the inland side of the coast road where a driver
  // passes it.
  {
    const stone = new MeshBuilder();
    const slab = (x: number, y: number, z: number, w: number, h: number, d: number, colour: number) => {
      const hw = w / 2;
      const hd = d / 2;
      const y1 = y + h;
      stone.face([x - hw, y1, z - hd], [x + hw, y1, z - hd], [x + hw, y1, z + hd], [x - hw, y1, z + hd], [0, 1, 0], colour);
      stone.face([x - hw, y, z - hd], [x + hw, y, z - hd], [x + hw, y1, z - hd], [x - hw, y1, z - hd], [0, 0, -1], colour);
      stone.face([x - hw, y, z + hd], [x + hw, y, z + hd], [x + hw, y1, z + hd], [x - hw, y1, z + hd], [0, 0, 1], colour);
      stone.face([x - hw, y, z - hd], [x - hw, y, z + hd], [x - hw, y1, z + hd], [x - hw, y1, z - hd], [-1, 0, 0], colour);
      stone.face([x + hw, y, z - hd], [x + hw, y, z + hd], [x + hw, y1, z + hd], [x + hw, y1, z - hd], [1, 0, 0], colour);
    };
    const cone = (x: number, y: number, z: number, r: number, h: number, sides: number, colour: number) => {
      for (let i = 0; i < sides; i += 1) {
        const a0 = (i / sides) * Math.PI * 2;
        const a1 = ((i + 1) / sides) * Math.PI * 2;
        const mid = (a0 + a1) / 2;
        stone.face(
          [x + Math.cos(a0) * r, y, z + Math.sin(a0) * r],
          [x + Math.cos(a1) * r, y, z + Math.sin(a1) * r],
          [x, y + h, z],
          [x, y + h, z],
          [Math.cos(mid), 0.4, Math.sin(mid)],
          colour,
        );
      }
    };
    // The seaward kerb at this x: nearest street point, its normal, and the side
    // whose normal points at lower z (the sea). 14 m clear of the centre line is
    // a pavement and a beach edge, not a carriageway.
    const landmarkSeawardZ = (lx: number, guess: number): number => {
      let best: { d: number; pz: number; nz: number } | null = null;
      for (const e of graph.edges) {
        const a = graph.nodes[e.a];
        const b = graph.nodes[e.b];
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const len2 = dx * dx + dz * dz || 1;
        let t = ((lx - a.x) * dx + (guess - a.z) * dz) / len2;
        t = Math.max(0, Math.min(1, t));
        const px = a.x + dx * t;
        const pz = a.z + dz * t;
        const d = Math.hypot(px - lx, pz - guess);
        if (!best || d < best.d) best = { d, pz, nz: dx / Math.sqrt(len2) };
      }
      if (!best) return guess - 14;
      const sign = best.nz > 0 ? -1 : 1;
      return best.pz + best.nz * sign * 14;
    };
    const kind: LandmarkKind = district.landmark;
    const centreX = (district.box.x0 + district.box.x1) / 2;
    const coast = coastZ(centreX);
    // At the entrance to the district and at the front of the block, not at its
    // centre and 34 m back: a landmark the driver reaches a minute after the
    // name has gone off the screen names nothing. Here he passes it on the way
    // in, with only the pavement between him and it.
    // 130 m along the district rather than 60: a landmark beside the road is a
    // thing you pass, and the chase camera caught Qaitbay for about eight metres
    // of travel at the extreme left edge of the frame. A landmark ahead on the
    // axis the car is heading down is the one a driver sees coming. Measured at
    // 60 m: screen x 86 at 0.010, 67 at 0.015, 6 at 0.024, -81 at 0.030.
    const x = district.box.x0 + Math.min(130, (district.box.x1 - district.box.x0) * 0.55);
    // 8 m off the kerb, not the 20 m the real fort stands out on its spit. The
    // chase camera is a 30 degree field on a portrait phone, and a landmark 20 m
    // to the seaward side never enters the frame until the car is alongside it:
    // measured, the fort projected to screen x -120 at 33 m ahead. A building a
    // driver only sees out of the corner of his eye does not name the district,
    // and naming it is the landmark's whole job. The water, the spit and the sea
    // wall stay where they are, so the setting still reads as Qaitbay. Do not
    // "correct" this back to the surveyed position.
    // Off the road's seaward kerb, not off the coastline at the district entry.
    // The coast curves away from the Corniche by the time the landmark's x comes
    // round, so a landmark placed against coastZ stood across the road from the
    // water. Find the street nearest this x, take its own normal, and put the
    // landmark on the side that faces the sea.
    const z = district.box.z0 === 0 ? landmarkSeawardZ(x, coast) : coast + 9;
    if (kind === "fort") {
      // Qaitbay is a limestone fort on its own spit: an outer rampart with round
      // corner towers, a stepped keep inside it, and the small mosque with its
      // dome and minaret showing above the wall. Stone courses, because one flat
      // slab of one colour is what made it read as a grey block.
      const stone = [0xc2a878, 0xb89d6d, 0xcbb287];
      const course = (cx: number, y: number, w: number, h: number, d: number, i: number) =>
        slab(cx, y, z, w, h, d, stone[i % stone.length]);
      // Outer rampart: four walls, not a solid block, with a walkway on top.
      course(x - 17, 0, 3.4, 7, 34, 0);
      course(x + 17, 0, 3.4, 7, 34, 1);
      course(x, 0, 37, 7, 3.4, 2);
      course(x, 0, 37, 7, 3.4, 0);
      // Crenellations along the seaward wall: without them the wall is a slab
      // with a straight top edge, which is the one thing a fort never has.
      for (let i = -8; i <= 8; i += 1) {
        slab(x + i * 2.1, 7, z - 17, 1.2, 1.4, 1.2, 0xcbb287);
      }
      for (const [tx, tz] of [[-17, -17], [17, -17], [-17, 17], [17, 17]]) {
        slab(x + tx, 0, z + tz, 7.4, 9, 7.4, 0xd2bf99);
        for (let i = -1; i <= 1; i += 1) {
          slab(x + tx + i * 2.4, 9, z + tz, 1.5, 1.5, 1.5, 0xd9c8a4);
        }
      }
      // The keep, stepped twice so it is a mass and not a box.
      course(x, 0, 20, 12, 20, 1);
      course(x, 12, 16, 4.5, 16, 2);
      course(x, 16.5, 11, 3.5, 11, 0);
      // The mosque: a drum, a dome and a minaret, the shapes that name it.
      cone(x - 4.5, 20, z - 4.5, 4.0, 4.2, 10, 0x8fa795);
      slab(x - 4.5, 17, z - 4.5, 6.2, 3, 6.2, 0xc2a878);
      // The minaret is the tallest thing in the district on purpose: it is what
      // a driver recognises from four hundred metres, and it is the vertical the
      // skyline was missing.
      slab(x + 5.2, 17, z - 5, 2.4, 12, 2.4, 0xcbb287);
      slab(x + 5.2, 26.5, z - 5, 3.0, 0.6, 3.0, 0xb89d6d);
      slab(x + 5.2, 27.1, z - 5, 1.8, 6, 1.8, 0xcbb287);
      cone(x + 5.2, 33.1, z - 5, 1.6, 4.4, 8, 0x8fa795);
      // Buttress ribs on the keep's seaward face: vertical division, so the wall
      // has a rhythm instead of being a painted plane.
      for (let i = -2; i <= 2; i += 1) {
        slab(x + i * 4, 0, z - 10.2, 1.3, 11, 1.4, 0xcfbb95);
      }
    } else if (kind === "casino") {
      slab(x, 0, z, 34, 6, 16, 0xf2ece0);
      slab(x, 6, z, 30, 4, 12, 0xe6dfd0);
      for (let i = -3; i <= 3; i += 1) slab(x + i * 4.6, 6, z - 6.4, 1.1, 4, 1.1, 0xfaf6ec);
      cone(x, 10, z, 9, 4.5, 8, 0x8fae9a);
      cone(x, 0, z, 2.2, 3, 6, 0xf2ece0);
    } else if (kind === "palace") {
      slab(x, 0, z, 46, 9, 20, 0xf0e7d4);
      slab(x - 20, 9, z, 8, 7, 8, 0xe8dfc8);
      slab(x + 20, 9, z, 8, 7, 8, 0xe8dfc8);
      cone(x - 20, 16, z, 4.6, 5, 8, 0x7d9a83);
      cone(x + 20, 16, z, 4.6, 5, 8, 0x7d9a83);
      slab(x, 9, z + 8, 10, 4, 8, 0xe8dfc8);
      cone(x, 13, z + 8, 5, 4.5, 8, 0x7d9a83);
      // The long garden wall in front of it.
      slab(x, 0, z - 13, 60, 2.4, 1.2, 0xded2b6);
      for (let i = -4; i <= 4; i += 1) cone(x + i * 12, 0, z - 17, 2.4, 6, 7, 0x3f6b45);
    } else if (kind === "mosque") {
      slab(x, 0, z, 26, 8, 20, 0xefe6d2);
      cone(x, 8, z, 8, 6, 10, 0x6f8f77);
      slab(x + 13, 0, z + 4, 3.2, 20, 3.2, 0xe8ddc6);
      slab(x + 13, 20, z + 4, 4.6, 1, 4.6, 0xd3c7ad);
      cone(x + 13, 21, z + 4, 2.2, 4, 8, 0x6f8f77);
    } else if (kind === "bridge") {
      // The twin arches over the corniche, seen from the road under them.
      for (const side of [-1, 1]) {
        for (let i = 0; i < 6; i += 1) {
          const a0 = (i / 6) * Math.PI;
          const a1 = ((i + 1) / 6) * Math.PI;
          const r = 15;
          stone.face(
            [x + Math.cos(a0) * r, 6 + Math.sin(a0) * r, z - 26 * side],
            [x + Math.cos(a1) * r, 6 + Math.sin(a1) * r, z - 26 * side],
            [x + Math.cos(a1) * (r + 2.4), 6 + Math.sin(a1) * (r + 2.4), z - 26 * side],
            [x + Math.cos(a0) * (r + 2.4), 6 + Math.sin(a0) * (r + 2.4), z - 26 * side],
            [0, 0, -side],
            0xe9dfca,
          );
        }
        slab(x, 21, z - 26 * side, 34, 1.6, 4, 0xefe6d2);
      }
    } else if (kind === "station") {
      slab(x, 0, z, 40, 7, 18, 0xe6d9bd);
      slab(x, 7, z, 44, 1.4, 22, 0xcdbf9f);
      slab(x - 14, 0, z - 2, 7, 15, 7, 0xded0b0);
      cone(x - 14, 15, z - 2, 4, 4, 4, 0x8fae9a);
    } else if (kind === "theatre") {
      for (let i = 0; i < 6; i += 1) {
        const r = 14 - i * 1.6;
        for (let k = 0; k < 10; k += 1) {
          const a = Math.PI + (k / 9) * Math.PI;
          slab(x + Math.cos(a) * r, i * 1.4, z + Math.sin(a) * r, 2.6, 1.4, 2.6, i % 2 ? 0xdccfb2 : 0xcbbb9a);
        }
      }
    } else if (kind === "pillar") {
      slab(x, 0, z, 8, 3, 8, 0xcbbb9a);
      slab(x, 3, z, 3, 21, 3, 0xe4d8bc);
      slab(x, 24, z, 5, 1.6, 5, 0xdccfb2);
    } else if (kind === "tower") {
      slab(x, 0, z, 6, 24, 6, 0xefe6d2);
      slab(x, 24, z, 8, 1.6, 8, 0xd8cbb0);
      slab(x, 25.6, z, 4.4, 5, 4.4, 0xf6efdd);
      cone(x, 30.6, z, 3, 3.4, 6, 0x8fae9a);
    } else if (kind === "club") {
      slab(x, 0, z, 40, 5, 14, 0xf2ece0);
      for (let i = -4; i <= 4; i += 1) slab(x + i * 4.4, 0, z - 7, 1, 5, 1, 0xfaf6ec);
      slab(x, 5, z, 40, 1.2, 14, 0xdfd4bb);
    } else if (kind === "pavilion") {
      slab(x, 0, z, 14, 4, 10, 0xf2ece0);
      slab(x, 4, z, 16, 0.8, 12, 0x8fae9a);
      for (let i = -1; i <= 1; i += 1) slab(x + i * 4.6, 0, z - 5, 0.9, 4, 0.9, 0xfaf6ec);
    } else if (kind === "beach") {
      slab(x, 0, z, 10, 3, 6, 0xf0e7d4);
      slab(x, 3, z, 11, 0.7, 7, 0xc4553f);
      slab(x + 12, 0, z - 4, 3, 5, 3, 0xe6d9bd);
      slab(x + 12, 5, z - 4, 4.4, 0.6, 4.4, 0xc4553f);
    } else if (kind === "square") {
      slab(x, 0, z, 10, 2, 10, 0xd8cbb0);
      slab(x, 2, z, 3.4, 9, 3.4, 0x8d8574);
      slab(x, 11, z, 2.2, 4, 2.2, 0xbfae8e);
    }
    if (!stone.empty) {
      const spotX = x;
      const spotZ = z;
      // A transform applied where the geometry already carries it is the second
      // bug of this kind in this file, after the tint written instead of
      // multiplied. The landmark builder writes world coordinates: every slab
      // above is placed at x and z, not at an origin. stamp() then translated
      // the result by x and z again, so every landmark in the city was drawn at
      // twice its own offset from the origin. Qaitbay, authored for the spit at
      // x 60 z -32, was landing at x 120 z -64, out to sea and out of frame.
      // When a prop is missing, check whether its coordinates are already final
      // before assuming the geometry is wrong.
      if (!onRoad(spotX, spotZ, 24, 24, 0)) props.stamp(stone, 0, 0, 0, 0, 0xffffff);
      else props.stamp(stone, 0, 0, 26, 0, 0xffffff);
    }
  }

  // --- wave breakers along the sea wall ------------------------------------
  // The concrete blocks that break the waves are a real feature of this coast,
  // not decoration on a beach: they belong on the water side of the corniche
  // kerb, in a line the player drives past.
  if (district.box.z0 === 0) {
    const blocks = new MeshBuilder();
    const block = (x: number, z: number, rot: number) => {
      const hw = 1.3;
      const hd = 1.1;
      const h = 1.5;
      const corners = [
        [-hw, -hd],
        [hw, -hd],
        [hw, hd],
        [-hw, hd],
      ].map(([dx, dz]) => ({
        x: x + dx * Math.cos(rot) - dz * Math.sin(rot),
        z: z + dx * Math.sin(rot) + dz * Math.cos(rot),
      }));
      blocks.face(
        [corners[0].x, 0, corners[0].z],
        [corners[1].x, 0, corners[1].z],
        [corners[2].x, h, corners[2].z],
        [corners[3].x, h, corners[3].z],
        [Math.sin(rot), 0.6, -Math.cos(rot)],
        0xb8b4a8,
      );
      blocks.face(
        [corners[3].x, 0, corners[3].z],
        [corners[2].x, 0, corners[2].z],
        [corners[1].x, h, corners[1].z],
        [corners[0].x, h, corners[0].z],
        [Math.sin(rot), 0.6, -Math.cos(rot)],
        0xa8a498,
      );
    };
    for (let bx = district.box.x0 + 12; bx < district.box.x1 - 8; bx += 15) {
      const z = coastZ(bx) - ROAD_WIDTH.corniche / 2 - PAVEMENT - 2.4;
      block(bx, z, rand() * 0.6);
    }
    if (!blocks.empty) props.stamp(blocks, 0, 0, 0, 0, 0xffffff);
  }

  // --- one minaret above the shopfront band --------------------------------
  // The skyline of this city is broken by minarets, and one a district is
  // enough to say so. Stamped into the props buffer, so it costs no draw call.
  {
    const minaret = new MeshBuilder();
    const shaft = (base: number, top: number, y0: number, y1: number, colour: number) => {
      for (let i = 0; i < 4; i += 1) {
        const a0 = (i / 4) * Math.PI * 2;
        const a1 = ((i + 1) / 4) * Math.PI * 2;
        const mid = (a0 + a1) / 2;
        minaret.face(
          [Math.cos(a0) * base, y0, Math.sin(a0) * base],
          [Math.cos(a1) * base, y0, Math.sin(a1) * base],
          [Math.cos(a1) * top, y1, Math.sin(a1) * top],
          [Math.cos(a0) * top, y1, Math.sin(a0) * top],
          [Math.cos(mid), 0, Math.sin(mid)],
          colour,
        );
      }
    };
    shaft(1.15, 0.95, 0, 12, 0xe8ddc6);
    shaft(1.9, 1.9, 12, 12.4, 0xd3c7ad);
    shaft(0.95, 0.78, 12.4, 17.4, 0xe8ddc6);
    shaft(0.78, 0.05, 17.4, 19.6, 0x6f8f77);
    shaft(0.05, 0.02, 19.6, 21, 0xc9a15a);
    let spot: { x: number; z: number } | null = null;
    for (const [fx, fz] of [[0.34, 0.34], [-0.34, 0.34], [0.34, -0.34], [-0.34, -0.34], [0.5, 0.18], [0.18, 0.5]]) {
      const cx = district.box.x0 + (district.box.x1 - district.box.x0) * (0.5 + fx * 0.5);
      const cz = district.box.z0 + (district.box.z1 - district.box.z0) * (0.5 + fz * 0.5);
      if (onRoad(cx, cz, 4, 4, 0)) continue;
      if (district.box.z0 === 0 && cz <= coastZ(cx) + 8) continue;
      spot = { x: cx, z: cz };
      break;
    }
    if (spot) props.stamp(minaret, spot.x, 0, spot.z, rand() * Math.PI, 0xffffff);
  }

  // --- palms on the sea front ----------------------------------------------
  if (district.box.z0 === 0) {
    // A palm is a silhouette: a trunk that leans and a crown of drooping fronds.
    // A cone on a pole reads as a placeholder next to a building with shutters,
    // so the trunk bends and the crown is eight frond cards.
    const TRUNK_H = 7.4;
    const LEAN = 1.15;
    // Four sides, not a bent cylinder: eight triangles instead of twenty and the
    // same silhouette at any distance a player sees a palm from.
    const trunkBuilder = new MeshBuilder();
    for (let i = 0; i < 4; i += 1) {
      const a0 = (i / 4) * Math.PI * 2;
      const a1 = ((i + 1) / 4) * Math.PI * 2;
      const mid = (a0 + a1) / 2;
      trunkBuilder.face(
        [Math.cos(a0) * 0.32, 0, Math.sin(a0) * 0.32],
        [Math.cos(a1) * 0.32, 0, Math.sin(a1) * 0.32],
        [LEAN + Math.cos(a1) * 0.2, TRUNK_H, Math.sin(a1) * 0.2],
        [LEAN + Math.cos(a0) * 0.2, TRUNK_H, Math.sin(a0) * 0.2],
        [Math.cos(mid), 0, Math.sin(mid)],
        0x8a6a44,
      );
    }
    const trunk = trunkBuilder.geometry();
    const fronds = new MeshBuilder();
    const FRONDS = 12;
    for (let i = 0; i < FRONDS; i += 1) {
      const angle = (i / FRONDS) * Math.PI * 2 + 0.22;
      const dx = Math.cos(angle);
      const dz = Math.sin(angle);
      const px = -dz;
      const pz = dx;
      const base = 0.35;
      const reach = 3.05;
      const drop = 1.45;
      const wide = 0.54;
      fronds.quadUVs(
        [LEAN + dx * base - px * wide, TRUNK_H, dz * base - pz * wide],
        [LEAN + dx * base + px * wide, TRUNK_H, dz * base + pz * wide],
        [LEAN + dx * reach + px * wide * 0.55, TRUNK_H - drop, dz * reach + pz * wide * 0.55],
        [LEAN + dx * reach - px * wide * 0.55, TRUNK_H - drop, dz * reach - pz * wide * 0.55],
        [0, 1, 0],
        [0, 0],
        [0, 1],
        [1, 1],
        [1, 0],
      );
    }
    const crown = fronds.geometry();
    geometries.push(trunk, crown);
    const trunkMaterial = new THREE.MeshLambertMaterial({ color: 0x8a6a44 });
    const frondTexture = createFrondTexture();
    textures.push(frondTexture);
    const crownMaterial = new THREE.MeshLambertMaterial({
      map: frondTexture,
      transparent: true,
      alphaTest: 0.3,
      side: THREE.DoubleSide,
    });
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
        // Each palm leans its own way, so the row is not a fence of clones.
        const lean = (rand() - 0.5) * 0.16;
        const scale = 0.86 + rand() * 0.3;
        matrix.makeRotationY(rand() * Math.PI * 2);
        matrix.multiply(new THREE.Matrix4().makeRotationZ(lean));
        matrix.scale(new THREE.Vector3(scale, scale, scale));
        matrix.setPosition(s.x, 0, s.z);
        trunkMesh.setMatrixAt(i, matrix);
        crownMesh.setMatrixAt(i, matrix);
      });
      trunkMesh.instanceMatrix.needsUpdate = true;
      crownMesh.instanceMatrix.needsUpdate = true;
      add(trunkMesh, spots.length * 8);
      add(crownMesh, spots.length * 14);
    }

    // The water, the beach and the waterline, laid along the coast rather than
    // as one flat plate. The coastline bends about thirty metres across a
    // district, so a plate square to it floods the Corniche at one end and
    // leaves bare ground at the other; and the old plate sat below the ground
    // plane, which is why the sea was never in the picture at all.
    //
    // The seaward pavement edge is the datum: the beach runs from there to the
    // water, the water runs out to the haze, and nothing overlaps the road.
    const SEA_DEPTH = 460;
    const BEACH = 15.5;
    const slice = 40;
    const seaTexture = createSeaTexture();
    textures.push(seaTexture);
    const seaMaterial = new THREE.MeshLambertMaterial({ map: seaTexture });
    materials.push(seaMaterial);
    const sea = new MeshBuilder();
    const sand = new MeshBuilder();
    const foam = new MeshBuilder();
    const shoreEdge = (x: number): number => coastZ(x) - ROAD_WIDTH.corniche / 2 - PAVEMENT;
    for (let x = district.box.x0; x < district.box.x1; x += slice) {
      const x1 = Math.min(district.box.x1, x + slice);
      const edge0 = shoreEdge(x);
      const edge1 = shoreEdge(x1);
      const far0 = edge0 - SEA_DEPTH;
      const far1 = edge1 - SEA_DEPTH;
      sea.quadUVs(
        [x, -0.01, far0],
        [x1, -0.01, far1],
        [x1, -0.01, edge1],
        [x, -0.01, edge0],
        [0, 1, 0],
        [0, 0],
        [1, 0],
        [1, SEA_DEPTH / slice],
        [0, SEA_DEPTH / slice],
      );
      sand.quad(
        [x, 0.02, edge0 - BEACH],
        [x1, 0.02, edge1 - BEACH],
        [x1, 0.02, edge1],
        [x, 0.02, edge0],
        [0, 1, 0],
        [0, 0, 1, 1],
      );
      // The waterline itself: a pale band where the sand runs into the water,
      // so the shore is a line in the picture instead of two planes meeting.
      foam.face(
        [x, 0.03, edge0 - BEACH - 0.9],
        [x1, 0.03, edge1 - BEACH - 0.9],
        [x1, 0.03, edge1 - BEACH + 1.6],
        [x, 0.03, edge0 - BEACH + 1.6],
        [0, 1, 0],
        0xe4f0ef,
      );
    }
    if (!sea.empty) {
      const geometry = sea.geometry();
      geometries.push(geometry);
      add(new THREE.Mesh(geometry, seaMaterial), sea.triangles);
    }
    if (!sand.empty) {
      // Lit only by a low sun and a cool sky, plain sand came out olive and
      // read as more ground. A little of its own light keeps it sand.
      const material = new THREE.MeshLambertMaterial({ color: 0xe8dcc0, emissive: 0x2e2a20 });
      materials.push(material);
      const geometry = sand.geometry();
      geometries.push(geometry);
      add(new THREE.Mesh(geometry, material), sand.triangles);
    }
    if (!foam.empty) mergeInto(props, foam);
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
  if (!textured.empty) {
    const propMap = propTexture();
    textures.push(propMap);
    const material = new THREE.MeshLambertMaterial({
      map: propMap,
      transparent: true,
      alphaTest: 0.4,
      side: THREE.DoubleSide,
    });
    materials.push(material);
    const geometry = textured.geometry();
    geometries.push(geometry);
    add(new THREE.Mesh(geometry, material), textured.triangles);
  }
  if (!props.empty) {
    const material = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    materials.push(material);
    const geometry = props.geometry();
    geometries.push(geometry);
    add(new THREE.Mesh(geometry, material), props.triangles);
  }

  group.userData.lots = lots.length;
  const cost: ChunkCost = { draws: group.children.length, triangles, textures: textures.length, pavementCuts };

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
