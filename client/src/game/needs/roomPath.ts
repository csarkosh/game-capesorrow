/**
 * A way across a room round what stands in it, for the server who walks to a table (`town/waiter.ts`): the room's floor is cut into 0.25 m cells once (a cell is free where a hull
 * fits, `fitsInRoom`), and a breadth-first search over the free cells, eight ways, finds a route, which is then pulled straight where a straight line is clear. Screen only.
 * A route is found once for a seating, never per frame.
 */
import { fitsInRoom, fromRoom, type InsideRoom } from "../../sim/inside/rooms.js";

/** The cell's side (m), and how far from a start that stands in something the nearest free cell may be (m). */
export const CELL = 0.25, START_NEAR = 0.9;

type Grid = { readonly room: InsideRoom; readonly w: number; readonly h: number; readonly free: Uint8Array };

const GRIDS = new WeakMap<InsideRoom, Grid>();

function gridOf(room: InsideRoom): Grid {
  let g = GRIDS.get(room);
  if (g === undefined) {
    const w = Math.max(1, Math.ceil((room.s1 - room.s0) / CELL));
    const h = Math.max(1, Math.ceil(room.depth / CELL));
    const free = new Uint8Array(w * h);
    for (let j = 0; j < h; j++) {
      for (let i = 0; i < w; i++) {
        const p = fromRoom(room, room.s0 + (i + 0.5) * CELL, (j + 0.5) * CELL);
        free[j * w + i] = fitsInRoom(room, p) ? 1 : 0;
      }
    }
    g = { room, w, h, free };
    GRIDS.set(room, g);
  }
  return g;
}

/** The cell of a world place: its column and row in the room's frame, or -1 off the grid. */
function cellOf(room: InsideRoom, g: Grid, x: number, z: number): number {
  const dx = x - room.ox;
  const dz = z - room.oz;
  const s = room.tx * dx + room.tz * dz - room.s0;
  const d = -(room.nx * dx + room.nz * dz);
  const i = Math.floor(s / CELL);
  const j = Math.floor(d / CELL);
  return i < 0 || j < 0 || i >= g.w || j >= g.h ? -1 : j * g.w + i;
}

function centre(room: InsideRoom, g: Grid, c: number): { x: number; z: number } {
  return fromRoom(room, room.s0 + ((c % g.w) + 0.5) * CELL, (Math.floor(c / g.w) + 0.5) * CELL);
}

/** The free cell nearest a place, within `START_NEAR` of it, or -1. */
function nearestFree(room: InsideRoom, g: Grid, x: number, z: number): number {
  const c = cellOf(room, g, x, z);
  if (c >= 0 && g.free[c] === 1) return c;
  const ci = c < 0 ? -1 : c % g.w;
  const cj = c < 0 ? -1 : Math.floor(c / g.w);
  if (c < 0) return -1;
  const r = Math.ceil(START_NEAR / CELL);
  let best = -1;
  let bestSq = START_NEAR * START_NEAR;
  for (let j = Math.max(0, cj - r); j <= Math.min(g.h - 1, cj + r); j++) {
    for (let i = Math.max(0, ci - r); i <= Math.min(g.w - 1, ci + r); i++) {
      const k = j * g.w + i;
      if (g.free[k] !== 1) continue;
      const p = centre(room, g, k);
      const sq = (p.x - x) * (p.x - x) + (p.z - z) * (p.z - z);
      if (sq <= bestSq) {
        bestSq = sq;
        best = k;
      }
    }
  }
  return best;
}

/** Whether a straight line from one world place to another is clear, by `blocked`, a step of a tenth of a metre at a time. */
export function lineClear(blocked: (x: number, z: number) => boolean, x0: number, z0: number, x1: number, z1: number): boolean {
  const dx = x1 - x0;
  const dz = z1 - z0;
  const n = Math.ceil(Math.sqrt(dx * dx + dz * dz) / 0.1);
  for (let k = 1; k <= n; k++) if (blocked(x0 + (dx * k) / n, z0 + (dz * k) / n)) return false;
  return true;
}

/**
 * The route from one place of a room to another, as the world places to walk to in turn (x, z, x, z, ...), the last the goal itself; or null where the goal is shut in or a start
 * stands further than `START_NEAR` from any free place. `blocked` says whether a place is in a wall or a thing that stands.
 */
export function findRoute(room: InsideRoom, blocked: (x: number, z: number) => boolean, x0: number, z0: number, x1: number, z1: number): number[] | null {
  const g = gridOf(room);
  const a = nearestFree(room, g, x0, z0);
  const b = nearestFree(room, g, x1, z1);
  if (a < 0 || b < 0) return null;
  const from = new Int32Array(g.w * g.h).fill(-2);
  const queue = new Int32Array(g.w * g.h);
  let head = 0;
  let tail = 0;
  from[a] = -1;
  queue[tail++] = a;
  while (head < tail && from[b] === -2) {
    const c = queue[head++] as number;
    const ci = c % g.w;
    const cj = (c - ci) / g.w;
    for (let dj = -1; dj <= 1; dj++) {
      for (let di = -1; di <= 1; di++) {
        if (di === 0 && dj === 0) continue;
        const ni = ci + di;
        const nj = cj + dj;
        if (ni < 0 || nj < 0 || ni >= g.w || nj >= g.h) continue;
        const k = nj * g.w + ni;
        if (g.free[k] !== 1 || from[k] !== -2) continue;
        // No cutting a corner of something that stands.
        if (di !== 0 && dj !== 0 && (g.free[cj * g.w + ni] !== 1 || g.free[nj * g.w + ci] !== 1)) continue;
        from[k] = c;
        queue[tail++] = k;
      }
    }
  }
  if (from[b] === -2) return null;
  const cells: number[] = [];
  for (let c = b; c !== -1; c = from[c] as number) cells.push(c);
  cells.reverse();
  // Pulled straight: from where they stand, on to the furthest cell of the route that a clear line reaches, and so on.
  const out: number[] = [];
  let px = x0;
  let pz = z0;
  let i = 0;
  while (i < cells.length) {
    let far = i;
    for (let k = cells.length - 1; k > i; k--) {
      const p = centre(room, g, cells[k] as number);
      if (lineClear(blocked, px, pz, p.x, p.z)) {
        far = k;
        break;
      }
    }
    const p = centre(room, g, cells[far] as number);
    px = p.x;
    pz = p.z;
    out.push(px, pz);
    i = far + 1;
  }
  // The goal itself, where it is not the cell's centre.
  if (px !== x1 || pz !== z1) out.push(x1, z1);
  return out;
}
