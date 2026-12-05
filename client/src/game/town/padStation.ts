/**
 * A gas station drawn (`sim/roadside/station.ts` is where its things stand and what the car meets): one stop at a time, a pure function of the world's seed, the stop and a level of detail.
 *
 * - **The store** is the town's own building, drawn by the town's builders (`buildingGeometry`: the shell and its flat roof, the fascia, the door, the windows cut as openings onto the lit room behind them, the room's
 *   furnishings and lights) on a plan of one building (`stationGround`): the records of the station (`stationRecords`) in place of the town's. The town's builders keep what they have laid in a few module-level records
 *   while a build runs; the store is built in one synchronous call on records of its own (`withTownScratchAside`), so it never reads, adds to or clears the town's, and keeps nothing. No board or lettering is laid on the
 *   store (the unit has no sign): a stop has no atlas of its own to paint, and the station's name is the pole sign's, drawn as geometry. The town's own canopy is not laid either (the store's lot is 3 m deep in front of it,
 *   under what `gasStation` of `buildingParts.ts` asks): the station's canopy is a free-standing one over the islands (`canopy`, below).
 *
 * Faces of one kind stand 2 cm or more apart (`depthSeparation.test.ts`'s rule). Built from the world's own ground (the engine's, with the pad in it), nothing of it kept once the arrays are made.
 */
import { roadCenterX } from "@csarkosh/engine/sim/olympic";
import { elevationSampleAt } from "@csarkosh/engine/sim/terrain";
import { stationRecords, STATION_IDS, type StationLayout, type StationRecords } from "../../sim/roadside/station.js";
import { COMPASS } from "../../sim/town/bearings.js";
import type { Building, BuildingUse, TownPlan } from "../../sim/town/types.js";
import type { StopTable } from "../../sim/roadside/stops.js";
import { buildingGeometry } from "./buildingGeometry.js";
import { MeshBuilder, type MeshArrays } from "./meshBuilder.js";
import { withTownScratchAside } from "./padScratch.js";
import { heightMemo } from "./townGeometry.js";
import type { BuildingExtras, Detail, SignAtlasLike, TownGround } from "./townTypes.js";

/** A building that is not one (a pier, which every neighbour search skips) and its use, which stand in the plan's arrays at every id but the station's, so that the arrays are dense and indexed by id as the town's are. */
const NO_BUILDING: Building = { id: -1, lot: -1, centre: { x: 0, z: 0 }, halfAlong: 0, halfAcross: 0, bearing: COMPASS, storeys: 0, height: 0, roof: "flat", kind: "pier", era: 1900, material: "wood", state: "ruin", front: null };
const NO_USE: BuildingUse = { building: -1, street: "", frame: null, units: [], stair: null, upper: [], signs: [], windows: [], door: null };

/** The plan of one building: the station's store at its own id, and what the town's builders read of a plan besides (no street, no rail, no landmark). */
export function stationPlan(seed: number, rec: StationRecords): TownPlan {
  const id = rec.building.id;
  if (id < 0 || id >= STATION_IDS) throw new Error(`a station's building id ${id} is outside 0 to ${STATION_IDS - 1}`);
  const buildings: Building[] = new Array<Building>(id).fill(NO_BUILDING);
  buildings.push(rec.building);
  const uses: BuildingUse[] = new Array<BuildingUse>(id).fill(NO_USE);
  uses.push(rec.use);
  return {
    version: 0, kind: "port", seed, name: "", lots: [rec.lot], buildings, uses, streets: [], landmarks: [], blocks: [], edges: [], yards: [], gaps: [], junctions: [], ends: [], roads: [], woods: [], downtown: [], downtownEdge: [], outskirts: [], plats: [], seams: [],
    props: { vehicles: [], parks: [], trailers: [], poles: [], drops: [], fences: [], bins: [], mailboxes: [], gear: [], furniture: [], litter: [], solids: [] },
    rail: { drives: [], crossings: [] },
  } as unknown as TownPlan;
}

/** The ground the store is built on: the world's, and the plan of one building (the plan's frame is the world's: its anchor is 0). */
export function stationGround(seed: number, plan: TownPlan): TownGround {
  const heightAt = heightMemo((x, z) => elevationSampleAt(seed, x, z).h).at;
  return { seed, plan, anchor: { x: 0, z: 0 }, heightAt, roadX: (z: number): number => roadCenterX(seed, z), deckAt: () => -Infinity, rails: [] };
}

/** An atlas that places nothing (the store has no sign), and the sinks the store's glass and signs are laid in: nowhere. */
const NO_ATLAS: SignAtlasLike = { place: () => null };

/**
 * The store of a station at a level of detail, built at once in one synchronous call on records of its own. The windows are openings onto the lit room (a stop has no glass layer). Null where the builders lay nothing.
 */
export function storeArrays(seed: number, t: StopTable, st: StationLayout, detail: Detail): MeshArrays | null {
  const rec = stationRecords(seed, t, st.stop, st);
  const g = stationGround(seed, stationPlan(seed, rec));
  return withTownScratchAside(() => {
    const out = new MeshBuilder();
    const scrap = new MeshBuilder();
    const extras: BuildingExtras = { glass: () => scrap, sign: () => scrap, atlas: NO_ATLAS };
    buildingGeometry(g, rec.building, null, () => out, detail, extras);
    return out.vertices > 0 ? out.take() : null;
  });
}
