/**
 * The wall lamps of the working buildings drawn (`fixtures.ts` says which there are, where each hangs and when it burns): a small housing on the wall (or hung under a roof's slab) and under it the lens, a glow by the fixture's own
 * code, dull glass by day; a gas station's canopy has lit panels on its underside; a depot's waiting room and a Coast Guard station's watch room have a window that glows warm from within by its code; a post at the ramp's
 * head is a thin post with a head. Every dimension is authored. Called by `buildingParts.ts` for every building and adds only for the fixtures it has.
 */
import type { PartsIn } from "./buildingParts.js";
import { wat, wbox, wquad, type WallRef } from "./buildingKit.js";
import { standOff } from "./faceLedger.js";
import { fixturesOf, type Fixture } from "./fixtures.js";
import { withMat } from "./materials.js";
import type { Rgb, Vec3 } from "./meshBuilder.js";
import { BULB_SEED, SIGN_NIGHT_BASE } from "./hours.js";
import { LENS_GLOW } from "./props/lamps.js";

export const HALOED: readonly string[] = ["garage", "big-box store", "warehouse", "motel", "restaurant", "gas station"];
const HOUSING: Rgb = [0.14, 0.15, 0.16];
const HOUSING_TOP: Rgb = [0.2, 0.21, 0.22];
/** The canopy panel's glow (a diffuser: it reads lit by day as pale plastic). */
const PANEL_GLOW = 1.15;
/** A window's glow from within (below 1: lit only at night by its code). */
const WINDOW_GLOW = 0.9;
const WINDOW_COLOUR: Rgb = [0.95, 0.78, 0.5];

export function fixtureParts(i: PartsIn): void {
  const fixtures = fixturesOf(i.g, i.b);
  for (const fx of fixtures) {
    const w = i.refs[fx.wall];
    if (w === undefined || (i.blocked[fx.wall] === true && fx.at === undefined)) continue;
    const floor = fx.wall === i.frontAt ? i.frontFloorY : i.floorY;
    switch (fx.kind) {
      case "post": postLamp(i, fx); break;
      case "cupola": cupolaLamp(i, fx); break;
      case "window": litWindow(i, w, fx, floor); break;
      case "canopy": canopyPanel(i, w, fx, floor); break;
      default: wallLamp(i, w, fx, floor); halo(i, w, fx, floor); break;
    }
  }
}

/** A housing on the wall (or hung, where it stands further out than the wall's face reaches) and the lens under it. */
function wallLamp(i: PartsIn, w: WallRef, fx: Fixture, floor: number): void {
  const { out } = i;
  const y = floor + fx.y;
  const hang = fx.out > 0.5;
  const half = 0.16;
  const off0 = hang ? fx.out - 0.18 : 0;
  const off1 = hang ? fx.out + 0.18 : fx.out;
  const pa = wat(w, fx.s - half, 0, off1);
  const pb = wat(w, fx.s + half, 0, off1);
  const front = hang ? off1 : off1 + standOff(w.nx, w.nz, pa[0], pa[2], pb[0], pb[2], y, y + 0.22);
  withMat("painted", () => {
    wbox(out, w, fx.s - half, fx.s + half, y, y + 0.22, off0, front, HOUSING, HOUSING_TOP, false, "painted", hang);
    if (hang) {
      // A hung lamp has its short arm to the wall.
      wbox(out, w, fx.s - 0.03, fx.s + 0.03, y + 0.12, y + 0.18, 0.04, off0, HOUSING, HOUSING, false, "steel");
    }
    const yl = y - 0.02;
    const lo = hang ? off0 + 0.03 : 0.015;
    out.withHours(fx.code, () => out.withGlow(LENS_GLOW, () => out.poly([wat(w, fx.s - half + 0.03, yl, lo), wat(w, fx.s + half - 0.03, yl, lo), wat(w, fx.s + half - 0.03, yl, front - 0.015), wat(w, fx.s - half + 0.03, yl, front - 0.015)], [0, -1, 0], fx.colour)));
  });
}

/** A gas station's lit panel on the canopy's underside, over the forecourt. */
function canopyPanel(i: PartsIn, w: WallRef, fx: Fixture, floor: number): void {
  const [ha, hd] = fx.panel ?? [1, 1.5];
  const y = floor + fx.y;
  const c = fx.out;
  withMat("painted", () => {
    i.out.withHours(fx.code, () => i.out.withGlow(PANEL_GLOW, () => i.out.poly([wat(w, fx.s - ha, y, c - hd), wat(w, fx.s + ha, y, c - hd), wat(w, fx.s + ha, y, c + hd), wat(w, fx.s - ha, y, c + hd)], [0, -1, 0], fx.colour)));
  });
}

/** A window that glows warm from within by its code, in a frame: the depot's waiting room, the station's watch room. */
function litWindow(i: PartsIn, w: WallRef, fx: Fixture, floor: number): void {
  const y0 = floor + fx.y;
  const hw = 0.55;
  withMat("painted", () => {
    wquad(i.out, w, fx.s - hw - 0.07, y0 - 0.07, fx.s + hw + 0.07, y0 + 1.07, fx.out + 0.04, [0.82, 0.82, 0.78], "painted");
    i.out.withHours(fx.code, () => wquad(i.out, w, fx.s - hw, y0, fx.s + hw, y0 + 1.0, fx.out + 0.07, WINDOW_COLOUR, "cloth", { glow: WINDOW_GLOW }));
  });
}

/** A post at the ramp's head: a thin steel post to the lens's height and a head with the lens under it. */
function postLamp(i: PartsIn, fx: Fixture): void {
  const at = fx.at as NonNullable<Fixture["at"]>;
  const { out } = i;
  const foot = i.g.heightAt(at.x, at.z) - 0.1;
  withMat("steel", () => {
    out.prism([at.x, foot, at.z], [at.x, at.y + 0.15, at.z], 0.06, 6, HOUSING, HOUSING);
    out.box(at.x, at.z, at.y + 0.02, 1, 0, 0.3, 0.22, 0.2, HOUSING, HOUSING_TOP, true, HOUSING);
  });
  const lens = (a: number, b: number): Vec3 => [at.x + a, at.y, at.z + b];
  withMat("painted", () => out.withHours(fx.code, () => out.withGlow(LENS_GLOW, () => out.poly([lens(-0.26, -0.18), lens(0.26, -0.18), lens(0.26, 0.18), lens(-0.26, 0.18)], [0, -1, 0], fx.colour))));
}

/** The cupola's light: a lens on the top of the vane's mast, a short cylinder with a cap over it. */
function cupolaLamp(i: PartsIn, fx: Fixture): void {
  const at = fx.at as NonNullable<Fixture["at"]>;
  const { out } = i;
  withMat("painted", () => {
    out.cylinder(at.x, at.z, at.y - 0.28, 0.2, 0.06, 8, HOUSING, HOUSING);
    out.withHours(fx.code, () => out.withGlow(LENS_GLOW, () => out.cylinder(at.x, at.z, at.y - 0.22, 0.17, 0.34, 8, fx.colour, fx.colour)));
    out.cylinder(at.x, at.z, at.y + 0.12, 0.22, 0.08, 8, HOUSING, HOUSING, 0.04);
  });
}

/**
 * A lamp seen from far off is a point with a halo: the lens alone is 30 cm, a pixel or two at 150 m. Each lamp of a wall has a bulb in the glass layer as the festoons' have (`festoonGeometry.ts`: two squares back to back that the vertex stage unfolds to face the eye, a halo a few pixels
 * wide at any distance), by the lamp's own night code. Not for a lens that follows a unit's hours in the sign band of codes (the canopy's panels), which the bulb's decode does not read.
 */
function halo(i: PartsIn, w: WallRef, fx: Fixture, floor: number): void {
  // (Only the strip's: its buildings have panes, so the cell has a glass layer already; a halo in a cell with none would be a mesh more.)
  if (fx.code >= SIGN_NIGHT_BASE || !HALOED.includes(i.b.kind)) return;
  const hang = fx.out > 0.5;
  const p = wat(w, fx.s, floor + fx.y - 0.06, hang ? fx.out : fx.out / 2 + 0.05);
  const q = 0.01;
  const look = { clear: 0.5, seed: BULB_SEED, tilt: [fx.code, 0] } as const;
  const c = (dx: number, dz: number): Vec3 => [p[0] + dx, p[1], p[2] + dz];
  const corners = [c(-q, -q), c(q, -q), c(q, q), c(-q, q)];
  const uv: [number, number][] = [[0, 0], [1, 0], [1, 1], [0, 1]];
  i.glass.sheet(corners, uv, [0, 1, 2, 0, 2, 3], [0, 1, 0], [0, 0, 0], look);
  i.glass.sheet(corners, uv, [0, 1, 2, 0, 2, 3], [0, -1, 0], [0, 0, 0], look);
}
