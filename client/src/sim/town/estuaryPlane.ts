/**
 * The estuary plane: the made ground of the road inland's bank, laid for the river's banks and not for a beach.
 *
 * The coast's plane (`ground.ts`) is graded from the cove's shore to the coast highway and climbs a hill of 4 to 8 percent from the highway. Where the town stands
 * on a river's estuary the shore is hundreds of metres away along the river and the hill is the valley's own floor, so it stood as a mound, 13 to 37 m over the flats
 * under the far blocks and under the roads out, and the engine's road inland, which owns its grade (`inlandRoadAt`: its centre, its grade line, both with exact slopes),
 * had to be cut into the flats it stood 0 to 2.8 m under. Here the plane is made for the banks instead, along each station of the bank:
 *
 * - from the water's edge `wl(x)` (the sea-level waterline of the road's bank, the record's) the ground is the quay's height `QUAY`, flat, and rises landward at a grade of its
 *   own (`m`, found so that the plane reaches the road's grade line exactly) with a quintic ease of `JOIN_SEA` metres at its foot and `JOIN_ROAD` metres at its head;
 * - it reaches `g(x)`, the road inland's grade line, `FLAT` metres before the road's centre and stays at it, level across the road (so the engine's corridor, a bed of 5.5 m flat at
 *   that grade easing to the ground over 24.5 m more, has next to nothing to cut or fill: the game does not fight the road);
 * - the hill beyond the road is the land's own (the valley's ground, with all its relief): the plane's weight falls to 0 over `HILL_BLEND` metres beyond `FLAT` past the road's
 *   centre, so the made ground eases back to the valley's slope and no plane climbs.
 *
 * The two ends of the made ground differ by a metre or two along the whole road, and the cover's own fade (`cover.ts`) is what joins the plane to the land at the town's edges.
 * Every height and slope here is exact (tested against finite differences): the ramp is the integral of a quintic ease, which never overshoots the grade it is given.
 *
 * Simulation code: `+ - * /`, `floor`, `min`, `max`, `sqrt`, `abs` only.
 */
import { COVE_Z, inlandRoadAt } from "@csarkosh/engine/sim/olympic";
import { smootherstepInto, STEP_R } from "./fill.js";
import { AT_R, estuaryGroundOf, lineInto, type EstuaryGround } from "./estuaryGround.js";
import { QUAY_HEIGHT } from "./levels.js";
import { siteFor } from "./siteFor.js";
import { regs } from "./regs.js";
import type { R2, R9 } from "./regs.js";

/** The ramp's ease at the water's edge, and at the road's end, metres. */
export const PLANE_JOIN_SEA = 20;
export const PLANE_JOIN_ROAD = 12;
/** The plane is level at the road's grade over this far before the road's centre and the same beyond it, metres. */
export const PLANE_FLAT = 10;
/** Beyond the level strip the plane's weight falls to 0 over this many metres. */
export const PLANE_HILL_BLEND = 90;
/** The road's bank begins this far (metres) from the axis: the weight rises from 0 at the axis to 1 here, so the other bank's ground is the valley's. */
export const PLANE_SIDE = 24;
/** The plane's weight rises from nothing over this far (metres) inland of the road's start. */
export const PLANE_START_BLEND = 30;
/** The relief the town keeps is shut within this far of the road's centre and whole by the second, metres. */
export const RELIEF_ROAD_FROM = 24;
/**
 * Where the road's flat strip leaves less room than the two ramps need (`L`, the water's edge to the strip's start, under the ramps' mean length plus a metre) the ramps' integral runs below the quay (the plane
 * dipped tens of metres under the sea behind the road, the pit of a flat 40 m deep that no street could cross): the plane's band closes over this many metres of `L`, from the least room it can be laid in.
 */
export const PLANE_ROOM_BLEND = 12;
export const RELIEF_ROAD_TO = 96;

export const PLANE_TUNABLES: Readonly<Record<string, number>> = { PLANE_JOIN_SEA, PLANE_JOIN_ROAD, PLANE_FLAT, PLANE_HILL_BLEND, PLANE_SIDE, PLANE_START_BLEND, PLANE_ROOM_BLEND, RELIEF_ROAD_FROM, RELIEF_ROAD_TO };

/**
 * Where `estuaryPlaneInto` leaves its answer: the plane's height with its partials (`h`, `dx`, `dz`); the band window `E` (1 where the estuary plane is the made ground's, 0 beyond the road's hill and on the
 * other bank) with its partials; and the offset from the road's centre along z (`off`, positive away from the water) with its partials. Read at once, before any other call.
 */
export const PLANE_AT_R = regs<R9>(9);

/** The ramp's integral at `y` metres from its start over a ease of `span` metres: `span * (t^6 - 3 t^5 + 2.5 t^4)`, then `y - span / 2`; and its slope, the quintic ease itself. */
const KR_R = regs<R2>(2);
function rampInto(y: number, span: number): void {
  if (y <= 0) {
    KR_R[0] = 0;
    KR_R[1] = 0;
    return;
  }
  if (y >= span) {
    KR_R[0] = y - span / 2;
    KR_R[1] = 1;
    return;
  }
  const t = y / span;
  const t2 = t * t;
  KR_R[0] = span * t2 * t2 * (t2 - 3 * t + 2.5);
  KR_R[1] = t2 * t * (t * (t * 6 - 15) + 10);
}

/**
 * The estuary plane at a point of the site's frame (`xf`, `zr`; `x` is the world's x, for the engine's road) on the road's bank, left in `PLANE_AT`; false, writing nothing, where the road inland does not
 * reach `x` (before its start: the highway's own ground). On the other bank `E` is 0 and the height is the plane the road's bank would have.
 */
export function estuaryPlaneInto(g: EstuaryGround, seed: number, x: number, xf: number, zr: number): boolean {
  const r = inlandRoadAt(seed, 0, x);
  if (r === null) return false;
  const sg = g.roadSide;
  const rz = zr - g.axisZ;
  const d = sg * rz;
  const rd = sg * (r.centreZ - COVE_Z - g.axisZ);
  const rdX = sg * r.centreDz;
  lineInto(g, sg > 0 ? g.waterN : g.waterS, xf);
  const a = AT_R[0];
  const aX = AT_R[1];
  const b = rd - PLANE_FLAT;
  const bX = rdX;
  const grade = r.grade;
  const gradeX = r.gradeDx;
  const L = b - a;
  const J = (PLANE_JOIN_SEA + PLANE_JOIN_ROAD) / 2;
  // Where the water's edge and the flat strip leave no room for the ramp, the plane keeps the least room it has (a ramp of J + 1 m).
  const room = L - J > 1 ? L - J : 1;
  const roomX = L - J > 1 ? bX - aX : 0;
  const rise = grade - QUAY_HEIGHT;
  const m = rise / room;
  const mX = (gradeX * room - rise * roomX) / (room * room);
  // The ramp: slope 0 at the water's edge to `m`, kept, and back to 0 at the flat strip.
  rampInto(d - a, PLANE_JOIN_SEA);
  const k1 = KR_R[0];
  const s1 = KR_R[1];
  rampInto(d - b + PLANE_JOIN_ROAD, PLANE_JOIN_ROAD);
  const k2 = KR_R[0];
  const s2 = KR_R[1];
  const span = k1 - k2;
  PLANE_AT_R[0] = QUAY_HEIGHT + m * span;
  const hd = m * (s1 - s2);
  PLANE_AT_R[1] = mX * span + m * (-s1 * aX + s2 * bX);
  PLANE_AT_R[2] = sg * hd;
  // The band: the road's bank (from the axis out), and the hill's fall beyond the level strip; and the start of the road.
  smootherstepInto(0, PLANE_SIDE, d);
  const sideV = STEP_R[0];
  const sideD = STEP_R[1] * sg;
  smootherstepInto(rd + PLANE_FLAT, rd + PLANE_FLAT + PLANE_HILL_BLEND, d);
  const hillV = 1 - STEP_R[0];
  const hillDz = -STEP_R[1] * sg;
  const hillDx = STEP_R[1] * rdX;
  smootherstepInto(g.roadStartX, g.roadStartX + PLANE_START_BLEND, xf);
  const startV = STEP_R[0];
  const startDx = STEP_R[1];
  const sh = sideV * hillV;
  const shDx = sideV * hillDx;
  const shDz = sideD * hillV + sideV * hillDz;
  // Where the road stands too near the water for the ramps (`L` under the ramps' mean length and a metre), the band is shut: the ground there is the valley's own.
  smootherstepInto(J + 1, J + 1 + PLANE_ROOM_BLEND, L);
  const roomV = STEP_R[0];
  const roomDx = STEP_R[1] * (bX - aX);
  const sv = sh * startV;
  PLANE_AT_R[3] = sv * roomV;
  PLANE_AT_R[4] = (shDx * startV + sh * startDx) * roomV + sv * roomDx;
  PLANE_AT_R[5] = shDz * startV * roomV;
  PLANE_AT_R[6] = d - rd;
  PLANE_AT_R[7] = -rdX;
  PLANE_AT_R[8] = sg;
  return true;
}

/** The estuary plane alone at a world point (its height and slopes, whatever the weights are): null where the site has no estuary or the road inland does not reach `x`. What the made ground is built over on the road's bank. */
export function estuaryPlaneD(seed: number, x: number, z: number): { h: number; dx: number; dz: number } | null {
  const site = siteFor(seed);
  const g = estuaryGroundOf(site);
  if (g === null || !estuaryPlaneInto(g, seed, x, x - site.anchor.x, z - COVE_Z)) return null;
  return { h: PLANE_AT_R[0], dx: PLANE_AT_R[1], dz: PLANE_AT_R[2] };
}
