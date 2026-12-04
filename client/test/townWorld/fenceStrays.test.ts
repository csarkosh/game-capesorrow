import { describe, expect, it } from "vitest";
import { timeLimit } from "@csarkosh/engine/testing/timeLimit";
import { fencePanels, knockablesFor } from "../../src/sim/town/knockables.js";
import type { Fence } from "../../src/sim/town/types.js";
import { BOX_MARGIN, FALL_SECONDS, FENCE_MARGIN, RISE_SECONDS, lieSeconds, newKnocked, stepKnocked, turnedBox, type Down } from "../../src/game/town/knocked.js";
import { drawnKnockablesFor } from "../../src/game/town/knockedDrawn.js";
import { MeshBuilder } from "../../src/game/town/meshBuilder.js";
import { KNOCK_ALPHA } from "../../src/game/town/paint.js";
import { POST_HALF, fenceGeometry, type GateLeaf, type PostBook } from "../../src/game/town/props/fenceGeometry.js";
import { drawnGates, wallTest } from "../../src/game/town/props/fenceGates.js";
import { townGround } from "../../src/game/town/townGeometry.js";
import type { TownGround } from "../../src/game/town/townTypes.js";
import { WORLD_SEEDS } from "./world.js";

type Box = { cx: number; cz: number; ux: number; uz: number; hu: number; hv: number };
/** A vertex a fence draws that falls with what stands there: its place in the world and its height. */
type Vertex = { x: number; z: number; y: number };
/** A panel: its place in its run, the box the vertex stage is handed for it and the box it had with its margins alone. */
type Panel = { fence: number; s0: number; s1: number; box: Box; old: Box };
type Drawn = { g: TownGround; fences: readonly Fence[]; vertices: Vertex[][]; panels: Panel[]; leaves: GateLeaf[]; leafBoxes: Box[] };

const inside = (b: Box, x: number, z: number, grow = 0): boolean => {
  const dx = x - b.cx;
  const dz = z - b.cz;
  return Math.abs(dx * b.ux + dz * b.uz) < b.hu + grow && Math.abs(dx * b.uz - dz * b.ux) < b.hv + grow;
};
/** How far outside a box a place is (negative inside): the larger of what it overshoots along and across. */
const outBy = (b: Box, x: number, z: number): number => {
  const dx = x - b.cx;
  const dz = z - b.cz;
  return Math.max(Math.abs(dx * b.ux + dz * b.uz) - b.hu, Math.abs(dx * b.uz - dz * b.ux) - b.hv);
};

/** Every fence of a seed's town drawn as the town draws it (one book of posts, the walls), the vertices that fall with it, its panels' boxes and the gate leaves it reports. */
function drawn(seed: number): Drawn {
  const g = townGround(seed);
  const fences = g.plan.props.fences;
  const grid = drawnKnockablesFor(seed);
  const book: PostBook = new Map();
  const atWall = wallTest(g.plan, g.anchor);
  const vertices: Vertex[][] = [];
  const leaves: GateLeaf[] = [];
  for (const f of fences) {
    const solid = new MeshBuilder();
    const glass = new MeshBuilder();
    fenceGeometry(g, { solid: () => solid, glass: () => glass }, f, "full", book, atWall, (l) => leaves.push(l));
    const mine: Vertex[] = [];
    for (const a of [solid.finish(), glass.finish()]) {
      for (let i = 0; i < a.positions.length / 3; i++) {
        if (Math.abs((a.colors[i * 4 + 3] as number) - KNOCK_ALPHA) < 1e-4) mine.push({ x: a.positions[i * 3] as number, y: a.positions[i * 3 + 1] as number, z: a.positions[i * 3 + 2] as number });
      }
    }
    vertices.push(mine);
  }
  const panels: Panel[] = [];
  let id = grid.list.findIndex((k) => k.kind === "fence");
  fences.forEach((f, fence) => {
    for (const p of fencePanels(f)) {
      const k = grid.list[id] as (typeof grid.list)[number];
      const s = (p.cx - f.ax) * p.ux + (p.cz - f.az) * p.uz;
      const box = (b: { ux: number; uz: number; hu: number; hv: number }): Box => ({ cx: k.x, cz: k.z, ...b });
      panels.push({ fence, s0: s - p.hu, s1: s + p.hu, box: box(turnedBox(k, grid.fit.get(id))), old: box(turnedBox(k)) });
      id++;
    }
  });
  const leafBoxes = grid.list.slice(grid.list.length - drawnGates(g.plan, g.anchor).length).map((k) => ({ cx: k.x, cz: k.z, ...turnedBox(k, grid.fit.get(k.id)) }));
  return { g, fences, vertices, panels, leaves, leafBoxes };
}

const cache = new Map<number, Drawn>();
const drawnFor = (seed: number): Drawn => {
  let d = cache.get(seed);
  if (d === undefined) cache.set(seed, (d = drawn(seed)));
  return d;
};

/** Where a place is along a fence, from its first end. */
const alongOf = (d: Drawn, f: Fence, v: Vertex): number => {
  const len = Math.hypot(f.bx - f.ax, f.bz - f.az);
  return ((v.x - d.g.anchor.x - f.ax) * (f.bx - f.ax) + (v.z - d.g.anchor.z - f.az) * (f.bz - f.az)) / len;
};
/** Whether a place is at one of the two posts a drawn gate hangs between (within 6.5 cm of its foot: the leaf begins 7 cm from it). */
const atGatePost = (d: Drawn, f: Fence, v: Vertex): boolean => {
  if (f.gate === null) return false;
  const len = Math.hypot(f.bx - f.ax, f.bz - f.az);
  const dx = (f.bx - f.ax) / len;
  const dz = (f.bz - f.az) / len;
  return [-1, 1].some((e) => Math.hypot(v.x - (d.g.anchor.x + f.ax + dx * (f.gate!.at + (e * f.gate!.width) / 2)), v.z - (d.g.anchor.z + f.az + dz * (f.gate!.at + (e * f.gate!.width) / 2))) < 0.065);
};

describe("what a fence draws that falls", () => {
  it("lies in the box of a panel or of the gate's leaf, but for the gate's own two posts", () => {
    let total = 0;
    let posts = 0;
    for (const seed of WORLD_SEEDS) {
      const d = drawnFor(seed);
      const boxes = [...d.panels.map((p) => p.box), ...d.leafBoxes];
      const out = new Map<string, number>();
      d.fences.forEach((f, i) => {
        for (const v of d.vertices[i] as Vertex[]) {
          total++;
          if (boxes.some((b) => Math.abs(v.x - b.cx) < 8 && Math.abs(v.z - b.cz) < 8 && inside(b, v.x, v.z))) continue;
          if (atGatePost(d, f, v)) {
            posts++;
            continue;
          }
          const key = `${f.kind}`;
          out.set(key, (out.get(key) ?? 0) + 1);
        }
      });
      expect([...out.entries()]).toEqual([]);
    }
    console.log(`${total} vertices fall with the fences of ${WORLD_SEEDS.length} towns; ${posts} of them stand at a gate's posts`);
    expect(total).toBeGreaterThan(10_000);
  }, timeLimit(240_000));

  it("is drawn at a leaf for each gate the list of drawn gates has, and no other", () => {
    for (const seed of WORLD_SEEDS) {
      const d = drawnFor(seed);
      const listed = drawnGates(d.g.plan, d.g.anchor);
      expect(d.leaves).toEqual(listed);
      const gated = d.fences.filter((f) => f.gate !== null && Math.hypot(f.bx - f.ax, f.bz - f.az) >= 0.5).length;
      // Two lots' fences hang one gate in a gap, and a gate at a wall is not drawn: the list is at most the fences that have a gate.
      expect(listed.length).toBeGreaterThan(0);
      expect(listed.length).toBeLessThanOrEqual(gated);
      console.log(`seed ${seed}: ${listed.length} gates drawn of ${gated} fences with one`);
    }
  }, timeLimit(240_000));

  it("holds every vertex of a gate's leaf, in the box of the leaf, and not the gate's posts", () => {
    for (const seed of WORLD_SEEDS) {
      const d = drawnFor(seed);
      d.fences.forEach((f, i) => {
        if (f.gate === null) return;
        // (Restated for the estuary: the plan hangs a gate in some runs of wire, board and picket whose gap is not wholly in the run (its middle is at 9.6 m of a run 6.2 m long): the leaf is then drawn beside its run's last panel and the posts beyond its end, which no panel's box holds.
        // The leaf's own box is held for every gate whose gap lies in its run.)
        const run = Math.hypot(f.bx - f.ax, f.bz - f.az);
        if (f.gate.at - f.gate.width / 2 < 0 || f.gate.at + f.gate.width / 2 > run) return;
        const leaf = d.leaves.find((l) => Math.hypot(l.hingeX - (d.g.anchor.x + f.ax + ((f.bx - f.ax) / Math.hypot(f.bx - f.ax, f.bz - f.az)) * (f.gate!.at - f.gate!.width / 2)), l.hingeZ - (d.g.anchor.z + f.az + ((f.bz - f.az) / Math.hypot(f.bx - f.ax, f.bz - f.az)) * (f.gate!.at - f.gate!.width / 2))) < 1e-6);
        if (leaf === undefined) return;
        const box = d.leafBoxes[d.leaves.indexOf(leaf)] as Box;
        // What is of the leaf: along its line from the hinge to the tip, where no post stands.
        const mine = (d.vertices[i] as Vertex[]).filter((v) => {
          const t = (v.x - leaf.hingeX) * leaf.ux + (v.z - leaf.hingeZ) * leaf.uz;
          return t > 0.065 && t < Math.hypot(leaf.tipX - leaf.hingeX, leaf.tipZ - leaf.hingeZ) - 0.065 && Math.abs((v.x - leaf.hingeX) * leaf.uz - (v.z - leaf.hingeZ) * leaf.ux) < 0.12;
        });
        // The gap's own part of the fence has only the leaf's pieces: no panel is there.
        expect(mine.length).toBeGreaterThan(0);
        for (const v of mine) if (!inside(box, v.x, v.z)) throw new Error(`leaf vertex outside: t ${((v.x - leaf.hingeX) * leaf.ux + (v.z - leaf.hingeZ) * leaf.uz).toFixed(3)} across ${((v.x - leaf.hingeX) * leaf.uz - (v.z - leaf.hingeZ) * leaf.ux).toFixed(3)} kind ${f.kind} out ${outBy(box, v.x, v.z).toFixed(3)} hu ${box.hu} width ${f.gate!.width}`);
        // The posts' vertices lie outside the leaf's box.
        for (const v of d.vertices[i] as Vertex[]) if (atGatePost(d, f, v) && !d.panels.some((p) => inside(p.box, v.x, v.z))) expect(inside(box, v.x, v.z)).toBe(false);
      });
    }
  }, timeLimit(240_000));

  it("lets a panel take, beyond what its margins held before, only what is of its own run and of its own span and posts", () => {
    let extras = 0;
    let beyond = 0;
    let foreign = 0;
    for (const seed of WORLD_SEEDS) {
      const d = drawnFor(seed);
      for (const p of d.panels) {
        const f = d.fences[p.fence] as Fence;
        // What a post at the panel's end may reach past it along the fence: a wire fence's leans along it, up to 0.35 m, and the post's own half width.
        const post = f.kind === "wire" ? 0.35 + POST_HALF.wire : POST_HALF[f.kind];
        d.fences.forEach((other, j) => {
          for (const v of d.vertices[j] as Vertex[]) {
            if (Math.abs(v.x - p.box.cx) > 8 || Math.abs(v.z - p.box.cz) > 8) continue;
            if (!inside(p.box, v.x, v.z) || inside(p.old, v.x, v.z)) continue;
            extras++;
            if (j !== p.fence) {
              // Another fence's vertex is newly taken only by a panel whose box is wider than its margins made it: a board panel that leans or lies, whose top reaches out
              // further than the margin, or a wire fence's whose post leans along the fence.
              expect(["board", "wire"]).toContain(f.kind);
              expect(p.box.hv > p.old.hv + 1e-9 || p.box.hu > p.old.hu + 1e-9).toBe(true);
              foreign++;
              continue;
            }
            const s = alongOf(d, f, v);
            const past = Math.max(p.s0 - s, s - p.s1, 0);
            if (past > 1e-9) beyond++;
            expect(past).toBeLessThanOrEqual(post + 1e-6);
          }
        });
      }
    }
    console.log(`${extras} vertices newly in a panel's box: ${foreign} of another fence (where a fence meets another: the leaning boards' and the wire's leaning posts'), ${beyond} of its own run past its end (its posts, or the next panel's first boards)`);
  }, timeLimit(240_000));

  it("takes the next panel of the same run only where it stands nearer this panel than that one, but for the posts they share", () => {
    for (const seed of WORLD_SEEDS) {
      const d = drawnFor(seed);
      for (const p of d.panels) {
        const f = d.fences[p.fence] as Fence;
        const post = f.kind === "wire" ? 0.35 + POST_HALF.wire : POST_HALF[f.kind];
        for (const v of d.vertices[p.fence] as Vertex[]) {
          if (!inside(p.box, v.x, v.z)) continue;
          const s = alongOf(d, f, v);
          const mid = (p.s0 + p.s1) / 2;
          // Past this panel's end by more than a post reaches, and so nearer the next panel's middle than this one's: only the margins held before may take it.
          if (Math.abs(s - mid) > (p.s1 - p.s0) / 2 + post) expect(inside(p.old, v.x, v.z)).toBe(true);
        }
      }
    }
  }, timeLimit(240_000));

  it("takes no mailbox, bin, bench or other knockable newly into a panel's box", () => {
    for (const seed of WORLD_SEEDS) {
      const d = drawnFor(seed);
      const grid = drawnKnockablesFor(seed);
      let caught = 0;
      for (const k of grid.list) {
        if (k.kind === "fence") continue;
        for (const p of d.panels) {
          if (Math.abs(k.x - p.box.cx) > 8 || Math.abs(k.z - p.box.cz) > 8) continue;
          // The thing's own middle, and the reach its vertices have about it.
          const r = k.box ? Math.min(k.hu, k.hv) : k.r;
          if (outBy(p.box, k.x, k.z) < r && outBy(p.old, k.x, k.z) >= r) caught++;
        }
      }
      console.log(`seed ${seed}: ${caught} (panel, other knockable) pairs where the knockable's reach is newly in the panel's box`);
      expect(caught).toBe(0);
    }
  }, timeLimit(240_000));

  it("keeps the margins it always had as the least", () => {
    for (const seed of WORLD_SEEDS) {
      for (const p of drawnFor(seed).panels) {
        expect(p.box.hu).toBeGreaterThanOrEqual(p.old.hu - 1e-9);
        expect(p.box.hv).toBeGreaterThanOrEqual(p.old.hv - 1e-9);
        expect(p.old.hv - 0.07).toBeCloseTo(FENCE_MARGIN, 9);
        expect(p.old.hu - (p.s1 - p.s0) / 2).toBeCloseTo(BOX_MARGIN, 9);
      }
    }
  }, timeLimit(240_000));

  it("lays a gate's leaf flat in the direction a car goes through it, and stands it back up after a panel's time, with the simulation's list as it was", () => {
    for (const seed of WORLD_SEEDS) {
      const grid = drawnKnockablesFor(seed);
      const base = knockablesFor(seed);
      // The simulation's own ids and kinds are first and unchanged; the leaves come after, one box each.
      expect(grid.list.slice(0, base.list.length)).toEqual(base.list);
      const leaves = grid.list.slice(base.list.length);
      expect(leaves.length).toBe(drawnGates(townGround(seed).plan, townGround(seed).anchor).length);
      leaves.forEach((k, i) => expect(k.id).toBe(base.list.length + i));
      const k = leaves[0] as (typeof leaves)[number];
      for (const side of [1, -1]) {
        const set = newKnocked();
        const hx = -k.uz * side;
        const hz = k.ux * side;
        // A car at the leaf, going across its line, at 12 m/s.
        const down = stepKnocked(set, grid, [{ x: k.x, z: k.z, hx, hz, speed: 12, slip: 0 }], 1 / 60, () => 0);
        expect(down).toBeGreaterThanOrEqual(1);
        const d = set.list.find((q) => q.id === k.id) as Down;
        expect(d).toBeDefined();
        expect(d.dx).toBeCloseTo(hx, 9);
        expect(d.dz).toBeCloseTo(hz, 9);
        // The box is the leaf's own, with no margin along.
        expect([d.hu, d.hv]).toEqual([k.hu, k.hv]);
        for (let t = 0; t < lieSeconds("fence") + FALL_SECONDS + 0.2; t += 1 / 60) stepKnocked(set, grid, [], 1 / 60, () => 0);
        expect(set.list.some((q) => q.id === k.id && q.rising > 0)).toBe(true);
        for (let t = 0; t < RISE_SECONDS + 0.5; t += 1 / 60) stepKnocked(set, grid, [], 1 / 60, () => 0);
        expect(set.list.length).toBe(0);
      }
    }
  }, timeLimit(240_000));
});
