/**
 * The level pads of the working bank: the terminal's yard and the mill's site are graded flat, as a port's are, each to one height over its rectangle and falling back to the
 * ground beyond over `PAD_BANK` metres (the quay wall's own width, `fill.ts`). On the bank away from the road inland the made ground has no plane under it (the valley's flats
 * are the ground, 3 to 9 m over the sea rising a percent or two): a pad is what the port's yard, mill and tanks stand on level, a cut into the flats on the landward side
 * and, at the quay, the made ground's own fill.
 *
 * THE ONE SOURCE OF TRUTH for a pad's rectangle and level is the plan's own record, `plan.harbour.pads` (`port/estuary/harbour.ts`: the terminal's yard from the berth's line to the yard's
 * far edge at the quay's height, so that the apron, the berth's fill and the yard are one level; the mill's block box at the mean of the site's grid there, held no lower
 * than the quay). The ground reads that record and never works a level or a rectangle out again; the drawing of the port reads the same record. The window is `fill.ts`'s (the product, over a
 * convex polygon's edges, of a smooth step of the signed distance to the edge), so its gradient is exact.
 *
 * Simulation code: `+ - * /`, `floor`, `min`, `max`, `sqrt`, `abs` only.
 */
import { FILL_R, fillWindowIntoFull, QUAY_BANK, type FillArea } from "./fill.js";
import type { TownPlan } from "./types.js";
import { regs, readView } from "./regs.js";
import type { R3 } from "./regs.js";

/** The pad's bank at its edge: the fill's own width, metres. */
export const PAD_BANK = QUAY_BANK;

export const PADS_TUNABLES: Readonly<Record<string, number>> = { PAD_BANK };

/** A level pad: a convex counter-clockwise polygon of the site's frame, the height its top stands at (the world's, the sea 0), and the one-polygon area the window is read through. */
export type Pad = { readonly polygon: FillArea["polygon"]; readonly h: number; readonly areas: readonly FillArea[]; readonly box: { readonly x0: number; readonly z0: number; readonly x1: number; readonly z1: number } };

/** Where `padWindowInto` leaves its answer: the pad's weight and its partials. Read at once, before any other call. */
export const PAD_AT_R = regs<R3>(3);
/** `PAD_AT` by name, read only: for what reads it once (a test). The code that makes and reads it by the thousand reads `PAD_AT_R`. */
export const PAD_AT = readView(PAD_AT_R, ["v", "dx", "dz"] as const);

/** The pad's weight at a point of the site's frame (0 to 1 with its partials), left in `PAD_AT`. */
export function padWindowInto(pad: Pad, xf: number, zr: number): void {
  if (xf < pad.box.x0 || xf > pad.box.x1 || zr < pad.box.z0 || zr > pad.box.z1) {
    PAD_AT_R[0] = 0;
    PAD_AT_R[1] = 0;
    PAD_AT_R[2] = 0;
    return;
  }
  fillWindowIntoFull(pad.areas, xf, zr);
  PAD_AT_R[0] = FILL_R[0];
  PAD_AT_R[1] = FILL_R[1];
  PAD_AT_R[2] = FILL_R[2];
}

const PADS = new WeakMap<TownPlan, readonly Pad[]>();

/** The pads of a plan (none where the harbour records none: the open coast's), made once from `plan.harbour.pads`, each rectangle as the counter-clockwise polygon the window reads. */
export function padsOf(plan: TownPlan): readonly Pad[] {
  const hit = PADS.get(plan);
  if (hit !== undefined) return hit;
  const out: Pad[] = [];
  for (const r of plan.harbour.pads) {
    // (The tank farm's pad is a record for the drawing and the map: its box stands at the highway's junction, where the engine's embankment and the estuary's windows hold the ground, and the tanks stand on it as it is.)
    if (r.use === "tank farm") continue;
    const polygon = [
      { x: r.x0, z: r.z0 },
      { x: r.x1, z: r.z0 },
      { x: r.x1, z: r.z1 },
      { x: r.x0, z: r.z1 },
    ];
    out.push({ polygon, h: r.level, areas: [{ polygon }], box: { x0: r.x0 - PAD_BANK, z0: r.z0 - PAD_BANK, x1: r.x1 + PAD_BANK, z1: r.z1 + PAD_BANK } });
  }
  PADS.set(plan, out);
  return out;
}
