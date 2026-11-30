/**
 * The level pads of the working bank: the terminal's yard and the mill's site are graded flat, as a port's are, each to one height over its polygon and falling back to the
 * ground beyond over `PAD_BANK` metres (the quay wall's own width, `fill.ts`). On the bank away from the road inland the made ground has no plane under it (the valley's flats
 * are the ground, 3 to 9 m over the sea rising a percent or two): a pad is what the plan's yard and mill block stand on level, a cut into the flats on the landward side
 * and, at the quay, the made ground's own fill.
 *
 * A pad is read off the plan: a block of the company's plat with no cell of its own that is the terminal's yard (a `waterfront` block on the bank that is not the road's) or
 * the mill's site (`mill`); its height is the mean of the valley's own ground over its polygon, held between `PAD_LEAST` and `PAD_MOST` above the quay's height. The window
 * is `fill.ts`'s (the product, over a convex polygon's edges, of a smooth step of the signed distance to the edge), so its gradient is exact.
 *
 * Simulation code: `+ - * /`, `floor`, `min`, `max`, `sqrt`, `abs` only.
 */
import { COVE_Z } from "@csarkosh/engine/sim/olympic";
import { FILL, fillWindowIntoFull, QUAY_BANK, type FillArea } from "./fill.js";
import { orient } from "./geom.js";
import { QUAY_HEIGHT } from "./levels.js";
import { siteGround } from "./siteGround.js";
import type { TownSite } from "./site.js";
import type { TownPlan } from "./types.js";

/** The pad's bank at its edge: the fill's own width, metres. */
export const PAD_BANK = QUAY_BANK;
/** A pad stands at least this far over the quay's height and at most this far, metres: the yard sits on the quay's level, where the flats under it rise to meet the fill behind the wall. */
export const PAD_LEAST = 0.3;
export const PAD_MOST = 2;
/** The samples of the mean height are laid every this many metres over the polygon's box. */
export const PAD_SAMPLE = 20;

export const PADS_TUNABLES: Readonly<Record<string, number>> = { PAD_BANK, PAD_LEAST, PAD_MOST, PAD_SAMPLE };

/** A level pad: a convex counter-clockwise polygon of the site's frame, the height its top stands at (the world's, the sea 0), and the one-polygon area the window is read through. */
export type Pad = { readonly polygon: FillArea["polygon"]; readonly h: number; readonly areas: readonly FillArea[]; readonly box: { readonly x0: number; readonly z0: number; readonly x1: number; readonly z1: number } };

/** Where `padWindowInto` leaves its answer: the pad's weight and its partials. Read at once, before any other call. */
export const PAD_AT = { v: 0, dx: 0, dz: 0 };

/** The pad's weight at a point of the site's frame (0 to 1 with its partials), left in `PAD_AT`. */
export function padWindowInto(pad: Pad, xf: number, zr: number): void {
  if (xf < pad.box.x0 || xf > pad.box.x1 || zr < pad.box.z0 || zr > pad.box.z1) {
    PAD_AT.v = 0;
    PAD_AT.dx = 0;
    PAD_AT.dz = 0;
    return;
  }
  fillWindowIntoFull(pad.areas, xf, zr);
  PAD_AT.v = FILL.v;
  PAD_AT.dx = FILL.dx;
  PAD_AT.dz = FILL.dz;
}

const PADS = new WeakMap<TownPlan, readonly Pad[]>();

/** The pads of a plan on its site (none where the site has no estuary), made once. */
export function padsOf(seed: number, plan: TownPlan, site: TownSite): readonly Pad[] {
  const hit = PADS.get(plan);
  if (hit !== undefined) return hit;
  const est = site.estuary;
  const out: Pad[] = [];
  if (est !== undefined) {
    for (const b of plan.blocks) {
      if (b.cell !== null || b.plat !== "company") continue;
      let cz = 0;
      for (const p of b.polygon) cz += p.z / b.polygon.length;
      const onRoadBank = (cz - est.axisZ) * est.road.side > 0;
      if (!(b.district === "mill" || (b.district === "waterfront" && !onRoadBank))) continue;
      const polygon = orient(b.polygon);
      let x0 = Infinity;
      let z0 = Infinity;
      let x1 = -Infinity;
      let z1 = -Infinity;
      for (const p of polygon) {
        x0 = Math.min(x0, p.x);
        z0 = Math.min(z0, p.z);
        x1 = Math.max(x1, p.x);
        z1 = Math.max(z1, p.z);
      }
      let sum = 0;
      let n = 0;
      for (let x = x0 + PAD_SAMPLE / 2; x < x1; x += PAD_SAMPLE) {
        for (let z = z0 + PAD_SAMPLE / 2; z < z1; z += PAD_SAMPLE) {
          sum += siteGround(seed, site.anchor.x + x, COVE_Z + z).h;
          n++;
        }
      }
      const mean = n > 0 ? sum / n : QUAY_HEIGHT;
      const h = Math.max(QUAY_HEIGHT + PAD_LEAST, Math.min(QUAY_HEIGHT + PAD_MOST, mean));
      out.push({ polygon, h, areas: [{ polygon }], box: { x0: x0 - PAD_BANK, z0: z0 - PAD_BANK, x1: x1 + PAD_BANK, z1: z1 + PAD_BANK } });
    }
  }
  PADS.set(plan, out);
  return out;
}
