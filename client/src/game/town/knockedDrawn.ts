/**
 * What the screen has to knock down, as one list for `stepKnocked` (`knocked.ts`): the simulation's knockables (`sim/town/knockables.ts`), each fence panel's box as far as what is
 * drawn for it reaches (`fenceGeometry.ts`, `panelFits`), and after them the leaves of the gates the town draws (`props/fenceGates.ts`), one box each. The simulation's list is not
 * changed: the leaves' ids come after its last, and a leaf stops and slows no car (`sim/car/knock.ts` reads the simulation's list alone); the screen lets a car's body that
 * touches a leaf lay it down.
 */
import { fencePanels, knockGrid, knockableAt, knockablesFor, type Knockable } from "../../sim/town/knockables.js";
import { planFor } from "../../sim/town/planFor.js";
import { siteFor } from "../../sim/town/siteFor.js";
import type { DrawnKnockables, Fit } from "./knocked.js";
import { panelFits } from "./props/fenceGeometry.js";
import { drawnGates } from "./props/fenceGates.js";

const MADE = new Map<number, DrawnKnockables>();

/** The knockables of a world seed's town as the screen has them, made once. */
export function drawnKnockablesFor(worldSeed: number): DrawnKnockables {
  let made = MADE.get(worldSeed);
  if (made === undefined) {
    const base = knockablesFor(worldSeed).list;
    const plan = planFor(worldSeed);
    const { anchor } = siteFor(worldSeed);
    const fit = new Map<number, Fit>();
    // The fences' panels are the list's last, a run's panels in order (`knockablesOf`): their fits are made in the same order.
    let total = 0;
    for (const f of plan.props.fences) total += fencePanels(f).length;
    let id = base.length - total;
    for (const f of plan.props.fences) for (const w of panelFits(f)) fit.set(id++, { hu: w.hu, hv: w.hv, exact: false });
    const list: Knockable[] = [...base];
    for (const leaf of drawnGates(plan, anchor)) {
      list.push(knockableAt(list.length, "fence", leaf.cx, leaf.cz, { ux: leaf.ux, uz: leaf.uz, hu: leaf.hu, hv: leaf.hv }));
      fit.set(list.length - 1, { hu: leaf.hu, hv: leaf.hv, exact: true });
    }
    made = { ...knockGrid(list), fit };
    MADE.set(worldSeed, made);
  }
  return made;
}
