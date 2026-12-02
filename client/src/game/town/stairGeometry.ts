/**
 * Public stairs: a flight of steps on the right of way of a street that would climb more than 15 percent (`sim/town/port/stairs.ts`),
 * as Astoria and Seattle have them. A flight is drawn simply: `STEP_RISE` high treads of concrete, each a box standing on the ground at the
 * flight's width, its top at the ground's height at the flight's start plus a step's rise for each tread, and a handrail down each side,
 * a post at each tread's end with a rail along its top. The flight runs from one end of the stair street to the other, at the world's
 * heights (the ground's own, as the street's strips are), so it rises with the hill whatever the town's grading did.
 */
import { publicStair } from "../../sim/town/steps/entries.js";
import { contactStrip, withContact } from "./contactShade.js";
import type { Rgb, Vec3 } from "./meshBuilder.js";
import { withMat } from "./materials.js";
import { CURB, SIDEWALK, FLAG_POLE } from "./palette.js";
import type { Sink, TownGround } from "./townTypes.js";

export { STAIR_RISE as STEP_RISE, STAIR_RUN as STEP_RUN } from "../../sim/town/steps/entries.js";
/** The handrail: its height over a tread, the post's and rail's thickness (half), and how far outside the steps' edge it stands, metres. */
export const RAIL_HEIGHT = 0.95;
export const RAIL_THICK = 0.04;
export const RAIL_OUT = 0.12;
/** A tread stands this far down below its top, so it never floats over a dip in the ground, metres. */
const FOOTING = 0.6;

const TREAD: Rgb = SIDEWALK;
const RISER: Rgb = CURB;

/** How deep the dark is on a tread where it meets the riser of the next one up, and at that riser's foot (`contactShade.ts`). */
const TREAD_DARK = 0.9;
const RISER_DARK = 0.6;

export function stairGeometry(g: TownGround, sink: Sink, shade?: Sink): void {
  const { plan } = g;
  for (const st of plan.streets) {
    if (st.kind !== "stair") continue;
    const flight = publicStair(g, st);
    if (flight === null) continue;
    const { ax, az, ux, uz, length: len, half, run, rise, tops } = flight;
    const ha = g.heightAt(ax, az);
    const n = tops.length;
    tops.forEach((top, i) => {
      const cx = ax + ux * (i + 0.5) * run;
      const cz = az + uz * (i + 0.5) * run;
      const sinkAt = sink(cx, cz);
      withMat("concrete", () => sinkAt.box(cx, cz, top - FOOTING, ux, uz, run / 2, half, FOOTING, RISER, TREAD));
    });
    // The dark where each tread meets the riser of the next one up: on the lower tread along the crease, and up the foot of the riser.
    const up: Vec3 = [0, 1, 0];
    for (let i = 0; i + 1 < n; i++) {
      const lo = tops[i] as number;
      const hi = tops[i + 1] as number;
      if (Math.abs(hi - lo) < 0.03) continue;
      // The crease is at the treads' shared edge; the lower tread lies toward a (the flight climbs to b) or toward b.
      const s = (i + 1) * run;
      const sgn = hi > lo ? -1 : 1;
      const y = Math.min(lo, hi);
      const p = (side: number): Vec3 => [ax + ux * s - uz * half * side, y, az + uz * s + ux * half * side];
      const away: Vec3 = [ux * sgn, 0, uz * sgn];
      withContact(shade?.(ax + ux * s, az + uz * s), () => {
        contactStrip(p(-1), p(1), away, up, Math.min(0.55, run * 0.9), TREAD_DARK, 0.2);
        contactStrip(p(-1), p(1), up, away, Math.abs(hi - lo) * 0.9, RISER_DARK, 0.2);
      });
    }
    // The handrails, one down each side: a post every few treads and a rail along their tops.
    const side = { x: -uz, z: ux };
    const posts = Math.max(2, Math.ceil(len / 2.4));
    for (const k of [-1, 1]) {
      let prev: { x: number; z: number; y: number } | null = null;
      for (let p = 0; p <= posts; p++) {
        const s = (len * p) / posts;
        const x = ax + ux * s + side.x * k * (half + RAIL_OUT);
        const z = az + uz * s + side.z * k * (half + RAIL_OUT);
        const i = Math.min(n - 1, Math.floor(s / run));
        const base = ha + (rise * (i + 1)) / n;
        withMat("steel", () => sink(x, z).box(x, z, base, ux, uz, RAIL_THICK, RAIL_THICK, RAIL_HEIGHT, FLAG_POLE, FLAG_POLE));
        const y = base + RAIL_HEIGHT;
        if (prev !== null) {
          // The rail: a thin board from post to post, tilted with the flight (a poly through the two tops).
          const t = RAIL_THICK;
          const pv = prev;
          withMat("steel", () => sink(x, z).quad([pv.x + side.x * t, pv.y, pv.z + side.z * t], [x + side.x * t, y, z + side.z * t], [x - side.x * t, y, z - side.z * t], [pv.x - side.x * t, pv.y, pv.z - side.z * t], [0, 1, 0], FLAG_POLE, "steel", { back: true }));
        }
        prev = { x, z, y };
      }
    }
  }
}
