/**
 * Port Ashton's place: what the game lays over the engine's coast. Importing `coast.ts` registers the
 * coast with it as the terrain `olympic`, on every thread that builds a world.
 *
 * It is the town's made ground (`ground.ts`: the fill the town stands on at the cove, following the plan and keeping
 * relief), the coast's climb to the massif drawn out behind it so the ground inland of the highway is not a wall, the
 * forest and the ground cover kept off streets, buildings and paved blocks and let into yards (`clearing.ts`), the cliff
 * bands kept off the old rectangle, and a clearing about the player's start.
 */
import type { CoastOverlay } from "@csarkosh/engine/sim/olympic";
import type { TerrainSample } from "@csarkosh/engine/sim/terrain";
import { townBlendEnd, townBlendWindowD, TOWN_BLEND_TUNABLES } from "./blend.js";
import { CLEARING_TUNABLES, YARD_LIFT, beyondTown, townClutterStands, townFeatureMask, townKeepD, townStripWeight } from "./clearing.js";
import { GROUND_R, GROUND_TUNABLES, townGroundInto } from "./ground.js";
import { townHighwayBedGround } from "./highwayBedGround.js";
import { FOREST_TUNABLES } from "./forestTuning.js";
import { forestHooks } from "./forestHooks.js";
import { roadsideHooks } from "./roadsideHooks.js";
import { ROADSIDE_TUNABLES } from "./roadsideTuning.js";
import { VERGE_TUNABLES, bridgeMask, vergeMask, vergeWeight, vergeWeightAt } from "./verge.js";
import { RAIL_CLEARING_TUNABLES, railFeatureMask } from "./railClearing.js";
import { RAIL_GROUND_R, RAIL_TUNABLES, railGroundInto } from "./railGround.js";
import { SPUR_GROUND_R, SPUR_GROUND_TUNABLES, spurGroundInto } from "./spurGround.js";
import { DRIVE_GROUND_R, DRIVE_GROUND_TUNABLES, driveGroundInto } from "./driveGround.js";
import { CAR_SURFACE_TUNABLES } from "./carSurfaceVersion.js";
import { ROADSIDE_FURNITURE_TUNABLES } from "./furnitureTuning.js";
import { BRIDGE_TUNABLES } from "./bridgeVersion.js";
import { ESTUARY_TUNABLES } from "./siteEstuary.js";
import { SHORE_BISECT_STEPS, SHORE_SCAN_REACH, SHORE_SCAN_STEP, TOWN_ONE, TOWN_SEED_MIX } from "./siteFor.js";
import { townClearingX, townClearingZ } from "./start.js";
import { CHANNEL_R, STREET_TUNABLES, streetChannelInto } from "./streetField.js";
import { TOWN_GEN } from "./version.js";
import { STEP_TUNABLES } from "./steps/field.js";
import { townWildlifeGround } from "./wildlifeGround.js";

/**
 * The town's made ground, then the streets cut into it (`streetField.ts`: the roadways lie a curb's face under the lots), then the railroad's bed laid
 * over it (`railGround.ts`), under the highway's own corridor. Each stage leaves its answer in its own register and the next reads it by number, so the
 * one record made is the one returned; where no stage changes the ground it is `base` itself.
 */
export function shapeD(seed: number, x: number, z: number, u: number, uDz: number, base: TerrainSample): TerrainSample {
  // Beyond the town's reach (`townReachOf`) the made ground and the streets leave the ground as it is: only the railroad's bed, which runs the whole coast.
  if (!beyondTown(seed, x, z)) return shapeDFull(seed, x, z, u, uDz, base);
  let h = base.h;
  let dx = base.dx;
  let dz = base.dz;
  let changed = false;
  if (railGroundInto(seed, z, u, uDz, h, dx, dz)) {
    h = RAIL_GROUND_R[0];
    dx = RAIL_GROUND_R[1];
    dz = RAIL_GROUND_R[2];
    changed = true;
  }
  // A pull-off's pad and its bank (`roadside/groundStop.ts`), over the ground the rest leaves, under the highway's own corridor.
  const stops = roadsideHooks();
  if (stops !== null && stops.ground(seed, z, u, uDz, h, dx, dz)) {
    h = stops.groundR[0] as number;
    dx = stops.groundR[1] as number;
    dz = stops.groundR[2] as number;
    changed = true;
  }
  return changed ? { h, dx, dz } : base;
}

/** `shapeD` with no early answer: every stage asked at every point. */
export function shapeDFull(seed: number, x: number, z: number, u: number, uDz: number, base: TerrainSample): TerrainSample {
  let h = base.h;
  let dx = base.dx;
  let dz = base.dz;
  let changed = false;
  if (townGroundInto(seed, x, z, u, uDz, h, dx, dz)) {
    h = GROUND_R[0];
    dx = GROUND_R[1];
    dz = GROUND_R[2];
    changed = true;
  }
  if (streetChannelInto(seed, x, z, h, dx, dz)) {
    h = CHANNEL_R[0];
    dx = CHANNEL_R[1];
    dz = CHANNEL_R[2];
    changed = true;
  }
  // The spur's bed, graded into the ground (a river's estuary only: elsewhere it follows the made ground), under the main line's bench, which stays exactly the grade line where the two meet.
  if (spurGroundInto(seed, x, z, h, dx, dz)) {
    h = SPUR_GROUND_R[0];
    dx = SPUR_GROUND_R[1];
    dz = SPUR_GROUND_R[2];
    changed = true;
  }
  if (railGroundInto(seed, z, u, uDz, h, dx, dz)) {
    h = RAIL_GROUND_R[0];
    dx = RAIL_GROUND_R[1];
    dz = RAIL_GROUND_R[2];
    changed = true;
  }
  // The drives to the station and the depot, graded over the line's bench and its bank (flush with the bench at the crossing, where both are the grade line).
  if (driveGroundInto(seed, x, z, h, dx, dz)) {
    h = DRIVE_GROUND_R[0];
    dx = DRIVE_GROUND_R[1];
    dz = DRIVE_GROUND_R[2];
    changed = true;
  }
  // A pull-off's pad, where its bank reaches into the town's reach (none stands in it: the walk keeps clear of it, a bank is at most 30 m).
  const stops = roadsideHooks();
  if (stops !== null && stops.ground(seed, z, u, uDz, h, dx, dz)) {
    h = stops.groundR[0] as number;
    dx = stops.groundR[1] as number;
    dz = stops.groundR[2] as number;
    changed = true;
  }
  return changed ? { h, dx, dz } : base;
}

export const PORTASHTON_PLACE: CoastOverlay = {
  tunables: {
    ...GROUND_TUNABLES,
    ...TOWN_BLEND_TUNABLES,
    ...CLEARING_TUNABLES,
    ...RAIL_TUNABLES,
    ...SPUR_GROUND_TUNABLES,
    ...DRIVE_GROUND_TUNABLES,
    ...RAIL_CLEARING_TUNABLES,
    ...VERGE_TUNABLES,
    ...STREET_TUNABLES,
    ...ESTUARY_TUNABLES,
    ...STEP_TUNABLES,
    ...BRIDGE_TUNABLES,
    ...CAR_SURFACE_TUNABLES,
    ...ROADSIDE_FURNITURE_TUNABLES,
    ...ROADSIDE_TUNABLES,
    ...FOREST_TUNABLES,
    SHORE_SCAN_STEP,
    SHORE_SCAN_REACH,
    SHORE_BISECT_STEPS,
    TOWN_ONE,
    TOWN_SEED_MIX,
    // The plan's own version: two machines whose generators differ make different towns, and must not meet.
    TOWN_GEN,
  },
  // Valleys: a river comes down to the sea at the cove, with a mouth the coast highway crosses on a bridge and an estuary inside it (the engine's `valleys`; valley 0 is the cove's, with a harbour).
  valleys: {},
  blend: { end: townBlendEnd, windowD: townBlendWindowD },
  // The town's keep, and the cliff bands kept off a gas station's far side (`roadside/groundStop.ts`, `stopKeepD`): the stops stand outside the town's reach, where the town's keep is all kept.
  cliffKeepD: (u: number, uDz: number, z: number, seed: number) => {
    const stops = roadsideHooks();
    if (stops !== null) {
      const keep = stops.keep(seed, u, uDz, z);
      if (keep !== null) return keep;
    }
    return townKeepD(u, uDz, z, seed);
  },
  // The town's made ground, with the streets cut into it, then the railroad's bed laid over it, under the highway's own corridor (`shapeD` above).
  shapeD,
  // The town's mask, with the railroad's corridor shut in it (`railClearing.ts`).
  // And, on the made ground and along the highway and the railroad, rough grass and bare soil and no trees (`verge.ts`).
  featureMask: (seed, x, z, h) => {
    // The town's, with the railroad's corridor shut in it, and a pull-off's pad and drive (`roadside/groundStop.ts`).
    const railed = railFeatureMask(seed, x, z, townFeatureMask(seed, x, z));
    const stops = roadsideHooks();
    const mask = stops === null ? railed : stops.mask(seed, x, z, railed);
    // And a forest glade's clearing, beyond the town (`forest/gladeMask.ts`), before the verge's.
    const forest = forestHooks();
    const glade = forest === null ? mask : forest.mask(seed, x, z, mask);
    const w = vergeWeightAt(seed, x, z, h);
    // And no tree round the highway's bridge at a valley other than the town's (`verge.ts`, `bridgeMask`).
    return bridgeMask(seed, x, z, w === 0 ? glade : vergeMask(seed, x, z, h, w, townStripWeight(seed, x, z), glade));
  },
  // On a yard, a paved block or a street, on the rest of the made ground and along the highway and the railroad, the shore's rules (what paints sand, what grows) read the ground higher than it is: ground that bears grass and not beach.
  shoreStrip: {
    lift: YARD_LIFT,
    forestFloor: 0,
    // `h`, when the engine hands it, is the ground's own height at the point: the verge's weight is asked at it and the world is not read again.
    at: (seed: number, x: number, z: number, h?: number) => {
      const own = townStripWeight(seed, x, z);
      if (own === 1) return 1;
      const w = h === undefined ? vergeWeight(seed, x, z) : vergeWeightAt(seed, x, z, h);
      return w > own ? w : own;
    },
  },
  clearing: { z: townClearingZ, x: townClearingX },
  // Round a yard's building the mask is open to the wall, and each piece of ground cover is kept back by where it stands (`clearing.ts`).
  clutterStands: townClutterStands,
  // What lies on the beach and the shape it has (the engine's `beach`): the wrack line, cobbles, small driftwood and dune grass at their full density, and the storm ridge, cusps, bars and hummocks.
  beach: {},
  // Where animals may not be (`wildlifeGround.ts`): the renderer's alone, so no tunable and no part of the level id.
  wildlifeGround: townWildlifeGround,
  // The highway's bed is the game's own surface: the engine's patches of finer rock make no triangle on it (`highwayBedGround.ts`); the renderer's alone, like the line above.
  // And a pull-off's flat (`roadside/groundStop.ts`).
  pavedGround: (seed: number, x: number, z: number): number => {
    const bed = townHighwayBedGround(seed, x, z);
    const stops = roadsideHooks();
    const pad = stops === null ? Infinity : stops.paved(seed, x, z);
    return pad < bed ? pad : bed;
  },
  // The stops' table, made once for a world outside any terrain sample, on the engine's prep worker, taken by the page and held by every world worker (`roadside/prepare.ts`).
  prepare: (seed: number): unknown => roadsideHooks()?.prepare(seed),
  install: (seed: number, prepared: unknown): boolean => roadsideHooks()?.install(seed, prepared) ?? false,
  isPrepared: (seed: number): boolean => roadsideHooks()?.isPrepared(seed) ?? false,
};
