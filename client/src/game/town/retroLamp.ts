/**
 * The player's one lamp (the car's headlights, or the torch on foot) as the town's retroreflectors see it (`townMaterial.ts`, `RETRO_CODE`): written into the
 * town's uniforms once a frame, from the lamp as the frame has placed it, and only when it has changed, so a lamp that is off costs nothing after the frame it
 * goes out.
 */
import { HEADLIGHT_STATE } from "../car/headlights.js";
import type { TownReady } from "./townMaterial.js";

/** A reflector's return at the headlights' strength, before the distance takes it (tuned by eye on the highway at night). */
export const RETRO_GAIN = 10;
/** The distance a return falls by, metres: full near, a half at this distance, a fifth at twice it. */
export const RETRO_NEAR = 70;
/** How far past the lamp's own cone a reflector still takes its light, radians: a lamp's spill reaches the roadside posts beside the car, which its cone's eased edge leaves dark. */
export const RETRO_SPILL = 0.3;
/** The least share of the headlights' return a dimmer lamp (the torch) gives. */
export const RETRO_LEAST = 0.3;

/** What the uniforms are written from: the lamp as the engine has it this frame. */
export type RetroLamp = {
  readonly on: boolean;
  readonly at: { readonly x: number; readonly y: number; readonly z: number; readonly dx: number; readonly dy: number; readonly dz: number; readonly angle: number };
  readonly intensity: number;
  readonly r: number;
  readonly g: number;
  readonly b: number;
};

/** The strength a lamp's return is given: the headlights' is `RETRO_GAIN`, a dimmer lamp's a share of it by its intensity, never under `RETRO_LEAST`; 0 while off. */
export function retroStrength(on: boolean, intensity: number): number {
  if (!on || !(intensity > 0)) return 0;
  return RETRO_GAIN * Math.min(1, Math.max(RETRO_LEAST, intensity / HEADLIGHT_STATE.intensity));
}

/** Writes the lamp into `retroP`, `retroD` and `retroC`. True when anything changed (the caller marks the materials' buffers dirty). */
export function writeRetro(ready: TownReady, lamp: RetroLamp): boolean {
  const p = ready.retroP as number[];
  const d = ready.retroD as number[];
  const c = ready.retroC as number[];
  const strength = retroStrength(lamp.on, lamp.intensity);
  if (strength === 0) {
    if (c[3] === 0) return false;
    c[3] = 0;
    return true;
  }
  const next = [lamp.at.x, lamp.at.y, lamp.at.z, RETRO_NEAR, lamp.at.dx, lamp.at.dy, lamp.at.dz, Math.cos(Math.min(lamp.at.angle / 2 + RETRO_SPILL, 1.5)), lamp.r, lamp.g, lamp.b, strength];
  let changed = false;
  for (let k = 0; k < 12; k++) {
    const row = k < 4 ? p : k < 8 ? d : c;
    if (row[k % 4] !== next[k]) {
      row[k % 4] = next[k] as number;
      changed = true;
    }
  }
  return changed;
}
