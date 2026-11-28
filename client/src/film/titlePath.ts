/**
 * The title film's camera: a slow drift in from the sea toward the town, placed from the town's plan (the quay's middle, its seaward
 * normal, the downtown's centre) so any world gives a valid path. All keys look at one point inland of the downtown.
 */
import type { CameraPath } from "@csarkosh/engine/game/film/cameraPath";
import { seedFromToken } from "@csarkosh/engine/game/seed";
import { planFor } from "../sim/town/planFor.js";
import { siteFor } from "../sim/town/siteFor.js";

/** The film's world: the game mints a token per session, the film plays one fixed token. */
export const TITLE_TOKEN = "portashton-title";
export const TITLE_SEED = seedFromToken(TITLE_TOKEN);

/** Film length, s. */
export const TITLE_SECONDS = 32;
/**
 * Where the drift starts and ends: metres seaward of the quay's middle, and metres up. Within COMFORT (2 m/s) over the film's length, with
 * little to spare (1.62 of the 2 m/s is used): a retune of any distance here, or of `TITLE_SECONDS`, must re-run `client/test/film/titlePath.test.ts`.
 */
export const START_SEAWARD = 300;
export const START_UP = 40;
export const END_SEAWARD = 262;
export const END_UP = 32;
/** What every key looks at: metres inland of the downtown's centre, and metres up. */
export const LOOK_INLAND = 60;
export const LOOK_UP = 5;
export const TITLE_FOV = 0.9;
const KEYS = 4;

/** The drift's shape, the constants above as one record: a tune may lay other values over it while it is judged by eye. */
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
export const TITLE_SHAPE: PathShape = {
  startSeaward: START_SEAWARD,
  startUp: START_UP,
  endSeaward: END_SEAWARD,
  endUp: END_UP,
  lookInland: LOOK_INLAND,
  lookUp: LOOK_UP,
  fov: TITLE_FOV,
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
