/**
 * The jetties at a river's mouth as ground a walker walks on and a car is held off: the rubble mound of each (`port/estuary/jetties.ts` makes the records) is a profile over the ground, by the same mechanism as
 * the bridge's deck (`bridgeDeck.ts`), the trestle's (`railDeck.ts`) and the harbour's decks (`decks.ts`): a wrapper over the walked ground with a box test first.
 *
 * - **The profile** is the cap's height over a point's distance `d` from the cap's footprint (the line's `halfCap` each side of its centre, and the tip's end and the root's): `top - d / SLOPE`, with `SLOPE` metres across for
 *   each metre of rise. It is a gradient of 1 / `SLOPE` (0.67), which a foot holds (`GROUND_NORMAL_Y`), so a walker climbs the armour stone's side, or its root's end from the beach, as well as walks the cap; the ground is the
 *   mound where it stands higher than the sea floor or the beach, and the land's own elsewhere (`max`).
 * - **The cost of a point outside.** Every jetty lies seaward of the roots' greatest x, taken once when the field is made: a point inland of it (the whole town) pays one comparison; a point seaward of it
 *   pays a band test on x and z per jetty; a world with no jetty is not wrapped at all.
 * - **`constrainJetty`** holds a car's circle (a radius over a walker's hull) out of the cap, and any hull out of the plinth of the light at the tip; a walker is held to nothing else on the cap, and goes off its side
 *   into the sea as it goes off a beach.
 *
 * The record is the plan's (`plan.harbour.jetties`, in the town's frame, the anchor added here). Simulation code: `+ - * /`, `floor`, `abs`, `min`, `max`, `sqrt` only.
 */
import { GROUND_NORMAL_Y } from "@csarkosh/engine/sim/constants";
import type { GroundField } from "@csarkosh/engine/sim/ground";
import { HULL_RADIUS } from "./hull.js";
import { JETTIES } from "./port/estuary/jetties.js";
import { planFor } from "./planFor.js";
import { siteFor } from "./siteFor.js";

const abs = Math.abs;
const min = Math.min;
const max = Math.max;
const sqrt = Math.sqrt;

/** The plinth the light's tower stands on: its half side and its height over the cap, metres. */
export const PLINTH_HALF = 1.3;
export const PLINTH_HEIGHT = 0.7;

/** One jetty in the world: the cap's line is along x at `z`, from the tip's end `x0` to the root `x1`, its top `top` and its half width `half`. */
export type JettyBox = {
  readonly x0: number;
  readonly x1: number;
  readonly z: number;
  readonly top: number;
  readonly half: number;
  /** The mound's footprint: half width to the foot (and how far past the tip's end, less the cap's half width). */
  readonly reach: number;
  /** The light's tower: its middle x, and the hue ("red" or "green"). */
  readonly lightX: number;
  readonly hue: "red" | "green";
  /** The lamp's seed (the light's own). */
  readonly seed: number;
};

const NONE: readonly JettyBox[] = [];
const WORLD = new Map<number, readonly JettyBox[]>();

/** The jetties of a world seed, in the world's coordinates, south bank first. Made once. */
export function worldJetties(seed: number): readonly JettyBox[] {
  let made = WORLD.get(seed);
  if (made === undefined) {
    const plan = planFor(seed);
    const a = siteFor(seed).anchor;
    const list: JettyBox[] = [];
    const reach = JETTIES.HALF_CAP + JETTIES.SLOPE * (JETTIES.TOP - JETTIES.FLOOR);
    for (const j of plan.harbour.jetties) {
      const light = plan.harbour.lights.find((l) => l.kind === "jetty light" && l.z === j.tip.z);
      list.push({
        x0: a.x + j.tip.x, x1: a.x + j.root.x, z: a.z + j.root.z, top: j.top, half: j.halfCap, reach,
        lightX: a.x + (light === undefined ? j.tip.x + JETTIES.LIGHT_IN : light.x), hue: light?.hue ?? (j.bank === -1 ? "red" : "green"), seed: light?.seed ?? 0,
      });
    }
    made = list.length === 0 ? NONE : list;
    WORLD.set(seed, made);
  }
  return made;
}

type Slope = { gx: number; gz: number };

/** The profile over (x, z) of one jetty, and which way it falls (its gradient in x and z, into `out`). */
function profile(b: JettyBox, x: number, z: number, out: Slope): number {
  const u = z - b.z;
  const across = abs(u) - b.half;
  // Past the tip seaward, or past the root inland: the cap's ends fall as its sides do.
  const along = max(b.x0 - x, x - b.x1);
  if (across >= along && across > 0) {
    out.gx = 0;
    out.gz = u < 0 ? 1 / JETTIES.SLOPE : -1 / JETTIES.SLOPE;
    return b.top - across / JETTIES.SLOPE;
  }
  if (along > 0) {
    out.gx = (x > b.x1 ? -1 : 1) / JETTIES.SLOPE;
    out.gz = 0;
    return b.top - along / JETTIES.SLOPE;
  }
  out.gx = 0;
  out.gz = 0;
  return b.top;
}

function topIn(list: readonly JettyBox[], x: number, z: number, out: Slope): number | null {
  for (let i = 0; i < list.length; i++) {
    const b = list[i] as JettyBox;
    if (x > b.x1 + (b.reach - b.half) || x < b.x0 - (b.reach - b.half)) continue;
    if (abs(z - b.z) > b.reach) continue;
    return profile(b, x, z, out);
  }
  return null;
}

const SCRATCH: Slope = { gx: 0, gz: 0 };

/** The mound's top over (x, z), or null where none stands (outside every jetty's box). */
export function jettyTopAt(seed: number, x: number, z: number): number | null {
  return topIn(worldJetties(seed), x, z, SCRATCH);
}

/** The ground field with the jetties' mounds laid over it (the base itself where the world has none). */
export function withJetties(base: GroundField, seed: number): GroundField {
  const list = worldJetties(seed);
  if (list.length === 0) return base;
  // The greatest x any mound reaches: a point inland of it pays this one comparison and is the base's.
  let xMax = -Infinity;
  for (let i = 0; i < list.length; i++) xMax = max(xMax, (list[i] as JettyBox).x1 + (list[i] as JettyBox).reach - (list[i] as JettyBox).half);
  const s: Slope = { gx: 0, gz: 0 };
  return {
    heightAt(x, z) {
      const h = base.heightAt(x, z);
      if (x > xMax) return h;
      const top = topIn(list, x, z, s);
      return top !== null && top > h ? top : h;
    },
    normalAt(x, z, out) {
      if (x <= xMax) {
        const top = topIn(list, x, z, s);
        if (top !== null && top > base.heightAt(x, z)) {
          const inv = 1 / sqrt(1 + s.gx * s.gx + s.gz * s.gz);
          out.x = -s.gx * inv;
          out.y = inv;
          out.z = -s.gz * inv;
          return;
        }
      }
      base.normalAt(x, z, out);
    },
    standNormalY(x, z) {
      if (x <= xMax) {
        const top = topIn(list, x, z, s);
        if (top !== null && top > base.heightAt(x, z)) return GROUND_NORMAL_Y;
      }
      return base.standNormalY?.(x, z) ?? GROUND_NORMAL_Y;
    },
    above(x, y, z) {
      if (x <= xMax) {
        const top = topIn(list, x, z, s);
        if (top !== null && !(y - top > 0)) return false;
      }
      if (base.above !== undefined) return base.above(x, y, z);
      return y - base.heightAt(x, z) > 0;
    },
  };
}

type Point = { x: number; y: number; z: number };

/**
 * Holds a circle of `radius` out of the cap's footprint (a car's: a radius over a walker's hull) and any hull out of the plinth of the light at the tip.
 * Returns whether it moved the circle.
 */
export function constrainJetty(seed: number, pos: Point, vel: Point, radius: number = HULL_RADIUS): boolean {
  const list = worldJetties(seed);
  for (let i = 0; i < list.length; i++) {
    const b = list[i] as JettyBox;
    if (pos.x > b.x1 + radius + 1 || pos.x < b.x0 - radius - 1) continue;
    if (abs(pos.z - b.z) > b.half + radius + 1) continue;
    // A car is held out of the whole cap (a box a half metre wider than it); a walker only out of the plinth.
    const car = radius > HULL_RADIUS + 0.05;
    const x0 = car ? b.x0 - 0.5 : b.lightX - PLINTH_HALF;
    const x1 = car ? b.x1 : b.lightX + PLINTH_HALF;
    const hz = car ? b.half + 0.5 : PLINTH_HALF;
    const left = pos.x - (x0 - radius);
    const right = x1 + radius - pos.x;
    const near = pos.z - (b.z - hz - radius);
    const far = b.z + hz + radius - pos.z;
    if (left <= 0 || right <= 0 || near <= 0 || far <= 0) continue;
    const side = min(min(left, right), min(near, far));
    let nx = 0;
    let nz = 0;
    if (side === left) {
      pos.x -= left;
      nx = -1;
    } else if (side === right) {
      pos.x += right;
      nx = 1;
    } else if (side === near) {
      pos.z -= near;
      nz = -1;
    } else {
      pos.z += far;
      nz = 1;
    }
    const into = vel.x * nx + vel.z * nz;
    if (into < 0) {
      vel.x -= into * nx;
      vel.z -= into * nz;
    }
    return true;
  }
  return false;
}
