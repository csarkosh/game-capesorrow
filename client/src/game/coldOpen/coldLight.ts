/**
 * The cold open's light: the town dark but for the sky, a third of the title's red windows, and home, washed whole in a soft white light.
 *
 * - **The town** (`COLD_WINDOWS`, the town's part's `windowLight`): the title's red (`TITLE_WINDOWS`) with the storefronts dark (`shops` 0:
 *   the rooms behind their glass and their lit signs, by their hours or with none, lit by the scene as a shut unit is; the glows the day
 *   alone lights, a vacant shop's paper, an office's blinds, a motel's windows, a pump; and the light their windows throw on the street),
 *   every other night light out (`others` 0: the street lamps' and the harbour's lenses, shown as unlit glass, and the light they throw,
 *   the porch lights, the boats' cabins); of the windows lit in play and the never-lit ones the title lights red, every one about the
 *   opening kept and the rest thinned to a third overall, and where none would be red in sight of her first look, the nearest windows
 *   across the street lit red (`coldWindows.ts`, and each town's own keep, `sceneRedFor` in `coldWorld.ts`).
 * - **Home's wash** (`homeWashOf`, the town's part's `wash`): the building the walk heads to (`home.ts`: a flat, or a house) in a box on the
 *   plan's own axes (`homeBox`: its footprint and `WASH_SIDE` about it for the eaves, or half the gap to a neighbour nearer than twice
 *   that (a flat in a row, its neighbour's wall against its own: none of the neighbour is washed), `WASH_FRONT` out over its door, porch
 *   and steps, from under its walls' base to over its roof), lit whole by the town's material (`shaders/townHomeWash.wgsl`): its walls and roof as if by a soft floodlight,
 *   its windows glowing white, the ground before it catching the spill. Its gains are eased by the eye's distance (`washGainsAt`): bright
 *   from `from` out, where the house must read through the rain as the one white thing in the town; down to `nearGain` and `nearWindows`
 *   by `near`, where the house fills the frame and a light over the look's halation threshold across it would swell into a ball of light.
 *   While the lens is narrowed (the opening's zoom on home), the windows keep their gains, so home's light never dims, and the walls are
 *   eased toward `ZOOM_WALLS` with the lens: a house framed as large as at the porch is not veiled in its own halation, and its windows read
 *   brighter than its walls. Every gain stays within the halation's bound as drawn (2.62 of its measure, past which its taps throw copies
 *   of a light), the zoom's narrowest lens included. Through the game's own lens the lens is no part of them.
 * - **The measuring call** (`homeLight`, through `coldDebug.ts`'s `light`): the wash's numbers read and set on the live scene.
 *
 * Its colour (`HOME_WASH`, a warm salmon, 1, 0.395, 0.39) is chosen for what the title's look makes of it (`client/test/coldOpen/coldLight.test.ts`,
 * by the engine's own arithmetic of the grade): the palette pulls every light toward the sky's teal, so a white source reaches the screen
 * cyan, faint ones most. A source this warm is pulled back to white: at every brightness the wash is drawn at, from the porch's to the far
 * one, its red, green and blue reach the screen within 0.055 of one another on a middling wall and the windows (0.03 at the porch), a soft
 * white, brighter the further it is. Its glow measure for the halation is its red over the rest (0.605). Near, a middling wall stays under the threshold; far, the windows reach
 * 2.62 at most, past which the blur's taps throw copies of a source this small.
 */
import { GAME_FOV } from "@csarkosh/engine/game/gameLens";
import type { GameLook } from "@csarkosh/engine/game/gameLook";
import { blurKernel, blurTaps } from "@csarkosh/engine/game/lite/postWgsl";
import { HALATION_KERNEL, HALATION_RATIO } from "@csarkosh/engine/game/postFrame";
import { glowParams } from "@csarkosh/engine/game/postParams";
import { exposureUnder } from "@csarkosh/engine/game/weather";
import { stepGround } from "../../sim/town/steps/field.js";
import { buildingLevels, roofHeights } from "../../sim/town/steps/levels.js";
import { TITLE_LOOK } from "../../titleLook.js";
import type { HomeWash } from "../town/townMaterial.js";
import type { townPartsWith } from "../town/townParts.js";
import { COLD_WINDOWS } from "./coldWindows.js";
import { sceneRedFor } from "./coldWorld.js";
import { homeFor } from "./home.js";
import { groundOpen, townSkyline, type Skyline } from "./skyline.js";
import { walkGround } from "../../sim/car/start.js";

export { COLD_WINDOWS };

/** The town's part as the cold open asks for it: its windows' light, the title's look, no people outside or in the rooms, and no arm loaded ahead (the scene shows none). */
export const COLD_TOWN: Parameters<typeof townPartsWith>[0] = { windowLight: COLD_WINDOWS, look: TITLE_LOOK, people: false, armsAhead: false };

/** The cold open's town part with home washed in light, its numbers held by `knob` (the game's one), and each town's own keep of its red windows (`sceneRedFor`). */
export function coldTown(knob: HomeLightKnob | null): Parameters<typeof townPartsWith>[0] {
  return { ...COLD_TOWN, wash: homeWashOf(knob), sceneKeep: (seed) => sceneRedFor(seed)?.keep ?? null };
}

/**
 * Home's wash as the measuring call reads and sets it: its colour (linear, before the grade); its walls' and roof's gain from `from` out
 * (`gain`) and from `near` in (`nearGain`); its windows' glow the same way (`windows`, `nearWindows`); `from` and `near`, metres from the eye.
 */
export type HomeLightValues = { r: number; g: number; b: number; gain: number; nearGain: number; windows: number; nearWindows: number; from: number; near: number };

/** Home's wash as the scene draws it: the colour the grade leaves white (the module's header), bright far, under the halation's threshold near. */
export const HOME_WASH: Readonly<HomeLightValues> = Object.freeze({ r: 1, g: 0.395, b: 0.39, gain: 5.3, nearGain: 1, windows: 3.95, nearWindows: 1.45, from: 200, near: 40 });

/** The box about the building: how far it stands out of the side and back walls (the eaves; less where a neighbour stands nearer), and out of the front (the door, the porch and its steps), metres. */
export const WASH_SIDE = 0.6;
export const WASH_FRONT = 4;
/** How far under the walls' base and over the roof's top it runs, metres (the chimney). */
export const WASH_UNDER = 0.5;
export const WASH_OVER = 1.5;

/** The wash's gains with the eye `distance` metres off: the far ones from `from` out, the near ones from `near` in, a smooth step of the distance between. */
export function washGainsAt(distance: number, v: Pick<HomeLightValues, "gain" | "nearGain" | "windows" | "nearWindows" | "from" | "near">): { walls: number; windows: number } {
  if (!(distance < v.from)) return { walls: v.gain, windows: v.windows };
  if (distance <= v.near) return { walls: v.nearGain, windows: v.nearWindows };
  const u = (distance - v.near) / (v.from - v.near);
  const s = u * u * (3 - 2 * u);
  return { walls: v.nearGain + (v.gain - v.nearGain) * s, windows: v.nearWindows + (v.windows - v.nearWindows) * s };
}

/** The walls' gain the zoom eases toward at its narrowest: a middling wall then 0.78 of the halation's measure, the windows over it. */
export const ZOOM_WALLS = 1.75;

/** The lens by which the walls are eased all the way to `ZOOM_WALLS` (radians): the zoom's on a flat 90 m off; a farther home's zoom, narrower, is past it. */
export const ZOOM_WALLS_LENS = 0.45;

/**
 * The walls' gain through a lens `fov`: `walls` through the game's own and any wider; narrower, eased toward `ZOOM_WALLS` by the share of
 * the way the lens has gone from the game's to `ZOOM_WALLS_LENS`, all of it there and past it (down to the zoom's narrowest, `ZOOM.lens`
 * in `barExit.ts`); never raised.
 */
export function zoomWalls(walls: number, fov: number): number {
  if (!(walls > ZOOM_WALLS) || !(fov < GAME_FOV)) return walls;
  const s = Math.min(1, (GAME_FOV - fov) / (GAME_FOV - ZOOM_WALLS_LENS));
  return walls + (ZOOM_WALLS - walls) * s;
}

/** The house's box, as the wash is told it. */
export type WashBox = Pick<HomeWash, "cx" | "cz" | "tx" | "tz" | "halfT" | "halfN" | "y0" | "y1">;

const BOXES = new Map<number, WashBox | null>();

/** The box about a world seed's home (the module's header); null in a town with none. */
export function homeBox(seed: number): WashBox | null {
  if (BOXES.has(seed)) return BOXES.get(seed) ?? null;
  const box = boxOf(seed);
  BOXES.set(seed, box);
  return box;
}

function boxOf(seed: number): WashBox | null {
  const home = homeFor(seed);
  if (home === null) return null;
  const g = stepGround(seed);
  const b = g.plan.buildings[home.building];
  if (b === undefined) return null;
  const lv = buildingLevels(g, b);
  const sky = townSkyline(seed, walkGround(seed));
  // How far the box reaches out of each wall, in the order of `lv.sides`: `WASH_FRONT` out of the front, `WASH_SIDE` out of the rest, or
  // half the gap to a neighbour standing nearer (a flat in a row: its neighbour's wall stands on its own).
  const out = lv.sides.map((side, i) => (i === lv.frontAt ? WASH_FRONT : Math.min(WASH_SIDE, gapOut(sky, lv.corner(side[0], side[1]), lv.corner(side[2], side[3]), side[4], side[5]) / 2)));
  // The sides' normals are +u, -u, +v, -v.
  const [pu, nu, pv, nv] = out as [number, number, number, number];
  const du = (pu - nu) / 2;
  const dv = (pv - nv) / 2;
  return {
    cx: lv.f.cx + lv.f.ux * du + lv.f.vx * dv,
    cz: lv.f.cz + lv.f.uz * du + lv.f.vz * dv,
    tx: lv.f.ux,
    tz: lv.f.uz,
    halfT: lv.f.hu + (pu + nu) / 2,
    halfN: lv.f.hv + (pv + nv) / 2,
    y0: lv.baseY - WASH_UNDER,
    y1: roofHeights(b, lv).H + WASH_OVER,
  };
}

/** The step the gap out of a wall is measured in, metres. */
const GAP_STEP = 0.05;

/**
 * How far out of a wall (from `a` to `c`, its way out `nx`, `nz`) the ground stays clear of every other building's footprint along it, to a
 * `GAP_STEP` under the first that stands there; twice `WASH_SIDE` where none stands within it.
 */
function gapOut(sky: Skyline, a: readonly [number, number], c: readonly [number, number], nx: number, nz: number): number {
  for (let d = GAP_STEP; d <= 2 * WASH_SIDE + 1e-9; d += GAP_STEP) {
    for (let k = 0; k <= 10; k++) {
      const s = 0.02 + 0.96 * (k / 10);
      const x = a[0] + (c[0] - a[0]) * s + nx * d;
      const z = a[1] + (c[1] - a[1]) * s + nz * d;
      if (!groundOpen(sky, x, z, 0.01)) return d - GAP_STEP;
    }
  }
  return 2 * WASH_SIDE;
}

/**
 * The measuring call's hold on home's wash (`homeLight`): the values in force, read by the wash each frame, so a value set is drawn from the
 * next; the gains drawn on the latest frame (written in place); and the look's halation as the wash is weighed against it. One per game.
 */
export type HomeLightKnob = {
  values: HomeLightValues;
  readonly drawn: { walls: number; windows: number };
  /** The look's halation: its threshold, its warm term, the exposure and its taps' step in drawn pixels. */
  readonly halation: { threshold: number; warm: number; exposure: number; tapStep: number };
};

/** What the measuring call answers: the values in force, the halation's threshold as a gain of the colour, its taps' step, and the gains drawn now. */
export type HomeLightRead = HomeLightValues & { thresholdGain: number; tapStep: number; drawnGain: number; drawnWindows: number };

/** A knob at the scene's own values, weighed against `look`'s halation as the engine draws it (`postChain.ts`, `postWgsl.ts`). */
export function homeLightKnob(look: GameLook): HomeLightKnob {
  const glow = glowParams(look.glow, look.weather.mist);
  const reads = blurTaps(blurKernel(HALATION_KERNEL)).offsets.filter((o) => o > 0).sort((a, b) => a - b);
  const tapStep = (((reads[reads.length - 1] as number) - (reads[0] as number)) / (reads.length - 1)) * (glow.radius / HALATION_RATIO);
  return {
    values: { ...HOME_WASH },
    drawn: { walls: HOME_WASH.gain, windows: HOME_WASH.windows },
    halation: { threshold: glow.threshold, warm: glow.warm, exposure: exposureUnder(look.weather, 0) * look.exposure, tapStep },
  };
}

/** The halation's threshold as a gain of a colour: its threshold over the colour's glow measure (its luminance, or its red over the rest by the warm term) times the exposure. */
function thresholdGainOf(knob: HomeLightKnob, v: HomeLightValues): number {
  const h = knob.halation;
  const measure = Math.max(0.2126 * v.r + 0.7152 * v.g + 0.0722 * v.b, h.warm * Math.max(v.r - Math.max(v.g, v.b), 0));
  return measure > 0 ? h.threshold / (measure * h.exposure) : Infinity;
}

/**
 * The measuring call: with no `set`, the values in force; with one, any of its nine finite numbers accepted (a colour channel and the four
 * gains 0 or more, `from` over 0, `near` 0 or more and nearer than `from`; anything else left as it was), and the values then in force.
 */
export function homeLight(knob: HomeLightKnob, set?: Partial<HomeLightValues>): HomeLightRead {
  if (set !== undefined && set !== null) {
    const next = { ...knob.values };
    const accept = (key: keyof HomeLightValues, ok: (v: number) => boolean): void => {
      const v = (set as Record<string, unknown>)[key];
      if (typeof v === "number" && Number.isFinite(v) && ok(v)) next[key] = v;
    };
    for (const key of ["r", "g", "b", "gain", "nearGain", "windows", "nearWindows"] as const) accept(key, (v) => v >= 0);
    accept("from", (v) => v > 0);
    accept("near", (v) => v >= 0);
    if (next.near >= next.from) next.near = knob.values.near < next.from ? knob.values.near : 0;
    knob.values = next;
  }
  const v = knob.values;
  return { ...v, thresholdGain: thresholdGainOf(knob, v), tapStep: knob.halation.tapStep, drawnGain: knob.drawn.walls, drawnWindows: knob.drawn.windows };
}

/**
 * Home's wash as the town's part reads it each frame (`townPartsWith`'s `wash`): the box about the home of the world's seed, the colour in
 * force, and the gains at the eye's distance from the box's middle; while the frame's lens (`fov`) is narrower than the game's own, the
 * walls eased toward `ZOOM_WALLS` by the share of the way the lens has gone to `ZOOM_WALLS_LENS` (`zoomWalls`), the windows as they are.
 * Null in a town with no home.
 * One record, written in place each call. With a knob, its values (as the measuring call last set them), and the gains drawn written back.
 */
export function homeWashOf(knob: HomeLightKnob | null): (seed: number, x: number, y: number, z: number, fov: number) => HomeWash | null {
  const out = { cx: 0, cz: 0, tx: 1, tz: 0, halfT: 0, halfN: 0, y0: 0, y1: 0, r: 0, g: 0, b: 0, walls: 0, windows: 0 };
  return (seed, x, y, z, fov) => {
    const box = homeBox(seed);
    if (box === null) return null;
    const v = knob?.values ?? HOME_WASH;
    const far = washGainsAt(Math.hypot(x - box.cx, y - (box.y0 + box.y1) / 2, z - box.cz), v);
    const gains = { walls: zoomWalls(far.walls, fov), windows: far.windows };
    if (knob !== null) {
      knob.drawn.walls = gains.walls;
      knob.drawn.windows = gains.windows;
    }
    Object.assign(out, box);
    out.r = v.r;
    out.g = v.g;
    out.b = v.b;
    out.walls = gains.walls;
    out.windows = gains.windows;
    return out;
  };
}
