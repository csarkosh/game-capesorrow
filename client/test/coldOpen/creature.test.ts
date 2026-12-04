import { describe, expect, it } from "vitest";
import { MeshBuilder, type MeshArrays } from "../../src/game/town/meshBuilder.js";
import { FOV } from "../../src/film/streetPath.js";
import { CREATURE_TUBES, creatureDigest, creatureGeometry, placeCreature, type Tube } from "../../src/game/coldOpen/creature.js";

/** The film's frame height, px, and the pixels a radian covers at the street film's lens (a vertical field of view). */
const FRAME_HEIGHT = 640;
const PX_PER_RAD = FRAME_HEIGHT / 2 / Math.tan(FOV / 2);

const tube = (name: string): Tube => {
  const t = CREATURE_TUBES.find((c) => c.name === name);
  if (t === undefined) throw new Error(`no tube ${name}`);
  return t;
};
const joint = (name: string, label: string): readonly [number, number, number] => {
  const r = tube(name).rings.find((g) => g.joint === label);
  if (r === undefined) throw new Error(`no ${label} on ${name}`);
  return r.at;
};

function extent(a: MeshArrays, axis: 0 | 1 | 2): [number, number] {
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = axis; i < a.positions.length; i += 3) {
    lo = Math.min(lo, a.positions[i] as number);
    hi = Math.max(hi, a.positions[i] as number);
  }
  return [lo, hi];
}

/** For each triangle, the sign of its first edge crossed with its second against its first corner's normal. */
function windings(a: MeshArrays): number[] {
  const p = a.positions;
  const n = a.normals;
  const out: number[] = [];
  for (let t = 0; t < a.indices.length; t += 3) {
    const [i, j, k] = [a.indices[t] as number, a.indices[t + 1] as number, a.indices[t + 2] as number];
    const e1 = [(p[j * 3] as number) - (p[i * 3] as number), (p[j * 3 + 1] as number) - (p[i * 3 + 1] as number), (p[j * 3 + 2] as number) - (p[i * 3 + 2] as number)];
    const e2 = [(p[k * 3] as number) - (p[i * 3] as number), (p[k * 3 + 1] as number) - (p[i * 3 + 1] as number), (p[k * 3 + 2] as number) - (p[i * 3 + 2] as number)];
    const c = [e1[1]! * e2[2]! - e1[2]! * e2[1]!, e1[2]! * e2[0]! - e1[0]! * e2[2]!, e1[0]! * e2[1]! - e1[1]! * e2[0]!];
    out.push(Math.sign(c[0]! * (n[i * 3] as number) + c[1]! * (n[i * 3 + 1] as number) + c[2]! * (n[i * 3 + 2] as number)));
  }
  return out;
}

describe("the creature", () => {
  const g = creatureGeometry();

  it("is 9 to 11 m tall, stands on y = 0, and is thin: under 2.6 m across with its arms and 2.2 m deep", () => {
    const [y0, y1] = extent(g, 1);
    expect(Math.abs(y0)).toBeLessThan(1e-6);
    expect(y1 - y0).toBeGreaterThanOrEqual(9);
    expect(y1 - y0).toBeLessThanOrEqual(11);
    const [x0, x1] = extent(g, 0);
    const [z0, z1] = extent(g, 2);
    expect(x1 - x0).toBeLessThan(2.6);
    expect(z1 - z0).toBeLessThan(2.2);
  });

  it("is at least 1 m across in the body and 0.35 m in the limbs, so it reads at 100 to 150 m at the film's lens", () => {
    const torso = tube("torso");
    expect(Math.max(...torso.rings.map((r) => 2 * r.rx))).toBeGreaterThanOrEqual(1);
    for (const name of ["leg.right", "leg.left", "arm.right", "arm.left"]) {
      expect(Math.max(...tube(name).rings.map((r) => 2 * Math.min(r.rx, r.rz)))).toBeGreaterThanOrEqual(0.35);
    }
    // At the far end of the places (150 m): over 40 px tall at the frame's centre, the body over 4 px across.
    const [y0, y1] = extent(g, 1);
    expect(((y1 - y0) / 150) * PX_PER_RAD).toBeGreaterThan(40);
    expect((1 / 150) * PX_PER_RAD).toBeGreaterThan(4);
  });

  it("hangs its hands past its knees, stoops forward, and holds its left shoulder lower than its right", () => {
    for (const side of ["right", "left"]) {
      expect(joint(`arm.${side}`, "tip")[1]).toBeLessThan(joint(`leg.${side}`, "knee")[1]);
    }
    // Forward is +z: the head stands well ahead of the hips.
    expect(joint("head", "crown")[2] - joint("torso", "hips")[2]).toBeGreaterThan(0.5);
    // Its right is +x; the left shoulder (-x) is lower, but only a little.
    const drop = joint("arm.right", "shoulder")[1] - joint("arm.left", "shoulder")[1];
    expect(drop).toBeGreaterThan(0.15);
    expect(drop).toBeLessThan(0.5);
    expect(joint("arm.right", "shoulder")[0]).toBeGreaterThan(0);
    // A small head: under a tenth of its height.
    const head = tube("head").rings;
    expect(Math.abs(head[head.length - 1]!.at[1] - head[0]!.at[1])).toBeLessThan(1.0);
  });

  it("is a closed, sane mesh of a few thousand triangles at most, wound as the town's builder winds a box", () => {
    expect(g.indices.length % 3).toBe(0);
    expect(g.indices.length / 3).toBeGreaterThan(100);
    expect(g.indices.length / 3).toBeLessThan(4000);
    for (const v of g.positions) expect(Number.isFinite(v)).toBe(true);
    for (let i = 0; i < g.normals.length; i += 3) {
      expect(Math.hypot(g.normals[i] as number, g.normals[i + 1] as number, g.normals[i + 2] as number)).toBeCloseTo(1, 5);
    }
    // Welded by place, every edge is used exactly twice, once each way: closed shells with one winding.
    const id = new Map<string, number>();
    const key = (v: number): number => {
      const k = `${Math.round((g.positions[v * 3] as number) * 1e4)},${Math.round((g.positions[v * 3 + 1] as number) * 1e4)},${Math.round((g.positions[v * 3 + 2] as number) * 1e4)}`;
      let n = id.get(k);
      if (n === undefined) {
        n = id.size;
        id.set(k, n);
      }
      return n;
    };
    const edges = new Map<string, number>();
    const p = g.positions;
    for (let t = 0; t < g.indices.length; t += 3) {
      const tri = [key(g.indices[t] as number), key(g.indices[t + 1] as number), key(g.indices[t + 2] as number)];
      expect(new Set(tri).size).toBe(3);
      const [i, j, k] = [g.indices[t] as number, g.indices[t + 1] as number, g.indices[t + 2] as number];
      const ab = [(p[j * 3] as number) - (p[i * 3] as number), (p[j * 3 + 1] as number) - (p[i * 3 + 1] as number), (p[j * 3 + 2] as number) - (p[i * 3 + 2] as number)];
      const ac = [(p[k * 3] as number) - (p[i * 3] as number), (p[k * 3 + 1] as number) - (p[i * 3 + 1] as number), (p[k * 3 + 2] as number) - (p[i * 3 + 2] as number)];
      const area = Math.hypot(ab[1]! * ac[2]! - ab[2]! * ac[1]!, ab[2]! * ac[0]! - ab[0]! * ac[2]!, ab[0]! * ac[1]! - ab[1]! * ac[0]!) / 2;
      expect(area).toBeGreaterThan(1e-5);
      for (let e = 0; e < 3; e++) {
        const a = tri[e]!;
        const b = tri[(e + 1) % 3]!;
        edges.set(`${a}>${b}`, (edges.get(`${a}>${b}`) ?? 0) + 1);
      }
    }
    for (const [k, n] of edges) {
      const [a, b] = k.split(">");
      expect(n, `edge ${k}`).toBe(1);
      expect(edges.get(`${b}>${a}`), `edge ${k} has no twin`).toBe(1);
    }
    // The town's own winding, read off a box the builder lays.
    const box = new MeshBuilder();
    box.box(0, 0, 0, 1, 0, 1, 1, 1, [1, 1, 1], [1, 1, 1], true, [1, 1, 1]);
    const own = windings(box.finish())[0]!;
    expect(own).not.toBe(0);
    expect(windings(g).every((s) => s === own)).toBe(true);
  });

  it("is near black, one colour", () => {
    for (let i = 0; i < g.colors.length; i += 4) {
      expect(Math.max(g.colors[i] as number, g.colors[i + 1] as number, g.colors[i + 2] as number)).toBeLessThan(0.05);
    }
  });

  it("is placed standing on a point, turned to face a way, its winding kept", () => {
    const placed = placeCreature(g, { x: -127, y: 7.6, z: -105.7 }, { x: -1, z: 0 });
    expect(extent(placed, 1)[0]).toBeCloseTo(7.6, 6);
    // Facing -x: the head is further toward -x than the feet are.
    const head = joint("head", "crown");
    const hips = joint("torso", "hips");
    expect(head[2]).toBeGreaterThan(hips[2]);
    let headX = 0;
    let footX = 0;
    let hn = 0;
    let fn = 0;
    for (let i = 0; i < placed.positions.length; i += 3) {
      const y = (placed.positions[i + 1] as number) - 7.6;
      if (y > 9) {
        headX += placed.positions[i] as number;
        hn++;
      } else if (y < 0.3) {
        footX += placed.positions[i] as number;
        fn++;
      }
    }
    expect(headX / hn).toBeLessThan(footX / fn);
    // Its right is the facing turned toward the world's +z: facing -x, its right hand hangs on the +z side.
    let right = 0;
    for (let i = 0; i < g.positions.length; i += 3) if ((g.positions[i] as number) > (g.positions[right * 3] as number)) right = i / 3;
    expect(g.positions[right * 3] as number).toBeGreaterThan(0.7);
    expect((placed.positions[right * 3 + 2] as number) - -105.7).toBeCloseTo(g.positions[right * 3] as number, 5);
    expect(placed.positions[right * 3] as number).toBeCloseTo(-127 - (g.positions[right * 3 + 2] as number), 5);
    expect(windings(placed)).toEqual(windings(g));
    for (let i = 0; i < placed.normals.length; i += 3) {
      expect(Math.hypot(placed.normals[i] as number, placed.normals[i + 1] as number, placed.normals[i + 2] as number)).toBeCloseTo(1, 5);
    }
  });

  it("has a digest that is the same for the same geometry and changes with it", () => {
    expect(creatureDigest()).toBe(creatureDigest());
    expect(creatureDigest()).toMatch(/^[0-9a-f]{8}$/);
    const moved = creatureGeometry();
    moved.positions[1] = (moved.positions[1] as number) + 0.01;
    expect(creatureDigest(moved)).not.toBe(creatureDigest());
  });
});
