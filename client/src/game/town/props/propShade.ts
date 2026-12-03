/**
 * The soft dark where a prop meets the ground (`contactShade.ts`): under and round every bin, pallet, can, hydrant, crab pot and piece of litter, and the
 * prop's own sides darker at their foot, as a wall's are (`skyShade.ts`). The sheet is one quad a prop (`contactBox`), not on the low tier; the darker
 * foot rides in the corners the prop has already and costs none, on every tier.
 *
 * How far the dark reaches is the prop's height's: what stands tall hides more sky from the ground round it (a bin's 1.05 m gives 71 cm, a crate's 45 cm
 * 57, a can on its side 17), in line with the parked vehicles' 45 to 60 cm, a pole's 80 and the walls' metre. Only the inner third or so of it reads: the frame's grade
 * takes a light cover almost away.
 */
import type { Bin, Furniture, Gear, Litter, Mailbox } from "../../../sim/town/types.js";
import { DECK_LIFT, contactBox, contactOn, type ContactGround } from "../contactShade.js";
import type { MeshBuilder } from "../meshBuilder.js";
import { FOOT_REACH, footCode } from "../skyShade.js";
import type { Shade } from "../townSurface.js";
import type { TownGround } from "../townTypes.js";
import { groundAt, placeOn, rnd, type Place } from "./kit.js";

/** A prop's footprint: half its length (along its heading) and width, how round its corners are, its height, how deep the dark is, where its middle is in its own frame, and its reach where the height's is not it (a post's). */
export type Feet = { readonly half: readonly [number, number]; readonly round: number; readonly height: number; readonly dark?: number; readonly at?: readonly [number, number]; readonly reach?: number };

/** How far past its footprint a prop `height` metres tall darkens the ground. */
export function propReach(height: number): number {
  return Math.min(0.75, 0.3 + 0.4 * Math.sqrt(height), 0.02 + 2.1 * height);
}
/** How deep the dark is under a prop that stands flat on the ground; and a thin post's reach and depth. */
export const PROP_DARK = 0.92;
export const POST_REACH = 0.45;
export const POST_DARK = 0.95;

export const disc = (r: number, height: number, dark?: number): Feet => ({ half: [r, r], round: r, height, ...(dark === undefined ? {} : { dark }) });
export const block = (a: number, c: number, height: number, dark?: number, round = 0.06): Feet => ({ half: [a, c], round, height, ...(dark === undefined ? {} : { dark }) });
export const stick = (r: number, height: number): Feet => ({ half: [r + 0.06, r + 0.06], round: r + 0.06, height, dark: POST_DARK, reach: POST_REACH });

export function binFeet(b: Bin): Feet {
  switch (b.kind) {
    case "dumpster": return block(0.93, 0.6, 1.2);
    case "pallets": return block(0.62, 0.52, 0.15 * (1 + Math.floor(rnd(b.seed, 1) * 4)));
    case "drum": return disc(0.3, 0.88);
    case "cart tipped": return block(0.5, 0.3, 0.56);
    default: return block(0.27, 0.29, 1.02);
  }
}

export function mailboxFeet(mb: Mailbox): Feet {
  return mb.kind === "cluster" ? block(0.2, 0.46, 1.25) : stick(0.05, 1.05);
}

export function gearFeet(o: Gear): Feet {
  switch (o.kind) {
    case "pots": return disc(0.46, 0.32 * o.n);
    case "buoys": return block(0.135 * o.n, 0.25, 0.24, undefined, 0.13);
    case "totes": return { ...block(0.5, 0.35, 0.36 * o.n), at: [0, o.n > 1 ? 0.05 : 0] };
    case "coil": return disc(0.38, 0.12);
    case "net": return block(0.8, 0.65, 0.25, 0.7, 0.5);
    case "firewood": return block(0.9, 0.2, 0.92);
    case "propane": return block(0.17, 0.47, 0.75, undefined, 0.17);
    case "pallet stack": return block(0.62, 0.52, 0.15 * o.n);
  }
}

export function furnitureFeet(f: Furniture): Feet {
  switch (f.kind) {
    case "trash can": return f.state === 2 ? block(0.22, 0.43, 0.48) : disc(0.26, 0.85);
    case "newspaper box": return block(0.22, 0.19, 1);
    // Open under the seat, and through the rack: more sky gets in.
    case "bench": return block(0.85, 0.28, 0.45, 0.55);
    case "bike rack": return block(0.5, 0.17, 0.3, 0.4);
    case "hydrant": return disc(0.16, 0.7);
    case "planter": return block(0.4, 0.25, 0.5);
    case "pedestal": return block(0.26, 0.2, 0.95);
    case "sign post": return stick(0.04, 2.4);
  }
}

const LITTER_DARK = 0.65;
/** A piece of litter's, or null for the cigarette ends, which are too small to have one. */
export function litterFeet(l: Litter): Feet | null {
  switch (l.kind) {
    case "can": return block(0.035, 0.06, 0.07, LITTER_DARK, 0.02);
    case "cup": return block(0.04, 0.05, 0.08, LITTER_DARK, 0.03);
    case "bottle": return block(0.03, 0.11, 0.06, LITTER_DARK, 0.02);
    case "paper": return block(0.1, 0.09, 0.06, LITTER_DARK, 0.04);
    case "bag": return block(0.1, 0.1, 0.12, LITTER_DARK, 0.06);
    case "box": return block(0.19, 0.13, 0.04, LITTER_DARK, 0.02);
    case "butt": return null;
  }
}

/** The ground the sheets lie on: the town's own, and where a building stands (`inside`). */
export function contactGround(g: TownGround, inside: (x: number, z: number) => boolean): ContactGround {
  return { heightAt: (x, z) => groundAt(g, x, z) - GROUND_OFF, inside };
}
/** `groundAt` (`kit.ts`) stands a prop this far over the ground. */
const GROUND_OFF = 0.015;

type Stood = { readonly x: number; readonly z: number; readonly hx: number; readonly hz: number };
/** The plane on the ground under the feet `f` of the thing at plan (x, z) looking along (hx, hz). */
export function feetPlace(g: TownGround, o: Stood, f: Feet): Place {
  return placeOn(g, o.x, o.z, o.hx, o.hz, Math.max(0.3, 2 * f.half[0]), Math.max(0.3, 2 * f.half[1]));
}

/** Lays the dark of the thing that stands at `pl` into the sheet set (`withContact`). */
export function feetShade(ground: ContactGround, pl: Place, f: Feet): void {
  contactBox(
    { x: pl.ox, z: pl.oz, fx: pl.fx, fz: pl.fz, planeAt: (a, c) => pl.y0 - GROUND_OFF + pl.pitch * a + pl.roll * c },
    ground, f.half, f.round, f.reach ?? propReach(f.height), f.dark ?? PROP_DARK, f.at,
  );
}

/** How far up a thing `height` metres tall the dark at its foot runs, metres: a wall's, or a little over half of a low thing. */
export function footRise(height: number): number {
  return Math.min(FOOT_REACH, 0.55 * height);
}

/** The darker foot of a thing whose corners stand `over(p)` metres over the ground and whose dark runs `rise` metres up it. */
export function footShadeOf(over: (p: readonly [number, number, number]) => number, rise: number): Shade {
  return { at: (p) => [footCode((over(p) * FOOT_REACH) / rise), 0], cuts: [] };
}

/** Runs `fn` with everything it lays into `m` darker at its foot, for the thing that stands at `pl`. */
export function withFoot(m: MeshBuilder, pl: Place, f: Feet, fn: () => void): void {
  const over = (p: readonly [number, number, number]): number => {
    const dx = p[0] - pl.ox;
    const dz = p[2] - pl.oz;
    return p[1] - pl.y0 - pl.pitch * (dx * pl.fx + dz * pl.fz) - pl.roll * (dx * pl.lx + dz * pl.lz);
  };
  m.withShade(footShadeOf(over, footRise(f.height)), fn);
}

/** The base of a thing that runs down into the ground (a porch's deck, a lean-to's walls): its dark lies on the ground round it, wherever that is. */
export const IN_GROUND = -Infinity;
/** A sheet lies this much less than its own lift over a standing thing's base, metres: just over the foot it stands on. */
const BASE_OVER = 0.04;
/**
 * The feet of an upright post or column `half` metres each way from its middle: its dark reaches further the thicker it is (55 cm round a flagpole,
 * 79 round a portico's column), as a utility pole's does 80, and is whole for `POST_CORE` round it: a thin post covers the whole core of a dark that starts to fade at its own face.
 */
const POST_CORE = 0.06;
export function columnFeet(half: number, height: number, round = 0.02): Feet {
  return { half: [half + POST_CORE, half + POST_CORE], round: Math.max(round, POST_CORE), height, dark: POST_DARK, reach: Math.min(0.8, 0.45 + 2 * half) };
}

/**
 * The dark round what stands on a plain face at the height `y` (a porch's deck, a stair's tread): `inside` says where that face is not, and the sheet stops there.
 */
export function footOn(y: number, x: number, z: number, ux: number, uz: number, f: Feet, inside: (x: number, z: number) => boolean = NOWHERE): void {
  contactBox({ x, z, fx: ux, fz: uz, planeAt: () => y }, { heightAt: () => y, inside, lift: DECK_LIFT }, f.half, f.round, f.reach ?? propReach(f.height), f.dark ?? PROP_DARK, f.at);
}

const NOWHERE = (): boolean => false;
/**
 * A thing that stands at the world's (x, z) with its length along the unit vector (ux, uz) and its base at `base` (`IN_GROUND` for what runs down into the ground), drawn by `fn` into `m`: its sides darker at their foot and the soft
 * dark under and round it, into the sheet set now. For what is not one of the plan's props: what stands at a building's walls (`buildingAttach.ts`, `seamWall.ts`).
 * `inside`: whether a place is in a building.
 */
export function standing(g: TownGround, m: MeshBuilder, x: number, z: number, ux: number, uz: number, base: number, f: Feet, fn: () => void, inside: (x: number, z: number) => boolean = NOWHERE): void {
  const pl = feetPlace(g, { x: x - g.anchor.x, z: z - g.anchor.z, hx: ux, hz: uz }, f);
  withFoot(m, pl, f, fn);
  if (!contactOn()) return;
  // A paved patch laid in plain triangles may stand over the ground's own height there; the thing stands on the patch, and so does its dark.
  const ground = contactGround(g, inside);
  feetShade({ heightAt: (px, pz) => Math.max(ground.heightAt(px, pz), base - BASE_OVER), inside, ...(base === IN_GROUND ? { any: true } : {}) }, pl, f);
}
