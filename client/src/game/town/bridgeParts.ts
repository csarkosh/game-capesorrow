/**
 * The coast highway's bridge and the town bridge (`townBridgeGeometry.ts`, in the same stream: it is a `Bridge` as far as the stream reads one), streamed by the camera's place as the highway's cells and the railroad's are (`highwayParts.ts`, `railParts.ts`) through the shared stream (`streamedPart.ts`): it is not in the town's
 * batches. `bridgeGeometry.ts` makes it (pure from the seed and a level of detail) as a job of the engine's scheduler when the camera comes within `BUILD_REACH` of the span, and it is let go (meshes removed, their GPU
 * memory freed) past `RELEASE_REACH`.
 *
 * - **Reach.** The span is a few hundred metres of road, built from 900 m of the nearest point of its deck (450 on the low tier) and let go past 1020 (570), as far as the highway's cells are seen across the water.
 * - **Levels.** Within `NEAR_REACH` the near level (rows of 2 m, the wear, the balustrades, the pylons' flutes, the bascule's rails), beyond it the far one (rows of 8 m, the large patches, the parapet as one block), with
 *   `HYSTERESIS` of room so that a camera at the boundary does not rebuild. At most 70,000 vertices near and 12,000 far (`bridgeGeometry.test.ts`).
 * - **Layers.** The paving, curbs and sidewalks are the flat material (drawn ahead of the terrain by the flat layer's depth steps, as the highway's cells are); the structure is the solid one. Both are the railroad's
 *   materials, wearing the air and the wet look.
 * - **Counts.** `__portAshtonBridge.stats()` gives what stands.
 */
import type { RenderHost } from "@csarkosh/engine/game/lite/renderGame";
import { elevationSampleAt } from "@csarkosh/engine/sim/terrain";
import { spansWithin, type Bridge } from "../../sim/town/bridgeDeck.js";
import { townSpanOf } from "../../sim/town/townBridgeDeck.js";
import { bridgeSlices, bridgeWorld, type BridgeLod, type BridgeWorld } from "./bridgeGeometry.js";
import { townBridgeSlices, townBridgeWorld, type TownBridgeWorld } from "./townBridgeGeometry.js";
import type { RailDraw } from "./railParts.js";
import { townGround } from "./townGeometry.js";
import { HYSTERESIS, createStreamedPart, gpuBytes, partLodFor, type PartStats, type StreamedPart } from "./streamedPart.js";

export { HYSTERESIS, gpuBytes };

/** The span is built when the camera is within this distance of it, and let go beyond `RELEASE_REACH`, metres: the full tiers' and the low tier's. */
export const BUILD_REACH = 900;
export const RELEASE_REACH = 1020;
export const LOW_BUILD_REACH = 450;
export const LOW_RELEASE_REACH = 570;
/** The distance inside which the span is the near one, metres, and the room it keeps its level in. */
export const NEAR_REACH = 300;
export const LOW_NEAR_REACH = 150;

export type BridgeStats = PartStats;
export type BridgeStream = StreamedPart;

/** The level the span wants at distance `d`, with `held` its present level giving it room. */
export function bridgeLodFor(d: number, held: BridgeLod | null, near: number = NEAR_REACH): BridgeLod {
  return partLodFor(d, held, near);
}

/** The distance from (x, z) to the nearest point of a bridge's deck centre line (z clamped to the span). */
export function distanceToBridge(b: Bridge, x: number, z: number): number {
  const zc = Math.max(b.zA, Math.min(b.zB, z));
  const dx = x - b.centreX(zc);
  const dz = z - zc;
  return Math.sqrt(dx * dx + dz * dz);
}

/**
 * The highway's bridges within `reach` metres of (x, z), of every valley of the coast (the highway runs on without end, and each valley has a bridge): found by z, the camera's, and the nearest point of each span's deck.
 * The bridges stand for themselves each time (made once per seed and valley), and the list is empty, with nothing made, on the open road between two.
 */
export function bridgesNear(seed: number, x: number, z: number, reach: number): readonly Bridge[] {
  const list = spansWithin(seed, z - reach, z + reach);
  let out: Bridge[] | null = null;
  for (let i = 0; i < list.length; i++) {
    const b = list[i] as Bridge;
    if (distanceToBridge(b, x, z) > reach) continue;
    if (out === null) out = [];
    out.push(b);
  }
  return out === null ? NO_BRIDGES : out;
}

const NO_BRIDGES: readonly Bridge[] = [];

export function createBridgeStream(host: RenderHost, draw: RailDraw, seed: number, low: boolean): BridgeStream {
  const worlds = new Map<Bridge, BridgeWorld>();
  const town = townSpanOf(seed);
  let townWorld: TownBridgeWorld | null = null;
  const part = createStreamedPart<Bridge>(host, draw, {
    name: "bridge",
    // The highway's bridges are named by the camera's place (`near`); the town bridge, across the river at the harbour's head, is the one item there always is.
    items: town === null ? [] : [town],
    near: (x, z, reach) => bridgesNear(seed, x, z, reach),
    distance: distanceToBridge,
    *build(b, lod) {
      if (town !== null && b === town) {
        townWorld ??= townBridgeWorld(seed, town, (x, z) => elevationSampleAt(seed, x, z).h);
        return yield* townBridgeSlices(townWorld, lod);
      }
      let w = worlds.get(b);
      if (w === undefined) {
        w = bridgeWorld(seed, b, townGround(seed), (x, z) => elevationSampleAt(seed, x, z).h);
        worlds.set(b, w);
      }
      return yield* bridgeSlices(w, lod);
    },
    full: { build: BUILD_REACH, release: RELEASE_REACH, near: NEAR_REACH },
    low: { build: LOW_BUILD_REACH, release: LOW_RELEASE_REACH, near: LOW_NEAR_REACH },
  }, low);
  // What stands of the bridge, for the page's console and a look at the counts in development.
  (globalThis as { __portAshtonBridge?: BridgeStream }).__portAshtonBridge = part;
  return part;
}
