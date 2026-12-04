/**
 * `planTown(site, kind)`: the town plan, a pure function of a site and a kind.
 *
 * The stages run in a fixed order and each draws from a stream of its own (see `rng.ts`):
 * names, history, plats (with streets and blocks), lots, buildings, landmarks. The history is drawn
 * first and everything after it is derived from it. Nothing here asks which kind of town it is making:
 * the recipe (`recipes.ts`) supplies each step.
 */
import { bbox, contains, lerpVec, segCross, segSegDist, type Poly, type Vec } from "./geom.js";
import { buildingClear, footprint } from "./railKeepOut.js";
import { RAIL_OFFSET } from "./rail.js";
import { wetRuns } from "./port/spur.js";
import { mainLineOf } from "./railLine.js";
import { shoreAt } from "./shore.js";
import { CROSSING_MIN_SIN } from "./railCrossings.js";
import { cutBlock, fitRect, lotExtents, type LotDraft } from "./lots.js";
import { makeNames } from "./names.js";
import { stageRng } from "./rng.js";
import { ensureMunicipal, placesOf } from "./port/places.js";
import { findEnds } from "./port/ends.js";
import { remapSeams, trimStreets } from "./port/trim.js";
import { planOutskirts } from "./port/outskirts.js";
import { landOf } from "./land.js";
import { findJunctions } from "./junctions.js";
import { planEdges } from "./port/edges.js";
import { planYards } from "./port/yards.js";
import { planProps } from "./port/props/index.js";
import { describeRoads, planRoads } from "./port/roads.js";
import { wayOf } from "./ways.js";
import { RECIPES, type Streams } from "./recipes.js";
import { analyseShore } from "./shore.js";
import type { TownSite } from "./site.js";
import { TOWN_GEN } from "./version.js";
import type { Block, History, Landmark, Lot, RailCrossing, Road, Street, TownKind, TownPlan } from "./types.js";

/** Makes the plan of a town on a site. Deterministic: every machine computes the same plan. */
/**
 * Where the streets and the roads out cross the railroad's main line (`rail.ts`, the highway's line shifted `RAIL_OFFSET` seaward) at grade,
 * with each way's direction there (seaward) and widths. A way that meets the line at under about twelve degrees is no crossing; alleys,
 * the wharf and the highway are none.
 */
function railCrossings(site: TownSite, streets: readonly Street[], roads: readonly Road[]): RailCrossing[] {
  const out: RailCrossing[] = [];
  const consider = (way: number, road: boolean, a: Vec, b: Vec, roadway: number, width: number, paved: boolean): void => {
    for (let i = 0; i < site.roadX.length - 1; i++) {
      const z0 = site.z0 + i * site.step;
      const c = segCross(a, b, { x: site.roadX[i]! - RAIL_OFFSET, z: z0 }, { x: site.roadX[i + 1]! - RAIL_OFFSET, z: z0 + site.step });
      if (!c) continue;
      const p = lerpVec(a, b, c.t);
      const len = Math.sqrt((b.x - a.x) * (b.x - a.x) + (b.z - a.z) * (b.z - a.z));
      let dx = (b.x - a.x) / len;
      let dz = (b.z - a.z) / len;
      if (dx > 0) {
        dx = -dx;
        dz = -dz;
      }
      // The line's direction in this stretch, and the sine of the angle between the way and it.
      const lx = site.roadX[i + 1]! - site.roadX[i]!;
      const ll = Math.sqrt(lx * lx + site.step * site.step);
      const sin = Math.abs(dx * (site.step / ll) - dz * (lx / ll));
      if (sin < CROSSING_MIN_SIN) continue;
      out.push({ line: "main", x: p.x, z: p.z, way, road, dx, dz, roadway, width, paved });
    }
  };
  for (const st of streets) {
    if (st.kind === "highway" || st.kind === "rail" || st.kind === "wharf" || st.kind === "alley") continue;
    consider(st.id, false, st.a, st.b, st.roadway, st.width, true);
  }
  for (const road of roads) {
    for (let i = 1; i < road.points.length; i++) {
      const a = road.points[i - 1] as { x: number; z: number; width: number; surface: string };
      const b = road.points[i] as { x: number; z: number; width: number; surface: string };
      consider(road.id, true, a, b, (a.width + b.width) / 2, (a.width + b.width) / 2 + 2, a.surface === "paved");
    }
  }
  out.sort((p, q) => p.z - q.z || p.x - q.x);
  return out;
}

/** The history's railroad as the spur was laid: the sentence says how far the track reached, and where it reached nothing the railroad never came to the port. */
function railroadAsLaid(h: History, note: { readonly mode: "full" | "terminal" | "none"; readonly why: string } | null, railroad: string, town: string): History {
  if (h.railroad === null) return h;
  const mode = note?.mode ?? "none";
  const text =
    mode === "full"
      ? `The ${railroad} reaches ${town} on its coast line and lays a spur from it across the highway to the port's terminal and the mill.`
      : mode === "terminal"
        ? `The ${railroad} reaches ${town} on its coast line and lays a spur across the highway to the port's terminal, and no further: the mill is never joined to it.`
        : `The ${railroad}'s coast line runs past ${town}, but the ground between the highway and the port is too broken for a spur a train could climb, and no track is ever laid to the port.`;
  return { ...h, railroad: mode === "none" ? null : h.railroad, events: h.events.map((e) => (e.kind === "railroad" ? { ...e, text } : e)) };
}

/**
 * Where the streets, the roads out and the coast highway cross the town's own spur at grade (on a river's estuary the spur crosses the highway once and every street of the industrial bank it meets): each on the spur's polyline, with the way's direction
 * there (oriented so that `dx` is not positive), its widths, and `line: "spur"`. A way that meets the track at under about six degrees is no crossing; alleys, the wharf and stairs are none. The highway's crossing is the only one of a street of kind
 * `highway`.
 */
function spurCrossings(spurs: readonly { readonly points: readonly Vec[] }[], streets: readonly Street[], roads: readonly Road[]): RailCrossing[] {
  const out: RailCrossing[] = [];
  const consider = (way: number, road: boolean, a: Vec, b: Vec, roadway: number, width: number, paved: boolean): void => {
    for (const sp of spurs) {
      for (let i = 1; i < sp.points.length; i++) {
        const p0 = sp.points[i - 1] as Vec;
        const p1 = sp.points[i] as Vec;
        const c = segCross(a, b, p0, p1);
        if (!c) continue;
        const p = lerpVec(a, b, c.t);
        const len = Math.sqrt((b.x - a.x) * (b.x - a.x) + (b.z - a.z) * (b.z - a.z));
        let dx = (b.x - a.x) / len;
        let dz = (b.z - a.z) / len;
        if (dx > 0 || (dx === 0 && dz > 0)) {
          dx = -dx;
          dz = -dz;
        }
        const tl = Math.sqrt((p1.x - p0.x) * (p1.x - p0.x) + (p1.z - p0.z) * (p1.z - p0.z));
        const sin = Math.abs(dx * ((p1.z - p0.z) / tl) - dz * ((p1.x - p0.x) / tl));
        if (sin < CROSSING_MIN_SIN) continue;
        // A way's joint with the next of its segments met by one track is one crossing.
        if (out.some((q) => q.road === road && Math.abs(q.x - p.x) < 1 && Math.abs(q.z - p.z) < 1)) continue;
        out.push({ line: "spur", x: p.x, z: p.z, way, road, dx, dz, roadway, width, paved });
      }
    }
  };
  for (const st of streets) {
    if (st.kind === "rail" || st.kind === "wharf" || st.kind === "alley" || st.kind === "stair") continue;
    consider(st.id, false, st.a, st.b, st.roadway, st.width, true);
  }
  for (const road of roads) {
    for (let i = 1; i < road.points.length; i++) {
      const a = road.points[i - 1] as { x: number; z: number; width: number; surface: string };
      const b = road.points[i] as { x: number; z: number; width: number; surface: string };
      consider(road.id, true, a, b, (a.width + b.width) / 2, (a.width + b.width) / 2 + 2, a.surface === "paved");
    }
  }
  return out;
}

export function planTown(site: TownSite, kind: TownKind): TownPlan {
  const recipe = RECIPES[kind];
  const seed = site.seed;
  const streams: Streams = {
    history: stageRng(seed, "history"),
    plats: stageRng(seed, "plats"),
    streets: stageRng(seed, "streets"),
    lots: stageRng(seed, "lots"),
    buildings: stageRng(seed, "buildings"),
    landmarks: stageRng(seed, "landmarks"),
    harbour: stageRng(seed, "harbour"),
    strip: stageRng(seed, "strip"),
  };
  const names = makeNames(stageRng(seed, "names"));
  const drawn = recipe.history(streams.history, names, analyseShore(site));
  const townName = drawn.townName;

  const layout = recipe.layout(site, drawn.history, names, streams);
  // On a river's estuary the railroad's spur is laid where the land allows it (`port/estuary/spurRoute.ts`): where it reaches the terminal and the mill the history says so, where it reaches the terminal only it says that, and where it reaches neither the
  // railroad never came to the port (the main line, the world's, passes the town all the same) and there is no depot.
  const history = site.estuary === undefined ? drawn.history : railroadAsLaid(drawn.history, layout.spurNote ?? null, names.railroad, townName);
  const blocks: Block[] = layout.blocks.slice();

  // Landmarks reserve their places before the lots are cut.
  const lmPlan = recipe.landmarkPlan(site, layout, history, streams.landmarks);

  const downtownTracks = [mainLineOf(site), ...layout.spurs.map((sp) => sp.points)];
  // Lots, and the alleys between them.
  const lots: Lot[] = [];
  const drafts: LotDraft[] = [];
  let streets: Street[] = layout.streets.slice();
  for (const block of blocks) {
    const meta = layout.meta[block.id]!;
    const plat = layout.plats.find((p) => p.id === block.plat)!;
    const res = lmPlan.reservations.filter((r) => r.block === block.id);
    const rule = recipe.lotRule(block, meta, layout);
    // An alley only runs through a plain four-cornered block: where a block is cut oblique its alley would end on no street.
    const cut = cutBlock(block.polygon, meta.frame, rule, block.polygon.length === 4 ? plat.alley : null, streams.lots, res, meta.along);
    for (const d of cut.lots) {
      // A lot of the downtown that no building can stand on is not cut (a block holds lots it can build on, so that 85 percent of them stand built): where not even the smallest building the buildings stage tries fits it
      // clear of the railroad's track.
      if (layout.downtown.includes(block.id) && d.role === null) {
        const e = lotExtents(d);
        const W = e.sb - e.sa;
        const D = e.tb - e.ta;
        const front0 = { x: d.T.x * d.frontSign, z: d.T.z * d.frontSign };
        const clear = (f: { centre: Vec; halfS: number; halfT: number }): boolean => buildingClear(downtownTracks, footprint(f.centre, d.swap ? f.halfT : f.halfS, d.swap ? f.halfS : f.halfT, meta.bearing, front0, "storefront"));
        if ([[W - 0.2, D * 0.8], [W * 0.6, D * 0.5], [W * 0.35, D * 0.3]].every(([w, dd]) => fitRect(d, { width: w!, depth: dd!, setback: 0 }, clear) === null)) continue;
      }
      lots.push({
        id: lots.length,
        block: block.id,
        polygon: d.polygon,
        district: block.district,
        front: { x: d.T.x * d.frontSign, z: d.T.z * d.frontSign },
        role: d.role,
      });
      drafts.push(d);
    }
    if (cut.alley && streets.some((st) => st.kind !== "alley" && Math.min(segSegDist(cut.alley!.a, cut.alley!.b, st.a, st.b)) <= (st.width + cut.alley!.width) / 2 + 0.5)) {
      streets.push({ id: streets.length, a: cut.alley.a, b: cut.alley.b, width: cut.alley.width, ...wayOf("alley", cut.alley.width), kind: "alley", plat: block.plat, name: "alley" });
    }
  }

  // The buildings stand on the lots (nothing in them reads the streets' ends or the roads out), and then the streets are cut back to what they serve (`trim.ts`).
  const { buildings, gaps } = recipe.buildings({ site, history, layout, blocks, lots, drafts }, streams.buildings);
  // The municipal building always stands: where its lot gave none, a building of the downtown is made it.
  const downSet = layout.downtown;
  ensureMunicipal(downSet, lots, buildings);
  const trimmed = trimStreets(streets, buildings, lots, blocks);
  streets = trimmed.streets;
  const seams = remapSeams(layout.seams, trimmed.map);

  const madeEnds = findEnds(streets, site, layout.quay, layout.fill, stageRng(seed, "ends"), layout.townBridge);
  // The roads out of town continue some of those ends from the grid; where a road leaves, the street has no end to make.
  const rngRoads = stageRng(seed, "roads");
  const { roads, ends } = planRoads(site, streets, madeEnds, blocks.map((b) => b.polygon), names, townName, rngRoads);
  const bound = recipe.bindLandmarks(history, names, townName, lots, buildings);
  // The roads out: a sentence of the history for each, and each destination among the landmarks.
  const described = describeRoads(roads, streets, names, townName, history.founding.year, rngRoads);
  const landmarks: Landmark[] = [...bound, ...described.landmarks.map((l, i) => ({ ...l, id: bound.length + i }))];
  const hall = landmarks.find((l) => l.role === "municipal building");
  if (!hall) throw new Error("the plan has no municipal building");
  const spawn = recipe.spawn(buildings[hall.building]!);

  const oldDecks = recipe.decks(layout, buildings, streets);
  const harbourOut = recipe.harbour({ site, layout, history, buildings, streets, decks: oldDecks }, streams.harbour);
  const decks = [...oldDecks, ...harbourOut.decks];
  // What the roads out and the harbour have to tell joins the history's list, in order of year and then of the order they were told.
  const told = [...history.events, ...described.events, ...harbourOut.harbour.events].map((e, i) => ({ e, i }));
  told.sort((p, q) => p.e.year - q.e.year || p.i - q.i);
  // On a river's estuary the first plat is the waterfront plat: laid square to the first wharf on the bank, along the water (the layout's own bearing, the run's).
  const onRiver = site.estuary !== undefined;
  const fullHistory: History = {
    ...history,
    ...(onRiver ? { firstPlat: { ...history.firstPlat, basis: "wharf" as const, bearing: layout.plats[0]!.bearing } } : {}),
    events: told.map((t) => (onRiver && t.e.kind === "first plat" ? { ...t.e, text: `${history.firstPlat.by} files the town's first plat, laid out square to the line of his wharf on the river's bank, so the streets run along the water and the main street parallel to it.` } : t.e)),
  };

  // The town thins out past its last full blocks: single buildings on lots of their own, appended to the blocks, lots and buildings.
  const edge = planOutskirts({ site, land: landOf(site), history, blocks, roads, streets, tracks: layout.spurs.map((sp) => sp.points), nextBlock: blocks.length, nextLot: lots.length, nextBuilding: buildings.length }, stageRng(seed, "outskirts"));
  blocks.push(...edge.blocks);
  lots.push(...edge.lots);
  buildings.push(...edge.buildings);

  // The spur's stretches over open water are carried on a trestle: a point is over water where it is seaward of the shore, off the fill, and off every deck the harbour built (the apron, the piers).
  const deckAt = (p: Vec): boolean => decks.some((d) => Math.abs((p.x - d.centre.x) * d.axis.x + (p.z - d.centre.z) * d.axis.z) <= d.halfAlong + 3 && Math.abs((p.x - d.centre.x) * -d.axis.z + (p.z - d.centre.z) * d.axis.x) <= d.halfAcross + 3);
  const spurs = layout.spurs.map((sp) => (sp.bed !== undefined ? sp : { ...sp, wet: wetRuns(sp.points, (p) => p.x < shoreAt(site, p.z) - 0.5 && !layout.fill.some((f) => contains(f.polygon, p, 2)) && !deckAt(p), (p) => !deckAt(p)) }));

  const all: Poly[] = [...blocks.map((b) => b.polygon), ...streets.map((s) => [s.a, s.b])];
  const bb = bbox(all.flat());
  let open = 0;
  let vacant = 0;
  let ruin = 0;
  for (const b of buildings) {
    if (b.state === "open") open++;
    else if (b.state === "vacant") vacant++;
    else ruin++;
  }
  // What is in the buildings, from the finished plan and the business stream alone: nothing above it changes.
  const uses = recipe.uses({ history: fullHistory, townName, names, buildings, lots, blocks, streets, landmarks, harbour: harbourOut.harbour, downtown: layout.downtown, ...(site.estuary === undefined ? {} : { seaward: layout.quay.seaward }) }, stageRng(seed, "business"));
  const places = placesOf(downSet, lots, buildings, uses, landmarks, site.estuary === undefined ? undefined : layout.quay.seaward);
  const crossings = [...railCrossings(site, streets, roads), ...spurCrossings(spurs, streets, roads)].sort((p, q) => p.z - q.z || p.x - q.x);
  // A private drive's crossing of the main line is no street's and makes no junction: it follows the streets' in the record.
  const drives = layout.drives ?? [];
  const privates: RailCrossing[] = drives.map((d) => ({ line: "main", kind: "private", x: d.crossing.x, z: d.crossing.z, way: d.id, road: false, dx: d.crossing.dx, dz: d.crossing.dz, roadway: d.width, width: d.width + 1, paved: false }));
  // What stands beside each street's roadway (sidewalks, curbs, repaving), then the junctions that follow it, then each lot's yard.
  const edges = planEdges({ streets, blocks, lots, buildings, history, rng: stageRng(seed, "edges"), uses });
  const junctions = findJunctions({ streets, roads, ends, rail: crossings, blocks, buildings, landmarks, edges, rng: stageRng(seed, "junctions") });
  const yards = planYards({ blocks, lots, buildings, tracks: [mainLineOf(site), ...spurs.map((sp) => sp.points)], rng: stageRng(seed, "yards") });
  const base: Omit<TownPlan, "props"> = {
    version: TOWN_GEN,
    kind,
    seed,
    name: townName,
    history: fullHistory,
    plats: layout.plats,
    seams,
    streets,
    ends,
    roads,
    blocks,
    lots,
    buildings,
    uses,
    landmarks,
    downtown: layout.downtown,
    downtownEdge: layout.downtown.filter((id) => layout.meta[id]!.edge),
    places,
    rail: { crossings: [...crossings, ...privates].sort((p, q) => p.z - q.z || p.x - q.x), drives, driveNotes: layout.driveNotes ?? [], spurs, main: mainLineOf(site) },
    outskirts: edge.outskirts,
    woods: layout.woods,
    spawn,
    junctions,
    edges,
    yards,
    gaps,
    decks,
    harbour: harbourOut.harbour,
    fill: layout.fill,
    quay: layout.quay,
    quays: layout.quays,
    townBridge: layout.townBridge,
    bounds: bb,
    counts: { plats: layout.plats.length, streets: streets.length, blocks: blocks.length - edge.blocks.length, outskirts: edge.outskirts.length, lots: lots.length, buildings: buildings.length, open, vacant, ruin },
  };
  // What stands in the streets, yards and docks: the last stage, on a stream of its own, from the finished plan.
  return { ...base, props: planProps(base) };
}
