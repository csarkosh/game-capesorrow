/**
 * The forest camp as bars in the field's own vocabulary (`sim/town/steps/field.ts`): each standing tent (states 0, 1 and 3) as one bar over its footprint, each log seat and the stump as a bar, the fire ring as a bar of 0.5 m half
 * size, and each standing pole (the tarp's two, the line's two, an upright lantern's) as a post. No stands: the camp has no floor to stand on. A chair, a cooler, a backpack, a bedroll, a sleeping bag, a collapsed tent and
 * anything tipped over are not solid, so a walker goes over them (the field's rule holds a hull off a bar, and nothing else). Handed to the field through the forest's door by `cabinSteps.ts`'s `forestStepsNear`.
 *
 * Simulation code: `+ - * /` only.
 */
import { HULL_RADIUS } from "../town/hull.js";
import type { Bar, Steps } from "../town/steps/field.js";
import { LOG_LENGTH, LOG_THICK, TARP_DEEP, TARP_WIDE, type CampPlan } from "./camp.js";

/** A pole's half size, a stump's and the fire ring's half sizes, metres. */
const POLE = 0.05;
const STUMP = 0.2;
const FIRE = 0.5;

/** The steps of one camp. */
export function campSteps(p: CampPlan): Steps {
  const wx = (s: number, f: number): number => p.x - p.fz * s + p.fx * f;
  const wz = (s: number, f: number): number => p.z + p.fx * s + p.fz * f;
  const bars: Bar[] = [];
  const post = (x: number, z: number): void => {
    bars.push({ cx: x, cz: z, ux: p.fx, uz: p.fz, hu: POLE, hv: POLE, radius: HULL_RADIUS });
  };
  for (const t of p.tents) {
    if (t.state === 2) continue;
    bars.push({ cx: wx(t.s, t.f), cz: wz(t.s, t.f), ux: t.ax, uz: t.az, hu: t.length / 2, hv: t.width / 2, radius: HULL_RADIUS });
  }
  bars.push({ cx: wx(p.fire.s, p.fire.f), cz: wz(p.fire.s, p.fire.f), ux: p.fx, uz: p.fz, hu: FIRE, hv: FIRE, radius: HULL_RADIUS });
  for (const t of p.things) {
    if (t.kind === 1) bars.push({ cx: wx(t.s, t.f), cz: wz(t.s, t.f), ux: -t.az, uz: t.ax, hu: LOG_LENGTH / 2, hv: LOG_THICK / 2, radius: HULL_RADIUS });
    else if (t.kind === 5) bars.push({ cx: wx(t.s, t.f), cz: wz(t.s, t.f), ux: p.fx, uz: p.fz, hu: STUMP, hv: STUMP, radius: HULL_RADIUS });
    else if (t.kind === 4 && !t.tipped) post(wx(t.s, t.f), wz(t.s, t.f));
  }
  if (p.tarp !== null) {
    const q = p.tarp;
    const cx = wx(q.s, q.f);
    const cz = wz(q.s, q.f);
    // The high edge (+axis) on two poles at its ends, across the axis by the world direction (-az, ax).
    for (const sv of [-1, 1]) post(cx + q.ax * (TARP_DEEP / 2) - q.az * sv * (TARP_WIDE / 2), cz + q.az * (TARP_DEEP / 2) + q.ax * sv * (TARP_WIDE / 2));
  }
  if (p.line !== null) {
    post(wx(p.line.s0, p.line.f0), wz(p.line.s0, p.line.f0));
    post(wx(p.line.s1, p.line.f1), wz(p.line.s1, p.line.f1));
  }
  return { stands: [], bars };
}
