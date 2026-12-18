import * as THREE from "three";
import { mergeParts } from "../taxi-art";

/**
 * The realistic layer for the Raml street.
 *
 * Everything in here is drawn from data the game already has: the OpenStreetMap
 * footprints in `raml.json`, the carriageway widths on its centre-lines, and the
 * verified shop list in `shops.json`. Nothing is a photograph of a real business
 * - the facades are built from what a frontage looks like, with the shop's own
 * colours and name on the board.
 *
 * The materials are physically based (MeshStandardMaterial) and lit by an
 * environment map generated from the same sky the player sees, so a wall in
 * shade is lit by the sky and not by a flat ambient colour. That is the
 * difference between a painted model and a street.
 */

/* ------------------------------------------------------------------ noise -- */

/** Deterministic value noise: the same frame every load, comparable run to run. */
function rng(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function canvasOf(width: number, height: number) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

/** Fine grain over the whole canvas: the thing every real surface has. */
function grain(context: CanvasRenderingContext2D, width: number, height: number, amount: number, seed: number) {
  const image = context.getImageData(0, 0, width, height);
  const data = image.data;
  const random = rng(seed);
  for (let index = 0; index < data.length; index += 4) {
    const shift = (random() - 0.5) * amount;
    data[index] = Math.max(0, Math.min(255, data[index] + shift));
    data[index + 1] = Math.max(0, Math.min(255, data[index + 1] + shift));
    data[index + 2] = Math.max(0, Math.min(255, data[index + 2] + shift));
  }
  context.putImageData(image, 0, 0);
}

/**
 * A normal map from a height field. Sobel on the luminance of a greyscale
 * canvas: cheap, and enough to make asphalt catch the sun at a grazing angle,
 * which is the whole reason a road reads as a surface.
 */
function normalFromHeight(height: HTMLCanvasElement, strength: number) {
  const width = height.width;
  const tall = height.height;
  const source = height.getContext("2d")?.getImageData(0, 0, width, tall);
  const out = canvasOf(width, tall);
  const context = out.getContext("2d");
  if (!source || !context) return out;
  const image = context.createImageData(width, tall);
  const at = (x: number, y: number) => {
    const px = ((y + tall) % tall) * width + ((x + width) % width);
    return source.data[px * 4] / 255;
  };
  for (let y = 0; y < tall; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const dx =
        at(x - 1, y - 1) + 2 * at(x - 1, y) + at(x - 1, y + 1) -
        (at(x + 1, y - 1) + 2 * at(x + 1, y) + at(x + 1, y + 1));
      const dy =
        at(x - 1, y - 1) + 2 * at(x, y - 1) + at(x + 1, y - 1) -
        (at(x - 1, y + 1) + 2 * at(x, y + 1) + at(x + 1, y + 1));
      const index = (y * width + x) * 4;
      image.data[index] = Math.max(0, Math.min(255, 128 + dx * strength * 127));
      image.data[index + 1] = Math.max(0, Math.min(255, 128 + dy * strength * 127));
      image.data[index + 2] = 255;
      image.data[index + 3] = 255;
    }
  }
  context.putImageData(image, 0, 0);
  return out;
}

function texture(canvas: HTMLCanvasElement, repeat = 1, srgb = true) {
  const map = new THREE.CanvasTexture(canvas);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(repeat, repeat);
  map.anisotropy = 8;
  if (srgb) map.colorSpace = THREE.SRGBColorSpace;
  return map;
}

/* -------------------------------------------------------------- surfaces -- */

/** Asphalt, at 4 m to the tile: aggregate, patches, tar seams, wheel tracks. */
export function asphaltSurface() {
  const size = 512;
  const albedo = canvasOf(size, size);
  const context = albedo.getContext("2d");
  if (!context) return { map: texture(albedo), normal: null, roughness: null };

  context.fillStyle = "#3b3b3d";
  context.fillRect(0, 0, size, size);
  const random = rng(7);
  // Aggregate: the stones in the mix, half of them lighter than the binder.
  for (let stone = 0; stone < 24000; stone += 1) {
    const x = random() * size;
    const y = random() * size;
    const shade = 44 + Math.floor(random() * 46);
    context.fillStyle = `rgb(${shade},${shade + 1},${shade + 3})`;
    context.fillRect(x, y, 1 + random() * 1.6, 1 + random() * 1.6);
  }
  // Two polished wheel tracks, where traffic has worn the binder.
  const track = context.createLinearGradient(0, 0, size, 0);
  track.addColorStop(0, "rgba(0,0,0,0)");
  track.addColorStop(0.28, "rgba(150,150,150,0.13)");
  track.addColorStop(0.42, "rgba(150,150,150,0.16)");
  track.addColorStop(0.56, "rgba(0,0,0,0)");
  track.addColorStop(0.72, "rgba(150,150,150,0.16)");
  track.addColorStop(0.86, "rgba(150,150,150,0.13)");
  track.addColorStop(1, "rgba(0,0,0,0)");
  context.fillStyle = track;
  context.fillRect(0, 0, size, size);
  // Patches: a rectangle of newer, darker asphalt with a hard edge.
  for (let patch = 0; patch < 7; patch += 1) {
    const x = random() * size * 0.8;
    const y = random() * size * 0.8;
    const w = 40 + random() * 130;
    const h = 24 + random() * 90;
    context.fillStyle = `rgba(${26 + random() * 14},${26 + random() * 14},${28 + random() * 14},0.45)`;
    context.fillRect(x, y, w, h);
    context.strokeStyle = "rgba(24,24,26,0.35)";
    context.lineWidth = 1.5;
    context.strokeRect(x, y, w, h);
  }
  // Tar seams: the snake of a crack that was filled and never levelled.
  for (let seam = 0; seam < 5; seam += 1) {
    context.strokeStyle = "rgba(24,24,26,0.55)";
    context.lineWidth = 1 + random() * 2;
    context.beginPath();
    let x = random() * size;
    let y = 0;
    context.moveTo(x, y);
    while (y < size) {
      x += (random() - 0.5) * 26;
      y += 12 + random() * 22;
      context.lineTo(x, y);
    }
    context.stroke();
  }
  grain(context, size, size, 16, 11);

  // Height for the normal map: the grain again, at a coarser scale.
  const height = canvasOf(size, size);
  const hc = height.getContext("2d");
  if (hc) {
    hc.fillStyle = "#808080";
    hc.fillRect(0, 0, size, size);
    const r2 = rng(23);
    for (let stone = 0; stone < 12000; stone += 1) {
      const shade = 96 + Math.floor(r2() * 70);
      hc.fillStyle = `rgb(${shade},${shade},${shade})`;
      hc.beginPath();
      hc.arc(r2() * size, r2() * size, 0.6 + r2() * 1.8, 0, Math.PI * 2);
      hc.fill();
    }
  }
  const normal = texture(normalFromHeight(height, 1.4), 1, false);
  return {
    map: texture(albedo),
    normal,
    // Damp-looking patches are smoother than the binder around them.
    roughness: texture(albedo, 1, false),
  };
}

/** Pavement slabs, at 1.6 m to the tile: two by two, with joints and wear. */
export function pavementSurface() {
  const size = 512;
  const albedo = canvasOf(size, size);
  const context = albedo.getContext("2d");
  if (!context) return { map: texture(albedo), normal: null };
  const random = rng(41);
  context.fillStyle = "#6d685c";
  context.fillRect(0, 0, size, size);
  const slab = size / 2;
  for (let row = 0; row < 2; row += 1) {
    for (let column = 0; column < 2; column += 1) {
      const x = column * slab;
      const y = row * slab;
      const tone = 104 + Math.floor(random() * 22);
      context.fillStyle = `rgb(${tone + 12},${tone + 6},${tone - 8})`;
      context.fillRect(x + 3, y + 3, slab - 6, slab - 6);
      // Stains and the darker half of a slab that never dries.
      for (let stain = 0; stain < 24; stain += 1) {
        context.fillStyle = random() > 0.5 ? "rgba(60,52,36,0.10)" : "rgba(255,250,235,0.08)";
        const sx = x + 4 + random() * (slab - 8);
        const sy = y + 4 + random() * (slab - 8);
        context.beginPath();
        context.arc(sx, sy, 2 + random() * 12, 0, Math.PI * 2);
        context.fill();
      }
      // A chipped corner.
      if (random() > 0.6) {
        context.fillStyle = "rgba(40,36,28,0.55)";
        context.beginPath();
        context.moveTo(x + 3, y + 3);
        context.lineTo(x + 3 + 18 + random() * 20, y + 3);
        context.lineTo(x + 3, y + 3 + 14 + random() * 18);
        context.closePath();
        context.fill();
      }
    }
  }
  // The joints: a dark line with a lit lip on one side.
  context.strokeStyle = "rgba(40,34,24,0.65)";
  context.lineWidth = 4;
  for (let at = 0; at <= 2; at += 1) {
    context.beginPath();
    context.moveTo(at * slab, 0);
    context.lineTo(at * slab, size);
    context.moveTo(0, at * slab);
    context.lineTo(size, at * slab);
    context.stroke();
  }
  grain(context, size, size, 12, 43);
  const height = canvasOf(size, size);
  const hc = height.getContext("2d");
  if (hc) {
    hc.fillStyle = "#c0c0c0";
    hc.fillRect(0, 0, size, size);
    hc.strokeStyle = "#404040";
    hc.lineWidth = 5;
    for (let at = 0; at <= 2; at += 1) {
      hc.beginPath();
      hc.moveTo(at * slab, 0);
      hc.lineTo(at * slab, size);
      hc.moveTo(0, at * slab);
      hc.lineTo(size, at * slab);
      hc.stroke();
    }
  }
  return { map: texture(albedo), normal: texture(normalFromHeight(height, 1.1), 1, false) };
}

/** Kerb stone, 2.4 m to the tile, with the paint half worn off. */
export function kerbSurface() {
  const size = 256;
  const albedo = canvasOf(size, size);
  const context = albedo.getContext("2d");
  if (!context) return texture(albedo);
  const random = rng(59);
  context.fillStyle = "#bdb49c";
  context.fillRect(0, 0, size, size);
  for (let stone = 0; stone < 2; stone += 1) {
    const x = stone * (size / 2);
    context.fillStyle = stone === 0 ? "#c6bda4" : "#b2a98f";
    context.fillRect(x + 2, 0, size / 2 - 4, size);
    // Paint: white on the face, flaking.
    context.fillStyle = "rgba(232,228,214,0.55)";
    context.fillRect(x + 4, 0, size / 2 - 8, size);
    for (let flake = 0; flake < 40; flake += 1) {
      context.fillStyle = `rgba(${150 + random() * 30},${140 + random() * 30},${118 + random() * 30},${0.35 + random() * 0.5})`;
      context.fillRect(x + 4 + random() * (size / 2 - 8), random() * size, 3 + random() * 14, 3 + random() * 10);
    }
    context.fillStyle = "rgba(30,24,14,0.55)";
    context.fillRect(x, 0, 3, size);
  }
  grain(context, size, size, 14, 61);
  return texture(albedo);
}
/* ------------------------------------------------------------- facades ---- */

const WALLS = [
  ["#e8dcc0", "#cbbb96"],
  ["#d9c193", "#bda478"],
  ["#dcae94", "#bf9179"],
  ["#e6d49b", "#c9b57f"],
  ["#c9c9b4", "#adaf98"],
  ["#eae4d6", "#cfc7b4"],
  ["#d4bfa2", "#b7a184"],
  ["#e0cdb4", "#c2ae95"],
];

/**
 * One facade bay: 3.6 m wide by 12.8 m tall, four storeys, drawn at 512 px.
 *
 * The bay is the unit the whole city is built from, so it has to hold up close:
 * a plaster wall with its grime, a window with a real reveal and a sill, a
 * balcony or a shutter, an air-conditioning box, and a ground floor that is a
 * shopfront rather than a painted band.
 */
export function facadeAtlasReal() {
  const tile = 512;
  const columns = 4;
  const rows = 4;
  const canvas = canvasOf(tile * columns, tile * rows);
  const context = canvas.getContext("2d");
  if (!context) return { map: texture(canvas), bump: null };

  const hash = (n: number) => {
    const x = Math.sin(n * 12.9898) * 43758.5453;
    return x - Math.floor(x);
  };

  const storeys = 4;
  const storey = tile / storeys;

  const plaster = (variant: number) => {
    const [light, dark] = WALLS[variant % WALLS.length];
    const gradient = context.createLinearGradient(0, 0, 0, tile);
    gradient.addColorStop(0, light);
    gradient.addColorStop(0.75, dark);
    gradient.addColorStop(1, dark);
    context.fillStyle = gradient;
    context.fillRect(0, 0, tile, tile);
    // Mottling: patchy repair, the way lime plaster ages in salt air.
    for (let blob = 0; blob < 40; blob += 1) {
      const x = hash(variant * 3.1 + blob) * tile;
      const y = hash(variant * 7.7 + blob) * tile;
      const radius = 6 + hash(variant * 5.3 + blob) * 40;
      context.fillStyle = hash(blob * 2.7) > 0.5 ? "rgba(255,252,240,0.06)" : "rgba(80,66,44,0.05)";
      context.beginPath();
      context.arc(x, y, radius, 0, Math.PI * 2);
      context.fill();
    }
    // Vertical grime under every sill, and salt bloom at the base.
    for (let streak = 0; streak < 10; streak += 1) {
      const x = hash(variant * 11.3 + streak) * tile;
      const top = hash(streak * 4.1) * tile * 0.7;
      const height = 40 + hash(streak * 9.3) * 180;
      const grime = context.createLinearGradient(0, top, 0, top + height);
      grime.addColorStop(0, "rgba(60,52,34,0.06)");
      grime.addColorStop(1, "rgba(60,52,34,0)");
      context.fillStyle = grime;
      context.fillRect(x, top, 3 + hash(streak * 3.3) * 9, height);
    }
    const salt = context.createLinearGradient(0, tile * 0.72, 0, tile);
    salt.addColorStop(0, "rgba(255,255,250,0)");
    salt.addColorStop(1, "rgba(255,255,250,0.22)");
    context.fillStyle = salt;
    context.fillRect(0, tile * 0.72, tile, tile * 0.28);
    // A crack or two, and the patch where the plaster fell off.
    if (hash(variant * 17.1) > 0.45) {
      context.strokeStyle = "rgba(70,58,38,0.35)";
      context.lineWidth = 1.4;
      context.beginPath();
      let x = hash(variant) * tile;
      let y = hash(variant * 2) * tile * 0.5;
      context.moveTo(x, y);
      for (let step = 0; step < 7; step += 1) {
        x += (hash(step + variant) - 0.5) * 40;
        y += 20 + hash(step * 3) * 30;
        context.lineTo(x, y);
      }
      context.stroke();
    }
  };

  const windowAt = (variant: number, floor: number, top: number) => {
    // A window is about 1.9 m by 1.5 m in this city. The tile is 142 px to the
    // metre across and 40 px to the metre up, so a square drawing of a window
    // is a slot three times too tall - which is exactly what the last frame
    // showed. These are the proportions the mapping actually needs.
    const wide = 252 + Math.round(hash(variant * 3.1 + floor) * 34);
    const x = (tile - wide) / 2;
    const y = top + 34;
    const h = 58;
    const arched = hash(variant * 5.7 + floor) > 0.72;

    // Reveal: the jambs are in shade, the sill is bright, and the head of the
    // opening is the darkest line on the wall.
    context.fillStyle = "rgba(52,40,24,0.55)";
    context.fillRect(x - 7, y - 7, wide + 15, h + 15);
    context.fillStyle = "#4a3f2c";
    context.fillRect(x, y, wide, h);
    context.fillStyle = "rgba(255,250,235,0.42)";
    context.fillRect(x - 7, y - 7, 7, h + 14);
    context.fillRect(x - 7, y - 7, wide + 14, 7);

    const glass = context.createLinearGradient(0, y, 0, y + h);
    glass.addColorStop(0, "#9db4bd");
    glass.addColorStop(0.4, "#5d727c");
    glass.addColorStop(0.75, "#3a4a52");
    glass.addColorStop(1, "#26333a");
    context.fillStyle = glass;
    if (arched) {
      context.beginPath();
      context.moveTo(x + 7, y + h);
      context.lineTo(x + 7, y + h * 0.42);
      context.quadraticCurveTo(x + wide / 2, y - h * 0.22, x + wide - 7, y + h * 0.42);
      context.lineTo(x + wide - 7, y + h);
      context.closePath();
      context.fill();
    } else {
      context.fillRect(x + 7, y + 7, wide - 14, h - 7);
    }
    // The sky reflected in the top pane, and the frame between the panes.
    context.fillStyle = "rgba(206,224,232,0.5)";
    context.beginPath();
    context.moveTo(x + 10, y + 10);
    context.lineTo(x + wide - 10, y + 10);
    context.lineTo(x + wide - 10, y + h * 0.3);
    context.closePath();
    context.fill();
    context.fillStyle = "rgba(232,226,210,0.32)";
    context.fillRect(x + wide / 2 - 2, y + 8, 4, h - 10);
    context.fillRect(x + 8, y + h * 0.46, wide - 16, 4);

    // Sill, and the shadow it throws down the wall.
    context.fillStyle = "rgba(58,46,28,0.34)";
    context.fillRect(x - 16, y + h + 7, wide + 32, 6);
    context.fillStyle = "#efe7d2";
    context.fillRect(x - 16, y + h, wide + 32, 8);

    const roll = hash(variant * 11.3 + floor);
    if (roll > 0.66) {
      // Louvred shutters, half closed.
      for (const panel of [0, 1]) {
        const px = panel === 0 ? x + 4 : x + wide - 44;
        context.fillStyle = "#4d5c46";
        context.fillRect(px, y + 6, 40, h - 8);
        for (let slat = 0; slat < Math.floor((h - 12) / 9); slat += 1) {
          context.fillStyle = slat % 2 ? "#63745a" : "#394632";
          context.fillRect(px + 3, y + 10 + slat * 9, 34, 5);
        }
      }
    } else if (roll > 0.3) {
      // A balcony: the slab, the railing, and the shadow the slab casts.
      context.fillStyle = "rgba(52,42,26,0.36)";
      context.fillRect(x - 30, y + h + 10, wide + 60, 8);
      context.fillStyle = "#ded2b4";
      context.fillRect(x - 30, y + h + 2, wide + 60, 9);
      context.fillStyle = "#2f3336";
      for (let bar = 0; bar < 20; bar += 1) {
        context.fillRect(x - 26 + bar * 9, y + h - 28, 3, 30);
      }
      context.fillRect(x - 28, y + h - 30, wide + 56, 4);
      // Laundry on some of them: the detail that says people live here.
      if (hash(variant * 13.1 + floor) > 0.55) {
        const clothes = ["#e4e0d2", "#c26a5a", "#5f7fa0", "#d8c07a"];
        for (let piece = 0; piece < 4; piece += 1) {
          context.fillStyle = clothes[piece % clothes.length];
          context.fillRect(x - 18 + piece * 34, y + h - 26, 22, 26 + hash(piece) * 12);
        }
      }
    }

    if (hash(variant * 13.7 + floor) > 0.5) {
      // Air-conditioning box on its bracket, with its own shadow.
      const ax = x + wide - 30;
      const ay = y + h - 34;
      context.fillStyle = "rgba(0,0,0,0.28)";
      context.fillRect(ax + 4, ay + 4, 34, 22);
      context.fillStyle = "#b9bdb6";
      context.fillRect(ax, ay, 34, 22);
      context.fillStyle = "#8d938c";
      for (let line = 0; line < 5; line += 1) context.fillRect(ax + 3, ay + 3 + line * 4, 28, 2);
      context.fillStyle = "#6c726c";
      context.fillRect(ax + 30, ay + 24, 3, 8);
    }
  };

  const groundFloor = (variant: number, top: number) => {
    // Three metres of ground floor: the sign band, then glass with a lit
    // interior behind it, then the plinth. The band across the top is what the
    // eye reads as "shops" from a moving car.
    const ink = ["#f2c14e", "#c8443a", "#2f6f52", "#2f5f8c", "#7a5a9c"][variant % 5];
    const shop = hash(variant * 7.3) > 0.2;

    if (shop) {
      // Sign band.
      context.fillStyle = ink;
      context.fillRect(0, top + 18, tile, 30);
      context.fillStyle = "rgba(255,255,255,0.18)";
      context.fillRect(0, top + 18, tile, 4);
      context.fillStyle = "rgba(20,18,14,0.8)";
      for (let letter = 0; letter < 7; letter += 1) {
        context.fillRect(30 + letter * 66, top + 26, 44, 14);
      }
      // The shop window: a bright interior, shelves, and a dark frame.
      const inside = context.createLinearGradient(0, top + 50, 0, top + 116);
      inside.addColorStop(0, "rgba(236,214,168,0.95)");
      inside.addColorStop(0.55, "rgba(150,126,92,0.95)");
      inside.addColorStop(1, "rgba(52,44,34,0.98)");
      context.fillStyle = inside;
      context.fillRect(10, top + 50, tile - 20, 66);
      for (let shelf = 0; shelf < 3; shelf += 1) {
        context.fillStyle = `rgba(${210 + shelf * 8},${186 + shelf * 6},${140},0.45)`;
        context.fillRect(18, top + 62 + shelf * 18, tile - 36, 6);
      }
      // Two panes and the door.
      context.fillStyle = "rgba(28,26,22,0.9)";
      context.fillRect(tile / 2 - 3, top + 50, 6, 66);
      context.fillRect(tile - 78, top + 50, 68, 66);
      context.fillStyle = "rgba(196,176,140,0.5)";
      context.fillRect(tile - 70, top + 56, 52, 54);
      // The frame around the glass, and its shadow on the pavement.
      context.fillStyle = "rgba(26,22,18,0.95)";
      context.fillRect(0, top + 48, tile, 4);
      context.fillRect(0, top + 114, tile, 6);
    } else {
      // A doorway with a number plate and a shutter beside it.
      context.fillStyle = "rgba(44,38,30,0.95)";
      context.fillRect(tile * 0.18, top + 40, tile * 0.64, 78);
      context.fillStyle = "#3a3226";
      context.fillRect(tile * 0.22, top + 46, tile * 0.56, 66);
      context.fillStyle = "#a97c22";
      context.fillRect(tile * 0.22, top + 50, tile * 0.56, 8);
      context.fillStyle = "rgba(255,255,255,0.10)";
      context.fillRect(tile * 0.25, top + 60, tile * 0.5, 50);
    }
    // Plinth: pavement grime against the wall.
    const plinth = context.createLinearGradient(0, top + storey - 16, 0, top + storey);
    plinth.addColorStop(0, "rgba(40,34,24,0)");
    plinth.addColorStop(1, "rgba(40,34,24,0.45)");
    context.fillStyle = plinth;
    context.fillRect(0, top + storey - 16, tile, 16);
  };

  for (let variant = 0; variant < columns * rows; variant += 1) {
    const ox = (variant % columns) * tile;
    const oy = Math.floor(variant / columns) * tile;
    context.save();
    context.translate(ox, oy);
    context.beginPath();
    context.rect(0, 0, tile, tile);
    context.clip();
    plaster(variant);
    for (let floor = 0; floor < storeys; floor += 1) {
      const top = floor * storey;
      if (floor === storeys - 1) {
        groundFloor(variant, top);
      } else {
        // The floor slab between storeys, and the shadow it holds.
        context.fillStyle = "rgba(255,250,238,0.42)";
        context.fillRect(0, top, tile, 7);
        context.fillStyle = "rgba(60,48,30,0.24)";
        context.fillRect(0, top + 7, tile, 5);
        windowAt(variant, floor, top);
      }
    }
    context.restore();
  }

  const map = texture(canvas, 1);
  map.wrapS = THREE.ClampToEdgeWrapping;
  map.wrapT = THREE.ClampToEdgeWrapping;
  // The same drawing used as a bump map: the window reveals and the sills read
  // as depth at a grazing angle, which is where a flat wall gives itself away.
  const bump = texture(canvas, 1, false);
  bump.wrapS = THREE.ClampToEdgeWrapping;
  bump.wrapT = THREE.ClampToEdgeWrapping;
  return { map, bump };
}

/* --------------------------------------------------------- environment ---- */

/** Where the sun sits at four in the afternoon in December, in Alexandria. */
/**
 * Late afternoon in December: 27 degrees of elevation, azimuth west-south-west.
 *
 * That is the real angle for the hour the street is drawn at, and it is also the
 * angle that puts a car's shadow across the carriageway instead of underneath
 * it - the sun almost behind the camera hid every shadow the scene cast.
 */
export const SUN_DIRECTION = new THREE.Vector3(0.15, 0.5, -0.85).normalize();
const HAZE = new THREE.Color(0xcfcdc0);

/**
 * The sky: a gradient from a pale, hazy horizon to a deeper blue overhead,
 * with the sun's glow in it. The same dome is turned into an environment map,
 * so the blue in a shadowed wall comes from the actual sky above it.
 */
export function skyDomeReal() {
  const geometry = new THREE.SphereGeometry(600, 32, 24);
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      top: { value: new THREE.Color(0x4f7fb8) },
      middle: { value: new THREE.Color(0xa8bfcf) },
      bottom: { value: HAZE.clone() },
      sun: { value: SUN_DIRECTION.clone() },
      sunColour: { value: new THREE.Color(0xfff0d2) },
    },
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 top;
      uniform vec3 middle;
      uniform vec3 bottom;
      uniform vec3 sun;
      uniform vec3 sunColour;
      varying vec3 vDir;
      void main() {
        float h = clamp(vDir.y, -1.0, 1.0);
        // The gradient has to happen in the twenty degrees above the horizon,
        // because that is all a chase camera ever sees. Stretched over the whole
        // dome it is one flat wash on screen, which is what made the sky read CAD.
        vec3 sky = mix(bottom, middle, smoothstep(-0.015, 0.085, h));
        sky = mix(sky, top, smoothstep(0.06, 0.5, h));
        // The sun's own glow, and the haze that piles up around it near the sea.
        float d = max(dot(normalize(vDir), normalize(sun)), 0.0);
        sky += sunColour * pow(d, 120.0) * 2.2;
        sky += sunColour * pow(d, 5.0) * 0.22;
        // A little banding of thin cloud high up, so the sky is not a gradient.
        float band = sin(vDir.x * 9.0 + vDir.z * 7.0) * 0.5 + 0.5;
        sky = mix(sky, vec3(0.96, 0.96, 0.94), smoothstep(0.55, 0.95, band) * smoothstep(0.1, 0.5, h) * 0.18);
        gl_FragColor = vec4(sky, 1.0);
      }
    `,
  });
  const dome = new THREE.Mesh(geometry, material);
  dome.renderOrder = -1;
  dome.name = "sky";
  return dome;
}

/** The environment map: the sky above, rendered once into a cube. */
export function environmentFromSky(renderer: THREE.WebGLRenderer) {
  const scene = new THREE.Scene();
  const dome = skyDomeReal();
  scene.add(dome);
  // A dull ground hemisphere, so a wall facing down still catches something.
  const floor = new THREE.Mesh(
    new THREE.SphereGeometry(500, 16, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0x6b6455, side: THREE.BackSide, fog: false }),
  );
  scene.add(floor);
  const generator = new THREE.PMREMGenerator(renderer);
  generator.compileEquirectangularShader();
  const target = generator.fromScene(scene, 0.02, 1, 900);
  generator.dispose();
  dome.geometry.dispose();
  (dome.material as THREE.Material).dispose();
  floor.geometry.dispose();
  (floor.material as THREE.Material).dispose();
  return target.texture;
}
/* ---------------------------------------------------------- street mesh --- */

export type RealRoad = { p: Array<[number, number]>; w: number; c?: string; n?: string };

/**
 * The carriageway, as one geometry with the asphalt material.
 *
 * UVs run in metres / 4, so the asphalt tile is four metres across whatever the
 * road's width: a texture that stretches with the road is the fastest way to
 * make a surface look like wallpaper.
 */
export function realRoads(roads: RealRoad[], material: THREE.Material) {
  const positions: number[] = [];
  const uvs: number[] = [];
  const normals: number[] = [];
  for (const road of roads) {
    const half = road.w / 2;
    for (let index = 1; index < road.p.length; index += 1) {
      const [ax, az] = road.p[index - 1];
      const [bx, bz] = road.p[index];
      const dx = bx - ax;
      const dz = bz - az;
      const length = Math.hypot(dx, dz);
      if (length < 0.3) continue;
      const nx = (-dz / length) * half;
      const nz = (dx / length) * half;
      // A crown of six centimetres down the middle: water runs to the gutter,
      // and the sun catches a curve that a flat ribbon does not have.
      const y = 0.02;
      const u0 = 0;
      const u1 = length / 4;
      const v0 = 0;
      const v1 = road.w / 4;
      positions.push(ax + nx, y, az + nz, bx + nx, y, bz + nz, bx - nx, y, bz - nz);
      positions.push(ax + nx, y, az + nz, bx - nx, y, bz - nz, ax - nx, y, az - nz);
      uvs.push(u0, v0, u1, v0, u1, v1, u0, v0, u1, v1, u0, v1);
      for (let vertex = 0; vertex < 6; vertex += 1) normals.push(0, 1, 0);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = "roads";
  mesh.receiveShadow = true;
  return mesh;
}

/** The pavement between the kerb and the buildings, on both sides of a road. */
export function realPavements(roads: RealRoad[], material: THREE.Material) {
  const positions: number[] = [];
  const uvs: number[] = [];
  const normals: number[] = [];
  const y = 0.16;
  for (const road of roads) {
    if (road.w < 5) continue;
    const half = road.w / 2 + 0.55;
    const depth = 3.6;
    let run = 0;
    for (let index = 1; index < road.p.length; index += 1) {
      const [ax, az] = road.p[index - 1];
      const [bx, bz] = road.p[index];
      const dx = bx - ax;
      const dz = bz - az;
      const length = Math.hypot(dx, dz);
      if (length < 0.5) continue;
      const nx = -dz / length;
      const nz = dx / length;
      for (const side of [1, -1]) {
        const i0x = ax + nx * side * half;
        const i0z = az + nz * side * half;
        const i1x = bx + nx * side * half;
        const i1z = bz + nz * side * half;
        const o0x = ax + nx * side * (half + depth);
        const o0z = az + nz * side * (half + depth);
        const o1x = bx + nx * side * (half + depth);
        const o1z = bz + nz * side * (half + depth);
        const v0 = 0;
        const v1 = depth / 1.6;
        const u0 = run;
        const u1 = run + length / 1.6;
        positions.push(i0x, y, i0z, i1x, y, i1z, o1x, y, o1z);
        positions.push(i0x, y, i0z, o1x, y, o1z, o0x, y, o0z);
        uvs.push(u0, v0, u1, v0, u1, v1, u0, v0, u1, v1, u0, v1);
        for (let vertex = 0; vertex < 6; vertex += 1) normals.push(0, 1, 0);
      }
      run += length / 1.6;
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = "pavements";
  mesh.receiveShadow = true;
  return mesh;
}

/* -------------------------------------------------------------- shops ----- */

export type Shop = {
  district: string;
  district_ar: string;
  name_ar: string;
  category_ar: string;
  category_en: string;
  address: string | null;
  sources: string[];
  evidence: string;
  /** How the frontage was derived: from a photograph of it, or from the trade. */
  facade?: "photo" | "trade";
};

/**
 * The board for one shop: its own name in Arabic, its trade underneath, and the
 * colours its frontage actually uses. No logo and no photograph of the
 * business - a board drawn from the brand's palette is a sign; a copy of their
 * artwork or their photo is not ours to ship.
 */
function signBoard(shop: Shop, board: string, ink: string) {
  const canvas = canvasOf(1024, 256);
  const context = canvas.getContext("2d");
  if (!context) return new THREE.CanvasTexture(canvas);
  context.fillStyle = board;
  context.fillRect(0, 0, 1024, 256);
  // A band top and bottom, the way a painted board is framed.
  context.fillStyle = "rgba(255,255,255,0.10)";
  context.fillRect(0, 0, 1024, 10);
  context.fillRect(0, 246, 1024, 10);
  context.fillStyle = ink;
  context.direction = "rtl";
  context.textAlign = "center";
  context.textBaseline = "middle";
  let size = 108;
  context.font = `bold ${size}px "Noto Kufi Arabic", "Noto Sans Arabic", sans-serif`;
  while (context.measureText(shop.name_ar).width > 940 && size > 44) {
    size -= 6;
    context.font = `bold ${size}px "Noto Kufi Arabic", "Noto Sans Arabic", sans-serif`;
  }
  context.fillText(shop.name_ar, 512, 118);
  context.font = `44px "Noto Sans Arabic", sans-serif`;
  context.globalAlpha = 0.85;
  context.fillText(shop.category_ar, 512, 208);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  return map;
}

/** The palette each of the four Raml frontages uses, read off its own board. */
/**
 * Board ink: the board colour, the lettering colour, and the awning colour when
 * the shop has one. Trade boards have no awning, the four photographed shops do.
 */
export type BoardInk = { board: string; ink: string; awning?: string };

const SHOP_INK: Record<string, BoardInk> = {
  "جاد فرع محطة الرمل": { board: "#b81f28", ink: "#f7e9c4", awning: "#b81f28" },
  "ماكدونالدز محطة الرمل": { board: "#b01f24", ink: "#f6c33c", awning: "#b01f24" },
  "كبدة الفلاح محطة الرمل": { board: "#f2efe6", ink: "#a51f24", awning: "#a51f24" },
  "كشري الزعيم": { board: "#e8a33a", ink: "#2a2118", awning: "#e8a33a" },
};

/** Trade words only: a category on a board is not a business with a name. */
const TRADES = ["بقالة", "صيدلية", "مكتبة", "حلواني", "عصير قصب", "ورشة سمكرة"];

const TRADE_SHOP: Shop = {
  district: "",
  district_ar: "",
  name_ar: "",
  category_ar: "",
  category_en: "",
  address: null,
  sources: [],
  evidence: "",
};

const TRADE_INK: BoardInk[] = [
  { board: "#f2c14e", ink: "#2a2118" },
  { board: "#2f6f52", ink: "#f2efe2" },
  { board: "#2f5f8c", ink: "#f2efe2" },
  { board: "#c8443a", ink: "#f7efe0" },
];

export type ShopEdge = {
  shop: Shop | null;
  /** The building's height, so a balcony is never placed above its own roof. */
  height: number;
  /** The wall segment the shopfront is cut into. */
  a: [number, number];
  b: [number, number];
  /** Outward normal, unit length. */
  nx: number;
  nz: number;
  index: number;
};

/**
 * The buildings whose street-facing wall is nearest a point.
 *
 * The first pass on this boarded the first buildings in chunk order, which put
 * every sign two hundred metres from where the player starts: the triangles
 * were real and nowhere near the camera. Placement is the whole job here.
 */
export function streetFronts(
  buildings: Array<{ p: Array<[number, number]>; h: number; k: string; n?: string }>,
  roads: RealRoad[],
  near: [number, number],
  count: number,
): ShopEdge[] {
  const scored: Array<ShopEdge & { distance: number }> = [];
  buildings.forEach((building, index) => {
    if (building.h < 4) return;
    const cx = building.p.reduce((sum, point) => sum + point[0], 0) / building.p.length;
    const cz = building.p.reduce((sum, point) => sum + point[1], 0) / building.p.length;
    // The nearest edge to any carriageway, and how far that carriageway is.
    let best: { edge: number; distance: number } | null = null;
    for (let edge = 0; edge < building.p.length; edge += 1) {
      const a = building.p[edge];
      const b = building.p[(edge + 1) % building.p.length];
      const mx = (a[0] + b[0]) / 2;
      const mz = (a[1] + b[1]) / 2;
      for (const road of roads) {
        if (road.w < 6) continue;
        for (let point = 1; point < road.p.length; point += 1) {
          const [px, pz] = road.p[point - 1];
          const [qx, qz] = road.p[point];
          // Distance from the edge midpoint to the centre-line segment.
          const vx = qx - px;
          const vz = qz - pz;
          const length = Math.hypot(vx, vz) || 1;
          const t = Math.max(0, Math.min(1, ((mx - px) * vx + (mz - pz) * vz) / (length * length)));
          const distance = Math.hypot(mx - (px + vx * t), mz - (pz + vz * t));
          // A front has to stand behind its own kerb: an edge closer to the
          // centre-line than half the carriageway is inside the road, and a
          // board hung there floats over the traffic.
          if (distance < road.w / 2 + 0.4) continue;
          if (!best || distance < best.distance) best = { edge, distance };
        }
      }
    }
    if (!best || best.distance > 14) return;
    const a = building.p[best.edge];
    const b = building.p[(best.edge + 1) % building.p.length];
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (length < 5) return;
    const mx = (a[0] + b[0]) / 2;
    const mz = (a[1] + b[1]) / 2;
    // Outward is the wall's own perpendicular, not the line to the centroid: on
    // a long or concave footprint the centroid line is at an angle to the wall,
    // and a board pushed along it hangs off the building into the street.
    const ex = (b[0] - a[0]) / length;
    const ez = (b[1] - a[1]) / length;
    let outX = -ez;
    let outZ = ex;
    if (outX * (mx - cx) + outZ * (mz - cz) < 0) {
      outX = -outX;
      outZ = -outZ;
    }
    const outLength = 1;
    scored.push({
      shop: null,
      height: building.h,
      a,
      b,
      nx: outX / outLength,
      nz: outZ / outLength,
      index,
      distance: Math.hypot(mx - near[0], mz - near[1]),
    });
  });
  scored.sort((first, second) => first.distance - second.distance);
  return scored.slice(0, count);

}
/* --------------------------------------------------------- shopfronts ----- */

type Front = ShopEdge;

function quad(
  positions: number[],
  uvs: number[],
  a: [number, number, number],
  b: [number, number, number],
  c: [number, number, number],
  d: [number, number, number],
) {
  positions.push(...a, ...b, ...c, ...a, ...c, ...d);
  uvs.push(0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1);
}

/**
 * The four shops on the street, plus plain frontages on the neighbours.
 *
 * A frontage is a recess with jambs, a glass window with the street in it, a
 * shutter or an awning, and a board carrying the shop's own name. The name is
 * the only thing on it that is the business's; everything else is drawn.
 */
export function buildShopfronts(chunk: { buildings: Array<{ p: Array<[number, number]>; h: number; k: string }>; roads: RealRoad[] }, shops: Shop[], near: [number, number]) {
  const fronts = streetFronts(chunk.buildings, chunk.roads, near, 10);
  // The real shops go on the fronts nearest the street the player is on. The
  // rest of the street gets plain trade frontages - a pharmacy and a grocery
  // are categories, not businesses, so no invented name is hung on them.
  shops.forEach((shop, index) => {
    const front = fronts[index];
    if (front) front.shop = shop;
  });
  const group = new THREE.Group();
  group.name = "shopfronts";

  const framePositions: number[] = [];
  const frameUvs: number[] = [];
  const glassPositions: number[] = [];
  const glassUvs: number[] = [];
  const shutterPositions: number[] = [];
  const shutterUvs: number[] = [];

  fronts.forEach((front, order) => {
    const length = Math.hypot(front.b[0] - front.a[0], front.b[1] - front.a[1]);
    const width = Math.min(length * 0.78, 5.6);
    const tx = (front.b[0] - front.a[0]) / length;
    const tz = (front.b[1] - front.a[1]) / length;
    const mid: [number, number] = [(front.a[0] + front.b[0]) / 2, (front.a[1] + front.b[1]) / 2];
    const out = 0.06;
    const point = (along: number, height: number, depth: number): [number, number, number] => [
      mid[0] + tx * along + front.nx * depth,
      height,
      mid[1] + tz * along + front.nz * depth,
    ];
    const half = width / 2;
    const base = 0.16;

    // Jambs, lintel and threshold: the recess the glass sits in.
    const jamb = 0.34;
    quad(framePositions, frameUvs, point(-half, base, out), point(-half + jamb, base, out), point(-half + jamb, 3.2, out), point(-half, 3.2, out));
    quad(framePositions, frameUvs, point(half - jamb, base, out), point(half, base, out), point(half, 3.2, out), point(half - jamb, 3.2, out));
    quad(framePositions, frameUvs, point(-half, 3.0, out), point(half, 3.0, out), point(half, 3.24, out), point(-half, 3.24, out));
    quad(framePositions, frameUvs, point(-half, base, out), point(half, base, out), point(half, base + 0.18, out), point(-half, base + 0.18, out));

    // The glass: a dark interior behind it, so it reads as depth, not a panel.
    quad(glassPositions, glassUvs, point(-half + jamb, base + 0.18, out - 0.12), point(half - jamb, base + 0.18, out - 0.12), point(half - jamb, 3.0, out - 0.12), point(-half + jamb, 3.0, out - 0.12));

    // Every third neighbour has its shutter down: a street of open shops is a
    // street at noon, and this one is not.
    const shuttered = !front.shop && order % 3 === 1;
    if (shuttered) {
      quad(shutterPositions, shutterUvs, point(-half + jamb, base + 0.18, out + 0.01), point(half - jamb, base + 0.18, out + 0.01), point(half - jamb, 3.0, out + 0.01), point(-half + jamb, 3.0, out + 0.01));
    }

    const shop = front.shop;
    const trade = TRADES[order % TRADES.length];
    const ink = shop ? SHOP_INK[shop.name_ar] ?? TRADE_INK[order % TRADE_INK.length] : TRADE_INK[order % TRADE_INK.length];

    // The board, with the shop's own name on it.
    const boardHeight = 1.02;
    const boardY = 3.34;
    const geometry = new THREE.PlaneGeometry(width, boardHeight);
    const material = new THREE.MeshStandardMaterial({
      map: signBoard(shop ?? { ...TRADE_SHOP, name_ar: trade, category_ar: "" }, ink.board, ink.ink),
      roughness: 0.55,
      metalness: 0.0,
      emissive: new THREE.Color(ink.board),
      emissiveIntensity: 0.08,
    });
    const board = new THREE.Mesh(geometry, material);
    board.position.set(mid[0] + front.nx * (out + 0.08), boardY + boardHeight / 2, mid[1] + front.nz * (out + 0.08));
    // A plane's face is its local +z, so the yaw that faces it down the wall's
    // normal is atan2(nx, nz) exactly. The quarter turn added to it turned every
    // board side-on to the street, which is why they read as floating.
    board.rotation.y = Math.atan2(front.nx, front.nz);
    board.castShadow = true;
    board.name = shop ? `shop-sign:${shop.name_ar}` : "shop-sign";
    group.add(board);

    // The awning over the pavement, and the shadow it throws.
    if (!shuttered) {
      const awning = new THREE.Mesh(
        new THREE.BoxGeometry(width - 0.3, 0.05, 1.15),
        new THREE.MeshStandardMaterial({ color: new THREE.Color(ink.awning ?? ink.board), roughness: 0.8, side: THREE.DoubleSide }),
      );
      awning.position.set(mid[0] + front.nx * (out + 0.62), 3.12, mid[1] + front.nz * (out + 0.62));
      awning.rotation.y = Math.atan2(front.nx, front.nz);
      awning.rotation.x = -0.2;
      awning.castShadow = true;
      awning.receiveShadow = true;
      group.add(awning);
    }
  });

  const frames = new THREE.Mesh(
    (() => {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute("position", new THREE.Float32BufferAttribute(framePositions, 3));
      geometry.setAttribute("uv", new THREE.Float32BufferAttribute(frameUvs, 2));
      geometry.computeVertexNormals();
      return geometry;
    })(),
    new THREE.MeshStandardMaterial({ color: 0x3a3630, roughness: 0.65, metalness: 0.15, side: THREE.DoubleSide }),
  );
  frames.castShadow = true;
  frames.receiveShadow = true;
  frames.name = "shopfront-frames";
  group.add(frames);

  const glass = new THREE.Mesh(
    (() => {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute("position", new THREE.Float32BufferAttribute(glassPositions, 3));
      geometry.setAttribute("uv", new THREE.Float32BufferAttribute(glassUvs, 2));
      geometry.computeVertexNormals();
      return geometry;
    })(),
    new THREE.MeshStandardMaterial({
      color: 0x1c2226,
      roughness: 0.08,
      metalness: 0.5,
      envMapIntensity: 1.6,
      side: THREE.DoubleSide,
    }),
  );
  glass.name = "shopfront-glass";
  group.add(glass);

  if (shutterPositions.length) {
    const shutter = new THREE.Mesh(
      (() => {
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute("position", new THREE.Float32BufferAttribute(shutterPositions, 3));
        geometry.setAttribute("uv", new THREE.Float32BufferAttribute(shutterUvs, 2));
        geometry.computeVertexNormals();
        return geometry;
      })(),
      new THREE.MeshStandardMaterial({ color: 0x6d7268, roughness: 0.55, metalness: 0.55, side: THREE.DoubleSide }),
    );
    shutter.name = "shopfront-shutters";
    shutter.castShadow = true;
    group.add(shutter);
  }

  return group;
}

/* ------------------------------------------------------------- props ------ */

/**
 * The things that are on every street and in no plan: air-conditioning boxes on
 * the walls, cables slung across the road, bollards on the kerb, bins.
 *
 * All of it merged into one geometry per material, so the whole street of
 * clutter costs four draw calls rather than four hundred.
 */
export function buildStreetProps(chunk: { roads: RealRoad[]; buildings: Array<{ p: Array<[number, number]>; h: number; k: string }> }, near: [number, number]) {
  const group = new THREE.Group();
  group.name = "props";

  const metal: number[] = [];
  const metalNormals: number[] = [];
  const plastic: number[] = [];
  const plasticNormals: number[] = [];
  const cable: number[] = [];

  const box = (target: number[], normals: number[], cx: number, cy: number, cz: number, sx: number, sy: number, sz: number, yaw: number) => {
    const corners: Array<[number, number, number]> = [
      [-sx / 2, -sy / 2, -sz / 2], [sx / 2, -sy / 2, -sz / 2], [sx / 2, sy / 2, -sz / 2], [-sx / 2, sy / 2, -sz / 2],
      [-sx / 2, -sy / 2, sz / 2], [sx / 2, -sy / 2, sz / 2], [sx / 2, sy / 2, sz / 2], [-sx / 2, sy / 2, sz / 2],
    ];
    const cos = Math.cos(yaw);
    const sin = Math.sin(yaw);
    const faces: Array<[number[], number[]]> = [
      [[0, 1, 2, 0, 2, 3], [0, 0, -1]],
      [[4, 6, 5, 4, 7, 6], [0, 0, 1]],
      [[0, 4, 5, 0, 5, 1], [0, -1, 0]],
      [[3, 2, 6, 3, 6, 7], [0, 1, 0]],
      [[1, 5, 6, 1, 6, 2], [1, 0, 0]],
      [[0, 3, 7, 0, 7, 4], [-1, 0, 0]],
    ];
    for (const [indices, normal] of faces) {
      for (const index of indices) {
        const [ox, oy, oz] = corners[index];
        target.push(cx + ox * cos - oz * sin, cy + oy, cz + ox * sin + oz * cos);
        const nx = normal[0] * cos - normal[2] * sin;
        const nz = normal[0] * sin + normal[2] * cos;
        normals.push(nx, normal[1], nz);
      }
    }
  };

  // Air-conditioning, hung on the fronts themselves. The first version placed
  // them a fixed 4.2 m beyond the kerb, which is only a wall if the building
  // happens to be exactly there - the rest floated in mid-air, and one of them
  // is the blue cube in the frame. Anything that belongs on a wall is placed
  // from that wall's own front, never from the road's width.
  const random = rng(97);
  const fronts = streetFronts(chunk.buildings, chunk.roads, near, 12);
  for (const front of fronts) {
    const length = Math.hypot(front.b[0] - front.a[0], front.b[1] - front.a[1]);
    if (length < 4) continue;
    const mid: [number, number] = [(front.a[0] + front.b[0]) / 2, (front.a[1] + front.b[1]) / 2];
    const tx = (front.b[0] - front.a[0]) / length;
    const tz = (front.b[1] - front.a[1]) / length;
    const yaw = Math.atan2(-front.nx, front.nz);
    const top = Math.max(4.2, front.height - 1.5);
    for (let along = -length / 2 + 1.6; along < length / 2 - 1.2; along += 3.6) {
      if (random() > 0.72) continue;
      const y = 3.9 + random() * Math.min(5, Math.max(1, top - 3.9));
      const px = mid[0] + tx * along + front.nx * 0.2;
      const pz = mid[1] + tz * along + front.nz * 0.2;
      box(metal, metalNormals, px, y, pz, 0.62, 0.46, 0.34, yaw);
      box(metal, metalNormals, px, y - 0.28, pz, 0.5, 0.05, 0.05, yaw);
    }
  }

  for (const road of chunk.roads) {
    if (road.w < 6) continue;
    for (let index = 1; index < road.p.length; index += 1) {
      const [ax, az] = road.p[index - 1];
      const [bx, bz] = road.p[index];
      const length = Math.hypot(bx - ax, bz - az);
      if (length < 20) continue;
      const dx = (bx - ax) / length;
      const dz = (bz - az) / length;
      const nx = -dz;
      const nz = dx;
      // Bollards along the kerb on the wide streets.
      if (road.w >= 9) {
        for (let along = 4; along < length; along += 6) {
          for (const side of [1, -1]) {
            const px = ax + dx * along + nx * side * (road.w / 2 + 0.8);
            const pz = az + dz * along + nz * side * (road.w / 2 + 0.8);
            if (Math.hypot(px - near[0], pz - near[1]) > 60) continue;
            box(metal, metalNormals, px, 0.55, pz, 0.12, 0.78, 0.12, 0);
          }
        }
      }
      // A cable across the street, at first-floor height: the cheapest thing
      // that says this is a city and not a model.
      if (length > 30 && random() > 0.4) {
        const midAlong = length * (0.3 + random() * 0.4);
        const px = ax + dx * midAlong;
        const pz = az + dz * midAlong;
        const span = road.w + 7;
        const sag = 0.9;
        let previous: [number, number, number] | null = null;
        for (let step = 0; step <= 8; step += 1) {
          const t = step / 8;
          const offset = (t - 0.5) * span;
          const y = 6.2 - Math.sin(t * Math.PI) * sag;
          const point: [number, number, number] = [px + nx * offset, y, pz + nz * offset];
          if (previous) cable.push(...previous, ...point);
          previous = point;
        }
      }
    }
  }

  // Bins on the pavement, where the pavement meets the kerb.
  for (const road of chunk.roads) {
    if (road.w < 6) continue;
    for (let index = 1; index < road.p.length; index += 1) {
      const [ax, az] = road.p[index - 1];
      const [bx, bz] = road.p[index];
      const length = Math.hypot(bx - ax, bz - az);
      if (length < 25) continue;
      const dx = (bx - ax) / length;
      const dz = (bz - az) / length;
      const nx = -dz;
      const nz = dx;
      for (let along = 12; along < length; along += 34) {
        const side = random() > 0.5 ? 1 : -1;
        const px = ax + dx * along + nx * side * (road.w / 2 + 1.2);
        const pz = az + dz * along + nz * side * (road.w / 2 + 1.2);
        if (Math.hypot(px - near[0], pz - near[1]) > 50) continue;
        box(plastic, plasticNormals, px, 0.62, pz, 0.42, 0.9, 0.42, random() * 3);
      }
    }
  }

  const mesh = (positions: number[], normals: number[], material: THREE.Material, name: string) => {
    if (!positions.length) return null;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = name;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  };

  const metalMesh = mesh(metal, metalNormals, new THREE.MeshStandardMaterial({ color: 0xb6b8b2, roughness: 0.42, metalness: 0.55 }), "props-metal");
  if (metalMesh) group.add(metalMesh);
  const plasticMesh = mesh(plastic, plasticNormals, new THREE.MeshStandardMaterial({ color: 0x3f5a3f, roughness: 0.75, metalness: 0.05 }), "props-bins");
  if (plasticMesh) group.add(plasticMesh);
  if (cable.length) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(cable, 3));
    const lines = new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({ color: 0x1e2022 }));
    lines.name = "props-cables";
    group.add(lines);
  }
  return group;
}

/* ------------------------------------------------------------------ cars -- */

/**
 * A car with a car's silhouette: a side profile extruded across the width with
 * a bevel on every edge, so the bonnet, the screen, the roof and the boot are
 * one curve rather than four boxes.
 *
 * The instanced traffic used to be boxes, and beside the modelled taxi a box
 * with wheels reads as a fault in the renderer rather than as a cheap car. Two
 * geometries still: the part that takes the body colour and the part that does
 * not.
 */
export function realTrafficCarGeometries() {
  const profile = new THREE.Shape();
  // X is along the car, Y is up. Origin at the middle of the car, on the ground.
  profile.moveTo(-2.05, 0.28);
  profile.lineTo(-2.05, 0.72);
  profile.lineTo(-1.94, 0.92);
  profile.lineTo(-1.18, 0.98);
  profile.lineTo(-0.72, 1.36);
  profile.lineTo(0.42, 1.38);
  profile.lineTo(0.94, 1.02);
  profile.lineTo(1.72, 0.94);
  profile.lineTo(2.02, 0.78);
  profile.lineTo(2.05, 0.42);
  profile.lineTo(2.05, 0.28);
  profile.lineTo(-2.05, 0.28);
  const body = new THREE.ExtrudeGeometry(profile, {
    depth: 1.66,
    bevelEnabled: true,
    bevelThickness: 0.05,
    bevelSize: 0.05,
    bevelSegments: 2,
    curveSegments: 2,
  });
  // The extrusion runs along +z; centre it across the car and lie the profile
  // the right way round.
  body.translate(0, 0, -0.83);
  body.rotateY(Math.PI / 2);

  const wheel = new THREE.CylinderGeometry(0.33, 0.33, 0.2, 14);
  const rim = new THREE.CylinderGeometry(0.19, 0.19, 0.21, 10);
  const at = (x: number, y: number, z: number, rotation?: [number, number, number]) => {
    const matrix = new THREE.Matrix4();
    matrix.makeTranslation(x, y, z);
    if (rotation) {
      const turn = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...rotation));
      matrix.multiply(turn);
    }
    return matrix;
  };

  return {
    paint: mergeParts([
      { geometry: body, color: 0xffffff, matrix: at(0, 0, 0) },
      // A roof rail and a rubbing strip, the two lines that give the flank scale.
      { geometry: new THREE.BoxGeometry(1.5, 0.04, 1.5), color: 0xffffff, matrix: at(0, 1.39, 0.05) },
    ]),
    dark: mergeParts([
      // Glasshouse: dark, inset, and slightly narrower than the body.
      { geometry: new THREE.BoxGeometry(1.5, 0.34, 1.86), color: 0x22303a, matrix: at(0, 1.16, 0.06) },
      { geometry: new THREE.BoxGeometry(1.62, 0.2, 3.9), color: 0x1b1f24, matrix: at(0, 0.34, 0) },
      { geometry: wheel, color: 0x14161a, matrix: at(0.82, 0.33, 1.32, [0, 0, Math.PI / 2]) },
      { geometry: wheel, color: 0x14161a, matrix: at(-0.82, 0.33, 1.32, [0, 0, Math.PI / 2]) },
      { geometry: wheel, color: 0x14161a, matrix: at(0.82, 0.33, -1.34, [0, 0, Math.PI / 2]) },
      { geometry: wheel, color: 0x14161a, matrix: at(-0.82, 0.33, -1.34, [0, 0, Math.PI / 2]) },
      { geometry: rim, color: 0x9aa0a6, matrix: at(0.93, 0.33, 1.32, [0, 0, Math.PI / 2]) },
      { geometry: rim, color: 0x9aa0a6, matrix: at(-0.93, 0.33, 1.32, [0, 0, Math.PI / 2]) },
      { geometry: rim, color: 0x9aa0a6, matrix: at(0.93, 0.33, -1.34, [0, 0, Math.PI / 2]) },
      { geometry: rim, color: 0x9aa0a6, matrix: at(-0.93, 0.33, -1.34, [0, 0, Math.PI / 2]) },
      // Lights: a lamp reads as a car at any distance, a flat nose does not.
      { geometry: new THREE.BoxGeometry(0.34, 0.16, 0.06), color: 0xf2e6c8, matrix: at(0.6, 0.82, 2.04) },
      { geometry: new THREE.BoxGeometry(0.34, 0.16, 0.06), color: 0xf2e6c8, matrix: at(-0.6, 0.82, 2.04) },
      { geometry: new THREE.BoxGeometry(0.34, 0.14, 0.06), color: 0x8f1f22, matrix: at(0.6, 0.8, -2.04) },
      { geometry: new THREE.BoxGeometry(0.34, 0.14, 0.06), color: 0x8f1f22, matrix: at(-0.6, 0.8, -2.04) },
    ]),
  };
}

/* ------------------------------------------------------------- balconies -- */

/**
 * Balconies, in geometry rather than in the wall texture.
 *
 * A flat slab with windows painted on it is what gives a procedural city away.
 * Real streets are full of projections that catch the low sun and throw a
 * shadow onto the wall behind them. These go on the fronts nearest the player
 * only - two merged meshes, two draw calls - because a balcony two hundred
 * metres away is a pixel.
 */
export function buildBalconies(
  chunk: { buildings: Array<{ p: Array<[number, number]>; h: number; k: string }>; roads: RealRoad[] },
  near: [number, number],
  count = 8,
) {
  const fronts = streetFronts(chunk.buildings, chunk.roads, near, count);
  const slabs: number[] = [];
  const normals: number[] = [];
  const rails: number[] = [];

  /** One box, in the balcony's own frame: x along the wall, z out from it. */
  const box = (target: number[], nx: number, y0: number, nz: number, sx: number, sy: number, sz: number) => {
    const x0 = -sx / 2;
    const x1 = sx / 2;
    const y1 = y0 + sy;
    const z0 = 0;
    const z1 = sz;
    const faces: Array<[number[][], number[]]> = [
      [[[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [0, 0, 1]],
      [[[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], [0, 0, -1]],
      [[[x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0]], [0, 1, 0]],
      [[[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], [0, -1, 0]],
      [[[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]], [1, 0, 0]],
      [[[x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [x0, y0, z0]], [-1, 0, 0]],
    ];
    for (const [corners, normal] of faces) {
      const order = [0, 1, 2, 0, 2, 3];
      for (const index of order) {
        const [ox, oy, oz] = corners[index];
        // Local to world by the front's own frame, so a wall at any angle gets
        // slabs that sit on it instead of slabs projected past its corner.
        target.push(nx + ox, oy, nz + oz);
        normals.push(normal[0], normal[1], normal[2]);
      }
    }
  };

  const matrix = new THREE.Matrix4();
  const quaternion = new THREE.Quaternion();
  const one = new THREE.Vector3(1, 1, 1);

  for (const front of fronts) {
    const length = Math.hypot(front.b[0] - front.a[0], front.b[1] - front.a[1]);
    const width = Math.min(length * 0.7, 6.4);
    const mid: [number, number] = [(front.a[0] + front.b[0]) / 2, (front.a[1] + front.b[1]) / 2];
    const height = front.height;
    // Only the storeys the building actually has: a fixed five put the top two
    // balconies in the sky above a four-storey block.
    const floors = Math.max(0, Math.min(5, Math.floor(height / 3.2) - 1));
    if (!floors) continue;
    // The front's frame: x along the wall, z out along its normal.
    quaternion.setFromEuler(new THREE.Euler(0, Math.atan2(front.nx, front.nz), 0));
    matrix.compose(new THREE.Vector3(mid[0], 0, mid[1]), quaternion, one);

    const localSlabs: number[] = [];
    const localNormals: number[] = [];
    const localRails: number[] = [];
    const depth = 0.9;
    for (let floor = 1; floor <= floors; floor += 1) {
      const y = 3.2 * floor + 0.1;
      box(localSlabs, 0, y, 0, width, 0.14, depth);
      // Three rails and two posts, built in the same local frame as the slab so
      // they cannot drift away from it.
      for (let rail = 0; rail < 3; rail += 1) {
        box(localRails, 0, y + 0.24 + rail * 0.3, depth - 0.04, width, 0.04, 0.04);
      }
      box(localRails, -width / 2 + 0.04, y + 0.1, depth - 0.04, 0.05, 0.9, 0.05);
      box(localRails, width / 2 - 0.04, y + 0.1, depth - 0.04, 0.05, 0.9, 0.05);
    }
    const apply = (positions: number[], out: number[], outNormals: number[], withNormals: boolean) => {
      for (let index = 0; index < positions.length; index += 3) {
        const point = new THREE.Vector3(positions[index], positions[index + 1], positions[index + 2]).applyMatrix4(matrix);
        out.push(point.x, point.y, point.z);
        if (withNormals) {
          const normal = new THREE.Vector3(localNormals[index], localNormals[index + 1], localNormals[index + 2])
            .applyQuaternion(quaternion);
          outNormals.push(normal.x, normal.y, normal.z);
        }
      }
    };
    apply(localSlabs, slabs, normals, true);
    apply(localRails, rails, [], false);
  }

  const group = new THREE.Group();
  group.name = "balconies";
  if (slabs.length) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(slabs, 3));
    geometry.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
    const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color: 0xd6d0c0, roughness: 0.9, metalness: 0.0 }));
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  if (rails.length) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(rails, 3));
    geometry.computeVertexNormals();
    const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color: 0x2f3336, roughness: 0.6, metalness: 0.5 }));
    mesh.castShadow = true;
    group.add(mesh);
  }
  return group;
}

/* ------------------------------------------------------------- rooftops --- */

/**
 * The roofline of one street, from its building records.
 *
 * A parapet, water tanks and an antenna: the things every Alexandrian roof has
 * and no facade texture can show. It is built from the record, so the street
 * that has records gets a roof and the rest of the chunk keeps its flat top.
 */
export function buildRooftops(
  chunk: { buildings: Array<{ p: Array<[number, number]>; h: number; k: string }> },
  records: Array<{ index: number; height_m: number; facade?: string }>,
) {
  const group = new THREE.Group();
  group.name = "rooftops";
  const parapets: number[] = [];
  const normals: number[] = [];
  const colours: number[] = [];
  const tanks: number[] = [];

  const quad = (
    a: [number, number, number],
    b: [number, number, number],
    c: [number, number, number],
    d: [number, number, number],
    normal: [number, number, number],
    colour: THREE.Color,
  ) => {
    for (const point of [a, b, c, a, c, d]) {
      parapets.push(point[0], point[1], point[2]);
      colours.push(colour.r, colour.g, colour.b);
    }
    for (let index = 0; index < 6; index += 1) normals.push(normal[0], normal[1], normal[2]);
  };

  for (const record of records) {
    const building = chunk.buildings[record.index];
    if (!building) continue;
    const height = record.height_m;
    let points = building.p;
    // The tall blocks step their upper floors back (the facade builder insets
    // every third one), so the parapet has to sit on the inset roof and not on
    // the ground-floor footprint - which is what put a band of parapet out in
    // the air past the corner.
    if ((record.index + 1) % 3 === 0 && building.h > 11) {
      const cx0 = points.reduce((sum, point) => sum + point[0], 0) / points.length;
      const cz0 = points.reduce((sum, point) => sum + point[1], 0) / points.length;
      points = points.map(([x, z]) => [cx0 + (x - cx0) * 0.86, cz0 + (z - cz0) * 0.86] as [number, number]);
    }
    // The parapet is plastered in the building's own wall colour, so it reads as
    // the top of the wall rather than as a white slab laid on the roof.
    const wall = new THREE.Color(record.facade ?? "#cfc5ae").multiplyScalar(0.94);
    const top = height;
    const rise = 0.9;
    const thickness = 0.18;
    for (let edge = 0; edge < points.length; edge += 1) {
      const [ax, az] = points[edge];
      const [bx, bz] = points[(edge + 1) % points.length];
      const length = Math.hypot(bx - ax, bz - az);
      if (length < 0.5) continue;
      const ux = (bx - ax) / length;
      const uz = (bz - az) / length;
      const nx = -uz;
      const nz = ux;
      // Outer face, inner face and coping: a wall with thickness, not a plane.
      quad(
        [ax + nx * thickness, top, az + nz * thickness],
        [bx + nx * thickness, top, bz + nz * thickness],
        [bx + nx * thickness, top + rise, bz + nz * thickness],
        [ax + nx * thickness, top + rise, az + nz * thickness],
        [nx, 0, nz],
        wall,
      );
      quad(
        [bx, top, bz],
        [ax, top, az],
        [ax, top + rise, az],
        [bx, top + rise, bz],
        [-nx, 0, -nz],
        wall.clone().multiplyScalar(0.86),
      );
      quad(
        [ax, top + rise, az],
        [ax + nx * thickness, top + rise, az + nz * thickness],
        [bx + nx * thickness, top + rise, bz + nz * thickness],
        [bx, top + rise, bz],
        [0, 1, 0],
        wall.clone().multiplyScalar(1.08),
      );
    }
    const cx = points.reduce((sum, point) => sum + point[0], 0) / points.length;
    const cz = points.reduce((sum, point) => sum + point[1], 0) / points.length;
    for (const offset of [-1.6, 1.4]) {
      const tank = new THREE.CylinderGeometry(0.85, 0.85, 1.7, 12);
      tank.translate(cx + offset, top + 0.9, cz + offset * 0.6);
      tanks.push(...Array.from(tank.attributes.position.array as Float32Array));
    }
  }

  if (parapets.length) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(parapets, 3));
    geometry.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
    geometry.setAttribute("color", new THREE.Float32BufferAttribute(colours, 3));
    const mesh = new THREE.Mesh(
      geometry,
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0, side: THREE.DoubleSide }),
    );
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  if (tanks.length) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(tanks, 3));
    geometry.computeVertexNormals();
    const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color: 0x2b3034, roughness: 0.55, metalness: 0.4 }));
    mesh.castShadow = true;
    group.add(mesh);
  }
  return group;
}


/* --------------------------------------------------------------- people --- */

/**
 * A person, at about 450 triangles.
 *
 * The first walker was 248 triangles of boxes with a sphere for a head: legs,
 * a rectangular torso and arms at the sides. At ten metres that is not a person,
 * it is a marker. This one keeps the same cheap vocabulary - prisms and boxes,
 * no skeleton, no texture - but gives it the things the eye actually uses to
 * recognise a human at that distance: a torso that narrows at the waist and
 * widens at the shoulders, a neck, a head with a jaw and hair rather than a
 * ball, arms bent slightly forward, and feet.
 */
export function realWalkerGeometry(look: number) {
  const shirts = [0x2f6f8f, 0xd8d2c4, 0x8f5f4a, 0x4a6f52, 0xb8b0a0, 0x6a5a7a];
  const trousers = [0x2b3038, 0x3d4350, 0x6b6255, 0x23272e];
  const skins = [0xd8b08a, 0xb98a63, 0xe0bd9a, 0x8f6544];
  const shirt = shirts[look % shirts.length];
  const trouser = trousers[look % trousers.length];
  const skin = skins[look % skins.length];

  // A torso that is narrower at the waist than at the shoulders, as a 6-sided
  // prism: cheap, and it gives a silhouette that is not a rectangle.
  const torso = new THREE.CylinderGeometry(0.23, 0.17, 0.62, 6, 1);
  const hip = new THREE.CylinderGeometry(0.17, 0.19, 0.2, 6, 1);
  const head = new THREE.SphereGeometry(0.115, 8, 6);
  const hair = new THREE.SphereGeometry(0.118, 8, 4, 0, Math.PI * 2, 0, Math.PI * 0.55);
  const hand = new THREE.SphereGeometry(0.05, 6, 4);
  const foot = new THREE.BoxGeometry(0.11, 0.07, 0.26);
  const leg = new THREE.BoxGeometry(0.14, 0.72, 0.16);
  const arm = new THREE.BoxGeometry(0.1, 0.46, 0.12);
  const shoulder = new THREE.BoxGeometry(0.44, 0.1, 0.22);

  const at = (x: number, y: number, z: number, rotation?: [number, number, number]) => {
    const matrix = new THREE.Matrix4();
    matrix.makeTranslation(x, y, z);
    if (rotation) matrix.multiply(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...rotation)));
    return matrix;
  };

  const swing = look % 2 === 0 ? 1 : -1;
  return mergeParts([
    // legs and feet, one slightly ahead of the other so the pose is a step
    { geometry: leg, color: trouser, matrix: at(-0.1, 0.36, 0.04 * swing) },
    { geometry: leg, color: trouser, matrix: at(0.1, 0.36, -0.04 * swing) },
    { geometry: foot, color: 0x1e2124, matrix: at(-0.1, 0.035, 0.09 * swing) },
    { geometry: foot, color: 0x1e2124, matrix: at(0.1, 0.035, -0.09 * swing) },
    // hips, torso, shoulders
    { geometry: hip, color: trouser, matrix: at(0, 0.78, 0) },
    { geometry: torso, color: shirt, matrix: at(0, 1.14, 0) },
    { geometry: shoulder, color: shirt, matrix: at(0, 1.44, 0) },
    // arms, elbows slightly forward
    { geometry: arm, color: shirt, matrix: at(-0.25, 1.2, 0.02, [0.18, 0, 0]) },
    { geometry: arm, color: shirt, matrix: at(0.25, 1.2, 0.02, [0.18, 0, 0]) },
    { geometry: hand, color: skin, matrix: at(-0.25, 0.96, 0.06) },
    { geometry: hand, color: skin, matrix: at(0.25, 0.96, 0.06) },
    // neck, head, hair
    { geometry: new THREE.CylinderGeometry(0.055, 0.06, 0.08, 6), color: skin, matrix: at(0, 1.52, 0) },
    { geometry: head, color: skin, matrix: at(0, 1.62, 0.01) },
    { geometry: hair, color: 0x1d1a17, matrix: at(0, 1.64, 0) },
  ]);
}

/**
 * The sea edge.
 *
 * Alexandria is read by its water before anything else: a Corniche that is only
 * a wide road is an arterial anywhere. The edge comes from the map's own
 * coastline ways, so the wall bends where the real wall bends.
 *
 * OSM draws a coastline with land on the left and water on the right, so the
 * seaward normal is the right-hand normal of the way's direction.
 */
export type CoastLine = Array<[number, number]>;

const SEA_LEVEL = -0.01;
const COPING_HEIGHT = 0.42;
const COPING_WIDTH = 0.55;

export function seaAndQuay(coast: CoastLine[], beaches: CoastLine[] = []) {
  const group = new THREE.Group();
  group.name = "sea";

  const seaMaterial = new THREE.MeshStandardMaterial({
    color: 0x1d4756,
    roughness: 0.28,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });
  const stoneMaterial = new THREE.MeshStandardMaterial({
    color: 0xbcb3a1,
    roughness: 0.92,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });
  const sandMaterial = new THREE.MeshStandardMaterial({
    color: 0xd6c5a2,
    roughness: 1.0,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });

  const sea: number[] = [];
  const stone: number[] = [];
  const sand: number[] = [];
  const FAR = 2400;

  const push = (into: number[], a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3) => {
    into.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
  };

  for (const line of coast) {
    if (line.length < 2) continue;
    const points = line.map(([x, z]) => new THREE.Vector2(x, z));
    // One seaward point per coastline point, from the average of the two
    // adjacent segment normals so a bend does not tear the water.
    const seaward: THREE.Vector2[] = points.map((point, index) => {
      const before = points[Math.max(0, index - 1)];
      const after = points[Math.min(points.length - 1, index + 1)];
      const direction = after.clone().sub(before);
      if (direction.lengthSq() < 1e-6) direction.set(0, 1);
      direction.normalize();
      // right-hand normal of (dx, dz) with +z north is (dz, -dx)
      return new THREE.Vector2(point.x + direction.y * FAR, point.y - direction.x * FAR);
    });

    for (let index = 1; index < points.length; index += 1) {
      const p0 = points[index - 1];
      const p1 = points[index];
      const q0 = seaward[index - 1];
      const q1 = seaward[index];
      const at = (point: THREE.Vector2, y: number) => new THREE.Vector3(point.x, y, point.y);
      // Water: the strip from the coast out to the horizon.
      push(sea, at(p0, SEA_LEVEL), at(p1, SEA_LEVEL), at(q1, SEA_LEVEL));
      push(sea, at(p0, SEA_LEVEL), at(q1, SEA_LEVEL), at(q0, SEA_LEVEL));
      // The wall's sea face and its coping, so the edge reads as built stone.
      push(stone, at(p0, SEA_LEVEL), at(p1, SEA_LEVEL), at(p1, COPING_HEIGHT));
      push(stone, at(p0, SEA_LEVEL), at(p1, COPING_HEIGHT), at(p0, COPING_HEIGHT));
      const n0 = new THREE.Vector2(p0.x, p0.y).addScaledVector(
        new THREE.Vector2(p1.y - p0.y, p0.x - p1.x).normalize(),
        -COPING_WIDTH,
      );
      const n1 = new THREE.Vector2(p1.x, p1.y).addScaledVector(
        new THREE.Vector2(p1.y - p0.y, p0.x - p1.x).normalize(),
        -COPING_WIDTH,
      );
      push(stone, at(p0, COPING_HEIGHT), at(p1, COPING_HEIGHT), at(n1, COPING_HEIGHT));
      push(stone, at(p0, COPING_HEIGHT), at(n1, COPING_HEIGHT), at(n0, COPING_HEIGHT));
    }
  }

  // Beaches sit on the water side of the wall where the map has them.
  for (const line of beaches) {
    if (line.length < 3) continue;
    const ring = line.map(([x, z]) => new THREE.Vector3(x, SEA_LEVEL + 0.02, z));
    for (let index = 1; index < ring.length - 1; index += 1) {
      push(sand, ring[0], ring[index], ring[index + 1]);
    }
  }

  const mesh = (vertices: number[], material: THREE.Material, name: string) => {
    if (!vertices.length) return null;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3));
    geometry.computeVertexNormals();
    const built = new THREE.Mesh(geometry, material);
    built.name = name;
    built.receiveShadow = true;
    return built;
  };

  const water = mesh(sea, seaMaterial, "sea-water");
  if (water) group.add(water);
  const quay = mesh(stone, stoneMaterial, "sea-quay");
  if (quay) group.add(quay);
  const beach = mesh(sand, sandMaterial, "sea-beach");
  if (beach) group.add(beach);
  return group;
}
