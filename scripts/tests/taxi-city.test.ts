import assert from "node:assert/strict";
import test from "node:test";

import {
  buildCityGraph,
  CITY_DISTRICTS,
  coastZ,
  districtAt,
  districtsWithin,
  isFullyConnected,
  kerbSpot,
  routeBetween,
  type CityEdge,
  type CityNode,
  type DistrictId,
} from "../../src/features/kids/components/games/taxi/city-graph";
import {
  ChunkStreamer,
  CHUNK_BUDGET,
  distanceToDistrict,
  overBudget,
  type Chunk,
} from "../../src/features/kids/components/games/taxi/city-stream";

const graph = buildCityGraph();

const chunk = (district: DistrictId): Chunk => ({
  district,
  cost: { ...CHUNK_BUDGET },
  dispose: () => {},
});

test("the districts build one connected network, not one grid each", () => {
  assert.equal(graph.districts.length, 15);
  assert.ok(graph.nodes.length > 240, `expected a real street count, got ${graph.nodes.length} nodes`);
  assert.ok(graph.edges.length > 320, `expected a real street count, got ${graph.edges.length} edges`);
  assert.ok(isFullyConnected(graph), "every street is reachable from every other street");
});

test("streets continue across every district border", () => {
  const inBox = (box: { x0: number; x1: number; z0: number; z1: number }, id: number): boolean => {
    const n = graph.nodes[id];
    return n.x >= box.x0 - 0.5 && n.x <= box.x1 + 0.5 && n.z >= box.z0 - 0.5 && n.z <= box.z1 + 0.5;
  };
  for (const a of CITY_DISTRICTS) {
    for (const b of CITY_DISTRICTS) {
      if (a.id >= b.id) continue;
      const sharedX = a.box.x1 === b.box.x0 || b.box.x1 === a.box.x0;
      const sharedZ = a.box.z1 === b.box.z0 || b.box.z1 === a.box.z0;
      const overlappingX = Math.min(a.box.x1, b.box.x1) - Math.max(a.box.x0, b.box.x0);
      const overlappingZ = Math.min(a.box.z1, b.box.z1) - Math.max(a.box.z0, b.box.z0);
      const touch = (sharedX && overlappingZ > 0) || (sharedZ && overlappingX > 0);
      if (!touch) continue;
      const crossing = graph.edges.some((e) => {
        const one = inBox(a.box, e.a) && inBox(b.box, e.b);
        const other = inBox(b.box, e.a) && inBox(a.box, e.b);
        return one || other;
      });
      assert.ok(crossing, `${a.id} and ${b.id} touch but no street runs between them`);
    }
  }
});

test("every street is two-way: both directions of an edge are in the adjacency", () => {
  for (const e of graph.edges) {
    assert.ok(graph.adjacency[e.a].includes(e.id));
    assert.ok(graph.adjacency[e.b].includes(e.id));
  }
});

test("a fare can be driven from any district to any other without a reset", () => {
  const ids = CITY_DISTRICTS.map((d) => d.id);
  for (const from of ids) {
    for (const to of ids) {
      if (from === to) continue;
      const start = graph.districtNodes[from][0];
      const end = graph.districtNodes[to][0];
      const route = routeBetween(graph, start, end);
      assert.ok(route, `${from} to ${to} has no route`);
      assert.ok(route.metres > 0);
      assert.equal(route.nodes[0], start);
      assert.equal(route.nodes[route.nodes.length - 1], end);
      assert.equal(route.edges.length, route.nodes.length - 1);
      // Every hop is one real edge, and the route length is their sum.
      let metres = 0;
      for (let i = 0; i < route.edges.length; i += 1) {
        const hop: CityEdge = graph.edges[route.edges[i]];
        assert.ok(hop.a === route.nodes[i] || hop.b === route.nodes[i], "the route follows the streets");
        metres += hop.length;
      }
      assert.ok(Math.abs(metres - route.metres) < 0.01);
    }
  }
});

test("a destination in another district is a real drive, not a next-door hop", () => {
  const from: DistrictId = "raml";
  const reachable = districtsWithin(graph, from, 1400);
  assert.ok(reachable.includes("raml"));
  assert.ok(reachable.length > 3, `raml should reach several districts, got ${reachable.join(", ")}`);
  const far = routeBetween(graph, graph.districtNodes[from][0], graph.districtNodes.montazah[0]);
  assert.ok(far && far.metres > 1000, "montazah is a long way from the raml");
});

test("a kerb spot stands on the street, off the traffic, in the right district", () => {
  for (const d of CITY_DISTRICTS) {
    const edgeId = graph.districtNodes[d.id]
      .flatMap((node) => graph.adjacency[node])
      .find((id) => graph.edges[id].district === d.id && graph.edges[id].street === "street");
    assert.ok(edgeId !== undefined, `${d.id} has no street to stand on`);
    const spot = kerbSpot(graph, edgeId as number, 0.5, 1);
    assert.ok(districtAt(graph, spot.x, spot.z) !== null, "the passenger stands inside the city");
    const e = graph.edges[edgeId as number];
    const a = graph.nodes[e.a];
    const b = graph.nodes[e.b];
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    const t2 = Math.max(0, Math.min(1, ((spot.x - a.x) * (b.x - a.x) + (spot.z - a.z) * (b.z - a.z)) / (len * len)));
    const onRoad = Math.hypot(spot.x - (a.x + (b.x - a.x) * t2), spot.z - (a.z + (b.z - a.z) * t2));
    assert.ok(Math.abs(onRoad - 4.6) < 0.7, `the passenger stands ${onRoad.toFixed(2)} m off the carriageway`);
  }
});

test("the corniche runs west to east through the districts in the order the owner drives them", () => {
  // The owner named this order himself, and a player who knows Alexandria has to
  // be able to tell where he is from it.
  const coastal: DistrictId[] = [
    "anfushi",
    "shatbi",
    "campchezar",
    "ibrahimiya",
    "sporting",
    "cleopatra",
    "sanstefano",
    "sidibishr",
    "montazah",
    "maamoura",
  ];
  for (let i = 0; i < coastal.length; i += 1) {
    const here = CITY_DISTRICTS.find((d) => d.id === coastal[i]);
    assert.ok(here, `${coastal[i]} exists`);
    assert.equal(here.box.z0, 0, `${coastal[i]} fronts the sea`);
    if (i > 0) {
      const previous = CITY_DISTRICTS.find((d) => d.id === coastal[i - 1])!;
      assert.ok(here.box.x0 >= previous.box.x1 - 1, `${coastal[i]} is east of ${coastal[i - 1]}`);
    }
  }
  // سيدي جابر is inland because it is inland, and the inland quarters sit behind
  // the coast rather than on it.
  for (const id of ["sidigaber", "manshiya", "raml", "komeldikka", "karmouz"] as DistrictId[]) {
    const d = CITY_DISTRICTS.find((x) => x.id === id)!;
    assert.ok(d.box.z0 > 0, `${id} is inland`);
  }
  const downtown = CITY_DISTRICTS.find((d) => d.id === "manshiya")!;
  const suburbs = CITY_DISTRICTS.find((d) => d.id === "sidibishr")!;
  assert.ok(downtown.colSpacing <= suburbs.colSpacing, "downtown blocks are no looser than the suburbs");
});

test("the corniche bends in the road itself, not in the camera", () => {
  const cor = graph.edges.filter((e) => e.street === "corniche");
  assert.ok(cor.length > 10, `expected a chain of coast segments, got ${cor.length}`);
  for (const e of cor) assert.ok(Math.abs(e.heading) < 15, `a coast segment runs at ${e.heading} degrees`);
  const bearings = Array.from(new Set(cor.map((e) => Math.round(e.heading * 10) / 10)));
  assert.ok(bearings.length >= 10, `the corniche has only ${bearings.length} distinct bearings`);
  // The bend is spread, not one kink: no single node turns the road hard.
  for (let i = 1; i < bearings.length; i += 1) {
    assert.ok(Math.abs(bearings[i] - bearings[i - 1]) < 3, `the coast turns ${Math.abs(bearings[i] - bearings[i - 1])} degrees at one node`);
  }
  assert.ok(Math.min(...graph.nodes.map((n) => n.z)) < -150, "the bay pulls the road seaward by more than 150 m");
  // The road itself carries the bend: consecutive coast segments are not parallel.
  const first = cor[0];
  const last = cor[cor.length - 1];
  assert.ok(Math.abs(first.heading - last.heading) > 3, "the coast turns between its ends");
});

test("a cross street meets the corniche where the corniche actually is", () => {
  const onCoast = graph.nodes.filter((n) => Math.abs(n.x - 920) < 60 && Math.abs(n.z - coastZ(n.x)) < 2);
  assert.ok(onCoast.length > 0, "no node on the coast near x=920");
  for (const n of onCoast) {
    const edges = graph.adjacency[n.id].map((id) => graph.edges[id]);
    assert.ok(edges.some((e) => e.street === "corniche"), "the node is on the coast road");
    assert.ok(edges.some((e) => e.street !== "corniche"), "a cross street runs into it");
  }
  // The promenade street runs parallel to the coast, 60 m inland of it.
  const behind = graph.nodes.filter((n) => Math.abs(n.x - 920) < 60 && Math.abs(n.z - (coastZ(n.x) + 60)) < 2);
  assert.ok(behind.length > 0, "no promenade street behind the corniche");
});

test("the streamer keeps three chunks at most, and never builds during a crossing", () => {
  const built: DistrictId[] = [];
  const disposed: DistrictId[] = [];
  const streamer = new ChunkStreamer(graph, (d) => {
    built.push(d);
    return { ...chunk(d), dispose: () => disposed.push(d) };
  });

  // Drive the corniche from west to east, sampling every 10 m.
  const coast = CITY_DISTRICTS[0].box;
  let crossings = 0;
  let buildsDuringCrossing = 0;
  let prev: DistrictId | null = null;
  for (let x = 5; x < 2590; x += 10) {
    const z = 6;
    const before = prev;
    const tick = streamer.update(x, z);
    prev = streamer.districtNearest(x, z);
    assert.ok(streamer.resident().length <= 3, `resident set grew to ${streamer.resident().length}`);
    assert.ok(streamer.resident().includes(streamer.districtNearest(x, z)));
    if (tick.entered && before !== null && tick.entered !== before) {
      crossings += 1;
      assert.equal(tick.built.length, 0, "the next district was not warmed before the border");
      buildsDuringCrossing += tick.built.length;
    }
    assert.ok(!streamer.resident().includes(undefined as unknown as DistrictId));
    void coast;
  }
  assert.ok(crossings > 3, `expected several district crossings, got ${crossings}`);
  assert.equal(buildsDuringCrossing, 0, "nothing is built on the frame the border is crossed");
  assert.ok(disposed.length > 0, "chunks behind the taxi are freed");
  assert.ok(new Set(built).size === 9 || new Set(built).size >= 6, `built ${Array.from(new Set(built)).join(", ")}`);
});

test("the frame cost stays inside the budget the plan promised", () => {
  const streamer = new ChunkStreamer(graph, chunk);
  let worst = { draws: 0, triangles: 0 };
  for (let x = 5; x < 2590; x += 20) {
    streamer.update(x, 40);
    const cost = streamer.cost();
    worst = { draws: Math.max(worst.draws, cost.draws), triangles: Math.max(worst.triangles, cost.triangles) };
  }
  const stats = streamer.stats();
  assert.ok(stats.peakDraws <= CHUNK_BUDGET.draws * 3, `peak draws ${stats.peakDraws}`);
  assert.ok(stats.peakTriangles <= CHUNK_BUDGET.triangles * 3, `peak triangles ${stats.peakTriangles}`);
  assert.ok(!overBudget(stats), "the resident set fits the chunk budget");
  assert.equal(worst.draws, stats.peakDraws, "the peak is the resident set's own cost, nothing hidden");
});

test("crossing back and forth does not leak chunks", () => {
  const disposed: DistrictId[] = [];
  const streamer = new ChunkStreamer(graph, (d) => ({ ...chunk(d), dispose: () => disposed.push(d) }));
  // Two neighbouring districts keep the same pair resident: that is the cap working.
  for (let i = 0; i < 20; i += 1) streamer.update(i % 2 ? 790 : 700, 40);
  assert.equal(streamer.resident().length, 2);
  assert.equal(disposed.length, 0, "nothing is thrown away while the set does not change");
  // A longer drive does move the window, and what leaves is freed.
  for (let x = 700; x < 2580; x += 10) streamer.update(x, 40);
  assert.ok(disposed.length > 0, "chunks behind the taxi are freed");
  assert.ok(streamer.resident().length <= 3);
  streamer.disposeAll();
  assert.equal(streamer.resident().length, 0);
});

test("a point outside every district still lands in the nearest one", () => {
  const box = CITY_DISTRICTS[0].box;
  assert.ok(distanceToDistrict(box, box.x0 - 30, box.z0 + 10) === 30);
  const streamer = new ChunkStreamer(graph, chunk);
  const tick = streamer.update(box.x0 - 30, box.z0 + 10);
  assert.equal(tick.entered, "anfushi");
});

test("a route can be driven by distance: the path cursor lands on the streets", async () => {
  const { RoutePath } = await import("../../src/features/kids/components/games/taxi/taxi-drive");
  // Two nodes a few streets apart, taken from the graph itself rather than from
  // coordinates, so the test survives the map changing.
  const from = graph.districtNodes.raml[0];
  const target = graph.districtNodes.komeldikka[0];
  const to = graph.adjacency[target].map((id) => {
    const edge = graph.edges[id];
    return edge.a === target ? edge.b : edge.a;
  })[0];
  assert.ok(from >= 0 && to >= 0, "both ends of the test route exist in the graph");
  const route = routeBetween(graph, from, to);
  assert.ok(route && route.edges.length > 1, "the route turns at least once");
  const path = new RoutePath(graph, route);

  // The cursor's length is the route's length, and both ends are the nodes.
  // The graph stores each street's length rounded, so the cursor's own sum of
  // the geometry is the authority; they agree to under a metre over the route.
  assert.ok(Math.abs(path.metres - route.metres) < 1.5, "path length is the route length");
  const start = path.at(0);
  const end = path.at(path.metres);
  assert.ok(Math.hypot(start.x - graph.nodes[from].x, start.z - graph.nodes[from].z) < 1e-6);
  assert.ok(Math.hypot(end.x - graph.nodes[to].x, end.z - graph.nodes[to].z) < 1e-6);

  // Every sampled metre sits on a street, not in a building: the distance from
  // the point to its own street's centreline is at most the lane offset.
  for (let d = 0; d <= path.metres; d += 3) {
    const p = path.at(d, 1.7);
    const e = graph.edges[p.edge];
    const a = graph.nodes[e.a];
    const b = graph.nodes[e.b];
    const len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    const ux = (b.x - a.x) / len;
    const uz = (b.z - a.z) / len;
    const across = Math.abs((p.x - a.x) * -uz + (p.z - a.z) * ux);
    const along = (p.x - a.x) * ux + (p.z - a.z) * uz;
    assert.ok(Math.abs(across - 1.7) < 1e-6, "the taxi sits 1.7 m off the centreline");
    assert.ok(along > -1e-6 && along < len + 1e-6, "and within the street it belongs to");
  }

  // The heading changes at a corner, which is the whole point of the cursor.
  // The Corniche runs straight for two streets here, so the turn to look for is
  // the sharpest one anywhere along the route, not the first edge boundary.
  let turn = 0;
  let cornerAt = 0;
  let run = 0;
  for (let i = 0; i < route.edges.length - 1; i += 1) {
    const e = graph.edges[route.edges[i]];
    run += e.length;
    const before = path.at(run - 5);
    const after = path.at(run + 5);
    let delta = Math.abs(((after.heading - before.heading) * 180) / Math.PI);
    if (delta > 180) delta = 360 - delta;
    if (delta > turn) {
      turn = delta;
      cornerAt = run;
    }
  }
  assert.ok(turn > 30, `the route turns a real corner, got ${turn.toFixed(1)} degrees at ${cornerAt.toFixed(0)} m`);
});

test("the streamer never leaves the taxi standing in a district it has not built", () => {
  // The failure this guards against: a frame with ground and palms and no
  // buildings, which would mean the player can drive into a void.
  // A drive across a district border, taken from the graph rather than from
  // coordinates: west end of the coast to the next district east.
  const from = graph.districtNodes.shatbi[0];
  const to = graph.districtNodes.campchezar[graph.districtNodes.campchezar.length - 1];
  const route = routeBetween(graph, from, to);
  if (!route) throw new Error("no route for the streamer test");
  const built: DistrictId[] = [];
  const streamer = new ChunkStreamer(graph, (id) => {
    built.push(id);
    return { district: id, cost: { draws: 0, triangles: 0, textures: 0 }, dispose: () => {} };
  });
  const seen = new Set<DistrictId>();
  for (let i = 0; i < route.nodes.length - 1; i += 1) {
    const a: CityNode = graph.nodes[route.nodes[i]];
    const b: CityNode = graph.nodes[route.nodes[i + 1]];
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    for (let m = 0; m <= len; m += 2) {
      const x: number = a.x + ((b.x - a.x) / len) * m;
      const z: number = a.z + ((b.z - a.z) / len) * m;
      streamer.update(x, z);
      const resident = streamer.resident();
      const here = districtAt(graph, x, z);
      if (!here) throw new Error("a point on a street must be in a district");
      assert.ok(
        resident.includes(here),
        `at (${x.toFixed(0)}, ${z.toFixed(0)}) the taxi is in ${here} but only ${resident.join(", ")} is built`,
      );
      resident.forEach((id) => seen.add(id));
      assert.ok(resident.length <= 3, "never more than three districts resident");
    }
  }
  assert.ok(seen.size > 1, "the drive crosses at least one district border");
});
