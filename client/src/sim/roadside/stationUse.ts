/**
 * The records the town's builders draw a gas station's store from (`stationRecords`): a `Building` at the station's store, the `Lot` it stands on and its `BuildingUse` (one unit: the store, or its boarded front), made from the
 * station's own layout and record, which `game/town/padStation.ts` puts in a plan of one building. Its own file: the car reads the layout (`station.ts`), and has no use for the business stage's generator.
 *
 * Simulation code: `+ - * /`, `floor`, `abs`, `min`, `max`, `sqrt`, `imul` only.
 */
import { frontFrame } from "../town/port/business/frame.js";
import { coverAll } from "../town/port/business/index.js";
import { partitionDepth, furnish, nameHash } from "../town/port/business/interiors.js";
import { dec, r1 } from "../town/port/business/ctx.js";
import { bayGeo } from "../town/port/business/units.js";
import { tradeDef } from "../town/port/business/trades.js";
import { range, type Rng } from "../town/rng.js";
import type { Building, BuildingUse, Lot, Material, Unit } from "../town/types.js";
import { padX, tangentOf } from "./frame.js";
import { h01, STATE_LONG_DEAD, STATE_OPEN_ROUND_THE_CLOCK, STATE_SHUT_DOWN, type StationLayout } from "./station.js";
import type { StopTable } from "./stops.js";

const floor = Math.floor;
const max = Math.max;
const min = Math.min;

const MATERIALS: readonly Material[] = ["concrete", "stucco", "brick", "metal", "concrete", "stucco"];

/** What the town's builders are given for a station's store: the building, the lot it stands on and its use (one unit: the store, or its boarded front). */
export type StationRecords = { readonly building: Building; readonly lot: Lot; readonly use: BuildingUse };

/** The ids a station's building may have: 0 to 255 (the records of a plan of one building are indexed by id). */
export const STATION_IDS = 256;

/** The store of a station as the town's builders read it: the building and its lot and use, in the world's frame (plan frame and world frame are one: the plan's anchor is 0). */
export function stationRecords(seed: number, t: StopTable, i: number, st: StationLayout): StationRecords {
  const hash = t.hash[i] as number;
  const id = (hash >>> 24) & 0xff;
  const tan = tangentOf(t, st.store.z);
  const state = st.state;
  const era = state === STATE_LONG_DEAD ? 1970 + 10 * floor(h01(hash, 0xe1) * 3) : 1970 + 10 * floor(h01(hash, 0xe1) * 5);
  const w = st.store.hz * 2;
  const d = st.store.hu * 2;
  const centre = { x: padX(t, st.store.u, st.store.z), z: st.store.z };
  const material = MATERIALS[floor(h01(hash, 0xe2) * MATERIALS.length)] as Material;
  const building: Building = {
    id, lot: 0, centre, halfAlong: w / 2, halfAcross: d / 2, bearing: { a: tan[0], b: tan[1], c: 1, deg: 0 },
    storeys: 1, height: 3.6, roof: "flat", kind: "gas station", era, material,
    state: state === STATE_OPEN_ROUND_THE_CLOCK ? "open" : state === STATE_SHUT_DOWN ? "vacant" : "ruin",
    front: { x: -tan[1], z: tan[0] },
  };
  const frame = frontFrame(building);
  if (frame === null) throw new Error("a station's store has a front");
  // The lot is the strip about the store, 3 m deep in front of it: no canopy of the town's own is laid (`lotDepthOut` under 4.4 m).
  const n = { x: -tan[1], z: tan[0] };
  const corner = (a: number, s: number): { x: number; z: number } => ({
    x: centre.x + tan[0] * a * (w / 2 + 2) + n.x * (s > 0 ? d / 2 + 3 : -(d / 2 + 2)),
    z: centre.z + tan[1] * a * (w / 2 + 2) + n.z * (s > 0 ? d / 2 + 3 : -(d / 2 + 2)),
  });
  const lot: Lot = { id: 0, block: 0, polygon: [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)], district: "highway strip", front: n, role: null };
  const rng: Rng = { state: (hash ^ 0x6a09e667) | 0 };
  const shut = state !== STATE_OPEN_ROUND_THE_CLOCK;
  const geo = bayGeo(rng, 0, frame.width, 0, frame.width, era, false);
  const trade = "convenience store" as const;
  const def = tradeDef(trade);
  const unitState = shut ? "vacant boarded" : "open";
  const openings = coverAll(rng, geo, unitState, shut ? null : def);
  const deep = r1(min(frame.depth - 0.3, max(4, min(24, frame.depth - range(rng, 1.5, 4)))));
  const ceiling = r1(min(3.1, building.height - 0.7));
  const type = shut ? "empty" : def.interior;
  const sig = (Math.imul(hash, 0x9e3779b1) ^ nameHash(st.name)) | 0;
  const roomDepth = partitionDepth(type, sig, deep);
  const room = furnish({ rng: { state: (sig ^ 0x726f6f6d) | 0 }, type, trade: shut ? null : trade, lit: !shut, s0: geo.s0, s1: geo.s1, depth: roomDepth, ceiling, doorS: geo.door.s, doorW: geo.door.width, openings, sig, opened: shut ? 0 : dec(era), remodel: geo.remodel?.decade ?? 0 });
  const unit: Unit = {
    id: 0, s0: geo.s0, s1: geo.s1, door: geo.door, openings, fascia: geo.fascia, state: unitState, tenant: shut ? null : { trade, name: st.name, opened: dec(era) }, lit: !shut,
    vacantSince: shut ? 2020 : null, past: [], remodel: geo.remodel, interior: { type, depth: roomDepth, ceiling, furnishings: room.furnishings, lights: room.lights, thin: room.thin }, signs: [],
  };
  const use: BuildingUse = { building: id, street: "", frame, units: [unit], stair: null, upper: [], signs: [], windows: [], door: null };
  void seed;
  return { building, lot, use };
}

