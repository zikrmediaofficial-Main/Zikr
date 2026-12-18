import { nearestRoad, type ChunkRoad, type RamlChunk } from "./raml-drive";

/**
 * The named places a fare can start or end at: one list, one file.
 *
 * The street the game is moving to is the Corniche, about three kilometres from
 * قلعة قايتباي in the west to مكتبة الإسكندرية in the east. This list already
 * holds those places. A place whose coordinate falls outside the map the player
 * is driving on is simply not offered, so the Corniche can land and grow the
 * playable list without anything else in the loop changing.
 *
 * Every coordinate is a real one, from OpenStreetMap, and the projection is the
 * one `scripts/build-osm-chunk.mjs` used to build `raml.json`: metres east and
 * north of the chunk origin, which is the centre of the extract. A place that
 * has no coordinate yet carries no coordinate - nothing here is placed by eye.
 * A place that the extract names itself is pinned by that name instead, so the
 * kerb a passenger stands on is the kerb the map draws.
 */

export type PlaceKind = "station" | "square" | "landmark" | "street" | "market" | "shop";

export type RamlPlace = {
  id: string;
  ar: string;
  kind: PlaceKind;
  /** WGS84, from OpenStreetMap. Null when the place has no coordinate yet. */
  lat: number | null;
  lon: number | null;
  /** A name in raml.json that pins this place exactly, when the extract has it. */
  anchor?: { road?: string; building?: string };
  /** Where the coordinate came from, so nothing reads as surveyed that was not. */
  source: string;
  /** True when the coordinate is the quarter rather than the door. */
  approximate?: boolean;
  /**
   * True when the coordinate has to be checked against the map that will carry
   * it, rather than trusted as read. Nothing here is invented: this marks the
   * entries whose source is a search result rather than a feature the extract
   * itself names.
   */
  needsVerification?: boolean;
  /** The address a shop will be placed by, until the street layer gives it a point. */
  pending?: string;
};

/**
 * The list. The four Raml shops are here with the address the graphics lane
 * evidenced, and no coordinate: the street layer already builds their fronts
 * (`buildShopfronts`), so their point comes from there when it can be read,
 * not from a guess here.
 */
export const RAML_PLACES: RamlPlace[] = [
  {
    id: "raml-station",
    ar: "محطة الرمل",
    kind: "station",
    lat: 31.2014119,
    lon: 29.9011183,
    source: "OSM node: محطة ترام الرمل (tram_stop)",
  },
  {
    id: "saad-zaghloul",
    ar: "ميدان سعد زغلول",
    kind: "square",
    lat: 31.2010054,
    lon: 29.8993853,
    anchor: { road: "شارع سعد زغلول" },
    source: "OSM way: ميدان سعد زغلول (square)",
  },
  {
    id: "cecil",
    ar: "فندق سيسيل",
    kind: "landmark",
    lat: 31.2007101,
    lon: 29.8984296,
    anchor: { building: "شتيجنبرجر سيسيل الإسكندرية" },
    source: "OSM node: شتيجنبرجر سيسيل الإسكندرية (hotel)",
  },
  {
    id: "omar-effendi",
    ar: "عمر أفندي",
    kind: "shop",
    lat: null,
    lon: null,
    anchor: { building: "عمر أفندي" },
    source: "raml.json: building named عمر أفندي",
  },
  {
    id: "st-mark",
    ar: "الكاتدرائية المرقسية",
    kind: "landmark",
    lat: null,
    lon: null,
    anchor: { building: "الكاتدرائية المرقسية" },
    source: "raml.json: building named الكاتدرائية المرقسية",
  },
  {
    id: "eliyahu-hanavi",
    ar: "كنيس إلياهو هانبي",
    kind: "landmark",
    lat: null,
    lon: null,
    anchor: { building: "كنيس إلياهو هانبي" },
    source: "raml.json: building named كنيس إلياهو هانبي",
  },
  {
    id: "nabi-daniel",
    ar: "شارع النبي دانيال",
    kind: "street",
    lat: null,
    lon: null,
    anchor: { road: "شارع النبى دانيال" },
    source: "raml.json: road named شارع النبى دانيال",
  },
  {
    id: "safeya-zaghloul",
    ar: "شارع صفية زغلول",
    kind: "street",
    lat: null,
    lon: null,
    anchor: { road: "شارع صفيه زغلول" },
    source: "raml.json: road named شارع صفيه زغلول",
  },
  {
    id: "el-geish",
    ar: "طريق الجيش",
    kind: "street",
    lat: null,
    lon: null,
    anchor: { road: "طريق الجيش" },
    source: "raml.json: road named طريق الجيش",
  },
  {
    id: "bourse",
    ar: "ممر البورصة",
    kind: "street",
    lat: null,
    lon: null,
    anchor: { road: "ممرالبورصه التجاريه الكبرى" },
    source: "raml.json: road named ممرالبورصه التجاريه الكبرى",
  },
  {
    id: "qaitbay",
    ar: "قلعة قايتباي",
    kind: "landmark",
    lat: 31.2136787,
    lon: 29.8854132,
    source: "OSM node: قلعة قايتباي (attraction)",
  },
  {
    id: "bibliotheca",
    ar: "مكتبة الإسكندرية",
    kind: "landmark",
    lat: 31.2086605,
    lon: 29.9089329,
    source: "OSM node: مكتبة الإسكندرية (library)",
  },
  {
    id: "morsi-abou-el-abbas",
    ar: "مسجد المرسي أبو العباس",
    kind: "landmark",
    lat: 31.2056574,
    lon: 29.8822472,
    source: "OSM search hit: جامع المرسى أبو العباس, شارع السيد عمر كريم (place_of_worship)",
    // The graphics lane reported that OSM carries this mosque only as a street
    // name. The search did return a place_of_worship node here, so the
    // coordinate is kept - but it is marked until the Corniche extract names
    // the building itself, because a mosque that moves 200 m is a fare that
    // ends at the wrong door.
    needsVerification: true,
  },
  {
    id: "anfushi-market",
    ar: "سوق الأنفوشي",
    kind: "market",
    lat: 31.2069961,
    lon: 29.8822521,
    source: "OSM node: الانفوشى (quarter node)",
    approximate: true,
    needsVerification: true,
  },
  {
    id: "gad",
    ar: "جاد",
    kind: "shop",
    lat: null,
    lon: null,
    source: "shops.json: جاد فرع محطة الرمل",
    pending: "36 طريق الحرية، بجوار سينما أمير، محطة الرمل",
  },
  {
    id: "mcdonalds",
    ar: "ماكدونالدز",
    kind: "shop",
    lat: null,
    lon: null,
    source: "shops.json: ماكدونالدز محطة الرمل",
    pending: "محطة الرمل",
  },
  {
    id: "kebda-el-falah",
    ar: "كبدة الفلاح",
    kind: "shop",
    lat: null,
    lon: null,
    source: "shops.json: كبدة الفلاح محطة الرمل",
    pending: "محطة الرمل",
  },
  {
    id: "koshary-el-zaeem",
    ar: "كشري الزعيم",
    kind: "shop",
    lat: null,
    lon: null,
    source: "shops.json: كشري الزعيم",
    pending: "محطة الرمل",
  },
];

export type ResolvedPlace = {
  id: string;
  ar: string;
  kind: PlaceKind;
  x: number;
  z: number;
  /** The street the car stops on. */
  street: string;
  /** Metres from the place itself to the kerb the car can reach. */
  kerb: number;
};

/** Metres east and north of the chunk origin. Same projection as the chunk builder. */
export function chunkLocal(chunk: RamlChunk, lat: number, lon: number): { x: number; z: number } {
  const [lat0, lon0] = chunk.origin;
  const metresPerLon = 111_320 * Math.cos((lat0 * Math.PI) / 180);
  return { x: (lon - lon0) * metresPerLon, z: (lat - lat0) * 111_320 };
}

function centroid(points: Array<[number, number]>): { x: number; z: number } {
  let x = 0;
  let z = 0;
  for (const point of points) {
    x += point[0];
    z += point[1];
  }
  return { x: x / points.length, z: z / points.length };
}

/** The point on a road nearest to (x, z), measured to its segments, not its vertices. */
function nearestOnRoad(road: ChunkRoad, x: number, z: number): { x: number; z: number; distance: number } {
  let best = { x: road.p[0][0], z: road.p[0][1], distance: Number.POSITIVE_INFINITY };
  for (let index = 1; index < road.p.length; index += 1) {
    const [ax, az] = road.p[index - 1];
    const [bx, bz] = road.p[index];
    const dx = bx - ax;
    const dz = bz - az;
    const lengthSquared = dx * dx + dz * dz;
    const t = lengthSquared === 0 ? 0 : Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / lengthSquared));
    const px = ax + dx * t;
    const pz = az + dz * t;
    const distance = Math.hypot(x - px, z - pz);
    if (distance < best.distance) best = { x: px, z: pz, distance };
  }
  return best;
}

/** A carriageway a car can actually stop on. Steps and footpaths are not one. */
function driveable(road: ChunkRoad): boolean {
  return road.p.length > 1 && road.w >= 4 && road.c !== "steps" && road.c !== "footway";
}

function roadNamed(chunk: RamlChunk, name: string): ChunkRoad | null {
  const matches = chunk.roads.filter((road) => road.n === name && driveable(road));
  if (!matches.length) return null;
  return matches.reduce((longest, road) => (road.p.length > longest.p.length ? road : longest), matches[0]);
}

/**
 * Where the car stops for a place: the nearest point on a carriageway.
 *
 * A landmark's coordinate is inside a block, and a passenger is not standing in
 * a wall, so every place is pulled to the kerb. A place more than `maxKerb`
 * metres from any street is dropped rather than moved: a door on no street is a
 * door the game cannot reach.
 */
function kerbOf(chunk: RamlChunk, point: { x: number; z: number }, maxKerb: number): { x: number; z: number; street: string; distance: number } | null {
  const contact = nearestRoad(point.x, point.z, chunk.roads.filter(driveable));
  if (!contact.road) return null;
  const on = nearestOnRoad(contact.road, point.x, point.z);
  if (on.distance > maxKerb) return null;
  return { x: on.x, z: on.z, street: contact.name, distance: on.distance };
}

/**
 * The places this chunk can actually serve, with the kerb the car stops at.
 *
 * Called once when a shift starts. A place with no coordinate, or one that lies
 * outside this extract, is left out - which is why the same list serves the Raml
 * street tonight and the Corniche when its extract lands.
 */
export function resolvePlaces(chunk: RamlChunk, places: RamlPlace[] = RAML_PLACES): ResolvedPlace[] {
  const halfX = chunk.size[0] / 2 - 10;
  const halfZ = chunk.size[1] / 2 - 10;
  const resolved: ResolvedPlace[] = [];

  for (const place of places) {
    let point: { x: number; z: number } | null =
      place.lat !== null && place.lon !== null ? chunkLocal(chunk, place.lat, place.lon) : null;

    if (place.anchor?.building) {
      const building = chunk.buildings.find((candidate) => candidate.n === place.anchor?.building);
      if (building) point = centroid(building.p);
    }
    if (place.anchor?.road) {
      const road = roadNamed(chunk, place.anchor.road);
      if (road) {
        const from = point ?? centroid(road.p);
        const on = nearestOnRoad(road, from.x, from.z);
        point = { x: on.x, z: on.z };
      }
    }
    if (!point) continue;
    if (Math.abs(point.x) > halfX || Math.abs(point.z) > halfZ) continue;

    const kerb = kerbOf(chunk, point, 60);
    if (!kerb) continue;

    // Two names for one kerb are one place to stand: keep the first.
    const duplicate = resolved.some((other) => Math.hypot(other.x - kerb.x, other.z - kerb.z) < 18);
    if (duplicate) continue;

    resolved.push({
      id: place.id,
      ar: place.ar,
      kind: place.kind,
      x: Math.round(kerb.x * 10) / 10,
      z: Math.round(kerb.z * 10) / 10,
      street: kerb.street,
      kerb: Math.round(kerb.distance * 10) / 10,
    });
  }

  return resolved;
}
