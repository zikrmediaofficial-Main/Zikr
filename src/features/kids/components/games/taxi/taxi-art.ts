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
/** Alexandria taxi black, and the orange of its wings and roof. */
export const TAXI_BLACK = 0x1b1c1e;
export const TAXI_ORANGE = 0xf28b26;

/**
 * The 504's side profile, drawn once and extruded across the car.
 *
 * The profile is what makes it that car: a long flat bonnet, a raked screen, a
 * thin roof that falls away at the back, and a short boot. Built from boxes it
 * read as a crate with a stripe, and this is the object the player looks at for
 * the whole ride.
 */
function extrudeProfile(profile: Array<[number, number]>, width: number): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(profile[0][0], profile[0][1]);
  for (let i = 1; i < profile.length; i += 1) shape.lineTo(profile[i][0], profile[i][1]);
  shape.closePath();
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: width, bevelEnabled: false, steps: 1 });
  // The extrusion runs along +z; turn it so the profile's x becomes the car's
  // length and the extrusion becomes its width, centred on the car.
  geometry.rotateY(-Math.PI / 2);
  geometry.translate(width / 2, 0, 0);
  geometry.computeVertexNormals();
  return geometry;
}

/** The body below the beltline: bonnet, flanks, boot, and the wheel arches. */
const TAXI_TUB: Array<[number, number]> = [
  [-2.26, 0.3],
  [-2.26, 0.72],
  [-1.98, 0.81],
  [-1.06, 0.85],
  [1.1, 0.87],
  [1.64, 0.92],
  [2.24, 0.87],
  [2.26, 0.34],
];

/** The greenhouse: screen rake, thin roof, and the fall away into the boot. */
const TAXI_CABIN: Array<[number, number]> = [
  [-1.06, 0.84],
  [-0.42, 1.32],
  [0.66, 1.28],
  [1.02, 0.94],
];

/** The Alexandria taxi: black Peugeot 504, orange wings, roof and boot. */
export function createTaxiModel() {
  const W = 1.78;
  const tub = extrudeProfile(TAXI_TUB, W);
  const cabin = extrudeProfile(TAXI_CABIN, W - 0.1);
  const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
  const round = (r: number, h: number) => new THREE.CylinderGeometry(r, r, h, 12);
  const glass = 0x33454e;
  const chrome = 0xc9ccd0;
  const geometry = mergeParts([
    { geometry: tub, color: TAXI_BLACK },
    { geometry: cabin, color: glass },
    { geometry: box(0.05, 0.5, 0.09), color: TAXI_BLACK, matrix: at(0.86, 1.06, 0.02) },
    { geometry: box(0.05, 0.5, 0.09), color: TAXI_BLACK, matrix: at(-0.86, 1.06, 0.02) },
    { geometry: box(1.44, 0.06, 0.92), color: TAXI_ORANGE, matrix: at(0, 1.3, 0.12) },
    { geometry: box(1.5, 0.05, 1.02), color: TAXI_ORANGE, matrix: at(0, 0.915, 1.62, [0.1, 0, 0]) },
    { geometry: box(1.56, 0.04, 0.06), color: chrome, matrix: at(0, 0.9, 1.1) },
    { geometry: box(0.03, 0.26, 0.92), color: TAXI_ORANGE, matrix: at(0.895, 0.68, -1.6) },
    { geometry: box(0.03, 0.26, 0.92), color: TAXI_ORANGE, matrix: at(-0.895, 0.68, -1.6) },
    { geometry: box(0.03, 0.1, 2.6), color: TAXI_ORANGE, matrix: at(0.9, 0.62, 0.15) },
    { geometry: box(0.03, 0.1, 2.6), color: TAXI_ORANGE, matrix: at(-0.9, 0.62, 0.15) },
    { geometry: box(1.86, 0.15, 0.18), color: chrome, matrix: at(0, 0.46, 2.24) },
    { geometry: box(1.86, 0.15, 0.18), color: chrome, matrix: at(0, 0.46, -2.24) },
    { geometry: box(0.02, 0.04, 2.9), color: chrome, matrix: at(0.905, 0.56, 0.1) },
    { geometry: box(0.02, 0.04, 2.9), color: chrome, matrix: at(-0.905, 0.56, 0.1) },
    { geometry: round(0.17, 0.08), color: 0xfdf6d8, matrix: at(0.6, 0.68, -2.28, [Math.PI / 2, 0, 0]) },
    { geometry: round(0.17, 0.08), color: 0xfdf6d8, matrix: at(-0.6, 0.68, -2.28, [Math.PI / 2, 0, 0]) },
    { geometry: box(0.86, 0.18, 0.05), color: 0x14161a, matrix: at(0, 0.68, -2.27) },
    { geometry: box(0.36, 0.16, 0.05), color: 0xd94b3a, matrix: at(0.62, 0.66, 2.27) },
    { geometry: box(0.36, 0.16, 0.05), color: 0xd94b3a, matrix: at(-0.62, 0.66, 2.27) },
    { geometry: round(0.33, 0.2), color: 0x191b1e, matrix: at(0.82, 0.33, -1.42, [0, 0, Math.PI / 2]) },
    { geometry: round(0.33, 0.2), color: 0x191b1e, matrix: at(-0.82, 0.33, -1.42, [0, 0, Math.PI / 2]) },
    { geometry: round(0.33, 0.2), color: 0x191b1e, matrix: at(0.82, 0.33, 1.42, [0, 0, Math.PI / 2]) },
    { geometry: round(0.33, 0.2), color: 0x191b1e, matrix: at(-0.82, 0.33, 1.42, [0, 0, Math.PI / 2]) },
    { geometry: round(0.15, 0.04), color: 0x9aa0a6, matrix: at(0.93, 0.33, -1.42, [0, 0, Math.PI / 2]) },
    { geometry: round(0.15, 0.04), color: 0x9aa0a6, matrix: at(-0.93, 0.33, -1.42, [0, 0, Math.PI / 2]) },
    { geometry: round(0.15, 0.04), color: 0x9aa0a6, matrix: at(0.93, 0.33, 1.42, [0, 0, Math.PI / 2]) },
    { geometry: round(0.15, 0.04), color: 0x9aa0a6, matrix: at(-0.93, 0.33, 1.42, [0, 0, Math.PI / 2]) },
    { geometry: box(0.1, 0.08, 0.05), color: TAXI_BLACK, matrix: at(0.94, 1.0, -0.95) },
    { geometry: box(0.1, 0.08, 0.05), color: TAXI_BLACK, matrix: at(-0.94, 1.0, -0.95) },
    { geometry: box(0.72, 0.2, 0.3), color: TAXI_ORANGE, matrix: at(0, 1.42, 0.06) },
    { geometry: box(0.74, 0.05, 0.32), color: 0xf6f1e2, matrix: at(0, 1.48, 0.06) },
    { geometry: box(0.46, 0.15, 0.03), color: 0xf0ead6, matrix: at(0, 0.42, 2.31) },
  ]);
  const mesh = new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({ vertexColors: true }));
  const group = new THREE.Group();
  group.add(mesh);

  // The name board says what the car is. The top plate is part of the merged
  // vertex-coloured body and cannot carry a texture, so the word is a plane
  // above it with its own material: one extra draw call on the taxi.
  const signCanvas = canvas(256, 64);
  signCanvas.context.fillStyle = "#f6f1e2";
  signCanvas.context.fillRect(0, 0, 256, 64);
  signCanvas.context.fillStyle = "#1b1c1e";
  signCanvas.context.font = "bold 40px sans-serif";
  signCanvas.context.textAlign = "center";
  signCanvas.context.textBaseline = "middle";
  signCanvas.context.fillText("تاكسي", 128, 34);
  const signTexture = new THREE.CanvasTexture(signCanvas.element);
  signTexture.colorSpace = THREE.SRGBColorSpace;
  // On the sign's two long faces, not its top. The top plate is only ever seen
  // from above: from a camera at street height a word lying flat on the roof is
  // foreshortened into a smear, which is what the first version of this did.
  const signMaterial = new THREE.MeshLambertMaterial({ map: signTexture });
  for (const face of [1, -1] as const) {
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.18), signMaterial);
    plate.position.set(0, 1.42, 0.06 + face * 0.151);
    if (face === -1) plate.rotation.y = Math.PI;
    group.add(plate);
  }

  // A door that never opens is the last thing that reads wrong at a stop. The
  // tub stays one merged mesh: the plate and the dark recess behind it are
  // separate, so the door is a plate on a hinge and the opening is a black quad
  // a couple of centimetres inside it. Two centimetres of dark is the whole
  // difference between "a door on a car with no interior" and "the door is open".
  const doorPlate = (side: 1 | -1) => {
    const pivot = new THREE.Group();
    // Hinge on the front edge, which is -z: the headlights are at z -2.28.
    pivot.position.set(side * 0.922, 0.88, -0.15);
    const plate = mergeParts([
      { geometry: box(0.028, 0.44, 1.05), color: TAXI_BLACK, matrix: at(0, 0, 0.525) },
      { geometry: box(0.032, 0.04, 0.14), color: 0xc9ccd0, matrix: at(0, -0.06, 0.82) },
    ]);
    pivot.add(new THREE.Mesh(plate, new THREE.MeshLambertMaterial({ vertexColors: true })));
    return pivot;
  };
  const right = doorPlate(1);
  const left = doorPlate(-1);
  const recess = mergeParts([
    { geometry: box(0.02, 0.44, 1.05), color: 0x0d0e10, matrix: at(0.905, 0.88, 0.375) },
    { geometry: box(0.02, 0.44, 1.05), color: 0x0d0e10, matrix: at(-0.905, 0.88, 0.375) },
  ]);
  group.add(right, left, new THREE.Mesh(recess, new THREE.MeshLambertMaterial({ vertexColors: true })));
  group.userData.doors = { right, left };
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

/**
 * One traffic car, split into the part that takes a colour and the part that
 * does not, so forty of them can be drawn as two instanced meshes.
 *
 * The first version of this was two boxes: a body and a cabin, flat, no wheels.
 * At the distance traffic is seen from that is not a cheap car, it is a
 * rendering fault - the taxi beside it has wheels, glass and a bumper, so the
 * eye reads the flat one as broken. The parts here are the ones that make a car
 * read as a car at forty metres: wheels that stand proud of the body, a window
 * band inset into the cabin, a dark skirt, and one line down the side.
 */
export function trafficCarGeometries() {
  const paint = 0xffffff;
  const wheel = new THREE.CylinderGeometry(0.34, 0.34, 0.24, 10);
  const wheels = [
    at(0.84, 0.34, 1.3, [0, 0, Math.PI / 2]),
    at(-0.84, 0.34, 1.3, [0, 0, Math.PI / 2]),
    at(0.84, 0.34, -1.32, [0, 0, Math.PI / 2]),
    at(-0.84, 0.34, -1.32, [0, 0, Math.PI / 2]),
  ];
  return {
    paint: mergeParts([
      { geometry: new THREE.BoxGeometry(1.72, 0.5, 4.0), color: paint, matrix: at(0, 0.72, 0) },
      { geometry: new THREE.BoxGeometry(1.66, 0.26, 3.5), color: paint, matrix: at(0, 1.02, -0.05) },
      { geometry: new THREE.BoxGeometry(1.54, 0.44, 1.9), color: paint, matrix: at(0, 1.28, 0.14) },
      { geometry: new THREE.BoxGeometry(1.48, 0.1, 1.78), color: paint, matrix: at(0, 1.53, 0.14) },
    ]),
    dark: mergeParts([
      { geometry: new THREE.BoxGeometry(1.76, 0.2, 4.04), color: 0x23272b, matrix: at(0, 0.47, 0) },
      // Window band, a centimetre proud of the cabin so it never z-fights it.
      { geometry: new THREE.BoxGeometry(1.56, 0.3, 1.92), color: 0x2b3c46, matrix: at(0, 1.3, 0.14) },
      { geometry: new THREE.BoxGeometry(1.5, 0.28, 0.05), color: 0x2b3c46, matrix: at(0, 1.29, 1.11) },
      { geometry: new THREE.BoxGeometry(1.5, 0.28, 0.05), color: 0x2b3c46, matrix: at(0, 1.29, -0.83) },
      // A rubbing strip and a door seam, the two lines that stop a box reading
      // as a box.
      { geometry: new THREE.BoxGeometry(1.75, 0.05, 3.3), color: 0x1d2126, matrix: at(0, 0.86, 0) },
      { geometry: new THREE.BoxGeometry(1.75, 0.4, 0.04), color: 0x1d2126, matrix: at(0, 0.78, 0.18) },
      { geometry: wheel, color: 0x15171a, matrix: wheels[0] },
      { geometry: wheel, color: 0x15171a, matrix: wheels[1] },
      { geometry: wheel, color: 0x15171a, matrix: wheels[2] },
      { geometry: wheel, color: 0x15171a, matrix: wheels[3] },
    ]),
  };
}

/** A person on the pavement: the passenger, without the ring a stop needs. */
export function walkerGeometry(look: number) {
  return passengerGeometry(look);
}

const THOBES = [0x2f8f7a, 0xb8875f, 0x6f8fb0, 0xa45c5c];

/** A waiting passenger: thobe, head, and a gold ring on the kerb to aim at. */
function passengerGeometry(look: number) {
  // A person waiting for a taxi, not a capsule with a flag on it. The capsule
  // was legible as "something here" from twenty metres and as nothing at all
  // when the camera turned to look at it at the kerb: no legs, no arms, no
  // shoulders, so the one moment the game is about showed a blue pill. Boxes
  // are cheap and a person reads at a glance.
  const thobe = THOBES[look % THOBES.length];
  const skin = 0xf0c9a0;
  const trouser = 0x2f3540;
  return mergeParts([
    // legs
    { geometry: new THREE.BoxGeometry(0.15, 0.78, 0.17), color: trouser, matrix: at(-0.11, 0.39, 0) },
    { geometry: new THREE.BoxGeometry(0.15, 0.78, 0.17), color: trouser, matrix: at(0.11, 0.39, 0) },
    // thobe, hanging to the knee
    { geometry: new THREE.BoxGeometry(0.46, 0.72, 0.28), color: thobe, matrix: at(0, 0.86, 0) },
    // shoulders
    { geometry: new THREE.BoxGeometry(0.5, 0.16, 0.26), color: thobe, matrix: at(0, 1.28, 0) },
    // arms, one slightly forward as if hailing
    { geometry: new THREE.BoxGeometry(0.11, 0.56, 0.13), color: thobe, matrix: at(-0.29, 1.02, 0.02) },
    { geometry: new THREE.BoxGeometry(0.11, 0.5, 0.13), color: thobe, matrix: at(0.3, 1.08, 0.12) },
    { geometry: new THREE.BoxGeometry(0.1, 0.1, 0.1), color: skin, matrix: at(0.3, 1.36, 0.18) },
    // neck and head
    { geometry: new THREE.BoxGeometry(0.12, 0.08, 0.12), color: skin, matrix: at(0, 1.4, 0) },
    { geometry: new THREE.SphereGeometry(0.13, 10, 8), color: skin, matrix: at(0, 1.53, 0) },
    // hair
    { geometry: new THREE.BoxGeometry(0.26, 0.09, 0.26), color: 0x1d1a17, matrix: at(0, 1.63, -0.01) },
  ]);
}

export function createPassengerModel(look: number) {
  const geometry = passengerGeometry(look);
  const mesh = new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({ vertexColors: true }));
  const group = new THREE.Group();
  group.add(mesh);
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.55, 0.75, 24),
    // A decal 3 cm above the pavement loses to it in depth: scanned at 780 by
    // 1688 the ring had zero pixels within tolerance of its colour after the
    // pavement reached the stop, having been clearly visible at y 0.04 over the
    // road at y 0. Push it toward the camera in depth rather than up in space,
    // because a ring floating above the pavement reads as hovering.
    new THREE.MeshBasicMaterial({
      color: 0xe8b13f,
      transparent: true,
      opacity: 0.55,
      side: THREE.DoubleSide,
    }),
  );
  ring.rotation.x = -Math.PI / 2;
  // On the pavement, not on the road: the pavement surface is at y 0.16, so a
  // ring at 0.04 is buried and the stop loses the one mark that says a taxi
  // stops here.
  ring.position.y = 0.175;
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
