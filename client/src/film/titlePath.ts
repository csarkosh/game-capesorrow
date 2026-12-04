/**
 * The title film's camera: a slow drift in from the sea toward the town, placed from the town's plan (the quay's middle, its seaward
 * normal, the downtown's centre) so any world gives a valid path. All keys look at one point inland of the downtown.
 */
import type { CameraPath } from "@csarkosh/engine/game/film/cameraPath";
import { seedFromToken } from "@csarkosh/engine/game/seed";
import { planFor } from "../sim/town/planFor.js";
import { siteFor } from "../sim/town/siteFor.js";

/** The film's world: the game mints a token per session, the film plays one fixed token. World 8 of the names tried: deep water lies right off
 * a long quay, with the downtown about 150 m behind it, where the first name's quay faced a tidal flat.
 * It keeps the game's former name on purpose: the world is made from this token, so another token is another town. */
export const TITLE_TOKEN = "portashton-title-8";
export const TITLE_SEED = seedFromToken(TITLE_TOKEN);

/** Film length, s. */
export const TITLE_SECONDS = 32;
const KEYS = 4;

/** The drift's shape: where its line out to sea starts, how far out and how high it starts and ends, how far it slides along the shore,
 * and what it looks at. A retune of any distance here, or of `TITLE_SECONDS`, must re-run `client/test/film/titlePath.test.ts` (COMFORT:
 * 2 m/s and 0.12 rad/s). */
export type PathShape = {
  startSeaward: number;
  startUp: number;
  endSeaward: number;
  endUp: number;
  lookInland: number;
  lookUp: number;
  fov: number;
  /** Where the drift's line out to sea starts: the downtown's centre, or the middle of the quay's longest stretch of water (the harbour). */
  origin?: "downtown" | "quay";
  /** Metres along the quay's stretch (from the origin, toward its far end) the camera starts and ends at: a drift along the waterfront. 0 by default. */
  alongStart?: number;
  alongEnd?: number;
  /** Whether the point looked at moves with the camera (the camera's place on the shore, `lookInland` inland of it and `lookAlong` further along), so the shot slides past without turning; else every key looks at one point inland of the downtown. */
  lookFollow?: boolean;
  lookAlong?: number;
};

/**
 * The title's drift, chosen by eye: low over the river off the downtown's quay, 30 m off the quay's longest stretch of water closing to 23 m, 6 m up
 * sinking to 5.2 m, 46 m west of that stretch's middle, which on the estuary town (title world) is over Rowan Wharf, the deck running out from the
 * foot of Underhill Street: the wharf's deck, piles and a lit string lead the eye in to the quay's edge with its bollards, the shopfronts across
 * the street and the street itself running up between the blocks, with the treeline over their roofs. The point looked at is 80 m inland and
 * 18 m up, so the quay's edge sits in the lower third of the frame and the water in the corners of it takes about a fifth. The town's air hides
 * what is more than about 150 m off, so the shot is near the town.
 */
export const TITLE_SHAPE: PathShape = {
  origin: "quay",
  startSeaward: 30,
  startUp: 6,
  endSeaward: 23,
  endUp: 5.2,
  alongStart: -46,
  alongEnd: -46,
  lookFollow: true,
  lookInland: 80,
  lookAlong: 0,
  lookUp: 18,
  fov: 0.9,
};

/** The downtown's centre in the world: the mean of its blocks' corners (the town's frame) plus the frame's anchor. */
export function downtownCentre(worldSeed: number): { x: number; z: number } {
  const plan = planFor(worldSeed);
  let x = 0;
  let z = 0;
  let n = 0;
  for (const id of plan.downtown) {
    for (const p of plan.blocks[id]!.polygon) {
      x += p.x;
      z += p.z;
      n++;
    }
  }
  const a = siteFor(worldSeed).anchor;
  return { x: x / n + a.x, z: z / n + a.z };
}

export function titlePath(worldSeed: number, shape: PathShape = TITLE_SHAPE): CameraPath {
  // The drift is laid out on the line out to sea from the downtown's centre, along the shore's seaward normal at the quay: the town's
  // height fog hides what is a few hundred metres off at sea level, so the shot is placed from the town it shows, not from the quay.
  const { quay } = planFor(worldSeed);
  const { x: sx, z: sz } = quay.seaward;
  const c = downtownCentre(worldSeed);
  let mx = c.x;
  let mz = c.z;
  // Along the shore: the quay's longest wet stretch's direction when the drift starts there, else across the seaward normal.
  let ax = -sz;
  let az = sx;
  if (shape.origin === "quay") {
    let longest = -1;
    const anchor = siteFor(worldSeed).anchor;
    for (const w of quay.wet) {
      const len = Math.hypot(w.b.x - w.a.x, w.b.z - w.a.z);
      if (len > longest) {
        longest = len;
        mx = (w.a.x + w.b.x) / 2 + anchor.x;
        mz = (w.a.z + w.b.z) / 2 + anchor.z;
        ax = (w.b.x - w.a.x) / len;
        az = (w.b.z - w.a.z) / len;
      }
    }
  }
  const fixed = [c.x - sx * shape.lookInland, shape.lookUp, c.z - sz * shape.lookInland] as const;
  const keys = [];
  for (let i = 0; i < KEYS; i++) {
    const u = i / (KEYS - 1);
    const d = shape.startSeaward + (shape.endSeaward - shape.startSeaward) * u;
    const along = (shape.alongStart ?? 0) + ((shape.alongEnd ?? 0) - (shape.alongStart ?? 0)) * u;
    const px = mx + ax * along;
    const pz = mz + az * along;
    const ahead = along + (shape.lookAlong ?? 0);
    const look = shape.lookFollow === true ? ([mx + ax * ahead - sx * shape.lookInland, shape.lookUp, mz + az * ahead - sz * shape.lookInland] as const) : fixed;
    keys.push({
      t: TITLE_SECONDS * u,
      at: [px + sx * d, shape.startUp + (shape.endUp - shape.startUp) * u, pz + sz * d] as const,
      look,
      fov: shape.fov,
    });
  }
  return { keys };
}
