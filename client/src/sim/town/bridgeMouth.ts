/**
 * Where the road inland meets the coast highway at a bridge's end (`bridgeDeck.ts`): in every world the road leaves the highway exactly at one end of the span, on the +x side (inland), so a car from the town reaches the highway,
 * and the bridge, only through it. At that end the deck's side on the road's side is open for the junction, and the end's two pylons stand past it.
 *
 * - **How far.** `reach` is how far into the span, along the highway, the junction's paving goes: the road inland's bed on its span side where it passes the pylons' side of the deck (its half width, `ROAD_BED_HALF`, across its centre line, which the
 *   engine gives at each x), and where the plan has laid a junction with corners there, the pavement the plan laid (the leg along the highway toward the span: its mouth, from the junction's centre). The pylons' near face stands a car's circle
 *   and a metre beyond it (`MOUTH_CLEAR`), so that a car whose body keeps to the paving has every circle at least a metre from a pylon's box; the parapet and the sidewalk begin at that face.
 * - **Where it is read.** The engine's road inland (`inlandRoadAt`) and the plan's junction (`planFor`): both are the world's, the same on every machine. A bridge whose world has no road inland there, or no estuary, has no mouth.
 *
 * Simulation code: `+ - * /`, `abs`, `min`, `max`, `sqrt` only.
 */
import { bridgeSpanFor, inlandRoadAt } from "@csarkosh/engine/sim/olympic";
import { ROAD_BED_HALF } from "@csarkosh/engine/sim/road";
import { planFor } from "./planFor.js";
import { siteFor } from "./siteFor.js";

const abs = Math.abs;
const max = Math.max;
const sqrt = Math.sqrt;

/** A circle of a car's radius (0.92 m, `CAR_RADIUS` of `sim/car/body.ts`) and a metre more, metres. */
export const MOUTH_CLEAR = 1 + 0.92;
/** The pylons' x offsets from the highway's centre line at each face (`PYLON_OFF` of `bridgeDeck.ts` less and plus `PYLON_HALF`), and how far in along the span the road's bed is read for them, metres. */
const FACES: readonly number[] = [7.3, 9.9];
const READ_AT: readonly number[] = [0, 8, 16, 24];

/** The mouth of a bridge: which end the road leaves the highway at, and how far into the span (metres from that end) the road's side is open: the pylons' near face. */
export type Mouth = { readonly end: "A" | "B"; readonly open: number };

/** How far into the span from the end at `zEnd` (the span lies toward `into`: +1 for `zA`, -1 for `zB`) the junction's paving reaches, metres. */
export function reachOf(seed: number, zEnd: number, into: number, centreX: (z: number) => number, valley = 0): number {
  let reach = 0;
  for (const s of READ_AT) {
    const zc = zEnd + into * s;
    for (const f of FACES) {
      const r = inlandRoadAt(seed, valley, centreX(zc) + f);
      if (r === null) continue;
      reach = max(reach, into * (r.centreZ - zEnd) + ROAD_BED_HALF * sqrt(1 + r.centreDz * r.centreDz));
    }
  }
  // The plan's junction is the town's (valley 0's): every other valley's road leaves the highway as the engine has it, bare.
  if (valley !== 0) return reach;
  const site = siteFor(seed);
  const road = site.estuary?.road;
  if (road === undefined) return reach;
  // The junction the plan laid where the road leaves the highway: the nearest of kind highway to the road's start.
  let best: ReturnType<typeof planFor>["junctions"][number] | null = null;
  let bestD = 15 * 15;
  for (const j of planFor(seed).junctions) {
    if (j.kind !== "highway") continue;
    const dx = j.x - road.startX;
    const dz = j.z - (road.startZ);
    const d = dx * dx + dz * dz;
    if (d < bestD) {
      bestD = d;
      best = j;
    }
  }
  if (best !== null) {
    for (const leg of best.legs) {
      if (leg.kind !== "highway" || !(into * leg.dz > 0)) continue;
      reach = max(reach, into * (site.anchor.z + best.z - zEnd) + leg.mouth * abs(leg.dz));
    }
  }
  return reach;
}

/** The mouth of a world's bridge (with its ends `zA` < `zB`), or undefined where the world has no road inland at the span's end. */
export function mouthOf(seed: number, zA: number, zB: number, centreX: (z: number) => number): Mouth | undefined {
  const road = siteFor(seed).estuary?.road;
  if (road === undefined) return undefined;
  const end = road.side === 1 ? "B" : "A";
  const zEnd = end === "B" ? zB : zA;
  return { end, open: reachOf(seed, zEnd, end === "B" ? -1 : 1, centreX) + MOUTH_CLEAR };
}

/**
 * The mouth of the bridge over valley `k` (not the town's: it has no plan to read), from the engine's span and its road inland: the road leaves the highway at the span's end on its bank (`side` 1 is the end `zB`, -1 the end `zA`), and the
 * side of the deck toward it is open as far as the road's bed passes the pylons' side. Undefined where the valley has no road inland.
 */
export function valleyMouthOf(seed: number, k: number, zA: number, zB: number, centreX: (z: number) => number): Mouth | undefined {
  const span = bridgeSpanFor(seed, k);
  if (span === null) return undefined;
  // The road exists from its start on, and its start is at one end of the span or the other: at the larger of the two x it is always there.
  const r = inlandRoadAt(seed, k, max(span.xA, span.xB));
  if (r === null) return undefined;
  const end = r.side > 0 ? "B" : "A";
  const zEnd = end === "B" ? zB : zA;
  return { end, open: reachOf(seed, zEnd, end === "B" ? -1 : 1, centreX, k) + MOUTH_CLEAR };
}

/** What stands beside the highway keeps this far clear of the road's bed where it leaves (a car's circle, a metre either side and a post's footing), metres of z. */
export const CROSS_MARGIN = 4;
/** How far along x from the road's start the crossing is read: the guardrail (6.85 m from the centre line) and the poles (9 m) stand within it. */
const CROSS_READ = 14;

/**
 * The stretch of z, on the road's side of the highway, that the road inland of valley `k` takes where it leaves it (the bed's whole width from the road's start to `CROSS_READ` m along x, and `CROSS_MARGIN` more each way): nothing
 * of the highway's roadside (the guardrail, its posts, the post line, a pole) stands in it. As [low, high] in z; undefined where the valley has no road.
 */
export function valleyCrossOf(seed: number, k: number): readonly [number, number] | undefined {
  const span = bridgeSpanFor(seed, k);
  if (span === null) return undefined;
  const r0 = inlandRoadAt(seed, k, max(span.xA, span.xB));
  if (r0 === null) return undefined;
  let lo = Infinity;
  let hi = -Infinity;
  for (let dx = 0; dx <= CROSS_READ; dx += 2) {
    const r = inlandRoadAt(seed, k, r0.startX + dx);
    if (r === null) continue;
    const half = ROAD_BED_HALF * sqrt(1 + r.centreDz * r.centreDz);
    lo = Math.min(lo, r.centreZ - half);
    hi = max(hi, r.centreZ + half);
  }
  return lo > hi ? undefined : [lo - CROSS_MARGIN, hi + CROSS_MARGIN];
}
