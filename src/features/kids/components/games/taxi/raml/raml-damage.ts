"use client";

import * as THREE from "three";

/**
 * The damage the taxi has taken, drawn on the taxi.
 *
 * Until now damage was a number. It accumulated in the scene, it was reported in
 * the snapshot and in the shift HUD, and the car itself looked new however hard
 * it was driven into a wall. A player who scrapes a Corniche railing had to be
 * told they had; the screen said so and the taxi said nothing.
 *
 * These are the marks: scuffed paint along both flanks, a crumpled patch on the
 * bonnet, a crack across the windscreen and a bent rear panel. Each appears at
 * its own damage threshold, so a bad minute leaves a different car from a bad
 * hour, and all of them darken as the damage climbs. One canvas texture and one
 * material per mark, all children of the taxi group, so they follow the car with
 * no per-frame maths beyond the opacity the caller sets.
 *
 * Nothing here changes the rules: the damage number, what a hit costs and what a
 * repair pays are all untouched. This is the same number, drawn.
 */

/**
 * Where each mark sits on the taxi, and the damage that shows it.
 *
 * The taxi's own frame: the nose points at -z, the flanks are at x = +-0.9, the
 * roof is at 1.3 and the bumpers at +-2.24. Kept as data so the thresholds can be
 * tested without a renderer.
 */
export type DamageMarkSpec = {
  id: string;
  /** Damage at which this mark first shows. */
  from: number;
  width: number;
  height: number;
  position: [number, number, number];
  rotation: [number, number, number];
};

export const DAMAGE_MARKS: DamageMarkSpec[] = [
  { id: "flank-right", from: 2, width: 1.35, height: 0.44, position: [0.918, 0.62, 0.05], rotation: [0, Math.PI / 2, 0] },
  { id: "flank-left", from: 2, width: 1.35, height: 0.44, position: [-0.918, 0.62, 0.05], rotation: [0, -Math.PI / 2, 0] },
  // The bonnet and the rear panel carry the first marks a player can actually
  // see. The flanks were the only thing showing at the damage an ordinary shift
  // reaches - 4.5 from one knock - and from the chase camera, which looks at the
  // back of the car, two scuffs on the sides are edge-on and read as nothing. So
  // the two faces the camera sees open early, and the flanks stay where they are
  // for the profile view.
  { id: "bonnet", from: 3, width: 0.95, height: 0.6, position: [0, 0.965, -1.42], rotation: [-Math.PI / 2, 0, 0] },
  { id: "rear", from: 4, width: 0.9, height: 0.32, position: [0, 0.72, 2.285], rotation: [0, 0, 0] },
  { id: "windscreen", from: 25, width: 0.78, height: 0.46, position: [0, 1.16, -0.62], rotation: [-Math.PI / 3, Math.PI, 0] },
];

export type DamageMarkState = { id: string; visible: boolean; opacity: number };

/**
 * What a car with this much damage looks like.
 *
 * A clean car shows nothing at all. From the mark's own threshold the scuff is
 * faint and readable, and it darkens with the damage above that threshold, so a
 * scrape is visible and a car that has been beaten down the Corniche is dark.
 */
export function damageMarkState(damage: number): DamageMarkState[] {
  const level = Number.isFinite(damage) ? Math.max(0, damage) : 0;
  return DAMAGE_MARKS.map((mark) => {
    if (level < mark.from) return { id: mark.id, visible: false, opacity: 0 };
    const t = Math.min(1, (level - mark.from) / (mark.from * 3 + 12));
    // The first mark has to read from the chase camera, not merely exist: 0.28
    // was a stain you could find if you knew where to look.
    return { id: mark.id, visible: true, opacity: Math.round((0.45 + 0.5 * t) * 100) / 100 };
  });
}

/** Small deterministic generator, so the scratches are the same on every load. */
function random(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * What a mark is made of.
 *
 * The mark used to be one tone - 0x101012 - on a taxi whose tub is TAXI_BLACK
 * (0x1b1c1e). That is a contrast ratio of 1.11:1: at damage 16 the car was
 * clean at four times magnification, and no threshold would have fixed it,
 * because the defect was the ink and not the number that reveals it.
 *
 * So a mark carries both tones a chipped panel has. Primer where the paint has
 * gone, which is what reads on the black tub (11.2:1), and a dark core under
 * the chipped edge, which is what reads on the yellow and the orange (9.0:1 and
 * 7.7:1). Either tone alone disappears on one of the two paints the car is made
 * of; together the mark reads as a break in the paint on both.
 *
 * The material stays unlit on purpose. The frame that hid the marks had the car
 * in shadow, and a lit mark on an unlit panel in shadow is a darker shadow. An
 * unlit mark shows the same at noon and under a building.
 */
export const DAMAGE_MARK_INK = {
  /** The material's tint: white, so the texture's own tones are what is drawn. */
  base: 0xffffff,
  /** Bare primer where the paint has gone. */
  primer: 0xd8d0c2,
  /** The lit edge of a chip: the brightest thing on the panel. */
  chip: 0xfffaf0,
  /** The shadow under the chipped edge, so the mark has depth rather than being a smear. */
  core: 0x2a2622,
};

/** A hex tone at an alpha, for a 2D context that wants a colour string. */
function ink(tone: number, alpha: number): string {
  return `rgba(${(tone >> 16) & 255},${(tone >> 8) & 255},${tone & 255},${Math.round(alpha * 100) / 100})`;
}

/**
 * One texture for every mark: chipped paint on a transparent field.
 *
 * Drawn rather than loaded, because a downloaded scuff map is another request
 * and another thing to keep in sync with the build, and at the size this is seen
 * - a few centimetres of a car on a phone - the difference is not visible.
 */
function scuffTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return new THREE.CanvasTexture(canvas);
  ctx.clearRect(0, 0, size, size);
  const next = random(0x5eed1);
  // Every scratch is drawn twice: a dark core, then the primer it exposes one
  // pixel above it. The pair is what makes one mark read on a black panel and on
  // a yellow one - the core carries it on the paint, the primer carries it on the
  // tub, and the offset makes the edge look chipped rather than sprayed.
  const scratch = (x: number, y: number, dx: number, dy: number, width: number, alpha: number) => {
    ctx.lineCap = "round";
    ctx.strokeStyle = ink(DAMAGE_MARK_INK.core, alpha * 0.75);
    ctx.lineWidth = width + 1.4;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + dx, y + dy);
    ctx.stroke();
    ctx.strokeStyle = ink(DAMAGE_MARK_INK.primer, alpha);
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(x, y - 1);
    ctx.lineTo(x + dx, y + dy - 1);
    ctx.stroke();
    // The lit lip along the top edge, at a fraction of the stroke, so the chip
    // catches light the way a broken edge does.
    ctx.strokeStyle = ink(DAMAGE_MARK_INK.chip, alpha * 0.85);
    ctx.lineWidth = Math.max(0.6, width * 0.4);
    ctx.beginPath();
    ctx.moveTo(x, y - 1.6);
    ctx.lineTo(x + dx, y + dy - 1.6);
    ctx.stroke();
  };
  // Long shallow scratches, then a few short deep ones across them.
  for (let i = 0; i < 34; i += 1) {
    scratch(next() * size, next() * size, 24 + next() * 120, (next() - 0.5) * 18, 0.7 + next() * 2.1, 0.35 + next() * 0.5);
  }
  for (let i = 0; i < 10; i += 1) {
    scratch(next() * size, next() * size, (next() - 0.5) * 40, (next() - 0.5) * 40, 1 + next() * 1.6, 0.4 + next() * 0.45);
  }
  // Two soft smudges, so the panel reads as dented rather than drawn on - the
  // primer showing through a scuff, with the shadow it sits in.
  for (let i = 0; i < 2; i += 1) {
    const x = next() * size;
    const y = next() * size;
    const r = 18 + next() * 26;
    const rim = ctx.createRadialGradient(x, y, r * 0.55, x, y, r);
    rim.addColorStop(0, ink(DAMAGE_MARK_INK.core, 0.5));
    rim.addColorStop(1, ink(DAMAGE_MARK_INK.core, 0));
    ctx.fillStyle = rim;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    const scuff = ctx.createRadialGradient(x, y, 0, x, y, r * 0.6);
    scuff.addColorStop(0, ink(DAMAGE_MARK_INK.primer, 0.42));
    scuff.addColorStop(1, ink(DAMAGE_MARK_INK.primer, 0));
    ctx.fillStyle = scuff;
    ctx.beginPath();
    ctx.arc(x, y, r * 0.6, 0, Math.PI * 2);
    ctx.fill();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.needsUpdate = true;
  return texture;
}

export type DamageMarks = {
  group: THREE.Group;
  /** Show the marks that belong to this much damage. Idempotent and cheap. */
  setDamage: (damage: number) => void;
  dispose: () => void;
};

export function createDamageMarks(): DamageMarks {
  const group = new THREE.Group();
  group.name = "taxi-damage";
  const texture = scuffTexture();
  const meshes = new Map<string, THREE.Mesh>();

  for (const mark of DAMAGE_MARKS) {
    const material = new THREE.MeshBasicMaterial({
      map: texture,
      color: DAMAGE_MARK_INK.base,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(mark.width, mark.height), material);
    mesh.position.set(...mark.position);
    mesh.rotation.set(...mark.rotation);
    mesh.visible = false;
    mesh.renderOrder = 2;
    group.add(mesh);
    meshes.set(mark.id, mesh);
  }

  let shown = -1;

  return {
    group,
    setDamage(damage: number) {
      const level = Math.max(0, Math.round((Number.isFinite(damage) ? damage : 0) * 10) / 10);
      if (level === shown) return;
      shown = level;
      for (const state of damageMarkState(level)) {
        const mesh = meshes.get(state.id);
        if (!mesh) continue;
        mesh.visible = state.visible;
        if (state.visible) (mesh.material as THREE.MeshBasicMaterial).opacity = state.opacity;
      }
    },
    dispose() {
      for (const mesh of meshes.values()) {
        mesh.geometry.dispose();
        (mesh.material as THREE.Material).dispose();
      }
      texture.dispose();
    },
  };
}
