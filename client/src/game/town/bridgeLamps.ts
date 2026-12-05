/**
 * The bridge's lights as records of the town's lamp list (`lampLight.ts`): a sodium head on each lamp standard, the red light on each pylon's top, the red and green channel lights on the operator's houses. They are
 * made from the bridge's own numbers (`bridgeStructure.ts`), the same ones its lenses are drawn from, and are not in the plan: the list of 24 the material is lit by is the town's, so the bridge enters it by the
 * four of these that are nearest the eye (`nearestBridgeLamps`) and only when the eye stands within the lamps' reach of the span, at night. Everything else about them is the geometry's glow.
 */
import { bridgeOfValley, spansWithin, worldSpans, type Bridge } from "../../sim/town/bridgeDeck.js";
import { townLamps, townSpanOf } from "../../sim/town/townBridgeDeck.js";
import { townChannelCode, townChannelLens, townLampCode, townLampLens } from "./townBridgeGeometry.js";
import { hueOf } from "../../sim/town/port/estuary/jetties.js";
import { LAMP_REACH, type Lamp } from "./lampLight.js";
import { LAMP_COLOUR } from "./props/lamps.js";
import { STRUCT, channelCode, channelLens, fillStands, lampStands, lensOf, pylonCode, pylonLens, standCode } from "./bridgeStructure.js";
import { pylonBoxes } from "../../sim/town/bridgeDeck.js";
import { frameAt } from "./railGeometry.js";
import { railWorld } from "./railWorld.js";
import { stationLampsNear } from "./padLamps.js";
import { swingLights } from "./swingGeometry.js";

/** At most this many of the bridge's lamps enter the list at a time, the nearest to the eye. */
export const BRIDGE_LAMPS_MAX = 4;
/** The sodium head's range and strength (a street lamp's is 24 m and 1), the pylon light's and the channel lights'. */
const SODIUM = { range: 24, strength: 1 };
const RED = { r: 1, g: 0.12, b: 0.08, range: 12, strength: 0.6 };
const GREEN = { r: 0.1, g: 1, b: 0.3, range: 12, strength: 0.6 };

const WORLD = new Map<number, readonly Lamp[]>();
const OF_BRIDGE = new Map<Bridge, readonly Lamp[]>();

/** The lamps of one highway bridge: a sodium head on each standard and fill lamp, the red light on each pylon's top and, where there is a bascule, the red and green lights of its channel. Made once per bridge. */
export function bridgeLampsOf(b: Bridge): readonly Lamp[] {
  let made = OF_BRIDGE.get(b);
  if (made === undefined) {
    const list: Lamp[] = [];
    for (const s of [...lampStands(b), ...fillStands(b)]) {
      const at = lensOf(b, s);
      list.push({ x: at.x, y: at.y, z: at.z, r: LAMP_COLOUR.sodium[0], g: LAMP_COLOUR.sodium[1], b: LAMP_COLOUR.sodium[2], range: SODIUM.range, strength: SODIUM.strength, code: standCode(s), kind: "street" });
    }
    pylonBoxes(b).forEach((_, i) => {
      const at = pylonLens(b, i);
      list.push({ x: at.x, y: at.y, z: at.z, r: RED.r, g: RED.g, b: RED.b, range: RED.range, strength: RED.strength, code: pylonCode(i), kind: "harbour" });
    });
    for (const bank of [-1, 1] as const) {
      const at = channelLens(b, bank);
      if (at === null) continue;
      const c = hueOf(bank) === "red" ? RED : GREEN;
      list.push({ x: at.x, y: at.y, z: at.z, r: c.r, g: c.g, b: c.b, range: c.range, strength: c.strength, code: channelCode(bank), kind: "harbour" });
    }
    made = list;
    OF_BRIDGE.set(b, made);
  }
  return made;
}

/**
 * Every lamp of a world's town: the highway bridge at the cove (valley 0's), the town bridge, and the railroad's swing span (empty where it has none). Made once. The bridges at the coast's other valleys are not here: a far bridge
 * costs no lamp, and its lamps (`bridgeLampsOf`) enter the list only when the eye stands near it (`nearestBridgeLamps`).
 */
export function bridgeLamps(seed: number): readonly Lamp[] {
  let made = WORLD.get(seed);
  if (made === undefined) {
    const list: Lamp[] = [];
    for (const b of worldSpans(seed)) list.push(...bridgeLampsOf(b));
    // The town bridge's lamp standards and its two channel lights (`townBridgeGeometry.ts`).
    const town = townSpanOf(seed);
    if (town !== null) {
      for (const l of townLamps(town)) {
        const at = townLampLens(town, l);
        list.push({ x: at.x, y: at.y, z: at.z, r: LAMP_COLOUR.sodium[0], g: LAMP_COLOUR.sodium[1], b: LAMP_COLOUR.sodium[2], range: SODIUM.range, strength: SODIUM.strength, code: townLampCode(l), kind: "street" });
      }
      for (const bank of [-1, 1] as const) {
        const at = townChannelLens(town, bank);
        const c = hueOf(bank) === "red" ? RED : GREEN;
        list.push({ x: at.x, y: at.y, z: at.z, r: c.r, g: c.g, b: c.b, range: c.range, strength: c.strength, code: townChannelCode(bank), kind: "harbour" });
      }
    }
    // The railroad's swing span: its red lamp over the pivot and the channel's lights on its pivot pier.
    for (const l of swingLights(railWorld(seed), frameAt)) {
      const c = l.hue === "red" ? RED : GREEN;
      list.push({ x: l.x, y: l.y, z: l.z, r: c.r, g: c.g, b: c.b, range: l.top ? 14 : c.range, strength: c.strength, code: l.code, kind: "harbour" });
    }
    made = list;
    WORLD.set(seed, made);
  }
  return made;
}

const NEAREST: Lamp[] = [];

/**
 * The bridge's lamps, and the gas stations', nearest the eye at (`ex`, `ey`, `ez`), at most `BRIDGE_LAMPS_MAX`, nearest first; the empty list at once for an eye beyond `LAMP_REACH` of every lamp's box (the whole of the day's and the town's frames
 * pay the one pass over the lamps' bounding box). The array is the module's own and is read before the next call.
 */
export function nearestBridgeLamps(seed: number, ex: number, ey: number, ez: number): readonly Lamp[] {
  const all = bridgeLamps(seed);
  NEAREST.length = 0;
  if (all.length > 0) insertNearest(all, ex, ey, ez);
  // The bridges of the coast's other valleys: those whose deck is within the lamps' reach of the eye along the road, and none otherwise (the common answer: nothing is made).
  const town = bridgeOfValley(seed, 0);
  const near = spansWithin(seed, ez - LAMP_REACH, ez + LAMP_REACH);
  for (let i = 0; i < near.length; i++) {
    const b = near[i] as Bridge;
    if (b !== town) insertNearest(bridgeLampsOf(b), ex, ey, ez);
  }
  // The gas stations' lamps (`padLamps.ts`): those open round the clock whose z is within the lamps' reach of the eye, none for the common eye.
  const stations = stationLampsNear(seed, ez);
  if (stations.length > 0) insertNearest(stations, ex, ey, ez);
  return NEAREST;
}

/** Puts the lamps of `list` within the lamps' reach of the eye into the short sorted list, the nearest `BRIDGE_LAMPS_MAX` kept. */
function insertNearest(list: readonly Lamp[], ex: number, ey: number, ez: number): void {
  const reach2 = LAMP_REACH * LAMP_REACH;
  for (const l of list) {
    const d = d2(l, ex, ey, ez);
    if (d >= reach2) continue;
    // Insertion into the short sorted list.
    let i = NEAREST.length;
    while (i > 0 && d2(NEAREST[i - 1] as Lamp, ex, ey, ez) > d) i--;
    if (i >= BRIDGE_LAMPS_MAX) continue;
    NEAREST.splice(i, 0, l);
    if (NEAREST.length > BRIDGE_LAMPS_MAX) NEAREST.length = BRIDGE_LAMPS_MAX;
  }
}

function d2(l: Lamp, ex: number, ey: number, ez: number): number {
  return (l.x - ex) * (l.x - ex) + (l.y - ey) * (l.y - ey) + (l.z - ez) * (l.z - ez);
}

void STRUCT;
