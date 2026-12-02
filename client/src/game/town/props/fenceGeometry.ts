/**
 * Fences, drawn along the lot lines the plan gave them, following the ground (every post stands on the ground at its own place, so a panel steps with
 * the slope). A **picket** fence has posts, two rails and a picket every hand's width, some missing or leaning, the paint (painted-siding layer, peeling by wear) in one of
 * six colours; a **board** fence is vertical weathered boards (the weathered-boards layer, with moss and grime, a panel leaning or down); **post-and-wire**
 * has timber posts and three thin strands; **chain-link** is galvanized posts and a top rail with the mesh as a sheet in the town's glass layer whose
 * diamonds of wire the shader draws (`CHAIN_SEED`, `townMaterial.ts`: filtered by the pixel, so they fade to a haze far off and never shimmer; a mesh of
 * real wires would). A gate hangs in the gap the plan left, shut or swung.
 */
import { withMat } from "../materials.js";
import { CHAIN_SEED } from "../buildingKit.js";
import type { Fx } from "../townSurface.js";
import type { MeshBuilder, Rgb, Vec3 } from "../meshBuilder.js";
import type { Surface } from "../townSurface.js";
import type { Detail, TownGround } from "../townTypes.js";
import type { Fence } from "../../../sim/town/types.js";
import { contactRibbon, contactBox, withContact } from "../contactShade.js";
import { groundAt, mixC, rnd, tube } from "./kit.js";
import { POST_DARK, POST_REACH, contactGround, footShadeOf } from "./propShade.js";

type Sink = (x: number, z: number) => MeshBuilder;

const PICKET_PAINT: readonly Rgb[] = [[0.55, 0.55, 0.52], [0.5, 0.46, 0.34], [0.22, 0.32, 0.4], [0.2, 0.3, 0.2], [0.3, 0.3, 0.3], [0.3, 0.26, 0.2]];
const GALV: Rgb = [0.3, 0.31, 0.32];
const TIMBER: Rgb = [0.2, 0.17, 0.13];
/** The chain-link's wire, new and rusted: bright zinc greys, and the brown an old fence goes. */
const WIRE_NEW: Rgb = [0.5, 0.51, 0.52];
const WIRE_RUST: Rgb = [0.3, 0.2, 0.13];
const PANEL = 2.4;
/** How far behind the posts' plane the pickets and the mesh stand, and how far in front of it the top rail: the posts' broad faces lie in that plane. */
const BEHIND = 0.03;
const RAIL_OUT = 0.035;

/** The places posts already stand, by 40 cm cell: a run of fence that meets another at a corner shares the post (two posts at one place are two sets of faces in one plane). */
export type PostBook = Map<string, [number, number][]>;

/** Whether a post stands within 20 cm of (x, z) already; if not, it is entered. */
function postTaken(book: PostBook, x: number, z: number, ns = ""): boolean {
  const cx = Math.floor(x / 0.4);
  const cz = Math.floor(z / 0.4);
  for (let i = -1; i <= 1; i++) {
    for (let j = -1; j <= 1; j++) {
      for (const q of book.get(`${ns}${cx + i},${cz + j}`) ?? []) if ((q[0] - x) * (q[0] - x) + (q[1] - z) * (q[1] - z) < 0.04) return true;
    }
  }
  const key = `${ns}${cx},${cz}`;
  const list = book.get(key);
  if (list === undefined) book.set(key, [[x, z]]);
  else list.push([x, z]);
  return false;
}

/**
 * The upright faces fences have laid, by the book of posts: a post's end face and a board fence's boards. Two that look the same way, lie within
 * 3 cm of one plane and overlap are two faces for the depth buffer to tell apart; the later one is drawn without the part the earlier covers.
 */
type Plane = { readonly nx: number; readonly nz: number; readonly d: number; t0: number; t1: number; readonly y0: number; readonly y1: number };
const PLANES = new WeakMap<PostBook, Plane[]>();

/** The faces laid so far that a face of this plane, `t0` to `t1` along it and `y0` to `y1` high, lies within 3 cm of. */
function clashing(book: PostBook, nx: number, nz: number, d: number, t0: number, t1: number, y0: number, y1: number): Plane[] {
  return (PLANES.get(book) ?? []).filter((q) => q.nx * nx + q.nz * nz > 0.9998 && Math.abs(q.d - d) < 0.03 && q.t0 < t1 && t0 < q.t1 && q.y0 < y1 && y0 < q.y1);
}

function lay(book: PostBook, p: Plane): void {
  const list = PLANES.get(book);
  if (list === undefined) PLANES.set(book, [p]);
  else list.push(p);
}

/** Whether a place is at a building's wall or under it (a run of fence laid along a wall lies in the wall's plane: its faces are the wall's, drawn twice). */
export type AtWall = (x: number, z: number) => boolean;

/**
 * The dark on the ground along a fence's foot (`contactRibbon`): how far it reaches on either side, how deep it is at a post's foot, and the share of that along the
 * line between. Boards shut the sky out as a low wall does; pickets half do; a chain-link's mesh and three strands of wire do not, and only their posts (and, under the mesh, a trace of a line) are seen to stand in the ground.
 * `rise`: how far up the fence its own foot is darker.
 */
export const FENCE_SHADE: { readonly [K in Fence["kind"]]: { readonly reach: number; readonly line: number; readonly dark: number; readonly rise: number } } = {
  board: { reach: 0.85, line: 1, dark: 0.92, rise: 0.8 },
  picket: { reach: 0.55, line: 0.85, dark: 0.9, rise: 0.5 },
  chain: { reach: 0.45, line: 0.55, dark: POST_DARK, rise: 0.45 },
  wire: { reach: POST_REACH, line: 0, dark: POST_DARK, rise: 0.4 },
};
/** Where a building stands within a fence's reach the sheet stops this far out on that side, so that none of it lies in the building. */
const NARROW = 0.15;

/** The runs of fence that have their dark on the ground: two lots' fences along one line have one. */
const RIBBONS = new WeakMap<PostBook, [number, number, number, number][]>();

function ribboned(book: PostBook, x: number, z: number, dx: number, dz: number): boolean {
  return (RIBBONS.get(book) ?? []).some(([ax, az, bx, bz]) => {
    const l = Math.hypot(bx - ax, bz - az);
    const ux = (bx - ax) / l;
    const uz = (bz - az) / l;
    const s = (x - ax) * ux + (z - az) * uz;
    return s > 0 && s < l && Math.abs((x - ax) * uz - (z - az) * ux) < 0.3 && Math.abs(ux * dx + uz * dz) > 0.95;
  });
}

export function fenceGeometry(g: TownGround, sinks: { solid: Sink; glass: Sink; shade?: Sink }, f: Fence, detail: Detail, book: PostBook = new Map(), atWall: AtWall = () => false): void {
  const len = Math.hypot(f.bx - f.ax, f.bz - f.az);
  if (len < 0.5) return;
  const ax = g.anchor.x + f.ax;
  const az = g.anchor.z + f.az;
  const dx = (f.bx - f.ax) / len;
  const dz = (f.bz - f.az) / len;
  const n = panelsOf(f, len);
  // The ground along the fence, as the posts' feet have it: a corner's height over it is its height over the line between the two posts it stands between.
  const feet = Array.from({ length: n + 1 }, (_, k) => groundAt(g, ax + (dx * len * k) / n, az + (dz * len * k) / n));
  const over = (p: readonly [number, number, number]): number => {
    const t = Math.min(n, Math.max(0, (((p[0] - ax) * dx + (p[2] - az) * dz) * n) / len));
    const k = Math.min(n - 1, Math.floor(t));
    return p[1] - ((feet[k] as number) + ((feet[k + 1] as number) - (feet[k] as number)) * (t - k));
  };
  sinks.solid(ax, az).withShade(footShadeOf(over, FENCE_SHADE[f.kind].rise), () => fenceDrawn(g, sinks, f, detail, book, atWall));
  withContact(sinks.shade?.(ax, az), () => fenceFoot(g, f, book, atWall, ax, az, dx, dz, len, n));
}

/** How many panels a fence `len` metres long has: a post at every panel's end. */
function panelsOf(f: Fence, len: number): number {
  return Math.max(1, Math.round(len / (f.kind === "wire" || f.kind === "chain" ? 3 : PANEL)));
}

/** The dark on the ground along a fence: a ribbon a run of panels that stand, and a spot at each post of its gate. */
function fenceFoot(g: TownGround, f: Fence, book: PostBook, atWall: AtWall, ax: number, az: number, dx: number, dz: number, len: number, n: number): void {
  const look = FENCE_SHADE[f.kind];
  const ground = contactGround(g, atWall);
  const panel = len / n;
  const gate = f.gate;
  // How far the sheet goes on either side of each panel: null where the panel has none.
  const wide = Array.from({ length: n }, (_, k): readonly [number, number] | null => {
    const s = (k + 0.5) * panel;
    if (gate !== null && Math.abs(s - gate.at) < gate.width / 2 - 0.01) return null;
    const x = ax + dx * s;
    const z = az + dz * s;
    if (atWall(x, z) || ribboned(book, x, z, dx, dz)) return null;
    const side = (sd: number): number => ([1, 0.6].some((q) => atWall(x - dz * sd * look.reach * q, z + dx * sd * look.reach * q)) ? NARROW : look.reach);
    return [side(-1), side(1)];
  });
  const runs: [number, number, number, number][] = [];
  for (let k = 0; k < n; ) {
    const w = wide[k] as readonly [number, number] | null;
    let e = k + 1;
    while (e < n && w !== null && wide[e]?.[0] === w[0] && wide[e]?.[1] === w[1]) e++;
    if (w !== null) {
      const at: [number, number] = [ax + dx * k * panel, az + dz * k * panel];
      contactRibbon(at, dx, dz, panel, e - k, look.reach, w, look.line, look.dark, ground.heightAt);
      runs.push([at[0], at[1], ax + dx * e * panel, az + dz * e * panel]);
    }
    k = e;
  }
  RIBBONS.set(book, [...(RIBBONS.get(book) ?? []), ...runs]);
  if (gate === null) return;
  for (const s of [gate.at - gate.width / 2, gate.at + gate.width / 2]) {
    const x = ax + dx * s;
    const z = az + dz * s;
    if (atWall(x, z)) continue;
    const y = ground.heightAt(x, z);
    contactBox({ x, z, fx: dx, fz: dz, planeAt: () => y }, ground, [0.06, 0.06], 0.02, POST_REACH, POST_DARK);
  }
}

function fenceDrawn(g: TownGround, sinks: { solid: Sink; glass: Sink }, f: Fence, detail: Detail, book: PostBook, atWall: AtWall): void {
  const ax = g.anchor.x + f.ax;
  const az = g.anchor.z + f.az;
  const bx = g.anchor.x + f.bx;
  const bz = g.anchor.z + f.bz;
  const len = Math.sqrt((bx - ax) * (bx - ax) + (bz - az) * (bz - az));
  const dx = (bx - ax) / len;
  const dz = (bz - az) / len;
  const nx = -dz;
  const nz = dx;
  const m = sinks.solid(ax, az);
  const gl = sinks.glass(ax, az);
  const low = detail === "low";
  const n = panelsOf(f, len);
  const gate = f.gate;
  const inGate = (s: number): boolean => gate !== null && s > gate.at - gate.width / 2 + 0.01 && s < gate.at + gate.width / 2 - 0.01;
  const at = (s: number): { x: number; z: number; y: number } => {
    const x = ax + dx * s;
    const z = az + dz * s;
    return { x, z, y: groundAt(g, x, z) - 0.03 };
  };
  const H = f.kind === "picket" ? 1.05 : f.kind === "board" ? 1.8 : f.kind === "wire" ? 1.15 : 1.5;
  const paint = PICKET_PAINT[f.paint % PICKET_PAINT.length] as Rgb;
  const old = f.wear;
  const surfBoard = (o: Vec3): Surface => ({ layer: "planks_weathered", frame: { origin: o, u: [0, 1, 0], v: [dx, 0, dz] }, tint: [0.85 + rnd(f.seed, 3) * 0.2, 0.84, 0.8], wear: 0.1 + old * 0.5, wearKind: "moss", wear2: 0.15 + old * 0.2, wearKind2: "grime", streaks2: true });
  const surfPicket = (o: Vec3): Surface => ({ layer: "siding_painted", frame: { origin: o, u: [dx, 0, dz], v: [0, 1, 0] }, tint: paint, wear: old * 0.75, wearKind: "peel", wear2: 0.1, wearKind2: "grime" });
  // The posts' material: steel for chain link, painted boards for pickets, bare timber for the rest.
  const postMat = f.kind === "chain" ? "steel" : f.kind === "picket" ? "boards" : "wood";
  // The chain-link's mesh, as its sheet carries it (`CHAIN_SEED`): its wire's colour, and its corners' places in metres along the fence and up, for the diamonds.
  const wireC = mixC(WIRE_NEW, WIRE_RUST, old * 0.6);
  const mesh = (uvs: readonly (readonly [number, number])[]): Fx => ({ clear: 0.5, seed: CHAIN_SEED, size: [wireC[0], wireC[1]], tilt: [wireC[2], 1], uvs });
  // A post is two crossed quads, upright (a leaning one tilts); the low tier leaves the posts of a wire and chain fence out.
  const postBox = (s: number, h: number, w: number, c: Rgb, lean = 0): void => {
    const p = at(s);
    if (low && (f.kind === "wire" || f.kind === "chain")) return;
    if (atWall(p.x, p.z) || postTaken(book, p.x, p.z)) return;
    // A post of a wire fence leans along the fence, in its own plane, so that no strand crosses the plane of a leaning face; the others lean out of it.
    const lx = f.kind === "wire" ? dx : nx;
    const lz = f.kind === "wire" ? dz : nz;
    const tx = p.x + lx * lean;
    const tz = p.z + lz * lean;
    withMat(postMat, () => {
      m.poly([[p.x - dx * w, p.y, p.z - dz * w], [p.x + dx * w, p.y, p.z + dz * w], [tx + dx * w, p.y + h, tz + dz * w], [tx - dx * w, p.y + h, tz - dz * w]], [nx, 0, nz], c);
      m.poly([[p.x + dx * w, p.y, p.z + dz * w], [p.x - dx * w, p.y, p.z - dz * w], [tx - dx * w, p.y + h, tz - dz * w], [tx + dx * w, p.y + h, tz + dz * w]], [-nx, 0, -nz], c);
    });
    if (!low) {
      // The post's end face is left out where a board of another fence already lies across its place (a fence that turns at the post).
      const t = (x: number, z: number): number => -dz * x + dx * z;
      const t0 = Math.min(t(p.x, p.z), t(tx, tz)) - w;
      const t1 = Math.max(t(p.x, p.z), t(tx, tz)) + w;
      const dd = dx * p.x + dz * p.z;
      if (clashing(book, dx, dz, dd, t0, t1, p.y, p.y + h).length === 0) {
        lay(book, { nx: dx, nz: dz, d: dd, t0, t1, y0: p.y, y1: p.y + h });
        withMat(postMat, () => m.poly([[p.x - nx * w, p.y, p.z - nz * w], [p.x + nx * w, p.y, p.z + nz * w], [tx + nx * w, p.y + h, tz + nz * w], [tx - nx * w, p.y + h, tz - nz * w]], [dx, 0, dz], c));
      }
    }
  };
  // Posts.
  const postC: Rgb = f.kind === "chain" ? GALV : f.kind === "picket" ? mixC(paint, TIMBER, 0.2) : mixC(TIMBER, [0.3, 0.28, 0.25], rnd(f.seed, 1) * 0.6);
  // How far a board fence's panel k leans out at its top (0 when it stands), as the panels below draw it.
  const panelLean = (k: number): number => {
    if (f.kind !== "board" || k < 0 || k >= n) return 0;
    const missing = rnd(f.seed, 100 + k);
    return missing < old * 0.2 ? 0.4 + rnd(f.seed, 130 + k) * 0.8 : missing < old * 0.4 ? 0.1 + rnd(f.seed, 131 + k) * 0.2 : 0;
  };
  for (let k = 0; k <= n; k++) {
    const s = (len * k) / n;
    if (inGate(s)) continue;
    // A post beside a leaning panel of boards stands: leaning out of the fence's plane with it, its face would lie in the boards' plane.
    const leans = rnd(f.seed, 50 + k) < old * 0.3 && panelLean(k - 1) === 0 && panelLean(k) === 0;
    postBox(s, H + (f.kind === "picket" ? 0.1 : 0.05), f.kind === "chain" ? 0.04 : f.kind === "board" ? 0.06 : 0.05, postC, leans ? 0.15 + rnd(f.seed, 80 + k) * 0.2 : 0);
  }
  for (let k = 0; k < n; k++) {
    const s0 = (len * k) / n;
    const s1 = (len * (k + 1)) / n;
    const mid = (s0 + s1) / 2;
    if (inGate(mid)) continue;
    if (atWall(at(mid).x, at(mid).z)) continue;
    // A panel's end that runs a little into a building's wall (a fence that meets a corner) is cut back to the wall's margin, so that its boards do not lie over the foundation's end.
    let from = s0;
    let to = s1;
    for (let t = 0; t < 10 && atWall(at(from).x, at(from).z) && from < mid; k++) from += 0.05;
    for (let t = 0; t < 10 && atWall(at(to).x, at(to).z) && to > mid; k++) to -= 0.05;
    const a = at(from);
    const b = at(to);
    const missing = rnd(f.seed, 100 + k);
    if (f.kind === "board") {
      const down = missing < old * 0.2;
      const lean = panelLean(k);
      const sg = rnd(f.seed, 160 + k) < 0.5 ? 1 : -1;
      const top = (p: { x: number; z: number; y: number }, side: number): Vec3 => [p.x + nx * lean * side * sg * (down ? 1.3 : 1), p.y + H * (down ? 0.55 : 1 - lean * 0.3), p.z + nz * lean * side * sg * (down ? 1.3 : 1)];
      const a2 = a;
      const b2 = b;
      const face = (hint: Vec3, off: number): void => {
        const o = off;
        // Along the fence, from the first board's end to the last; a post's end face that another fence laid across it takes its part of the boards (the post is there).
        const k = hint[0] * nx + hint[2] * nz > 0 ? 1 : -1;
        // Along the plane: its own axis, turned from its normal.
        const tc = (x: number, z: number): number => -k * nz * x + k * nx * z;
        const ta = tc(a2.x, a2.z);
        const tb = tc(b2.x, b2.z);
        const dFace = k * (nx * (a2.x + nx * o) + nz * (a2.z + nz * o));
        let u0 = 0;
        let u1 = 1;
        if (Math.abs(tb - ta) > 1e-6) {
          for (const q of clashing(book, k * nx, k * nz, dFace, Math.min(ta, tb), Math.max(ta, tb), Math.min(a2.y, b2.y), Math.max(a2.y, b2.y) + H)) {
            const f0 = (q.t0 - ta) / (tb - ta);
            const f1 = (q.t1 - ta) / (tb - ta);
            const near = Math.min(f0, f1);
            const far = Math.max(f0, f1);
            if (near <= u0 + 1e-6) u0 = Math.max(u0, far);
            else if (far >= u1 - 1e-6) u1 = Math.min(u1, near);
          }
        }
        if (u1 - u0 < 0.02) return;
        const lp = (u: number): { x: number; z: number; y: number } => ({ x: a2.x + (b2.x - a2.x) * u, z: a2.z + (b2.z - a2.z) * u, y: a2.y + (b2.y - a2.y) * u });
        const p0 = lp(u0);
        const p1 = lp(u1);
        lay(book, { nx: k * nx, nz: k * nz, d: dFace, t0: Math.min(tc(p0.x, p0.z), tc(p1.x, p1.z)), t1: Math.max(tc(p0.x, p0.z), tc(p1.x, p1.z)), y0: Math.min(a2.y, b2.y), y1: Math.max(a2.y, b2.y) + H });
        m.poly([[p0.x + nx * o, p0.y, p0.z + nz * o], [p1.x + nx * o, p1.y, p1.z + nz * o], top({ x: p1.x + nx * o, z: p1.z + nz * o, y: p1.y }, 1), top({ x: p0.x + nx * o, z: p0.z + nz * o, y: p0.y }, 1)], hint, [0.3, 0.28, 0.25], surfBoard([a.x, a.y, a.z]));
      };
      face([nx, 0.2 * lean * sg, nz], 0.045);
      face([-nx, 0.2 * lean * sg, -nz], -0.045);
      // The cap along the top.
      if (!low && !down) withMat("wood", () => m.poly([[a.x + nx * 0.07, a.y + H, a.z + nz * 0.07], [b.x + nx * 0.07, b.y + H, b.z + nz * 0.07], [b.x - nx * 0.07, b.y + H, b.z - nz * 0.07], [a.x - nx * 0.07, a.y + H, a.z - nz * 0.07]], [0, 1, 0], mixC(TIMBER, [0.3, 0.28, 0.25], 0.4), undefined, { back: true }));
    } else if (f.kind === "picket") {
      if (!low) for (const y of [0.25, 0.75]) withMat("boards", () => m.poly([[a.x + nx * 0.03, a.y + y, a.z + nz * 0.03], [b.x + nx * 0.03, b.y + y, b.z + nz * 0.03], [b.x + nx * 0.03, b.y + y + 0.07, b.z + nz * 0.03], [a.x + nx * 0.03, a.y + y + 0.07, a.z + nz * 0.03]], [nx, 0, nz], postC, undefined, { back: true }));
      if (low) {
        withMat("boards", () => m.poly([[a.x - nx * BEHIND, a.y + 0.05, a.z - nz * BEHIND], [b.x - nx * BEHIND, b.y + 0.05, b.z - nz * BEHIND], [b.x - nx * BEHIND, b.y + H - 0.05, b.z - nz * BEHIND], [a.x - nx * BEHIND, a.y + H - 0.05, a.z - nz * BEHIND]], [nx, 0, nz], paint, undefined, { back: true }));
        continue;
      }
      const count = Math.max(2, Math.round((s1 - s0) / 0.14));
      for (let i = 0; i < count; i++) {
        const r = rnd(f.seed, 300 + k * 40 + i);
        if (r < old * 0.18) continue;
        const t = (i + 0.5) / count;
        // Behind the posts' plane (and the rails in front of it), so a picket by a post is not a face in the post's own plane.
        const px = a.x + (b.x - a.x) * t - nx * BEHIND;
        const pz = a.z + (b.z - a.z) * t - nz * BEHIND;
        const py = a.y + (b.y - a.y) * t;
        const w = 0.042;
        const lean = r > 1 - old * 0.12 ? (r - 0.9) * 2 : 0;
        const h = H - 0.05 - (r < old * 0.3 ? 0.18 : 0);
        const o: Vec3 = [px, py, pz];
        const q: Vec3[] = [[px - dx * w, py + 0.04, pz - dz * w], [px + dx * w, py + 0.04, pz + dz * w], [px + dx * w + nx * lean, py + h, pz + dz * w + nz * lean], [px + nx * lean * 1.1, py + h + 0.07, pz + nz * lean * 1.1], [px - dx * w + nx * lean, py + h, pz - dz * w + nz * lean]];
        withMat("boards", () => m.poly(q, [nx, 0, nz], paint, surfPicket(o), { back: true }));
      }
    } else if (f.kind === "wire") {
      if (low) continue;
      for (const y of [0.4, 0.78, 1.1]) {
        if (rnd(f.seed, 200 + k * 3 + Math.floor(y * 10)) < old * 0.15) continue;
        const pts: Vec3[] = [];
        for (let i = 0; i <= 1; i++) {
          // The strand stops 3 cm short of each post, so its end is not a face in the post's own plane.
          const t = 0.03 / Math.max(0.01, s1 - s0) + i * (1 - 0.06 / Math.max(0.01, s1 - s0));
          pts.push([a.x + (b.x - a.x) * t + nx * 0.05, a.y + (b.y - a.y) * t + y - 0.05 * Math.sin(t * Math.PI), a.z + (b.z - a.z) * t + nz * 0.05]);
        }
        tube(m, pts, 0.018, [0.18, 0.17, 0.16], 3, true);
      }
    } else {
      // Chain-link: the mesh as a see-through sheet (both ways), a top rail, a tension wire at the foot.
      const top = (p: { x: number; z: number; y: number }, w: number): Vec3 => [p.x, p.y + H - 0.05 - (rnd(f.seed, 400 + k) < old * 0.15 ? 0.4 * w : 0), p.z];
      const back = (p: Vec3): Vec3 => [p[0] - nx * BEHIND, p[1], p[2] - nz * BEHIND];
      const pa: Vec3 = back([a.x, a.y + 0.06, a.z]);
      const pb: Vec3 = back([b.x, b.y + 0.06, b.z]);
      const ta = back(top(a, 0));
      const tb = back(top(b, 1));
      gl.poly([pa, pb, tb, ta], [nx, 0, nz], wireC, undefined, mesh([[s0, pa[1]], [s1, pb[1]], [s1, tb[1]], [s0, ta[1]]]));
      // The top rail stands in front of the posts' plane, so its faces are not within 2 cm of theirs.
      if (!low) withMat("steel", () => tube(m, [[a.x + nx * RAIL_OUT, a.y + H, a.z + nz * RAIL_OUT], [b.x + nx * RAIL_OUT, b.y + H, b.z + nz * RAIL_OUT]], 0.022, GALV, 3));
    }
  }
  // The gate.
  // Two lots' fences along one lot line each hang a gate in the same gap: one is drawn.
  if (gate !== null && !atWall(ax + dx * gate.at, az + dz * gate.at) && !postTaken(book, ax + dx * gate.at, az + dz * gate.at, "gate")) {
    const s0 = gate.at - gate.width / 2;
    const hinge = at(s0);
    const th = gate.open * 1.3;
    const ex = Math.cos(th) * gate.width;
    const ez = Math.sin(th) * gate.width * (rnd(f.seed, 9) < 0.5 ? 1 : -1);
    const tipX = hinge.x + dx * ex + nx * ez;
    const tipZ = hinge.z + dz * ex + nz * ez;
    const tipY = groundAt(g, tipX, tipZ) - 0.03 + (gate.open > 0.5 ? -0.08 : 0);
    postBox(s0, H + 0.1, 0.06, postC);
    postBox(gate.at + gate.width / 2, H + 0.1, 0.06, postC);
    const hh = H * 0.9;
    const gx = tipZ - hinge.z;
    const gz = -(tipX - hinge.x);
    const gl2 = Math.sqrt(gx * gx + gz * gz) || 1;
    // The leaf stands 3 cm to the side its face looks along, and what is fixed to it 4 cm: nothing of it lies within 2 cm of the posts' plane or of its own.
    const sh = (p: Vec3, d: number): Vec3 => [p[0] + (gx / gl2) * d, p[1], p[2] + (gz / gl2) * d];
    const q: Vec3[] = [sh([hinge.x, hinge.y + 0.15, hinge.z], 0.03), sh([tipX, tipY + 0.15, tipZ], 0.03), sh([tipX, tipY + hh, tipZ], 0.03), sh([hinge.x, hinge.y + hh, hinge.z], 0.03)];
    if (f.kind === "chain") {
      const uq: [number, number][] = [[0, (q[0] as Vec3)[1]], [gate.width, (q[1] as Vec3)[1]], [gate.width, (q[2] as Vec3)[1]], [0, (q[3] as Vec3)[1]]];
      gl.poly(q, [gx / gl2, 0, gz / gl2], wireC, undefined, mesh(uq));
      gl.poly([q[1] as Vec3, q[0] as Vec3, q[3] as Vec3, q[2] as Vec3], [-gx / gl2, 0, -gz / gl2], wireC, undefined, mesh([uq[1], uq[0], uq[3], uq[2]] as [number, number][]));
      withMat("steel", () => tube(m, [sh(q[3] as Vec3, 0.01), sh(q[2] as Vec3, 0.01)], 0.022, GALV, 3));
    } else if (f.kind === "wire") {
      for (const y of [0.4, 0.78, 1.1]) tube(m, [sh([hinge.x, hinge.y + y, hinge.z], 0.04), sh([tipX, tipY + y, tipZ], 0.04)], 0.02, [0.3, 0.26, 0.2], 3, true);
    } else {
      const sf: Surface = f.kind === "board" ? surfBoard([hinge.x, hinge.y, hinge.z]) : surfPicket([hinge.x, hinge.y, hinge.z]);
      const c: Rgb = f.kind === "board" ? [0.3, 0.28, 0.25] : paint;
      m.poly(q, [gx / gl2, 0, gz / gl2], c, sf);
      m.poly([q[1] as Vec3, q[0] as Vec3, q[3] as Vec3, q[2] as Vec3], [-gx / gl2, 0, -gz / gl2], c, sf);
      withMat(postMat, () => m.prism(sh([hinge.x, hinge.y + 0.2, hinge.z], 0.07), sh([tipX, tipY + hh - 0.05, tipZ], 0.07), 0.025, 3, postC, null));
    }
  }
}
