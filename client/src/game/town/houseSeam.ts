/**
 * Where a house meets the ground: what the house builder tells the passes that dress the seam (`seamGround.ts`, `seamThings.ts`, the growth at the
 * walls in `growth.ts`). The builder (`buildingParts.ts`) notes each house as it draws it: its walls, the foundation's top, the door and the steps or
 * porch at it. The passes that follow read that and the household's own record (the yard's upkeep, the house's era and state), so the seam is
 * dressed by cause: a kept house keeps a clean edge on the street side only; a neglected one has the weeds up to every wall.
 */
import type { Building, TownPlan, Yard } from "../../sim/town/types.js";
import { wat, type WallRef } from "./buildingKit.js";
import type { TownGround } from "./townTypes.js";
import type { Shade } from "./townSurface.js";
import { hash01 } from "./meshBuilder.js";

export type HouseSeam = {
  readonly b: Building;
  readonly refs: readonly WallRef[];
  readonly blocked: readonly boolean[];
  readonly frontAt: number;
  readonly roofKind: string;
  /** What the house builder has already stood on the ground against a wall (a heat pump, a propane tank): the stations along wall `k`, which the things at the seam keep clear of. */
  /** The owner's addition, if it has one: the wall it is built against, its extent along it and how far it reaches out. */
  added: { readonly k: number; readonly s0: number; readonly s1: number; readonly depth: number } | null;
  /** How far out of its wall's face the foundation stands, by wall. */
  readonly foundOff: readonly number[];
  readonly occupied: { readonly k: number; readonly s0: number; readonly s1: number }[];
  /** The ground each machine or thing at a wall stands on, as points of the world (`footprintPoints`): what a later one keeps clear of, on any wall (two on walls that meet stand at one corner). */
  readonly spots: { readonly x: number; readonly z: number }[];
  readonly baseY: number;
  /** The top of the foundation band, over the lowest ground (it is the same all the way round). */
  readonly foundTop: number;
  /** The sky each wall sees (`skyShade.ts`), by wall: what is laid at a wall's foot is as dark as the wall is there. */
  readonly shade: readonly (Shade | undefined)[];
  /** The front door: its station on the front wall, the half width of what stands at it (the steps or the porch), how far that reaches out from the wall. */
  readonly door: { readonly s: number; readonly floorY: number; readonly half: number; readonly out: number; readonly porch: { readonly s0: number; readonly s1: number } | null } | null;
};

let seen: HouseSeam[] = [];

/** The spots taken on every wall of the town, by 2 m cell: a footprint is asked of the cells it reaches, not of every house (a town has thousands of spots). */
let spotCells = new Map<number, { x: number; z: number }[]>();
const CELL = 2;
const cellKey = (cx: number, cz: number): number => cx * 100003 + cz;

export function resetSeam(): void {
  seen = [];
  spotCells = new Map();
}

/** Runs `fn` with no house seen and no spot taken, and puts the town's own record back after it (`padScratch.ts`). */
export function seamAside<T>(fn: () => T): T {
  const keptSeen = seen;
  const keptCells = spotCells;
  seen = [];
  spotCells = new Map();
  try {
    return fn();
  } finally {
    seen = keptSeen;
    spotCells = keptCells;
  }
}

/** The record as a string (the houses seen, and every spot of every cell, in the order they were taken), for a test that the town's own was not touched. */
export function seamDigest(): string {
  let out = `${seen.length}|`;
  for (const h of seen) out += `${h.spots.length},`;
  out += `|${spotCells.size}|`;
  for (const [k, cell] of spotCells) {
    out += `${k}:`;
    for (const q of cell) out += `${q.x},${q.z};`;
  }
  return out;
}

/** Takes the ground of a thing at a wall: of the house's, and of the town's grid. */
export function takeSpots(h: HouseSeam, pts: readonly { x: number; z: number }[]): void {
  for (const q of pts) {
    h.spots.push(q);
    const k = cellKey(Math.floor(q.x / CELL), Math.floor(q.z / CELL));
    const cell = spotCells.get(k);
    if (cell === undefined) spotCells.set(k, [q]);
    else cell.push(q);
  }
}

/** The yard's props (gear, bins, furniture) of a ground, by cell, each with the reach it is kept clear by. */
const YARD = new WeakMap<object, Map<number, { x: number; z: number; r: number }[]>>();
function yardOf(g: TownGround): Map<number, { x: number; z: number; r: number }[]> {
  let m = YARD.get(g.plan);
  if (m === undefined) {
    m = new Map();
    const add = (o: { x: number; z: number }, r: number): void => {
      const x = o.x + g.anchor.x;
      const z = o.z + g.anchor.z;
      const k = cellKey(Math.floor(x / CELL), Math.floor(z / CELL));
      const cell = (m as Map<number, { x: number; z: number; r: number }[]>).get(k);
      if (cell === undefined) (m as Map<number, { x: number; z: number; r: number }[]>).set(k, [{ x, z, r }]);
      else cell.push({ x, z, r });
    };
    for (const o of g.plan.props.gear) add(o, 0.6);
    for (const o of g.plan.props.bins) add(o, 0.5);
    for (const o of g.plan.props.furniture) add(o, 0.3);
    YARD.set(g.plan, m);
  }
  return m;
}

export function noteHouse(h: HouseSeam): void {
  seen.push(h);
}

export function seamHouses(): readonly HouseSeam[] {
  return seen;
}

const clamp01 = (x: number): number => Math.max(0, Math.min(1, x));

/** How let go the ground round a house is, 0 (kept to the wall) to 1 (nobody has been here in years), from the yard's own upkeep and the house's state. */
export function neglectOf(plan: TownPlan, b: Building): number {
  const y: Yard | undefined = plan.yards[b.lot];
  const kept = y === undefined ? 0.5 : y.kept;
  return clamp01(1 - kept + (b.state === "vacant" ? 0.3 : 0) + (b.state === "ruin" ? 1 : 0));
}

/** The station of the downspout on wall `k` (the water runs to one end of each of the long walls), or -9 for a wall that has none: the same rule `buildingParts.ts` draws it by. */
export function spoutOf(h: HouseSeam, k: number): number {
  if (h.roofKind !== "gable" && h.roofKind !== "hip" && h.roofKind !== "shed") return -9;
  const long = h.refs.reduce((m, w, j) => (w.length > (h.refs[m] as WallRef).length ? j : m), 0);
  const w = h.refs[k] as WallRef;
  if (h.blocked[k] || (Math.abs(w.length - (h.refs[long] as WallRef).length) > 0.1 && h.roofKind !== "shed")) return -9;
  return hash01(h.b.id * 3 + k, 551) < 0.5 ? 0.15 : w.length - 0.15;
}

/** Points over a footprint standing against wall `w`: from station `s0` to `s1` along it and from `off0` to `off1` out of its face, every 0.3 m. */
export function footprintPoints(w: WallRef, s0: number, s1: number, off0: number, off1: number): { x: number; z: number }[] {
  const out: { x: number; z: number }[] = [];
  const ns = Math.max(1, Math.ceil((s1 - s0) / 0.3));
  const no = Math.max(1, Math.ceil((off1 - off0) / 0.3));
  for (let i = 0; i <= ns; i++) {
    for (let j = 0; j <= no; j++) {
      const p = wat(w, s0 + ((s1 - s0) * i) / ns, 0, off0 + ((off1 - off0) * j) / no);
      out.push({ x: p[0], z: p[2] });
    }
  }
  return out;
}

/**
 * Whether a footprint touches what already stands there: a machine or a thing of this house on any wall (they meet at the corners) or of the next house (lots are narrow), or a prop of the yard (its gear, bins and furniture, which the plan placed
 * without knowing the walls' things). A general rule of the seam: nothing is put where another thing stands, whichever wall it hangs on.
 */
export function footprintTaken(_h: HouseSeam, g: TownGround, pts: readonly { x: number; z: number }[], reach = 0.55): boolean {
  const yard = yardOf(g);
  const span = Math.ceil((reach + 0.6) / CELL);
  for (const p of pts) {
    const cx = Math.floor(p.x / CELL);
    const cz = Math.floor(p.z / CELL);
    for (let a = -span; a <= span; a++) {
      for (let b = -span; b <= span; b++) {
        const k = cellKey(cx + a, cz + b);
        const taken = spotCells.get(k);
        if (taken !== undefined) for (const q of taken) if (Math.hypot(p.x - q.x, p.z - q.z) < reach) return true;
        const props = yard.get(k);
        if (props !== undefined) for (const o of props) if (Math.hypot(p.x - o.x, p.z - o.z) < reach + o.r) return true;
      }
    }
  }
  return false;
}
