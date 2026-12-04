/**
 * The evening in a town's homes: which windows are lit, when, and in what light; and the porch light by a front door. Pure: no engine.
 *
 * By day no home's window glows from within (a lamp on at noon cannot be seen). In the evening each occupied home lights some of its
 * curtained and blinded windows, warm (most a warm white, a few cooler, now and then the blue of a television), each with its own night
 * code (`hours.ts`) from a hash of the building and the window: on between half an hour before dusk and two hours after, off between
 * about 21:00 and 01:00 (the household goes to bed), a few windows all night. The household decides how many: an old couple one
 * window, a family most of them; the window of the room a household lives in faces the street. A vacant, boarded or ruined house lights
 * none. A window the plan already calls lit is among the lit ones.
 *
 * The flats over the open shops of the downtown are homes too: the household above a shop that is open lights its windows as any home does, and keeps later hours (a bedtime between 22:00 and 02:00
 * in the downtown, where the evening is) than a house of the town's streets (`upperCodes`).
 *
 * A window that is not lit has the code `NEVER_CODE`: a pair whose off is before its on, which `nightShare` reads as dark at every hour,
 * so that its curtain or blind has no glow of its own at any hour (an unlit window would otherwise glow at night, as the exposure
 * follows the sky into the dark).
 */
import { hasPorch } from "../../sim/town/steps/entries.js";
import type { Building, BuildingUse, TownPlan, UpperUse, WindowTreatment } from "../../sim/town/types.js";
import { NIGHT_BASE, OFF_STEPS, ON_STEPS, UNTIL_DAWN, nightCode, nightShare } from "./hours.js";
import type { WindowLight } from "./townMaterial.js";
import { hash01, type Rgb } from "./meshBuilder.js";

/** The code of a window that is never lit. */
export const NEVER_CODE = nightCode(ON_STEPS - 1, 0);

/** The kinds of building people live in (the plan's `Building.kind`). Offices' and shops' upper windows are no home's. */
const HOME_KINDS: readonly Building["kind"][] = ["house", "apartment", "boarding house", "motel", "hotel"];

/** Whether people live here now: a home that is open (a vacant or ruined one has nobody to light a window). */
export function isHome(b: Building): boolean {
  return b.state === "open" && HOME_KINDS.includes(b.kind);
}

/** The downtown's bedtime steps: from 22:00 (step 8) to 02:00 (step 24). */
const LATE_FIRST = 8;
const LATE_STEPS = 17;
/** The share of a downtown household's eligible windows that are lit is no less than this: the evening is long there. */
const LATE_SHARE = 0.45;

/** The step of the first light of the evening a home's window may have, up to about two hours after dusk (half an hour before it is step 0). */
const ON_SPREAD = 30;
/** A household's bedtime is one of the quarter hours from 21:00 (step 4) to 01:00 (step 20). */
const BED_FIRST = 4;
const BED_STEPS = 17;

/** What a window's glass is told of the night: the code of its own light, or `NEVER_CODE`. */
export type WindowWindow = { readonly wall: "front" | "left" | "right"; readonly state: WindowTreatment };

/** The household's bedtime step in `hours.ts`'s off-steps (21:00 up to 01:00). */
export function bedStep(id: number, late = false): number {
  return late ? LATE_FIRST + Math.floor(hash01(id, 705) * LATE_STEPS) : BED_FIRST + Math.floor(hash01(id, 705) * BED_STEPS);
}

/**
 * The night code of each window of a home `id`, in order: the household decides how many are lit (an old couple one, a family most) and the
 * room they live in is on the street side; a window the plan calls lit is always among them. Windows that are no curtain's or blind's
 * (dark, boarded, broken) are never lit, except that a home none of whose street windows are lit takes its first dark one.
 */
export function windowCodes(id: number, ws: readonly WindowWindow[], late = false): number[] {
  const eligible = ws.map((w) => w.state === "curtained" || w.state === "blinds" || w.state === "lit");
  const front = ws.map((w, i) => (w.wall === "front" && eligible[i] === true ? i : -1)).filter((i) => i >= 0);
  const pool = front.length > 0 ? front : ws.map((_, i) => (eligible[i] === true ? i : -1)).filter((i) => i >= 0);
  // The living window: a street window if there is one (and, failing any, a dark street window is a curtained one).
  let living = pool.length > 0 ? (pool[Math.floor(hash01(id, 700) * pool.length) % pool.length] as number) : -1;
  if (living < 0) living = ws.findIndex((w) => w.wall === "front" && w.state === "dark");
  const h = hash01(id, 701);
  const share = h < 0.3 ? (late ? LATE_SHARE : 0) : h < 0.65 ? 0.45 : 0.8;
  return ws.map((w, i) => {
    const lit = i === living || w.state === "lit" || (eligible[i] === true && share > 0 && hash01(id * 31 + i, 702) < share);
    return lit ? litCode(id, i, late) : NEVER_CODE;
  });
}

/** The code of window `i` of household `id` once it is lit: its own time on, and off about the household's bedtime (a few all night: a sleeper's lamp, a television left on). */
function litCode(id: number, i: number, late = false): number {
  const on = Math.floor(hash01(id * 31 + i, 703) * ON_SPREAD);
  const first = late ? LATE_FIRST : BED_FIRST;
  const steps = late ? LATE_STEPS : BED_STEPS;
  const off = hash01(id * 31 + i, 704) < 0.06 ? UNTIL_DAWN : Math.max(first, Math.min(first + steps - 1, bedStep(id, late) + Math.floor(hash01(id * 31 + i, 706) * 5) - 2));
  return nightCode(on, off);
}

/**
 * The code of a window of a home that is not one of its drawn list (a side wall's window of an apartment house or a motel): lit by the household's share of its windows,
 * where the plan calls it lit or by its own hash, and never where nobody lives.
 */
export function looseWindowCode(b: Building, k: number, state: WindowTreatment): number {
  if (!isHome(b) || !(state === "curtained" || state === "blinds" || state === "lit")) return NEVER_CODE;
  const h = hash01(b.id, 701);
  const share = h < 0.3 ? 0.25 : h < 0.65 ? 0.45 : 0.8;
  return state === "lit" || hash01(b.id * 31 + k, 702) < share ? litCode(b.id, k) : NEVER_CODE;
}

/** A night code's on-step (`hours.ts`): the step of the evening its light comes on at, 0 up to `ON_STEPS - 1`. */
export function onStepOf(code: number): number {
  return Math.floor((code - NIGHT_BASE) / OFF_STEPS);
}

/**
 * Whether a scene that keeps the windows lit in play whose on-step is under `steps` (`WindowLight.litSteps`) keeps the window whose night
 * code is `code`. A home's window's on-step is its own hash (`litCode`, 0 to 29), so the windows kept are a scatter, `steps` in 30 of them:
 * the same set as the shader keeps (`shaders/townWindowLight.wgsl`) past the circle a scene keeps whole.
 */
export function litKept(code: number, steps: number): boolean {
  return onStepOf(code) < steps;
}

/** Whether a window whose night code is `code`, past any circle kept whole, is drawn in the film's colour by a scene lit by `w`: lit at the hour its lights are lit by (`hour`, else `w.lightsHour`), and kept. */
export function redInScene(code: number, w: WindowLight, hour: number = w.lightsHour ?? 18): boolean {
  return code !== NEVER_CODE && nightShare(code, hour) >= 0.5 && litKept(code, w.litSteps ?? ON_STEPS);
}

/** The top of `windowLight`'s glow: a night-coded surface with a glow above 0 and at most this is a lit window (`shaders/townWindowLight.wgsl`); every lens and porch light glows more. */
export const WINDOW_GLOW_MAX = 0.85;

/**
 * The colour and strength of a lit window's light: most a warm white, a few cooler, one now and then the blue of a television. It is the cloth's day colour too (`windowGeometry.ts`, `warmed`), so the
 * colours are kept as they were and the night pushes the warm ones to amber (`WINDOW_AMBER` in `townMaterial.ts`): a pale colour in the dark reads cream or cold once the night's grade has had it.
 */
export function windowLight(id: number, k: number): { colour: Rgb; glow: number } {
  const r = hash01(id * 17 + k, 707);
  const colour: Rgb = r < 0.07 ? [0.5, 0.64, 1] : r < 0.27 ? [0.88, 0.94, 1] : [1, 0.82, 0.55];
  return { colour, glow: 0.45 + 0.4 * hash01(id * 17 + k, 708) };
}

export { hasPorch };

/** A home's porch light by its front door: nearly every home that has no porch of its own has one (a home with a porch has none: the light would stand inside it), about half of all homes; from dusk until the household's bedtime, a few all night. Null for a home with none. */
export function porchCode(b: Building, use: BuildingUse | undefined): { code: number; side: 1 | -1 } | null {
  if (!isHome(b) || hash01(b.id, 710) >= 0.95 || use === undefined || use.door === null || hasPorch(b)) return null;
  // Not where a sign of the building hangs by the door (the light would lie in the sign's own plane).
  const door = use.door;
  if (use.signs.some((q) => q.place.wall === "front" && Math.abs(q.place.s - door.s) < 2.5)) return null;
  const off = hash01(b.id, 711) < 0.12 ? UNTIL_DAWN : bedStep(b.id);
  return { code: nightCode(6 + Math.floor(hash01(b.id, 712) * 8), off), side: hash01(b.id, 713) < 0.5 ? 1 : -1 };
}

/** How far from the door's edge the porch light stands along the wall, how high above the floor its lens is, and how far it stands out, metres. */
/** The glow of a porch light's lens (1 or more: a lens, dull grey glass by day; `townMaterial.ts`). */
export const PORCH_GLOW = 1.3;
export const PORCH = { beside: 0.32, height: 1.95, out: 0.12, range: 5, strength: 0.5, colour: [1, 0.78, 0.45] as Rgb };

/** Whether a building is of the downtown: its lot's block is one of the plan's downtown blocks. */
export function inDowntown(plan: TownPlan, b: Building): boolean {
  const lot = plan.lots[b.lot];
  return lot !== undefined && plan.downtown.includes(lot.block);
}

/** Whether a floor of flats or hotel rooms has a household that lights its windows: in a home as ever, and over a shop that is open (a vacant, shut or ruined building has nobody). Offices, store rooms and empty floors never. */
export function upperLit(b: Building, use: BuildingUse, up: UpperUse): boolean {
  if (up.use !== "apartments" && up.use !== "hotel rooms") return false;
  if (isHome(b)) return true;
  return b.state === "open" && use.units.some((u) => u.state === "open");
}

/** The night code of each window of a floor above the ground: its household's if it has one (late hours in the downtown), else never. */
export function upperCodes(b: Building, use: BuildingUse, up: UpperUse, late: boolean): number[] {
  return upperLit(b, use, up) ? windowCodes(b.id * 100 + up.storey, up.windows, late) : up.windows.map(() => NEVER_CODE);
}
