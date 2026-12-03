/**
 * The driver's gauges, as numbers: a tachometer and a speedometer in one panel at the bottom of the screen, where it
 * stands for each size of screen, and where each needle points. Pure: `gaugesDraw.ts` paints what this says.
 *
 * The panel is drawn in a frame of `PANEL_W` by `PANEL_H` units and scaled to its width on the screen. Each dial sweeps
 * three quarters of a turn, clockwise from its lower left to its lower right. The tachometer shows the simulated engine's
 * revolutions (`car.rpm`) with a red zone from `RED_RPM`; between them the gear stands over the selector's letters, P R N D S,
 * with S lit in Sport (`sportMode.ts`); the speedometer shows the car's real speed, in miles an hour on
 * a dial to 85 (as an American car of 1980 had, with its mark at 55) or in kilometres an hour on a dial to 140.
 */
import { RED_RPM } from "../../sim/car/tuning.js";
import { KMH, MPH, type SpeedUnit } from "../units.js";

/** The panel's own frame, and its dials' centres and radius in it. */
export const PANEL_W = 440, PANEL_H = 180;
export const TACH_X = 110, SPEED_X = 330, DIAL_Y = 97, DIAL_R = 68;
/**
 * The panel's outline: the hood over the instruments of the car the player drives, as the model has it from the driver's seat (`vehicle.sedan_a`). It is
 * wide and flat on top under a padded lip, and its sides lean in toward the foot. `HOOD` is the padding's edge and `WELL` the well the dials sit in, each
 * as its left edge at the top and at the foot, its top and its foot, and the radius of its corners, in the panel's frame; the right side is the left's mirror.
 */
export type Outline = { readonly topIn: number; readonly footIn: number; readonly top: number; readonly foot: number; readonly round: number };
export const HOOD: Outline = { topIn: 2, footIn: 32, top: 2, foot: 178, round: 15 };
export const WELL: Outline = { topIn: 15, footIn: 41, top: 17, foot: 169, round: 11 };

/** An outline's four corners, clockwise from its top left. */
export function outlineCorners(o: Outline): readonly (readonly [number, number])[] {
  return [[o.topIn, o.top], [PANEL_W - o.topIn, o.top], [PANEL_W - o.footIn, o.foot], [o.footIn, o.foot]];
}

/** How far in from the panel's left edge an outline's side is at the height `y`. */
export function outlineIn(o: Outline, y: number): number {
  return o.topIn + (o.footIn - o.topIn) * (y - o.top) / (o.foot - o.top);
}

/** The most each dial shows: revolutions a minute, miles an hour, kilometres an hour. */
export const TACH_MOST = 6000, MPH_MOST = 85, KMH_MOST = 140;

/** What the gauges are told each frame. */
export type GaugeFeed = { rpm: number; gear: number; speed: number; /** Whether the driver has the car in Sport: the selector shows S. */ boost: boolean };
/** Where the panel stands, CSS pixels: its size, its left edge, and how far its foot is from the foot of the screen. */
export type GaugeLayout = { w: number; h: number; left: number; bottom: number };

/** What the foot of the screen already holds, CSS pixels: the stick and the buttons on the left, and the dash unit's box by the size of its map. */
export const LEFT_HELD = 168, MARGIN = 12, STICK_TOP = 160;
const NARROW = 520, LOW = 500;

/** The dash unit's box, from the right and the foot of the screen, for a screen `viewW` wide: the map's corner size with its bezel and margin (`minimap.ts`, `mapCss.ts`). */
export function dashBox(viewW: number): { w: number; h: number } {
  const size = viewW < NARROW ? 148 : 220;
  return { w: size + 16 + MARGIN, h: size + 36 + MARGIN };
}

/**
 * Where the panel stands on a screen of `viewW` by `viewH`: at the foot, in the middle, moved aside for the stick on the left and
 * the dash unit on the right (when it is `dashShown`); smaller on a phone; and raised over both where the foot has no room for it.
 */
export function gaugeLayout(viewW: number, viewH: number, dashShown: boolean): GaugeLayout {
  let w = viewW < NARROW ? 200 : viewH < LOW ? 240 : 300;
  const dash = dashBox(viewW);
  const right = dashShown ? viewW - dash.w - 8 : viewW - MARGIN;
  if (right - LEFT_HELD >= w) {
    const left = Math.min(Math.max(viewW / 2 - w / 2, LEFT_HELD), right - w);
    return { w, h: w * PANEL_H / PANEL_W, left, bottom: MARGIN };
  }
  w = Math.min(w, viewW - 2 * MARGIN);
  return { w, h: w * PANEL_H / PANEL_W, left: viewW / 2 - w / 2, bottom: (dashShown ? Math.max(dash.h, STICK_TOP) : STICK_TOP) + MARGIN };
}

/** The angle a dial's needle points at for a share of its scale (0 to 1), radians, measured as on paper: 225 degrees at nothing, minus 45 at all of it. */
export function needleAngle(share: number): number {
  return (225 - 270 * Math.min(Math.max(share, 0), 1)) * Math.PI / 180;
}

/** The point at `radius` from a dial's centre (`cx`, `DIAL_Y`) along the needle's direction for `share`, in the panel's frame (y down). */
export function dialPoint(cx: number, share: number, radius: number): { x: number; y: number } {
  const a = needleAngle(share);
  return { x: cx + Math.cos(a) * radius, y: DIAL_Y - Math.sin(a) * radius };
}

/** The number the speedometer shows for a speed in m/s (its size: backing reads as a speed too). */
export function shownSpeed(speed: number, unit: SpeedUnit): number {
  return Math.abs(speed) * (unit === "mph" ? MPH : KMH);
}

/** The share of the speedometer's scale for a speed in m/s. */
export function speedShare(speed: number, unit: SpeedUnit): number {
  return Math.min(shownSpeed(speed, unit) / (unit === "mph" ? MPH_MOST : KMH_MOST), 1);
}

/** The share of the tachometer's scale for the engine's revolutions, and where its red zone begins. */
export function rpmShare(rpm: number): number {
  return Math.min(Math.max(rpm, 0) / TACH_MOST, 1);
}
export const RED_SHARE = RED_RPM / TACH_MOST;

/** The numbers written round the speedometer, and the small ticks between them, as speeds in the dial's unit. */
export function speedMarks(unit: SpeedUnit): { most: number; numbers: number[]; ticks: number[]; mark: number | null } {
  const most = unit === "mph" ? MPH_MOST : KMH_MOST;
  const step = unit === "mph" ? 10 : 20;
  const numbers: number[] = [];
  const ticks: number[] = [];
  for (let v = step; v <= most; v += step) numbers.push(v);
  for (let v = 0; v <= most; v += step / 2) ticks.push(v);
  // The 55 every American speedometer of 1980 marked, by law; a dial in kilometres has none.
  return { most, numbers, ticks, mark: unit === "mph" ? 55 : null };
}

/** The selector's letters, in the order they stand: the car's own, with S for Sport (each gear held to the red line). */
export const SELECTOR: readonly string[] = ["P", "R", "N", "D", "S"];

/** The letter lit on the selector, and the gear shown over it: "R" and nothing in reverse; going forward the gear, with "D", or "S" in Sport. */
export function gearShown(gear: number, boost = false): { letter: "R" | "D" | "S"; number: string } {
  return gear < 1 ? { letter: "R", number: "" } : { letter: boost ? "S" : "D", number: String(gear) };
}

/** A value eased toward `target` over `dt` seconds with the time constant `tau`. */
export function eased(value: number, target: number, dt: number, tau: number): number {
  return target + (value - target) * Math.exp(-dt / tau);
}
