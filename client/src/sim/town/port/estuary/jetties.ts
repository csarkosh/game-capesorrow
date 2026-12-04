/**
 * The two jetties at a river's mouth, as plan data: a rubble mound from each cove strip's shore running seaward in a line parallel to the estuary's axis, with a flat concrete cap a person walks along to the harbour's
 * light at its end. A jetty is made from the site by exact arithmetic (no random draw shapes it; the stream of its own, `STAGE.jetty`, draws only the seed of each light's lamp), and a mouth that cannot take one gets
 * none, with the reason kept.
 *
 * - **The line** lies `JETTIES.AT` metres from the axis on its bank, where the cove strip's land ends in the sea; the channel is kept clear (`CHANNEL_KEEP`, the plan's rule for anything built in the water)
 *   by the whole mound, which is as wide at its foot as the water under it is deep (`reachOf`). A line a sea stack or ledge crosses is moved along z by the shifts of `SHIFTS` (to 24 m) until one is clear.
 * - **The root** is where the ground, followed seaward from the highway, falls to the beach's crest (`ROOT_LEVEL`, a metre over the sea): the cap's end falls to the beach there as the tip's falls to the sea, a slope a foot climbs, and where the land stands higher than the cap (a bluff) the mound runs into it. The tip is the shortest
 *   length of `LEAST` to `MOST` metres (in steps) whose end stands in water at least `DEPTH` deep; where the sea is no deeper than `SHOAL` at the longest, the mouth is too shallow.
 * - **The mound** is the profile `jettyTop` (`sim/town/jettyDeck.ts` makes the ground of it): the cap's height over the sea, flat across `HALF_CAP` metres each side of the line, then falling one metre in `SLOPE` metres
 *   across, and the same past the tip.
 * - **The lights** are one on each tip, a red one on the south bank of the line and a green one on the north: entering from the sea (toward +x) the red is on the right hand, in every world.
 *
 * Simulation code: `+ - * /`, `floor`, `abs`, `min`, `max`, `sqrt` only.
 */
import { int, stageRng } from "../../rng.js";
import { roadAt, shoreAt } from "../../shore.js";
import { groundAt, type TownSite } from "../../site.js";
import type { Jetty, JettyNote, Light } from "../../types.js";
import { SEA_HEIGHT } from "../../levels.js";
import { zOf } from "./bank.js";

/** Every authored number of the jetties, metres. */
export const JETTIES = {
  /** The line's distance from the axis, how far it may be moved along z (the shifts tried, in order) to find a line the sea stacks and ledges do not cross, and the least the channel's keep leaves between the axis and the mound's foot. */
  AT: 118,
  SHIFTS: [0, 8, -8, 16, -16, 24, -24] as readonly number[],
  /** The cap's line is blocked where the ground under it (or a cap's half width either side) stands this much over the cap's top. */
  BLOCK_OVER: 0.3,
  CHANNEL_KEEP: 40,
  /** The cap's top over the sea, its half width, and the run of the sides for each metre of rise. */
  TOP: SEA_HEIGHT + 3.2,
  HALF_CAP: 2.4,
  SLOPE: 1.5,
  /** The shortest and longest jetty, the steps its length is tried in, the depth its tip must stand in, the depth that is too shallow to build out to at the longest, and the depth too deep to pile a mound in. */
  LEAST: 120,
  MOST: 260,
  STEP: 10,
  DEPTH: 3,
  SHOAL: 1.5,
  DEEPEST: 11,
  /** The root stands where the ground, followed seaward, falls to this height over the sea (the beach's crest); the cap's end falls from its top to the beach as the tip's does. */
  ROOT_LEVEL: 1,
  /** The root is seaward of the highway by at least this, and within this much of the shore's line. */
  INLAND_KEEP: 60,
  SHORE_REACH: 60,
  /** The scan from the highway toward the sea: its step, and how far it goes. */
  SCAN_STEP: 2,
  SCAN_LENGTH: 460,
  /** The lowest height the mound's profile is taken down to (under any floor), so that its box is finite. */
  FLOOR: -12,
  /** The light stands this far in from the tip's end, on the cap. */
  LIGHT_IN: 2,
  /** The light's height over the cap (the tower's top), and how far over the cap its lens stands (what a lamp record of the list is placed at). */
  LIGHT_HEIGHT: 7,
  LENS_UP: 6,
} as const;

/** The mound's half width at its foot where the water under it is `depth` deep (and the cap's top stands `JETTIES.TOP` over the sea). */
export function reachOf(depth: number): number {
  return JETTIES.HALF_CAP + JETTIES.SLOPE * (JETTIES.TOP - SEA_HEIGHT + depth);
}

export type JettyPlan = { readonly jetties: readonly Jetty[]; readonly lights: readonly Light[]; readonly none: readonly JettyNote[] };

/** The hue a jetty's light shows, by the hand rule: entering from the sea (toward +x), red to the right (the south bank, -1) and green to the left. */
export function hueOf(bank: 1 | -1): "red" | "green" {
  return bank === -1 ? "red" : "green";
}

/**
 * The jetty of one bank, or why there is none.
 */
function jettyOf(site: TownSite, bank: 1 | -1, at: number): Jetty | JettyNote["why"] {
  const J = JETTIES;
  if (site.ground === undefined || site.estuary === undefined) return "no land at the highway";
  const g = site.ground;
  const z = zOf(site, bank, at);
  const road = roadAt(site, z);
  const x0 = road - J.INLAND_KEEP;
  if (!(groundAt(g, x0, z) >= J.ROOT_LEVEL)) return "no land at the highway";
  // Seaward from the highway to where the ground falls to the beach's crest; the root is the last point at it or above.
  let x = x0;
  let n = 0;
  while (groundAt(g, x, z) >= J.ROOT_LEVEL && n < J.SCAN_LENGTH / J.SCAN_STEP) {
    x -= J.SCAN_STEP;
    n++;
  }
  const rootX = x + J.SCAN_STEP;
  if (n >= J.SCAN_LENGTH / J.SCAN_STEP) return "the shore is off the line";
  if (rootX > road - J.INLAND_KEEP) return "too near the highway";
  if (Math.abs(rootX - shoreAt(site, z)) > J.SHORE_REACH) return "the shore is off the line";
  // The longest depth under the line from the root out, and the length whose tip stands deep enough.
  let length = J.LEAST;
  const depthAt = (px: number): number => {
    const h = groundAt(g, px, z);
    return h < SEA_HEIGHT ? SEA_HEIGHT - h : 0;
  };
  while (length < J.MOST && depthAt(rootX - length) < J.DEPTH) length += J.STEP;
  if (depthAt(rootX - length) < J.SHOAL) return "too shallow";
  let deepest = 0;
  for (let d = 0; d <= length; d += J.STEP) deepest = Math.max(deepest, depthAt(rootX - d));
  if (deepest > J.DEEPEST) return "too deep";
  if (at - reachOf(deepest) < J.CHANNEL_KEEP) return "the channel is too close";
  // A sea stack or a ledge across the line (ground well over the cap seaward of the root) blocks it.
  for (let d = J.SCAN_STEP * 2; d <= length; d += J.SCAN_STEP * 2) {
    for (const dz of [-J.HALF_CAP, 0, J.HALF_CAP]) if (groundAt(g, rootX - d, z + dz) > J.TOP + J.BLOCK_OVER) return "blocked by rock";
  }
  return { bank, root: { x: rootX, z }, tip: { x: rootX - length, z }, top: J.TOP, halfCap: J.HALF_CAP, length };
}

/** The jetties of a site, a light on each tip, and the banks that got none with the reason. The banks are tried south first (-1) so that the list is in a fixed order. */
export function planJetties(site: TownSite): JettyPlan {
  const rng = stageRng(site.seed, "jetty");
  const jetties: Jetty[] = [];
  const lights: Light[] = [];
  const none: JettyNote[] = [];
  for (const bank of [-1, 1] as const) {
    // The line is moved along z, the nearest shifts first, until one is clear; the reason kept is the first line's.
    let j = jettyOf(site, bank, JETTIES.AT);
    const first = j;
    for (let k = 1; typeof j === "string" && k < JETTIES.SHIFTS.length; k++) {
      if (j !== "blocked by rock") break;
      j = jettyOf(site, bank, JETTIES.AT + (JETTIES.SHIFTS[k] as number));
    }
    if (typeof j === "string") {
      none.push({ bank, why: j === "blocked by rock" ? "blocked by rock" : (first as JettyNote["why"]) });
      continue;
    }
    jetties.push(j);
    lights.push({ kind: "jetty light", x: j.tip.x + JETTIES.LIGHT_IN, z: j.tip.z, height: JETTIES.LIGHT_HEIGHT, hue: hueOf(bank), seed: int(rng, 1, 0x7fffffff) });
  }
  return { jetties, lights, none };
}

/** The mound's footprint as a box in the town's frame: from the foot past the tip to the root's end, `reachOf(JETTIES.DEEPEST)` each side of the line. */
export function jettyBox(j: Jetty): { readonly x0: number; readonly x1: number; readonly z0: number; readonly z1: number } {
  const reach = JETTIES.HALF_CAP + JETTIES.SLOPE * (JETTIES.TOP - JETTIES.FLOOR);
  return { x0: j.tip.x - (reach - j.halfCap), x1: j.root.x + (reach - j.halfCap), z0: j.root.z - reach, z1: j.root.z + reach };
}
