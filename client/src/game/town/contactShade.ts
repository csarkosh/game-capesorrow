/**
 * The soft dark where one thing meets another: a step's tread against the riser above it, the floor of a recessed entry along its returns and
 * its door, the ground round a pole's foot and at the foot of a flight of steps. With no shadows in the scene, it is what says a thing stands on
 * or against another and was not set down beside it.
 *
 * The same see-through sheet as the dark at a wall's foot (`footShade.ts`): one dark colour, covering most along the crease and nothing at
 * its outer edge, in the shade layer (`townGeometry.ts`), read by `townMaterial.ts` by its seed. Its seed is `CONTACT_SEED`, whose cover
 * falls off in two parts: a tight dark core at the crease and a long faint tail (where `FOOT_SEED`'s is the square of the distance), and whose
 * strips may fade out at their two ends (`Fx.dirt`, the share of the strip's length each end fades over), so a strip across a step that ends
 * in the open has no hard end.
 *
 * Three forms, so that what there are many of costs few vertices:
 *
 * - a **strip** or quad along a crease, four corners (`contactStrip`, `contactQuad`), and a **ring** round a pole (`contactRing`);
 * - a **box** (`contactBox`, `contactWall`; seed `BOX_SEED`): four corners a thing. A corner carries its place in metres from the thing's middle, and
 *   the material works out how far a pixel is from the thing's footprint, a rectangle with rounded corners (a drum's is a circle), so one quad is dark under a
 *   bin and soft all round it;
 * - a **ribbon** along a fence (`contactRibbon`; seed `FENCE_SEED`): two corners where the ground bends. The material finds the fence's line and, every
 *   panel's length, the post's foot.
 *
 * Whoever builds a thing does not hold the sheet: the building's drawing sets it for the time it builds (`withContact`), and a builder deep
 * in it lays a strip by `contactStrip` or a ring by `contactRing`, which lay nothing when there is no sheet. The low tier has none (as it has no
 * dark at the walls' feet).
 */
import type { MeshBuilder, Vec3 } from "./meshBuilder.js";
import { FOOT_COLOUR } from "./footShade.js";

/** What marks a contact's sheet in the float a pane keeps its seed in: a foot's (3) whose cover is the two-part fall-off. */
export const CONTACT_SEED = 3.25;
/** A box's and a fence ribbon's: what each corner carries is under `contactBox` and `contactRibbon`. Both are sheets of `FOOT_COLOUR`, which the material knows. */
export const BOX_SEED = 3.35;
export const FENCE_SEED = 3.45;
/** The radius round a fence post that the ribbon draws whole, metres: a hand more than the post, which covers its own middle. */
export const FENCE_POST = 0.09;
/**
 * What a ribbon's count of panels is divided by to be carried: the float it rides in is read as the pitch of a window's blinds when it is over a half
 * (`townMaterial.ts`, `BLIND_CODE`, which cuts stripes out of it), so a sheet's own number there stays under that. A run has at most half as many panels.
 */
export const PANELS_MOST = 256;
/** A sheet lies this far off the face it darkens, metres (the depth's own steps put it ahead besides). */
const LIFT = 0.012;

/** A sheet laid on the ground's height lies this far over it, metres: over the yards' patches, the marks (0.04) and a sidewalk laid a few centimetres over the ground, as the walls' feet do (`footShade.ts`). */
export const GROUND_LIFT = 0.06;

/** A sheet, or the sheets by place: for a builder whose things stand in many cells. */
export type Sheets = MeshBuilder | ((x: number, z: number) => MeshBuilder);
let current: Sheets | null = null;
/** The sheet for what lies at the world's (x, z). */
const sheetAt = (x: number, z: number): MeshBuilder | null => (typeof current === "function" ? current(x, z) : current);

/** Runs `fn` with `sheet` as the sheet every contact it lays goes to (none: none is laid), and puts back the one before. */
export function withContact<T>(sheet: Sheets | undefined, fn: () => T): T {
  const before = current;
  current = sheet ?? null;
  try {
    return fn();
  } finally {
    current = before;
  }
}

/** Whether contacts laid now go anywhere. */
export function contactOn(): boolean {
  return current !== null;
}

function fxOf(dark: number, ends: number) {
  return { clear: 0.5, seed: CONTACT_SEED, dirt: Math.min(0.5, Math.max(0, ends)), size: [FOOT_COLOUR[0], FOOT_COLOUR[1]] as const, tilt: [FOOT_COLOUR[2], dark] as const };
}

/**
 * A strip of dark along the crease from `a` to `b`, reaching `reach` metres along `away` (a unit direction in the face it lies on, from the
 * crease out), `dark` deep at the crease. `n` is the face's normal, which it lies off by a centimetre. `ends`: metres each end fades over (0, none).
 */
export function contactStrip(a: Vec3, b: Vec3, away: Vec3, n: Vec3, reach: number, dark: number, ends = 0): void {
  const sheet = sheetAt(a[0], a[2]);
  if (sheet === null || reach <= 0 || dark <= 0) return;
  const len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  if (len < 0.05) return;
  const off = (p: Vec3, out: number): Vec3 => [p[0] + away[0] * out + n[0] * LIFT, p[1] + away[1] * out + n[1] * LIFT, p[2] + away[2] * out + n[2] * LIFT];
  sheet.poly([off(a, 0), off(b, 0), off(b, reach), off(a, reach)], n, FOOT_COLOUR, undefined, { ...fxOf(dark, ends / len), uvs: [[0, 1], [1, 1], [1, 0], [0, 0]] });
}

/**
 * A quad of dark given by its corners: `a` and `b` on the crease (dark), `c` and `d` at the outer edge (none), `c` across from `b`. For a strip
 * that lies on uneven ground, whose corners the caller has stood on it. `n` is the face's normal.
 */
export function contactQuad(a: Vec3, b: Vec3, c: Vec3, d: Vec3, n: Vec3, dark: number, ends = 0): void {
  const sheet = sheetAt(a[0], a[2]);
  if (sheet === null || dark <= 0) return;
  const len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  if (len < 0.05) return;
  const lift = (p: Vec3): Vec3 => [p[0] + n[0] * LIFT, p[1] + n[1] * LIFT, p[2] + n[2] * LIFT];
  sheet.poly([lift(a), lift(b), lift(c), lift(d)], n, FOOT_COLOUR, undefined, { ...fxOf(dark, ends / len), uvs: [[0, 1], [1, 1], [1, 0], [0, 0]] });
}

/** Segments round a ring. */
const RING = 12;

/**
 * A ring of dark round the foot of something round (a pole) standing at `c` on level ground: dark at `radius` (its own), nothing `reach` further
 * out. `groundAt` gives the ground's height at a place, so the ring lies on a slope or a sidewalk's crown. Its segments share their corners.
 */
export function contactRing(c: Vec3, radius: number, reach: number, dark: number, groundAt: (x: number, z: number) => number): void {
  const sheet = sheetAt(c[0], c[2]);
  if (sheet === null || reach <= 0 || dark <= 0) return;
  const points: Vec3[] = [];
  const uvs: [number, number][] = [];
  const tris: number[] = [];
  for (let k = 0; k < RING; k++) {
    const a = (2 * Math.PI * k) / RING;
    for (const r of [radius, radius + reach]) {
      const x = c[0] + Math.cos(a) * r;
      const z = c[2] + Math.sin(a) * r;
      points.push([x, groundAt(x, z) + GROUND_LIFT, z]);
      uvs.push([0, r === radius ? 1 : 0]);
    }
    const i = 2 * k;
    const j = 2 * ((k + 1) % RING);
    tris.push(i, i + 1, j + 1, i, j + 1, j);
  }
  sheet.sheet(points, uvs, tris, [0, 1, 0], FOOT_COLOUR, fxOf(dark, 0));
}

/** How a thing stands, for `contactBox`: its middle, the way it looks (a unit vector; its left is a quarter turn from it), and the ground under its feet. */
export type ContactPlace = { readonly x: number; readonly z: number; readonly fx: number; readonly fz: number; /** The plane under its feet, at a place along and to the left. */ readonly planeAt: (a: number, c: number) => number };
/** The ground a sheet may lie on: its height, and whether a building stands on the place. */
export type ContactGround = { readonly heightAt: (x: number, z: number) => number; readonly inside: (x: number, z: number) => boolean; /** How far over it the sheet lies, metres (`GROUND_LIFT` when none is given): a deck or a tread is a plain face, and a sheet lies just off it. */ readonly lift?: number; /** The thing runs down into the ground (a deck, a lean-to): any ground round it is its own, however it slopes, and no curb is looked for. */ readonly any?: boolean };
/** The lift over a plain face laid by a builder: a deck, a tread, a slab. */
export const DECK_LIFT = 0.012;

/** Ground this far off the plane under a thing's feet is not the ground it stands on (over a curb, past a deck's end): the sheet stops short of it. */
const STEP_OFF = 0.1;
/** The ground may stand this far over a flat sheet's own face, metres, before the sheet is cut in four to lie on it. */
const BEND = 0.03;
/** A thing whose dark reaches less than this, metres, is laid on its own plane. */
const SMALL = 0.2;

/**
 * The dark under and round a thing whose footprint is `2 * half[0]` by `2 * half[1]` metres (along the way it looks, and across), its corners rounded by
 * `round`: `dark` deep under it and at its edge, nothing `reach` past it. `at`: the footprint's middle in the thing's own frame. Four corners, or nine where the ground bends under it. A side
 * that would reach over a curb or into a building stops short: at a curb's edge the dark ends where the walk does.
 *
 * A corner carries its place from the footprint's middle (its uv, metres over `boxScale`) and the footprint (`Fx.size`, half each way; `Fx.tilt`, the rounding and the
 * dark; `Fx.dirt`, the reach); its normal leans the way the thing looks (nothing lights a sheet), from which the vertex stage finds the middle when a car has moved the thing (`KNOCK_VERTEX`).
 */
export function contactBox(p: ContactPlace, ground: ContactGround, half: readonly [number, number], round: number, reach: number, dark: number, at: readonly [number, number] = [0, 0]): void {
  const sheet = sheetAt(p.x, p.z);
  if (sheet === null || reach <= 0 || dark <= 0) return;
  const [ha, hc] = half;
  const place = (a: number, c: number): [number, number] => [p.x + p.fx * (at[0] + a) - p.fz * (at[1] + c), p.z + p.fz * (at[0] + a) + p.fx * (at[1] + c)];
  const plane = (a: number, c: number): number => p.planeAt(at[0] + a, at[1] + c);
  /** The ground at a place of the thing's frame where the sheet may lie on it, or null. */
  const onGround = (a: number, c: number): number | null => {
    const [x, z] = place(a, c);
    const h = ground.heightAt(x, z);
    return (ground.any === true || Math.abs(h - plane(a, c)) < STEP_OFF) && !ground.inside(x, z) ? h : null;
  };
  let a0 = -ha - reach;
  let a1 = ha + reach;
  let c0 = -hc - reach;
  let c1 = hc + reach;
  // The sheet's nine places: the corners, the sides' middles and the middle, row by row. What reaches a hand or less is laid on the thing's own plane, asking nothing of the ground.
  const small = reach < SMALL;
  const nine = (): (number | null)[] => [c0, (c0 + c1) / 2, c1].flatMap((c) => [a0, (a0 + a1) / 2, a1].map((a) => (small ? plane(a, c) : onGround(a, c))));
  let h = nine();
  if (h.includes(null)) {
    // How far past each side the sheet may go: as much of the reach as has open ground along the side.
    const far = (a: number, c: number): number => {
      // A little inside the side's two ends: one that stands against a wall ends in it.
      const open = (r: number): boolean => [-0.85, 0, 0.85].every((t) => onGround(a !== 0 ? a * (ha + r) : t * ha, a !== 0 ? t * hc : c * (hc + r)) !== null);
      if (open(reach)) return reach;
      // To a thirty-second of the reach, a couple of centimetres: a sheet that stops short of the curb's edge leaves a light line there.
      let lo = 0.01;
      let hi = reach;
      for (let i = 0; i < 5; i++) {
        const r = (lo + hi) / 2;
        if (open(r)) lo = r;
        else hi = r;
      }
      return lo;
    };
    a0 = -ha - far(-1, 0);
    a1 = ha + far(1, 0);
    c0 = -hc - far(0, -1);
    c1 = hc + far(0, 1);
    h = nine();
  }
  const am = (a0 + a1) / 2;
  const cm = (c0 + c1) / 2;
  // A corner over ground the thing does not stand on (two open sides may meet over a curb's end) is held on the plane.
  const y = h.map((v, i) => v ?? plane([a0, am, a1][i % 3] as number, [c0, cm, c1][Math.floor(i / 3)] as number));
  const off = (m: number, i: number, j: number): boolean => Math.abs((y[m] as number) - ((y[i] as number) + (y[j] as number)) / 2) > BEND;
  const bends = !small && (off(4, 0, 8) || off(4, 2, 6) || off(1, 0, 2) || off(3, 0, 6) || off(5, 2, 8) || off(7, 6, 8));
  const scale = boxScale(half, round, reach);
  const as = bends ? [a0, am, a1] : [a0, a1];
  const cs = bends ? [c0, cm, c1] : [c0, c1];
  const points: Vec3[] = [];
  const uvs: [number, number][] = [];
  const tris: number[] = [];
  const n = as.length;
  cs.forEach((c, j) => as.forEach((a, i) => {
    const [x, z] = place(a, c);
    const step = bends ? 1 : 2;
    points.push([x, (y[3 * j * step + i * step] as number) + (ground.lift ?? GROUND_LIFT), z]);
    uvs.push([a / scale, c / scale]);
  }));
  for (let j = 0; j + 1 < n; j++) for (let i = 0; i + 1 < n; i++) {
    const k = j * n + i;
    tris.push(k, k + 1, k + n + 1, k, k + n + 1, k + n);
  }
  sheet.sheet(points, uvs, tris, [0, 1, 0], FOOT_COLOUR, { ...boxFx(half, round, reach, dark, scale), normal: [p.fx * 0.6, 0.8, p.fz * 0.6] });
}

/**
 * The scale a box's numbers are carried at: 1, or more for a big thing. Its footprint rides in floats that hold up to 4 and 16, its reach in one that holds up to 1 and its
 * rounding in one that is a window's blinds over a half (`surfacePack.ts`, `townMaterial.ts`); the material takes only ratios of them and of the corner's place, so all are divided by it.
 */
function boxScale(half: readonly [number, number], round: number, reach: number): number {
  return Math.max(1, half[0] / 3.9, half[1] / 15.9, reach, Math.min(round, half[0], half[1]) / 0.49);
}

function boxFx(half: readonly [number, number], round: number, reach: number, dark: number, k: number) {
  return { clear: 0.5, seed: BOX_SEED, dirt: reach / k, size: [half[0] / k, half[1] / k] as const, tilt: [Math.min(round, half[0], half[1]) / k, dark] as const };
}

/** A rectangle of a wall: stations along it and heights. */
export type WallRect = { readonly s0: number; readonly s1: number; readonly y0: number; readonly y1: number };

/** `r` less the rectangles `holes`: the pieces left, by the holes' own edges along the wall, each as tall as it can be. */
export function lessHoles(r: WallRect, holes: readonly WallRect[]): WallRect[] {
  const cut = holes.filter((h) => h.s0 < r.s1 && h.s1 > r.s0 && h.y0 < r.y1 && h.y1 > r.y0);
  const xs = [r.s0, r.s1, ...cut.flatMap((h) => [h.s0, h.s1])].filter((s) => s >= r.s0 && s <= r.s1).sort((a, b) => a - b);
  const out: WallRect[] = [];
  for (let i = 0; i + 1 < xs.length; i++) {
    const s0 = xs[i] as number;
    const s1 = xs[i + 1] as number;
    if (s1 - s0 < 0.01) continue;
    let y = r.y0;
    const over = cut.filter((h) => h.s0 < s1 - 0.005 && h.s1 > s0 + 0.005).sort((a, b) => a.y0 - b.y0);
    for (const h of [...over, { y0: r.y1, y1: r.y1 }]) {
      if (Math.min(h.y0, r.y1) - y > 0.01) out.push({ s0, s1, y0: y, y1: Math.min(h.y0, r.y1) });
      y = Math.max(y, h.y1);
    }
  }
  return out;
}

/**
 * The same dark on a wall, behind something that stands out of it: `rect` is where the thing is (dark there, soft `reach` round it), `at` gives a
 * point of the wall, `n` is its normal, and the sheet is cut round `holes` (its windows and doors: a room behind one is not in the thing's dark).
 */
export function contactWall(rect: WallRect, at: (s: number, y: number) => Vec3, n: Vec3, holes: readonly WallRect[], round: number, reach: number, dark: number): void {
  const foot = at(rect.s0, rect.y0);
  const sheet = sheetAt(foot[0], foot[2]);
  if (sheet === null || reach <= 0 || dark <= 0) return;
  const sm = (rect.s0 + rect.s1) / 2;
  const ym = (rect.y0 + rect.y1) / 2;
  const half: [number, number] = [(rect.s1 - rect.s0) / 2, (rect.y1 - rect.y0) / 2];
  const scale = boxScale(half, round, reach);
  for (const r of lessHoles({ s0: rect.s0 - reach, s1: rect.s1 + reach, y0: rect.y0 - reach, y1: rect.y1 + reach }, holes)) {
    const pts = ([[r.s0, r.y0], [r.s1, r.y0], [r.s1, r.y1], [r.s0, r.y1]] as const).map(([s, y]) => ({ p: at(s, y), uv: [(s - sm) / scale, (y - ym) / scale] as const }));
    sheet.poly(pts.map(({ p }): Vec3 => [p[0] + n[0] * LIFT, p[1] + n[1] * LIFT, p[2] + n[2] * LIFT]), n, FOOT_COLOUR, undefined, { ...boxFx(half, round, reach, dark, scale), uvs: pts.map(({ uv }) => uv) });
  }
}

/**
 * The dark along the foot of a run of fence: `panels` panels of `panel` metres from `a` along (dx, dz), soft `reach` metres out on both sides and past its
 * ends, `dark` deep at each post's foot (one at every panel's end) and `line` of that (0 to 1) along the fence between them. Two corners where
 * the run starts and ends and wherever the ground between leaves the straight line by `bend` metres.
 *
 * `wide`: how far the sheet itself goes to the right and the left of the fence, up to the reach: a building close on one side is kept clear of it.
 *
 * A corner carries its place (its uv: panels from the run's start, and metres across), and `Fx.size` the line's share and the panel's length, `Fx.tilt` how many panels (over `PANELS_MOST`) and the dark, `Fx.dirt` the reach.
 */
export function contactRibbon(a: readonly [number, number], dx: number, dz: number, panel: number, panels: number, reach: number, wide: readonly [number, number], line: number, dark: number, heightAt: (x: number, z: number) => number, bend = 0.03): void {
  const sheet = sheetAt(a[0], a[1]);
  if (sheet === null || panels < 1 || reach <= 0 || dark <= 0) return;
  const sides = [-wide[0], wide[1]] as const;
  const row = (u: number): Vec3[] => sides.map((off): Vec3 => {
    const x = a[0] + dx * u * panel - dz * off;
    const z = a[1] + dz * u * panel + dx * off;
    return [x, heightAt(x, z) + GROUND_LIFT, z];
  });
  const past = reach / panel;
  const us = [-past, ...Array.from({ length: panels + 1 }, (_, k) => k), panels + past];
  const rows = us.map(row);
  // The rows kept: from each, the furthest whose straight line no row between leaves.
  const kept = [0];
  while ((kept[kept.length - 1] as number) < us.length - 1) {
    const i = kept[kept.length - 1] as number;
    let j = i + 1;
    while (j + 1 < us.length) {
      const next = j + 1;
      const fits = us.slice(i + 1, next).every((u, m) => {
        const t = (u - (us[i] as number)) / ((us[next] as number) - (us[i] as number));
        return sides.every((_, k) => Math.abs((rows[i + 1 + m] as Vec3[])[k]![1] - (((rows[i] as Vec3[])[k] as Vec3)[1] * (1 - t) + ((rows[next] as Vec3[])[k] as Vec3)[1] * t)) <= bend);
      });
      if (!fits) break;
      j = next;
    }
    kept.push(j);
  }
  const points = kept.flatMap((i) => rows[i] as Vec3[]);
  const uvs = kept.flatMap((i) => sides.map((off): [number, number] => [us[i] as number, off]));
  const tris: number[] = [];
  for (let k = 0; k + 1 < kept.length; k++) tris.push(2 * k, 2 * k + 2, 2 * k + 3, 2 * k, 2 * k + 3, 2 * k + 1);
  sheet.sheet(points, uvs, tris, [0, 1, 0], FOOT_COLOUR, { clear: 0.5, seed: FENCE_SEED, dirt: Math.min(1, reach), size: [line, panel], tilt: [panels / PANELS_MOST, dark] });
}
