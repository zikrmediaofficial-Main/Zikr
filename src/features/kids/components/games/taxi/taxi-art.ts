import * as THREE from "three";

/**
 * Everything the taxi scene draws is built here, in code: no downloaded models
 * and no image assets, so the ride costs one chunk and nothing else. The models
 * are deliberately low-poly — a phone renders this at 60fps because the whole
 * world is a few thousand triangles and about thirty draw calls.
 */

function canvas(size: number, height = size) {
  const element = document.createElement("canvas");
  element.width = size;
  element.height = height;
  const context = element.getContext("2d");
  if (!context) throw new Error("canvas 2d unavailable");
  return { element, context };
}

export function createSkyTexture() {
  const { element, context } = canvas(4, 256);
  const gradient = context.createLinearGradient(0, 0, 0, 256);
  gradient.addColorStop(0, "#5fa8d6");
  gradient.addColorStop(0.3, "#8cc6e4");
  gradient.addColorStop(0.58, "#cfe4ea");
  gradient.addColorStop(0.8, "#f2e2c4");
  gradient.addColorStop(1, "#f7d9a6");
  context.fillStyle = gradient;
  context.fillRect(0, 0, 4, 256);
  const texture = new THREE.CanvasTexture(element);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export function createRoadTexture() {
  const { element, context } = canvas(256, 512);
  context.fillStyle = "#3b4046";
  context.fillRect(0, 0, 256, 512);
  for (let i = 0; i < 2600; i += 1) {
    const shade = 40 + Math.floor(Math.random() * 26);
    context.fillStyle = `rgb(${shade},${shade + 3},${shade + 6})`;
    context.fillRect(Math.random() * 256, Math.random() * 512, 2, 2);
  }
  // Two lane dividers, dashed, plus a solid line at each kerb.
  context.fillStyle = "#e8e2d2";
  for (const x of [85, 171]) {
    for (let y = 0; y < 512; y += 96) context.fillRect(x - 2, y, 4, 52);
  }
  context.fillStyle = "#d8cfae";
  context.fillRect(6, 0, 3, 512);
  context.fillRect(247, 0, 3, 512);
  const texture = new THREE.CanvasTexture(element);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(1, 14);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

export function createSeaTexture() {
  const { element, context } = canvas(128, 128);
  context.fillStyle = "#2d7f96";
  context.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 42; i += 1) {
    const y = Math.random() * 128;
    context.strokeStyle = `rgba(255,255,255,${0.05 + Math.random() * 0.12})`;
    context.lineWidth = 1 + Math.random() * 1.6;
    context.beginPath();
    context.moveTo(0, y);
    context.bezierCurveTo(32, y - 3, 64, y + 3, 128, y);
    context.stroke();
  }
  const texture = new THREE.CanvasTexture(element);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(10, 10);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export function createFacadeTexture() {
  const { element, context } = canvas(128, 128);
  context.fillStyle = "#efe3c9";
  context.fillRect(0, 0, 128, 128);
  context.fillStyle = "#e2d3b4";
  context.fillRect(0, 96, 128, 32);
  for (let row = 0; row < 3; row += 1) {
    for (let column = 0; column < 3; column += 1) {
      const x = 12 + column * 40;
      const y = 10 + row * 30;
      context.fillStyle = "#3f4f52";
      context.fillRect(x, y, 18, 20);
      context.fillStyle = "#5d7d6a";
      context.fillRect(x - 2, y - 2, 22, 3);
    }
  }
  const texture = new THREE.CanvasTexture(element);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(2, 2);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export function createShadowTexture() {
  const { element, context } = canvas(64);
  const gradient = context.createRadialGradient(32, 32, 2, 32, 32, 30);
  gradient.addColorStop(0, "rgba(0,0,0,0.42)");
  gradient.addColorStop(0.6, "rgba(0,0,0,0.18)");
  gradient.addColorStop(1, "rgba(0,0,0,0)");
  context.fillStyle = gradient;
  context.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(element);
}

type Part = { geometry: THREE.BufferGeometry; color: THREE.ColorRepresentation; matrix?: THREE.Matrix4 };

/**
 * Merge coloured primitives into one geometry so a whole car or a passenger is
 * a single draw call instead of a dozen.
 */
export function mergeParts(parts: Part[]): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];
  const colour = new THREE.Color();
  for (const part of parts) {
    const source = part.geometry.index ? part.geometry.toNonIndexed() : part.geometry.clone();
    if (part.matrix) source.applyMatrix4(part.matrix);
    const position = source.getAttribute("position");
    const normal = source.getAttribute("normal");
    colour.set(part.color);
    for (let i = 0; i < position.count; i += 1) {
      positions.push(position.getX(i), position.getY(i), position.getZ(i));
      normals.push(normal.getX(i), normal.getY(i), normal.getZ(i));
      colors.push(colour.r, colour.g, colour.b);
    }
    source.dispose();
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeBoundingSphere();
  return geometry;
}

function at(x: number, y: number, z: number, rotate?: [number, number, number]) {
  const matrix = new THREE.Matrix4();
  if (rotate) matrix.makeRotationFromEuler(new THREE.Euler(rotate[0], rotate[1], rotate[2]));
  matrix.setPosition(x, y, z);
  return matrix;
}

export const TAXI_YELLOW = 0xf2c14e;

/** The Alexandria taxi: yellow body, cream roof, black wings, a lit sign on top. */
export function createTaxiModel() {
  const body = new THREE.BoxGeometry(1.9, 0.62, 4.3);
  // The cabin is the roof band; the glass is longer and wider than it, so the
  // windows show on all four sides instead of the roof reading as a white box.
  const cabin = new THREE.BoxGeometry(1.58, 0.44, 1.9);
  const glass = new THREE.BoxGeometry(1.7, 0.36, 2.06);
  const rearGlass = new THREE.BoxGeometry(1.42, 0.36, 0.1);
  const roofSign = new THREE.BoxGeometry(0.72, 0.22, 0.3);
  const signStripe = new THREE.BoxGeometry(0.74, 0.06, 0.32);
  const wing = new THREE.BoxGeometry(2.02, 0.1, 0.85);
  const stripe = new THREE.BoxGeometry(0.05, 0.2, 3.1);
  const bumper = new THREE.BoxGeometry(1.94, 0.16, 0.2);
  const wheel = new THREE.CylinderGeometry(0.36, 0.36, 0.26, 10);
  const light = new THREE.BoxGeometry(0.3, 0.16, 0.1);
  const geometry = mergeParts([
    { geometry: body, color: TAXI_YELLOW, matrix: at(0, 0.6, 0) },
    { geometry: stripe, color: 0x1d1f22, matrix: at(0.97, 0.72, 0) },
    { geometry: stripe, color: 0x1d1f22, matrix: at(-0.97, 0.72, 0) },
    { geometry: cabin, color: 0xf7f0dc, matrix: at(0, 1.18, -0.1) },
    { geometry: glass, color: 0x2f4a55, matrix: at(0, 1.12, -0.1) },
    { geometry: rearGlass, color: 0x24363d, matrix: at(0, 1.14, 0.9) },
    { geometry: roofSign, color: 0xfff4c2, matrix: at(0, 1.5, -0.1) },
    { geometry: signStripe, color: 0x2a6f8f, matrix: at(0, 1.5, -0.1) },
    { geometry: wing, color: 0x1d1f22, matrix: at(0, 0.4, 0.55) },
    { geometry: bumper, color: 0x2a2c2f, matrix: at(0, 0.4, -2.12) },
    { geometry: wheel, color: 0x1c1e21, matrix: at(0.88, 0.36, 1.36, [0, 0, Math.PI / 2]) },
    { geometry: wheel, color: 0x1c1e21, matrix: at(-0.88, 0.36, 1.36, [0, 0, Math.PI / 2]) },
    { geometry: wheel, color: 0x1c1e21, matrix: at(0.88, 0.36, -1.4, [0, 0, Math.PI / 2]) },
    { geometry: wheel, color: 0x1c1e21, matrix: at(-0.88, 0.36, -1.4, [0, 0, Math.PI / 2]) },
    { geometry: light, color: 0xfff2b0, matrix: at(0.62, 0.66, -2.16) },
    { geometry: light, color: 0xfff2b0, matrix: at(-0.62, 0.66, -2.16) },
    { geometry: light, color: 0xd94b3a, matrix: at(0.64, 0.66, 2.16) },
    { geometry: light, color: 0xd94b3a, matrix: at(-0.64, 0.66, 2.16) },
  ]);
  const material = new THREE.MeshLambertMaterial({ vertexColors: true });
  const mesh = new THREE.Mesh(geometry, material);
  const group = new THREE.Group();
  group.add(mesh);
  return group;
}

export function createCarModel(color: number) {
  const body = new THREE.BoxGeometry(1.8, 0.7, 4.1);
  const skirt = new THREE.BoxGeometry(1.84, 0.22, 4.14);
  const roof = new THREE.BoxGeometry(1.62, 0.12, 1.8);
  const cabin = new THREE.BoxGeometry(1.66, 0.56, 1.9);
  const glass = new THREE.BoxGeometry(1.56, 0.38, 1.72);
  const wheel = new THREE.CylinderGeometry(0.31, 0.31, 0.22, 8);
  const geometry = mergeParts([
    { geometry: body, color, matrix: at(0, 0.62, 0) },
    { geometry: skirt, color: 0x24282c, matrix: at(0, 0.3, 0) },
    { geometry: cabin, color, matrix: at(0, 1.1, 0.1) },
    { geometry: roof, color, matrix: at(0, 1.4, 0.1) },
    { geometry: glass, color: 0x33454d, matrix: at(0, 1.12, 0.1) },
    { geometry: wheel, color: 0x1b1d20, matrix: at(0.82, 0.32, 1.3, [0, 0, Math.PI / 2]) },
    { geometry: wheel, color: 0x1b1d20, matrix: at(-0.82, 0.32, 1.3, [0, 0, Math.PI / 2]) },
    { geometry: wheel, color: 0x1b1d20, matrix: at(0.82, 0.32, -1.32, [0, 0, Math.PI / 2]) },
    { geometry: wheel, color: 0x1b1d20, matrix: at(-0.82, 0.32, -1.32, [0, 0, Math.PI / 2]) },
  ]);
  return new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({ vertexColors: true }));
}

const THOBES = [0x2f8f7a, 0xb8875f, 0x6f8fb0, 0xa45c5c];

/** A waiting passenger: thobe, head, and a gold ring on the kerb to aim at. */
export function createPassengerModel(look: number) {
  const thobe = THOBES[look % THOBES.length];
  const body = new THREE.CapsuleGeometry(0.26, 0.62, 3, 8);
  const head = new THREE.SphereGeometry(0.19, 10, 8);
  const flagPole = new THREE.BoxGeometry(0.05, 2.1, 0.05);
  const flag = new THREE.BoxGeometry(0.42, 0.26, 0.04);
  const geometry = mergeParts([
    { geometry: body, color: thobe, matrix: at(0, 0.78, 0) },
    { geometry: head, color: 0xf0c9a0, matrix: at(0, 1.34, 0) },
    { geometry: flagPole, color: 0x8a6a3a, matrix: at(0.42, 1.4, 0) },
    { geometry: flag, color: 0xe8b13f, matrix: at(0.62, 2.3, 0) },
  ]);
  const mesh = new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({ vertexColors: true }));
  const group = new THREE.Group();
  group.add(mesh);
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.85, 1.15, 24),
    new THREE.MeshBasicMaterial({ color: 0xe8b13f, transparent: true, opacity: 0.55, side: THREE.DoubleSide }),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.04;
  group.add(ring);
  return group;
}

export function createHazardModel(kind: "pothole" | "cone" | "cart") {
  const group = new THREE.Group();
  if (kind === "pothole") {
    const mesh = new THREE.Mesh(
      new THREE.CircleGeometry(0.95, 14),
      new THREE.MeshBasicMaterial({ color: 0x14171b, transparent: true, opacity: 0.85 }),
    );
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = 0.02;
    group.add(mesh);
    return group;
  }
  if (kind === "cone") {
    const cone = new THREE.ConeGeometry(0.36, 0.9, 8);
    const base = new THREE.BoxGeometry(0.7, 0.08, 0.7);
    const geometry = mergeParts([
      { geometry: cone, color: 0xe56b3d, matrix: at(0, 0.47, 0) },
      { geometry: base, color: 0xd2542a, matrix: at(0, 0.04, 0) },
    ]);
    group.add(new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({ vertexColors: true })));
    return group;
  }
  const cart = new THREE.BoxGeometry(1.5, 0.8, 2.0);
  const canopy = new THREE.BoxGeometry(1.8, 0.1, 2.2);
  const wheel = new THREE.CylinderGeometry(0.34, 0.34, 0.16, 8);
  const geometry = mergeParts([
    { geometry: cart, color: 0x8a6a3a, matrix: at(0, 0.62, 0) },
    { geometry: canopy, color: 0xcbb389, matrix: at(0, 1.5, 0) },
    { geometry: wheel, color: 0x2a241d, matrix: at(0.7, 0.34, 0.6, [0, 0, Math.PI / 2]) },
    { geometry: wheel, color: 0x2a241d, matrix: at(-0.7, 0.34, 0.6, [0, 0, Math.PI / 2]) },
  ]);
  group.add(new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({ vertexColors: true })));
  return group;
}

export function createShadow(texture: THREE.Texture, width: number, depth: number) {
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(width, depth),
    new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false }),
  );
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.03;
  return mesh;
}
