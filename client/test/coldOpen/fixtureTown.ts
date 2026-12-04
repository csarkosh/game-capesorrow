/**
 * A made town for the director's tests: a square grid of streets on flat ground at y = 0, with a block of one building between each four
 * streets, or with none. Small and exact, so a rule's test says what it means.
 */
import { STREET, type Seg } from "../../src/game/map/mapData.js";
import { buildGraph, type Graph } from "../../src/game/map/mapRoute.js";
import { directorTownOf } from "../../src/game/coldOpen/coldTown.js";
import type { DirectorTown, DirectorView } from "../../src/game/coldOpen/director.js";
import { skylineOf, type SkyBox, type Skyline } from "../../src/game/coldOpen/skyline.js";

/** The streets' spacing, how many there are each way, and the building's half side in a block (a 20 m way between blocks). */
export const PITCH = 80;
export const LINES = 9;
export const HALF = 30;
export const FLAT = { heightAt: () => 0 };

/** The grid's streets: along z at x = 0, 80 ... 640, and along x at the same z. */
export function gridGraph(): Graph {
  const end = PITCH * (LINES - 1);
  const segs: Seg[] = [];
  for (let i = 0; i < LINES; i++) {
    segs.push({ x0: i * PITCH, z0: 0, x1: i * PITCH, z1: end, w: 8, cls: STREET, name: `x${i}`, rw: 20 });
    segs.push({ x0: 0, z0: i * PITCH, x1: end, z1: i * PITCH, w: 8, cls: STREET, name: `z${i}`, rw: 20 });
  }
  return buildGraph(segs);
}

/** A block's building, `top` metres tall, in every block. */
export function blocks(top: number): SkyBox[] {
  const out: SkyBox[] = [];
  for (let i = 0; i < LINES - 1; i++) {
    for (let j = 0; j < LINES - 1; j++) out.push({ x: i * PITCH + PITCH / 2, z: j * PITCH + PITCH / 2, ux: 1, uz: 0, hu: HALF, hv: HALF, top });
  }
  return out;
}

export function fixtureTown(sky: Skyline = skylineOf(blocks(15))): DirectorTown {
  return directorTownOf(gridGraph(), sky, FLAT);
}

/** A view that sees only near one point (within `r` metres of it, more with the margin), or nothing; buildings are the town's to say. */
export function spotView(eye: { x: number; y: number; z: number }): DirectorView & { at: { x: number; z: number } | null } {
  const view = {
    eye,
    at: null as { x: number; z: number } | null,
    inFrame: (x: number, _y: number, z: number, margin: number) => view.at !== null && Math.hypot(x - view.at.x, z - view.at.z) < 8 + margin * 40,
  };
  return view;
}
