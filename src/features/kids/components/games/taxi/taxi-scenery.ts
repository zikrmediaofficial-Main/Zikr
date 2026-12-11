import * as THREE from "three";
import type { RidePlan } from "@/lib/games/taxi-ride";
import {
  createFacadeTexture,
  createRoadTexture,
  createSeaTexture,
  createSkyTexture,
  mergeParts,
} from "@/features/kids/components/games/taxi/taxi-art";

/**
 * The Corniche itself: sea on the right, the city on the left, palms and lamps
 * passing the window, and the three landmarks that tell the child where on the
 * route they are — the library, the citadel at Anfushi, and the finish.
 *
 * The repeating scenery is one tile that wraps every TILE metres, so the whole
 * world moves with a single group instead of an update per object.
 */

const TILE = 240;
const VIEW_AHEAD = 260;
const BUILDING_SPACING = 12;
const PALM_SPACING = 12;
const LAMP_SPACING = 16;

const SAND = 0xefe3c9;
const STONE = 0xd8cbb0;
const STONE_DARK = 0xb9a888;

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

function createPalmGeometry() {
  const trunk = new THREE.CylinderGeometry(0.16, 0.28, 5.2, 6);
  const parts: Array<{ geometry: THREE.BufferGeometry; color: number; matrix: THREE.Matrix4 }> = [
    { geometry: trunk, color: 0x8a6a44, matrix: new THREE.Matrix4().setPosition(0, 2.6, 0) },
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
  parts.push({ geometry: crown, color: 0x2f6a3f, matrix: new THREE.Matrix4().setPosition(0, 5.2, 0) });
  return mergeParts(parts);
}

function createLampGeometry() {
  const pole = new THREE.CylinderGeometry(0.07, 0.1, 3.4, 6);
  const arm = new THREE.BoxGeometry(0.9, 0.08, 0.08);
  const bulb = new THREE.SphereGeometry(0.19, 8, 6);
  return mergeParts([
    { geometry: pole, color: 0x3c4038, matrix: new THREE.Matrix4().setPosition(0, 1.7, 0) },
    { geometry: arm, color: 0x3c4038, matrix: new THREE.Matrix4().setPosition(0.42, 3.36, 0) },
    { geometry: bulb, color: 0xfff0b8, matrix: new THREE.Matrix4().setPosition(0.82, 3.28, 0) },
  ]);
}

/** The Bibliotheca: a tilted disc of glass over a stone plinth, off to the left. */
function createLibrary() {
  const group = new THREE.Group();
  group.add(box(26, 1.6, 26, STONE, 0, 0.8, 0));
  const disc = new THREE.Mesh(
    new THREE.CylinderGeometry(12, 12, 2.2, 24),
    new THREE.MeshLambertMaterial({ color: 0x7fb3c9 }),
  );
  disc.rotation.x = 0.34;
  disc.position.set(0, 4.2, 0);
  group.add(disc);
  const rim = new THREE.Mesh(
    new THREE.TorusGeometry(12, 0.35, 6, 26),
    new THREE.MeshLambertMaterial({ color: 0xd9cdb2 }),
  );
  rim.rotation.x = Math.PI / 2 + 0.34;
  rim.position.set(0, 4.2, 0);
  group.add(rim);
  return group;
}

/** Qaitbay: stone walls with crenellations and a dome, standing in the water. */
function createCitadel() {
  const group = new THREE.Group();
  group.add(box(30, 2.2, 30, STONE_DARK, 0, -0.6, 0));
  group.add(box(17, 8, 17, STONE, 0, 4.4, 0));
  group.add(box(9, 6, 9, 0xe6dcc4, 0, 11, 0));
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(4.2, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2),
    new THREE.MeshLambertMaterial({ color: 0xcfc3a4 }),
  );
  dome.position.set(0, 13.8, 0);
  group.add(dome);
  for (let i = 0; i < 10; i += 1) {
    const angle = (i / 10) * Math.PI * 2;
    group.add(box(1.6, 1.4, 1.6, STONE, Math.sin(angle) * 8, 9, Math.cos(angle) * 8));
  }
  return group;
}

/** The tram, parked at a stop on the inland side. */
function createTram() {
  const group = new THREE.Group();
  const body = mergeParts([
    { geometry: new THREE.BoxGeometry(2.6, 2.9, 13), color: 0x2f6f63, matrix: new THREE.Matrix4().setPosition(0, 2.1, 0) },
    { geometry: new THREE.BoxGeometry(2.64, 0.9, 11.4), color: 0xd8e6df, matrix: new THREE.Matrix4().setPosition(0, 2.6, 0) },
    { geometry: new THREE.BoxGeometry(2.7, 0.16, 13.2), color: 0xe8d9b4, matrix: new THREE.Matrix4().setPosition(0, 3.62, 0) },
  ]);
  group.add(new THREE.Mesh(body, new THREE.MeshLambertMaterial({ vertexColors: true })));
  group.add(box(3.4, 0.2, 14, 0x9c9a92, 0, 0.12, 0));
  return group;
}

function createFinishGate() {
  const group = new THREE.Group();
  group.add(box(0.5, 6.4, 0.5, 0xe8d9b4, -5.6, 3.2, 0));
  group.add(box(0.5, 6.4, 0.5, 0xe8d9b4, 5.6, 3.2, 0));
  const banner = mergeParts([
    { geometry: new THREE.BoxGeometry(11.4, 1.5, 0.3), color: 0x2f6f63, matrix: new THREE.Matrix4().setPosition(0, 6.1, 0) },
  ]);
  group.add(new THREE.Mesh(banner, new THREE.MeshLambertMaterial({ vertexColors: true })));
  return group;
}

function createFelucca() {
  const hull = new THREE.Mesh(
    new THREE.CylinderGeometry(0.35, 1.0, 6.4, 8, 1, false),
    new THREE.MeshLambertMaterial({ color: 0xe8e0cb }),
  );
  hull.rotation.z = Math.PI / 2;
  hull.rotation.y = Math.PI / 2;
  const group = new THREE.Group();
  group.add(hull);
  group.add(box(0.14, 5.4, 0.14, 0x8a6a44, 0, 2.6, 0));
  const sail = new THREE.Mesh(
    new THREE.ConeGeometry(1.5, 4.2, 3),
    new THREE.MeshLambertMaterial({ color: 0xf5efe0, side: THREE.DoubleSide }),
  );
  sail.position.set(0, 3.4, 0.4);
  group.add(sail);
  return group;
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

  // Road, pavements, wall and sea: one long plane each, scrolling textures.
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
    { geometry: new THREE.BoxGeometry(3.4, 0.24, 560), color: 0xd6c9ae, matrix: new THREE.Matrix4().setPosition(-7, 0.1, -240) },
    { geometry: new THREE.BoxGeometry(3.4, 0.24, 560), color: 0xd6c9ae, matrix: new THREE.Matrix4().setPosition(7, 0.1, -240) },
    { geometry: new THREE.BoxGeometry(0.6, 1.0, 560), color: STONE_DARK, matrix: new THREE.Matrix4().setPosition(8.9, 0.5, -240) },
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

  // Repeating city block: buildings, palms, lamps, wrapping every TILE metres.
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
    matrix.setPosition(-14 - ((i * 17) % 5), height / 2, z);
    buildings.setMatrixAt(i, matrix);
    color.set(colours[i % colours.length]);
    buildings.setColorAt(i, color);
  }
  buildings.instanceMatrix.needsUpdate = true;
  if (buildings.instanceColor) buildings.instanceColor.needsUpdate = true;
  tile.add(buildings);

  const palmGeometry = createPalmGeometry();
  const palmCount = Math.ceil((VIEW_AHEAD + TILE) / PALM_SPACING);
  const palms = new THREE.InstancedMesh(palmGeometry, new THREE.MeshLambertMaterial({ vertexColors: true }), palmCount * 2);
  for (let i = 0; i < palmCount; i += 1) {
    const z = 20 - i * PALM_SPACING;
    matrix.makeScale(1, 1, 1);
    matrix.setPosition(6.6, 0.2, z);
    palms.setMatrixAt(i * 2, matrix);
    matrix.setPosition(-6.6, 0.2, z - 6);
    palms.setMatrixAt(i * 2 + 1, matrix);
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

  // Landmarks, at fixed points on the route, seen once each.
  const library = createLibrary();
  library.position.set(-30, 0, 0);
  root.add(library);
  const citadel = createCitadel();
  citadel.position.set(34, 0, 0);
  root.add(citadel);
  const tram = createTram();
  tram.position.set(-10.6, 0, 0);
  root.add(tram);
  const gate = createFinishGate();
  root.add(gate);

  const feluccas: THREE.Group[] = [];
  if (quality === "high") {
    for (let i = 0; i < 4; i += 1) {
      const boat = createFelucca();
      boat.position.set(26 + i * 12, -0.6, -40 - i * 55);
      boat.rotation.y = 0.6 + i * 0.4;
      root.add(boat);
      feluccas.push(boat);
    }
  }

  const landmarkRoutes: Array<{ object: THREE.Object3D; route: number; y: number }> = [
    { object: library, route: plan.goalDistance * 0.3, y: 0 },
    { object: citadel, route: plan.goalDistance * 0.62, y: 0 },
    { object: tram, route: plan.goalDistance * 0.78, y: 0 },
    { object: gate, route: plan.goalDistance, y: 0 },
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
      for (const landmark of landmarkRoutes) {
        const z = -(landmark.route - travelled);
        landmark.object.position.z = z;
        landmark.object.visible = z > -VIEW_AHEAD && z < 30;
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
