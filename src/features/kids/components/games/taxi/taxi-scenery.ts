import * as THREE from "three";
import type { RidePlan } from "@/lib/games/taxi-ride";
import { ROUTE_STAGES, stageCentre } from "@/lib/games/taxi-ride";
import {
  createFacadeTexture,
  createRoadTexture,
  createSeaTexture,
  createSkyTexture,
  mergeParts,
} from "@/features/kids/components/games/taxi/taxi-art";

/**
 * The Corniche itself, west to east: Qaitbay and the Eastern Harbour, the
 * library, Raml Station with its blue tram, Stanley Bridge, and the beach at
 * Sidi Bishr. One landmark per stage, placed at the stage's centre, plus the
 * street plate each stage is named for.
 *
 * Every landmark is one merged geometry, so five landmarks cost five draw
 * calls. The repeating scenery is a single tile that wraps every TILE metres.
 */

const TILE = 240;
const VIEW_AHEAD = 260;
const BUILDING_SPACING = 12;
const PALM_SPACING = 12;
const LAMP_SPACING = 16;

const SAND = 0xefe3c9;
const STONE = 0xd8cbb0;
const STONE_DARK = 0xb9a888;
const SEA_BLUE = 0x2d7f96;

export type Scenery = {
  update: (dt: number, travelled: number) => void;
  dispose: () => void;
};

function box(width: number, height: number, depth: number, color: number, x: number, y: number, z: number) {
  const geometry = mergeParts([
    { geometry: new THREE.BoxGeometry(width, height, depth), color, matrix: new THREE.Matrix4().setPosition(x, y, z) },
  ]);
  return new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({ vertexColors: true }));
}

type Part = { geometry: THREE.BufferGeometry; color: number; matrix: THREE.Matrix4 };

function place(x: number, y: number, z: number, rotation?: [number, number, number]) {
  const matrix = new THREE.Matrix4();
  if (rotation) matrix.makeRotationFromEuler(new THREE.Euler(rotation[0], rotation[1], rotation[2]));
  matrix.setPosition(x, y, z);
  return matrix;
}

function meshOf(parts: Part[]) {
  return new THREE.Mesh(mergeParts(parts), new THREE.MeshLambertMaterial({ vertexColors: true }));
}

function createPalmGeometry() {
  const trunk = new THREE.CylinderGeometry(0.16, 0.28, 5.2, 6);
  const parts: Part[] = [
    { geometry: trunk, color: 0x8a6a44, matrix: place(0, 2.6, 0) },
  ];
  for (let i = 0; i < 7; i += 1) {
    const angle = (i / 7) * Math.PI * 2;
    const frond = new THREE.BoxGeometry(0.62, 0.1, 2.9);
    const matrix = new THREE.Matrix4().makeRotationY(angle);
    matrix.multiply(new THREE.Matrix4().makeRotationX(-0.62));
    matrix.setPosition(Math.sin(angle) * 1.05, 5.1 + Math.cos(angle * 2) * 0.08, Math.cos(angle) * 1.05);
    parts.push({ geometry: frond, color: i % 2 === 0 ? 0x3f7a4e : 0x4f8f5c, matrix });
  }
  const crown = new THREE.SphereGeometry(0.34, 8, 6);
  parts.push({ geometry: crown, color: 0x2f6a3f, matrix: place(0, 5.2, 0) });
  return mergeParts(parts);
}

function createLampGeometry() {
  // The globe sits on the pole's own head. An arm reaching out to one side left
  // a ball hanging in the air whenever the pole was out of frame or hidden
  // behind a sign, and that reads as a hole in the scene at phone size.
  const pole = new THREE.CylinderGeometry(0.07, 0.11, 3.5, 6);
  const collar = new THREE.CylinderGeometry(0.16, 0.13, 0.12, 6);
  const bulb = new THREE.SphereGeometry(0.22, 8, 6);
  return mergeParts([
    { geometry: pole, color: 0x3c4038, matrix: place(0, 1.75, 0) },
    { geometry: collar, color: 0x3c4038, matrix: place(0, 3.52, 0) },
    { geometry: bulb, color: 0xfff0b8, matrix: place(0, 3.72, 0) },
  ]);
}

/* ---------------------------------------------------------------- landmarks */

/** 1. Qaitbay: the fort on its rock in the Eastern Harbour, with the harbour arm. */
function createQaitbay() {
  const parts: Part[] = [];
  // rock island
  parts.push({ geometry: new THREE.BoxGeometry(24, 4, 40), color: 0x8d8574, matrix: place(0, -1.5, 0) });
  // curtain walls with crenellations
  const walls: Array<[number, number, number, number]> = [
    [36, 10, 2, -18],
    [36, 10, 2, 18],
    [2, 10, 36, -18],
    [2, 10, 36, 18],
  ];
  for (const [w, h, d, offset] of walls) {
    const alongX = w > d;
    parts.push({ geometry: new THREE.BoxGeometry(w, h, d), color: STONE, matrix: place(alongX ? 0 : offset, h / 2, alongX ? offset : 0) });
    for (let i = -6; i <= 6; i += 1) {
      parts.push({
        geometry: new THREE.BoxGeometry(1.2, 1.2, 1.2),
        color: STONE,
        matrix: place(alongX ? i * 3.1 : offset, 10.6, alongX ? offset : i * 3.1),
      });
    }
  }
  // keep, round tower, dome
  parts.push({ geometry: new THREE.BoxGeometry(17, 20, 17), color: 0xe6dcc4, matrix: place(0, 11, 0) });
  parts.push({ geometry: new THREE.CylinderGeometry(4.4, 4.8, 24, 12), color: STONE, matrix: place(14, 12, -12) });
  parts.push({ geometry: new THREE.SphereGeometry(6.2, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), color: 0xcfc3a4, matrix: place(0, 21, 0) });
  parts.push({ geometry: new THREE.CylinderGeometry(0.14, 0.14, 8, 6), color: 0x8a7a5a, matrix: place(0, 23, 0) });
  // a low sea wall on the fort's own seaward side, never on the road
  parts.push({ geometry: new THREE.BoxGeometry(3.4, 2.2, 26), color: STONE_DARK, matrix: place(15, 0.6, 6) });
  return meshOf(parts);
}

/** 2. The library: the tilted glass disc and the ribbed wall behind it. */
function createLibrary() {
  const parts: Part[] = [];
  parts.push({ geometry: new THREE.BoxGeometry(18, 2.4, 30), color: STONE, matrix: place(0, 1.2, 0) });
  // the ribbed wall: an open half cylinder, sunk into the plinth
  parts.push({
    geometry: new THREE.CylinderGeometry(14, 14, 14, 18, 1, true, 0, Math.PI),
    color: 0xb9b2a2,
    matrix: place(0, 7, -4, [0, Math.PI / 2, 0]),
  });
  // the disc, tilted toward the sea
  parts.push({ geometry: new THREE.CylinderGeometry(13, 13, 2.6, 26), color: 0x8fc4d8, matrix: place(0, 12.6, 2, [0.34, 0, 0]) });
  parts.push({ geometry: new THREE.TorusGeometry(13, 0.55, 6, 26), color: 0xe8dfc8, matrix: place(0, 12.6, 2, [Math.PI / 2 + 0.34, 0, 0]) });
  // reflecting pool
  parts.push({ geometry: new THREE.BoxGeometry(26, 0.3, 8), color: 0x2b6f86, matrix: place(0, 2.3, 12) });
  return meshOf(parts);
}

/** 3. Raml Station: two blue tram cars on their rails, and the square. */
function createRamlStation() {
  const parts: Part[] = [];
  // plaza
  parts.push({ geometry: new THREE.BoxGeometry(12, 0.4, 30), color: 0xd8cbb0, matrix: place(0, 0.2, 0) });
  // rails and sleepers
  for (let i = 0; i < 2; i += 1) {
    parts.push({ geometry: new THREE.BoxGeometry(0.18, 0.16, 30), color: 0x6b6b66, matrix: place(-2.4 + i * 2.4, 0.48, 0) });
  }
  for (let i = -7; i <= 7; i += 1) {
    parts.push({ geometry: new THREE.BoxGeometry(5.2, 0.12, 0.4), color: 0x7a6a52, matrix: place(0, 0.42, i * 2) });
  }
  // two tram cars
  for (let car = 0; car < 2; car += 1) {
    const z = car === 0 ? -8 : 7;
    parts.push({ geometry: new THREE.BoxGeometry(3.4, 3.8, 17), color: 0x2f6f9c, matrix: place(0, 2.7, z) });
    parts.push({ geometry: new THREE.BoxGeometry(3.46, 1.3, 15.2), color: 0xd8e6ef, matrix: place(0, 3.4, z) });
    parts.push({ geometry: new THREE.BoxGeometry(3.5, 0.26, 17.2), color: 0xe8d9b4, matrix: place(0, 4.7, z) });
    parts.push({ geometry: new THREE.CylinderGeometry(0.12, 0.12, 2.6, 5), color: 0x3c4038, matrix: place(0, 5.2, z) });
  }
  // overhead wire and poles
  for (let i = -1; i <= 1; i += 1) {
    parts.push({ geometry: new THREE.CylinderGeometry(0.1, 0.12, 6, 5), color: 0x3c4038, matrix: place(i * 9, 3, 6) });
  }
  parts.push({ geometry: new THREE.BoxGeometry(0.06, 0.06, 28), color: 0x2b2b2b, matrix: place(0, 5.9, 0) });
  // Saad Zaghloul: pedestal, column, figure
  parts.push({ geometry: new THREE.BoxGeometry(5, 1.2, 5), color: STONE, matrix: place(-9.5, 0.8, -6) });
  parts.push({ geometry: new THREE.BoxGeometry(3, 2.4, 3), color: 0xe6dcc4, matrix: place(-9.5, 2.6, -6) });
  parts.push({ geometry: new THREE.CylinderGeometry(0.65, 0.75, 5.4, 8), color: 0xd8cbb0, matrix: place(-9.5, 6.4, -6) });
  parts.push({ geometry: new THREE.CapsuleGeometry(0.75, 1.7, 3, 8), color: 0x6b6b5e, matrix: place(-9.5, 10, -6) });
  return meshOf(parts);
}

/** 4. Stanley Bridge: piers stand on the two shoulders, never in the carriageway. */
function createStanleyBridge() {
  const parts: Part[] = [];
  // Piers at x = +/-6.4 (on the pavements, outside the 10.5 m road) and +/-15.
  const piers = [-15, -6.4, 6.4, 15];
  for (const x of piers) {
    parts.push({ geometry: new THREE.BoxGeometry(2.6, 11, 3.4), color: STONE, matrix: place(x, 5.5, 0) });
    parts.push({ geometry: new THREE.BoxGeometry(3.2, 0.6, 4), color: STONE_DARK, matrix: place(x, 0.4, 0) });
  }
  // One curved arch between each pair of piers, clear of the road.
  for (let i = 0; i < piers.length - 1; i += 1) {
    const left = piers[i];
    const right = piers[i + 1];
    const span = right - left;
    const arch = new THREE.TorusGeometry(span / 2, 0.5, 6, 14, Math.PI);
    parts.push({
      geometry: arch,
      color: 0xe6dcc4,
      matrix: new THREE.Matrix4().makeScale(1, 0.55, 5).setPosition(left + span / 2, 11, 0),
    });
  }
  // Deck across the whole crossing, above everything the taxi drives under.
  parts.push({ geometry: new THREE.BoxGeometry(34, 1.1, 15), color: 0xd8cbb0, matrix: place(0, 14.2, 0) });
  parts.push({ geometry: new THREE.BoxGeometry(34, 1.3, 0.5), color: 0xe8dfc8, matrix: place(0, 15.3, -7.2) });
  parts.push({ geometry: new THREE.BoxGeometry(34, 1.3, 0.5), color: 0xe8dfc8, matrix: place(0, 15.3, 7.2) });
  return meshOf(parts);
}

/** 5. Sidi Bishr: the beach, a row of umbrellas, a lifeguard tower and the mosque minaret. */
function createSidiBishr() {
  const parts: Part[] = [];
  // The beach sits on the sea side only: nothing of it reaches the carriageway.
  parts.push({ geometry: new THREE.BoxGeometry(20, 0.5, 46), color: 0xe8d6a8, matrix: place(19, -0.05, 0) });
  parts.push({ geometry: new THREE.BoxGeometry(20, 0.35, 2.4), color: 0x9fd0d8, matrix: place(19, 0.15, 23) });
  // umbrellas, two rows along the sand
  const umbrellaColours = [0xe07a5f, 0xf2e0b8, 0x4f8f8c, 0xe8b13f];
  for (let row = 0; row < 2; row += 1) {
    for (let i = 0; i < 5; i += 1) {
      const x = 11 + i * 4.2;
      const z = -8 + row * 14;
      parts.push({ geometry: new THREE.CylinderGeometry(0.1, 0.1, 3, 5), color: 0x8a7a5a, matrix: place(x, 1.5, z) });
      parts.push({ geometry: new THREE.ConeGeometry(2.2, 1.1, 8), color: umbrellaColours[(i + row) % umbrellaColours.length], matrix: place(x, 3, z) });
      parts.push({ geometry: new THREE.BoxGeometry(1.5, 0.08, 0.9), color: 0xf7f1e0, matrix: place(x, 0.5, z + 1.3) });
    }
  }
  // lifeguard tower, low enough that the sea still reads above the sand
  parts.push({ geometry: new THREE.BoxGeometry(3.2, 2.6, 3.2), color: 0xf7f3e6, matrix: place(16, 3.9, 6) });
  parts.push({ geometry: new THREE.BoxGeometry(4, 0.4, 4), color: 0xe07a5f, matrix: place(16, 5.4, 6) });
  for (const dx of [-1, 1]) for (const dz of [-1, 1]) {
    parts.push({ geometry: new THREE.BoxGeometry(0.18, 2.4, 0.18), color: 0xd8cbb0, matrix: place(16 + dx * 1.05, 1.2, 6 + dz * 1.05) });
  }
  // three low cabins at the back of the sand
  for (let i = 0; i < 3; i += 1) {
    const z = -16 + i * 16;
    parts.push({ geometry: new THREE.BoxGeometry(6, 4.2, 6), color: i % 2 === 0 ? 0xf3ead6 : 0xe7d8ba, matrix: place(24, 2.1, z) });
    parts.push({ geometry: new THREE.BoxGeometry(6.4, 0.3, 6.4), color: 0xd8cbb0, matrix: place(24, 4.35, z) });
  }
  // The mosque: plinth, body with a doorway and windows, minaret, balcony, dome.
  parts.push({ geometry: new THREE.BoxGeometry(12, 0.8, 11), color: 0xe0d3b6, matrix: place(-12.5, 0.4, 8) });
  parts.push({ geometry: new THREE.BoxGeometry(11, 8.6, 10), color: 0xf7f3e6, matrix: place(-12.5, 4.8, 8) });
  parts.push({ geometry: new THREE.BoxGeometry(11.4, 0.5, 10.4), color: 0xe8d9b4, matrix: place(-12.5, 9.3, 8) });
  // doorway and two windows on the face that looks at the road
  parts.push({ geometry: new THREE.BoxGeometry(0.2, 4.2, 2.6), color: 0x2f6f63, matrix: place(-7.1, 2.6, 8) });
  parts.push({ geometry: new THREE.BoxGeometry(0.2, 1.6, 1.6), color: 0x2f6f63, matrix: place(-7.1, 6.4, 4.6) });
  parts.push({ geometry: new THREE.BoxGeometry(0.2, 1.6, 1.6), color: 0x2f6f63, matrix: place(-7.1, 6.4, 11.4) });
  parts.push({ geometry: new THREE.BoxGeometry(6.6, 2.2, 6.6), color: 0x2f6f63, matrix: place(-12.5, 10.7, 8) });
  parts.push({ geometry: new THREE.SphereGeometry(3.2, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), color: 0x2f6f63, matrix: place(-12.5, 11.7, 8) });
  // minaret, kept inboard so its finial stays inside a 390 frame
  parts.push({ geometry: new THREE.BoxGeometry(4.2, 15, 4.2), color: 0xf7f3e6, matrix: place(-16.4, 7.5, 3.4) });
  parts.push({ geometry: new THREE.BoxGeometry(5, 0.6, 5), color: 0xe8d9b4, matrix: place(-16.4, 15.3, 3.4) });
  parts.push({ geometry: new THREE.CylinderGeometry(2, 2.2, 1.2, 10), color: 0x2f6f63, matrix: place(-16.4, 16.2, 3.4) });
  parts.push({ geometry: new THREE.CylinderGeometry(0.85, 1.45, 3.2, 8), color: 0xf7f3e6, matrix: place(-16.4, 18.4, 3.4) });
  parts.push({ geometry: new THREE.SphereGeometry(1.2, 10, 8, 0, Math.PI * 2, 0, Math.PI / 2), color: 0x2f6f63, matrix: place(-16.4, 20, 3.4) });
  parts.push({ geometry: new THREE.CylinderGeometry(0.08, 0.08, 2, 5), color: 0xe8d9b4, matrix: place(-16.4, 21.6, 3.4) });
  return meshOf(parts);
}

/** The finish: a gate across the road at the end of the route. */
function createFinishGate() {
  const parts: Part[] = [
    { geometry: new THREE.BoxGeometry(0.5, 6.4, 0.5), color: 0xe8d9b4, matrix: place(-5.6, 3.2, 0) },
    { geometry: new THREE.BoxGeometry(0.5, 6.4, 0.5), color: 0xe8d9b4, matrix: place(5.6, 3.2, 0) },
    { geometry: new THREE.BoxGeometry(11.4, 1.5, 0.3), color: 0x2f6f63, matrix: place(0, 6.1, 0) },
  ];
  return meshOf(parts);
}

function createFelucca() {
  const parts: Part[] = [
    { geometry: new THREE.CylinderGeometry(0.35, 1.0, 6.4, 8), color: 0xe8e0cb, matrix: place(0, 0, 0, [0, Math.PI / 2, Math.PI / 2]) },
    { geometry: new THREE.BoxGeometry(0.14, 5.4, 0.14), color: 0x8a6a44, matrix: place(0, 2.6, 0) },
    { geometry: new THREE.ConeGeometry(1.5, 4.2, 3), color: 0xf5efe0, matrix: place(0, 3.4, 0.4) },
  ];
  return meshOf(parts);
}

/**
 * A street plate, the kind bolted to a pole on the Corniche: white plate, green
 * border, the street's own Arabic name. The text is drawn into a canvas at
 * build time, so the plate is a real object in the world and not a HUD label.
 */
function createStreetPlate(text: string, width = 5.4) {
  const element = document.createElement("canvas");
  element.width = 512;
  element.height = 160;
  const context = element.getContext("2d");
  if (context) {
    context.fillStyle = "#f7f3e6";
    context.fillRect(0, 0, 512, 160);
    context.strokeStyle = "#1f6f5a";
    context.lineWidth = 9;
    context.strokeRect(5, 5, 502, 150);
    context.fillStyle = "#123f33";
    context.direction = "rtl";
    context.textAlign = "center";
    context.textBaseline = "middle";
    // Fit the name inside the plate instead of letting it run off the canvas.
    let size = 104;
    context.font = `bold ${size}px 'Noto Naskh Arabic', 'Segoe UI', serif`;
    while (size > 40 && context.measureText(text).width > 452) {
      size -= 6;
      context.font = `bold ${size}px 'Noto Naskh Arabic', 'Segoe UI', serif`;
    }
    context.fillText(text, 256, 84);
  }
  const texture = new THREE.CanvasTexture(element);
  texture.colorSpace = THREE.SRGBColorSpace;
  const group = new THREE.Group();
  const plate = new THREE.Mesh(
    new THREE.PlaneGeometry(width, width * 0.3125),
    new THREE.MeshBasicMaterial({ map: texture, side: THREE.DoubleSide }),
  );
  plate.position.y = 3.7;
  group.add(plate);
  const posts = meshOf([
    { geometry: new THREE.CylinderGeometry(0.08, 0.08, 4, 5), color: 0x6b6b5e, matrix: place(-width * 0.32, 2, 0) },
    { geometry: new THREE.CylinderGeometry(0.08, 0.08, 4, 5), color: 0x6b6b5e, matrix: place(width * 0.32, 2, 0) },
  ]);
  group.add(posts);
  return { group, texture };
}

export function createScenery(scene: THREE.Scene, plan: RidePlan, quality: "high" | "low"): Scenery {
  const root = new THREE.Group();
  scene.add(root);
  const disposables: Array<{ dispose: () => void }> = [];

  const skyTexture = createSkyTexture();
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(300, 16, 12),
    new THREE.MeshBasicMaterial({ map: skyTexture, side: THREE.BackSide, fog: false }),
  );
  root.add(sky);
  disposables.push(skyTexture);

  scene.fog = new THREE.Fog(0xf0e2c6, 90, VIEW_AHEAD);

  const roadTexture = createRoadTexture();
  disposables.push(roadTexture);
  const road = new THREE.Mesh(
    new THREE.PlaneGeometry(10.5, 560),
    new THREE.MeshLambertMaterial({ map: roadTexture }),
  );
  road.rotation.x = -Math.PI / 2;
  road.position.set(0, 0, -240);
  root.add(road);

  const pavement = mergeParts([
    { geometry: new THREE.BoxGeometry(3.4, 0.24, 560), color: 0xd6c9ae, matrix: place(-7, 0.1, -240) },
    { geometry: new THREE.BoxGeometry(3.4, 0.24, 560), color: 0xd6c9ae, matrix: place(7, 0.1, -240) },
    { geometry: new THREE.BoxGeometry(0.5, 0.34, 560), color: 0xb9a888, matrix: place(5.45, 0.17, -240) },
    { geometry: new THREE.BoxGeometry(0.5, 0.34, 560), color: 0xb9a888, matrix: place(-5.45, 0.17, -240) },
    { geometry: new THREE.BoxGeometry(0.6, 1.0, 560), color: STONE_DARK, matrix: place(8.9, 0.5, -240) },
  ]);
  root.add(new THREE.Mesh(pavement, new THREE.MeshLambertMaterial({ vertexColors: true })));

  const seaTexture = createSeaTexture();
  disposables.push(seaTexture);
  const sea = new THREE.Mesh(
    new THREE.PlaneGeometry(160, 620),
    new THREE.MeshLambertMaterial({ map: seaTexture }),
  );
  sea.rotation.x = -Math.PI / 2;
  sea.position.set(88, -0.9, -240);
  root.add(sea);

  // The inland side needs its own ground. Without it the building row stood on
  // nothing and the sky showed between its foot and the sand shoulder.
  const inland = new THREE.Mesh(
    new THREE.PlaneGeometry(180, 620),
    new THREE.MeshLambertMaterial({ color: 0xd8caa8 }),
  );
  inland.rotation.x = -Math.PI / 2;
  inland.position.set(-98, 0, -240);
  root.add(inland);

  const tile = new THREE.Group();
  root.add(tile);

  const facadeTexture = createFacadeTexture();
  disposables.push(facadeTexture);
  const buildingCount = quality === "high" ? Math.ceil((VIEW_AHEAD + TILE) / BUILDING_SPACING) : Math.ceil((VIEW_AHEAD + TILE) / (BUILDING_SPACING * 2));
  const buildings = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshLambertMaterial({ map: facadeTexture }),
    buildingCount,
  );
  const colours = [SAND, 0xf3ead6, 0xe7d8ba, 0xdccdb2, 0xf0e4cd];
  const matrix = new THREE.Matrix4();
  const color = new THREE.Color();
  for (let i = 0; i < buildingCount; i += 1) {
    const step = quality === "high" ? BUILDING_SPACING : BUILDING_SPACING * 2;
    const z = 24 - i * step;
    const height = 8 + ((i * 37) % 13);
    const depth = 9 + ((i * 53) % 7);
    matrix.makeScale(11 + ((i * 29) % 6), height, depth);
    matrix.setPosition(-27 - ((i * 17) % 5), height / 2, z);
    buildings.setMatrixAt(i, matrix);
    color.set(colours[i % colours.length]);
    buildings.setColorAt(i, color);
  }
  buildings.instanceMatrix.needsUpdate = true;
  if (buildings.instanceColor) buildings.instanceColor.needsUpdate = true;
  tile.add(buildings);

  const palmGeometry = createPalmGeometry();
  const palmCount = Math.ceil((VIEW_AHEAD + TILE) / PALM_SPACING);
  const palms = new THREE.InstancedMesh(palmGeometry, new THREE.MeshLambertMaterial({ vertexColors: true }), palmCount);
  for (let i = 0; i < palmCount; i += 1) {
    const z = 20 - i * PALM_SPACING;
    matrix.makeScale(1, 1, 1);
    // The Corniche's palms stand on the sea side; the inland pavement carries
    // the lamps, so nothing on that side is hidden behind a trunk.
    matrix.setPosition(6.6, 0.2, z);
    palms.setMatrixAt(i, matrix);
  }
  palms.instanceMatrix.needsUpdate = true;
  tile.add(palms);

  const lampGeometry = createLampGeometry();
  const lampCount = Math.ceil((VIEW_AHEAD + TILE) / LAMP_SPACING);
  const lamps = new THREE.InstancedMesh(lampGeometry, new THREE.MeshLambertMaterial({ vertexColors: true }), lampCount);
  for (let i = 0; i < lampCount; i += 1) {
    matrix.makeScale(1, 1, 1);
    matrix.setPosition(-6.4, 0.2, 8 - i * LAMP_SPACING);
    lamps.setMatrixAt(i, matrix);
  }
  lamps.instanceMatrix.needsUpdate = true;
  tile.add(lamps);

  // One landmark per stage, at the stage's own centre, west to east.
  const landmarks = [
    // Each landmark is narrowed in X so its whole footprint fits inside a 390
    // frame, and keeps its full height so it still reads at that distance.
    { object: createQaitbay(), x: 15, scale: [0.55, 1, 0.8], route: stageCentre(0, plan) },
    { object: createLibrary(), x: -15, scale: [0.6, 1, 0.8], route: stageCentre(1, plan) },
    { object: createRamlStation(), x: -11, scale: [1, 1, 1], route: stageCentre(2, plan) },
    { object: createStanleyBridge(), x: 0, scale: [1, 1, 1], route: stageCentre(3, plan) },
    { object: createSidiBishr(), x: 0, scale: [1, 1, 1], route: stageCentre(4, plan) },
  ];
  for (const landmark of landmarks) {
    landmark.object.position.set(landmark.x, 0, 0);
    landmark.object.scale.set(landmark.scale[0], landmark.scale[1], landmark.scale[2]);
    root.add(landmark.object);
  }
  const gate = createFinishGate();
  root.add(gate);

  // The street plate for each stage, on the sea-side kerb at the stage's mouth.
  const stageLength = plan.goalDistance / plan.stageCount;
  const plates: Array<{ group: THREE.Group; route: number }> = [];
  ROUTE_STAGES.forEach((stage, index) => {
    stage.streets.forEach((street, streetIndex) => {
      const built = createStreetPlate(street.ar);
      built.group.position.set(-7.9, 0.2, 0);
      built.group.rotation.y = 0.12;
      root.add(built.group);
      disposables.push(built.texture);
      plates.push({
        group: built.group,
        route: stageCentre(index, plan) - stageLength * 0.5 + 14 + streetIndex * 30,
      });
    });
  });

  const feluccas: THREE.Object3D[] = [];
  if (quality === "high") {
    for (let i = 0; i < 3; i += 1) {
      const boat = createFelucca();
      boat.position.set(26 + i * 12, -0.6, -40 - i * 55);
      boat.rotation.y = 0.6 + i * 0.4;
      root.add(boat);
      feluccas.push(boat);
    }
  }

  const moving: Array<{ object: THREE.Object3D; route: number }> = [
    ...landmarks.map(landmark => ({ object: landmark.object, route: landmark.route })),
    ...plates.map(plate => ({ object: plate.group as THREE.Object3D, route: plate.route })),
    { object: gate, route: plan.goalDistance },
  ];

  let time = 0;

  return {
    update(dt, travelled) {
      time += dt;
      tile.position.z = travelled % TILE;
      roadTexture.offset.y = (travelled / 560) * roadTexture.repeat.y;
      seaTexture.offset.y = (travelled / 900) % 1;
      seaTexture.offset.x = Math.sin(time * 0.06) * 0.02;
      for (let i = 0; i < feluccas.length; i += 1) {
        feluccas[i].position.y = -0.6 + Math.sin(time * 0.9 + i) * 0.12;
        feluccas[i].rotation.z = Math.sin(time * 0.7 + i) * 0.03;
      }
      for (const item of moving) {
        const z = -(item.route - travelled);
        item.object.position.z = z;
        item.object.visible = z > -VIEW_AHEAD && z < 40;
      }
    },
    dispose() {
      scene.remove(root);
      root.traverse(object => {
        const mesh = object as THREE.Mesh;
        if (mesh.geometry) mesh.geometry.dispose();
        const material = mesh.material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(material)) material.forEach(item => item.dispose());
        else material?.dispose();
      });
      disposables.forEach(item => item.dispose());
      scene.fog = null;
    },
  };
}
