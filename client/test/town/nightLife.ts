/** Shared by the night life's tests: the units of a plan that stand on the front street or in the downtown, and which of them are open at an hour. */
import { isOpen, unitHours } from "../../src/game/town/hours.js";
import { segDist } from "../../src/sim/town/geom.js";
import { frontStreetOf } from "../../src/sim/town/port/frontStreet.js";
import type { Building, BuildingUse, Trade, TownPlan, Unit } from "../../src/sim/town/types.js";

/** The trades a night out is spent in. */
export const EVENING: readonly Trade[] = ["tavern", "restaurant", "diner", "pizza and burgers", "movie theater"];

export type PlanUnit = { readonly b: Building; readonly use: BuildingUse; readonly unit: Unit };

/** How far a unit's door may stand from the front street's centre line and still be on it, metres (the road's half, the walk and the shop's own front). */
export const ON_FRONT = 12;

/** Every unit of the plan with a building, in plan order. */
export function allUnits(plan: TownPlan): PlanUnit[] {
  const out: PlanUnit[] = [];
  for (const use of plan.uses) {
    const b = plan.buildings[use.building];
    if (b === undefined || use.frame === null) continue;
    for (const unit of use.units) out.push({ b, use, unit });
  }
  return out;
}

/** The units whose door is within `ON_FRONT` of the front street. */
export function frontUnits(plan: TownPlan): PlanUnit[] {
  const st = frontStreetOf(plan);
  if (st === null) return [];
  return allUnits(plan).filter(({ use, unit }) => {
    const f = use.frame!;
    const p = { x: f.origin.x + f.t.x * unit.door.s, z: f.origin.z + f.t.z * unit.door.s };
    return segDist(p, st.a, st.b) <= ON_FRONT;
  });
}

/** The units of the downtown's blocks. */
export function downtownUnits(plan: TownPlan): PlanUnit[] {
  return allUnits(plan).filter(({ b }) => b.lot >= 0 && plan.downtown.includes(plan.lots[b.lot]!.block));
}

/** Whether a unit is open (in the plan's own sense and by its hours) at `hour`. */
export function openAt(pu: PlanUnit, hour: number): boolean {
  if (pu.unit.state !== "open") return false;
  const h = unitHours(pu.b, pu.unit);
  return h !== null && isOpen(h, hour);
}

export const isEvening = (pu: PlanUnit): boolean => pu.unit.tenant !== null && EVENING.includes(pu.unit.tenant.trade);
