import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { RenderHost, RenderMakeLate } from "@csarkosh/engine/game/lite/renderGame";
import { createForest } from "@csarkosh/engine/sim/forest";
import { timeLimit } from "@csarkosh/engine/testing/timeLimit";
import "../../src/terrain.js";

/**
 * The creature's smoke: thin black streams from its shoulders and its head, as posed, down to a pool on the ground under it, both larger
 * with each visit; never lit; its motion in its shader by a clock that drifts slowly under calm; made once, on a host with no device and the
 * renderer's mesh calls written down, and placed each frame with the figure.
 */

type FakeMesh = {
  name: string;
  positions: Float32Array;
  indices: Uint32Array;
  material?: FakeMaterial;
  renderOrder?: number;
  position: { x: number; y: number; z: number; set(x: number, y: number, z: number): void };
  rotationQuaternion: { x: number; y: number; z: number; w: number };
  scaling: { x: number; y: number; z: number; set(x: number, y: number, z: number): void };
};
type FakePlugin = {
  name: string;
  priority?: number;
  getCustomCode?(stage: string): Record<string, string> | null;
  getUniforms?(): { ubo?: { name: string; type: string }[] };
  writeUbo?(data: Float32Array, offsets: ReadonlyMap<string, number>): void;
};
type FakeMaterial = { plugins: FakePlugin[]; props: Record<string, unknown> };
const lite = vi.hoisted(() => ({ made: [] as FakeMesh[], visible: new Map<string, boolean>(), opacity: new Map<string, number>(), dirtied: [] as unknown[] }));
vi.mock("@babylonjs/lite", async (original) => {
  const real = await original<typeof import("@babylonjs/lite")>();
  return {
    ...real,
    createMeshFromData: (_engine: unknown, name: string, positions: Float32Array, _n: unknown, indices: Uint32Array) => {
      const mesh: FakeMesh = {
        name,
        positions,
        indices,
        position: { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } },
        rotationQuaternion: { x: 0, y: 0, z: 0, w: 1 },
        scaling: { x: 1, y: 1, z: 1, set(x: number, y: number, z: number) { this.x = x; this.y = y; this.z = z; } },
      };
      lite.made.push(mesh);
      return mesh;
    },
    createPbrMaterial: (props: Record<string, unknown>) => ({ plugins: [], props }),
    markMaterialUboDirty: (material: unknown) => void lite.dirtied.push(material),
    addToScene: () => undefined,
    removeFromScene: () => undefined,
    disposeMeshGpu: () => undefined,
    setMeshVisible: (mesh: FakeMesh, on: boolean) => void lite.visible.set(mesh.name, on),
    setMeshOpacity: (mesh: FakeMesh, a: number) => void lite.opacity.set(mesh.name, a),
  };
});

const { townPartsWith } = await import("../../src/game/town/townParts.js");
const { COLD_TOWN } = await import("../../src/game/coldOpen/coldGame.js");
const { COLD_CREATURE_MESH, COLD_SMOKE_MESH, creaturePartsWith } = await import("../../src/game/coldOpen/creatureParts.js");
const { emptyStage } = await import("../../src/game/coldOpen/director.js");
const { CREATURE_COLOUR } = await import("../../src/game/coldOpen/creature.js");
const { creatureSkeleton, posePlaces, restAngles } = await import("../../src/game/coldOpen/creatureSkeleton.js");
const {
  SMOKE, SMOKE_COLOUR, SMOKE_SOURCES, SMOKE_TRIANGLES, poolGeometry, poolPlace, smokePlugin, smokeSize, stepSmoke, streamGeometry, streamPlaces,
} = await import("../../src/game/coldOpen/smoke.js");
const { SEE_THROUGH_ORDER } = await import("@csarkosh/engine/game/lite/drawOrder");

const SEED = 20261121;

function fakeHost(): RenderHost {
  return {
    tier: "low",
    chained: true,
    forest: createForest(SEED),
    jobs: { begin: () => undefined, cancel: () => undefined, idle: () => undefined },
    uploads: { count: () => undefined, made: () => undefined, dropped: () => undefined },
  } as unknown as RenderHost;
}
const fakeMake = { engine: {}, scene: {}, shared: {}, air: () => ({ name: "air", priority: 900 }), wetAt: () => ({}), ahead: () => ({ name: "ahead" }), hardCover: undefined } as unknown as RenderMakeLate;
const frame = { tick: 1, players: new Map(), cars: [] } as never;

/** A vector turned by a unit quaternion. */
function turn(q: { qx: number; qy: number; qz: number; qw: number }, v: readonly [number, number, number]): [number, number, number] {
  const { qx: x, qy: y, qz: z, qw: w } = q;
  const cx = y * v[2] - z * v[1];
  const cy = z * v[0] - x * v[2];
  const cz = x * v[1] - y * v[0];
  return [v[0] + 2 * (w * cx + y * cz - z * cy), v[1] + 2 * (w * cy + z * cx - x * cz), v[2] + 2 * (w * cz + x * cy - y * cx)];
}
/** Where a placed unit stream's top (its local (0, 1, 0)) and foot (its origin) stand in the world. */
function ends(p: { x: number; y: number; z: number; qx: number; qy: number; qz: number; qw: number; sy: number }): { top: [number, number, number]; foot: [number, number, number] } {
  const t = turn(p, [0, p.sy, 0]);
  return { top: [p.x + t[0], p.y + t[1], p.z + t[2]], foot: [p.x, p.y, p.z] };
}
/** Where a joint's pivot stands as posed: its segment's place, and the pivot turned by its turn. */
function jointPosed(places: readonly { x: number; y: number; z: number; qx: number; qy: number; qz: number; qw: number }[], name: string): [number, number, number] {
  const s = creatureSkeleton();
  const i = s.segments.findIndex((g) => g.name === name);
  const p = places[i]!;
  const v = turn(p, s.segments[i]!.pivot);
  return [p.x + v[0], p.y + v[1], p.z + v[2]];
}
const dist = (a: readonly number[], b: readonly number[]): number => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);

describe("the creature's smoke", () => {
  afterEach(() => {
    lite.made.length = 0;
    lite.visible.clear();
    lite.opacity.clear();
    lite.dirtied.length = 0;
  });

  it("streams start at the shoulders and the head as posed, so they follow the twitching, and run to the ground under the figure", () => {
    expect(SMOKE_SOURCES.map((s) => s.segment)).toEqual(["arm.upper.right", "arm.upper.left", "head"]);
    const at = { x: 5, y: 2, z: -3, yaw: 0.8 };
    const eye = { x: 5 + 30 * Math.sin(0.8), y: 3.6, z: -3 + 30 * Math.cos(0.8) };
    const s = creatureSkeleton();
    const twitched = { ...restAngles() };
    twitched.chest = { yaw: 0.2, pitch: 0.3, roll: 0.4 };
    twitched["arm.upper.right"] = { yaw: 0, pitch: -0.6, roll: 0.3 };
    twitched.head = { yaw: 0.5, pitch: 0.2, roll: 0 };
    const tops: [number, number, number][][] = [];
    for (const angles of [null, twitched]) {
      const places = posePlaces(s, angles, at, eye).map((p) => ({ ...p }));
      const streams = streamPlaces(s, places, 1, []);
      expect(streams).toHaveLength(3);
      const joints = [jointPosed(places, "arm.upper.right"), jointPosed(places, "arm.upper.left"), jointPosed(places, "head")];
      tops.push(streams.map((p) => ends(p).top));
      streams.forEach((p, k) => {
        const { top, foot } = ends(p);
        // From the joint as posed: on the shoulder, over it; at the head.
        expect(dist(top, joints[k]!), SMOKE_SOURCES[k]!.name).toBeLessThan(0.4);
        if (k < 2) expect(top[1], SMOKE_SOURCES[k]!.name).toBeGreaterThan(joints[k]![1]);
        if (angles === null) expect(top[1] - at.y, SMOKE_SOURCES[k]!.name).toBeGreaterThan(7.5);
        // To the ground, within the pool even at its smallest.
        expect(foot[1]).toBeGreaterThanOrEqual(at.y);
        expect(foot[1]).toBeLessThan(at.y + 0.05);
        expect(Math.hypot(foot[0] - at.x, foot[2] - at.z), SMOKE_SOURCES[k]!.name).toBeLessThan(smokeSize(1).pool / 2);
        // The unit stream is scaled to reach.
        expect(p.sy).toBeCloseTo(dist(top, foot), 9);
      });
    }
    // The twitched shoulder and head carry their streams' tops with them.
    expect(dist(tops[0]![0]!, tops[1]![0]!)).toBeGreaterThan(0.2);
    expect(dist(tops[0]![2]!, tops[1]![2]!)).toBeGreaterThan(0.2);
  });

  it("thickens and pools wider with each visit: the pool 1 m across at visit 1, 5 m at visit 7", () => {
    expect(smokeSize(1).pool).toBeCloseTo(1, 9);
    expect(smokeSize(7).pool).toBeCloseTo(5, 9);
    for (let n = 2; n <= 7; n++) {
      expect(smokeSize(n).pool, `visit ${n}`).toBeGreaterThan(smokeSize(n - 1).pool);
      expect(smokeSize(n).stream, `visit ${n}`).toBeGreaterThan(smokeSize(n - 1).stream);
    }
    // Thin at the first: a stream a few centimetres across where it is thickest.
    expect(smokeSize(1).stream).toBeLessThan(0.06);
    expect(smokeSize(7).stream).toBeGreaterThan(3 * smokeSize(1).stream);
    // Placed at that size: the streams' widths, the pool's across, on the ground under the figure.
    const at = { x: -4, y: 1.5, z: 9, yaw: -2 };
    const places = posePlaces(creatureSkeleton(), null, at, { x: 0, y: 2, z: 0 }).map((p) => ({ ...p }));
    for (const n of [1, 4, 7]) {
      for (const p of streamPlaces(creatureSkeleton(), places, n, [])) {
        expect(p.sx).toBeCloseTo(smokeSize(n).stream, 9);
        expect(p.sz).toBeCloseTo(smokeSize(n).stream, 9);
      }
      const pool = poolPlace(at, n, { x: 0, y: 0, z: 0, qx: 0, qy: 0, qz: 0, qw: 1, sx: 1, sy: 1, sz: 1 });
      expect(2 * pool.sx).toBeCloseTo(smokeSize(n).pool, 9);
      expect(2 * pool.sz).toBeCloseTo(smokeSize(n).pool, 9);
      expect([pool.x, pool.z]).toEqual([at.x, at.z]);
      expect(pool.y).toBeGreaterThanOrEqual(at.y);
      expect(pool.y).toBeLessThan(at.y + 0.05);
    }
    // The unit pool is a disc a metre across from its middle, the unit stream a metre long from its foot.
    const disc = poolGeometry().positions;
    let rim = 0;
    for (let i = 0; i < disc.length; i += 3) rim = Math.max(rim, Math.hypot(disc[i]!, disc[i + 2]!));
    expect(rim).toBeCloseTo(1, 6);
    const tube = streamGeometry().positions;
    const ys = Array.from(tube).filter((_, i) => i % 3 === 1);
    expect(Math.min(...ys)).toBeCloseTo(0, 9);
    expect(Math.max(...ys)).toBeCloseTo(1, 9);
  });

  it("is never lit: its material has no light and no glow, its colour is its own, darker than the creature's, and the air lies over it", () => {
    for (const kind of ["stream", "pool"] as const) {
      const plugin = smokePlugin(kind, { clock: 0 }) as FakePlugin;
      const code = plugin.getCustomCode!("fragment")!;
      const all = Object.values(code).join("\n");
      expect(all).toMatch(/surfaceAlbedo\s*=\s*vec3<f32>\(0\.0\)/);
      expect(all).toMatch(/colorF0\s*=\s*vec3<f32>\(0\.0\)/);
      expect(all).toMatch(/emissive\s*=/);
      expect(plugin.priority!).toBeLessThan(900);
    }
    const luminance = (c: readonly number[]): number => 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
    expect(luminance(SMOKE_COLOUR)).toBeLessThan(luminance(CREATURE_COLOUR) / 2);
    expect(luminance(SMOKE_COLOUR)).toBeGreaterThan(0);
  });

  it("has its shader in its own .wgsl file, none of it written in the module", () => {
    const wgsl = readFileSync(new URL("../../src/game/coldOpen/shaders/smoke.wgsl", import.meta.url), "utf8");
    const ts = readFileSync(new URL("../../src/game/coldOpen/smoke.ts", import.meta.url), "utf8");
    expect(ts).toContain('from "./shaders/smoke.wgsl?raw"');
    expect(wgsl).toContain("material.smokeClock");
    for (const word of ["vec3<f32>", "fn ", "emissive=", "emissive =", "material."]) expect(ts.includes(word), word).toBe(false);
    const code = Object.values((smokePlugin("stream", { clock: 0 }) as FakePlugin).getCustomCode!("fragment")!).join("\n");
    expect(code).toContain("smokeFbm");
  });

  it("calm: drifts at under a fifth of its full speed; stands still in a pause", () => {
    const full = { visit: 1, clock: 0 };
    const calm = { visit: 1, clock: 0 };
    for (let i = 0; i < 600; i++) {
      stepSmoke(full, 1 / 60, 3, false);
      stepSmoke(calm, 1 / 60, 3, true);
    }
    expect(full.clock).toBeCloseTo(10, 9);
    expect(calm.clock).toBeGreaterThan(0);
    expect(calm.clock / full.clock).toBeLessThan(1 / 5);
    expect(full.visit).toBe(3);
    const held = full.clock;
    for (let i = 0; i < 60; i++) stepSmoke(full, 0, 3, false);
    expect(full.clock).toBe(held);
    expect(SMOKE.calmDrift).toBeLessThan(1 / 5);
  });

  it("is made once with the figure, a few draws, and none made after the scene's first frame: its shape moves in its shader by the clock", () => {
    const stage = emptyStage();
    const { side } = creaturePartsWith(townPartsWith(COLD_TOWN), stage)(fakeHost());
    side.late(fakeMake);
    const smoke = lite.made.filter((m) => m.name.startsWith(COLD_SMOKE_MESH));
    // Three streams and the pool: four draws.
    expect(smoke.map((m) => m.name).sort()).toEqual([`${COLD_SMOKE_MESH}.head`, `${COLD_SMOKE_MESH}.pool`, `${COLD_SMOKE_MESH}.shoulder.left`, `${COLD_SMOKE_MESH}.shoulder.right`]);
    expect(SMOKE_TRIANGLES).toBe(smoke.reduce((n, m) => n + m.indices.length / 3, 0));
    expect(SMOKE_TRIANGLES).toBeLessThan(1200);
    // Its material: no light, its own plugin and the air's after it, blended under the motes, mist and rain.
    for (const m of smoke) {
      const mat = m.material!;
      expect(mat.props.directIntensity).toBe(0);
      expect(mat.props.environmentIntensity).toBe(0);
      expect(mat.props.alphaBlend).toBe(true);
      expect(mat.plugins.map((p) => p.name)).toEqual(["ColdSmoke", "air"]);
      expect(m.renderOrder!).toBeLessThan(SEE_THROUGH_ORDER.motes);
      expect(lite.visible.get(m.name)).toBe(false);
    }
    const madeCount = lite.made.length;
    const arrays = lite.made.map((m) => m.positions);

    // Seven visits, the figure twitching, the clock running: the same meshes moved, nothing made.
    const figure = { x: 12, y: 0.4, z: -7, yaw: 2.2 };
    stage.eye = { x: 0, y: 1.6, z: 0 };
    const angles = { ...restAngles() };
    const clocks = new Map<unknown, number[]>();
    const poolNamed = smoke.find((m) => m.name.endsWith(".pool"))!;
    const rightNamed = smoke.find((m) => m.name.endsWith(".shoulder.right"))!;
    const across: number[] = [];
    const tops = new Set<string>();
    for (let n = 1; n <= 7; n++) {
      stage.creature = figure;
      stage.smoke = { visit: n, clock: n * 3 };
      for (let i = 0; i < 30; i++) {
        angles["arm.upper.right"] = { yaw: 0, pitch: -0.5 * Math.sin(i / 3), roll: 0.2 };
        stage.joints = angles;
        stage.smoke.clock += 1 / 60;
        side.begin(frame, 1, 0, 1 / 60);
        tops.add(JSON.stringify(ends({ ...rightNamed.position, qx: rightNamed.rotationQuaternion.x, qy: rightNamed.rotationQuaternion.y, qz: rightNamed.rotationQuaternion.z, qw: rightNamed.rotationQuaternion.w, sy: rightNamed.scaling.y }).top.map((v) => v.toFixed(3))));
      }
      for (const m of smoke) expect(lite.visible.get(m.name), m.name).toBe(true);
      across.push(2 * poolNamed.scaling.x);
      // The clock is what its material's buffer is written: read back as Lite would.
      for (const material of new Set(smoke.map((m) => m.material!))) {
        const plugin = material.plugins[0]!;
        const data = new Float32Array(4);
        plugin.writeUbo!(data, new Map([["smokeClock", 4]]));
        clocks.set(material, [...(clocks.get(material) ?? []), data[1]!]);
      }
    }
    expect(lite.made.length).toBe(madeCount);
    lite.made.forEach((m, i) => expect(m.positions).toBe(arrays[i]));
    expect(across[0]).toBeCloseTo(1, 6);
    expect(across[6]).toBeCloseTo(5, 6);
    expect(tops.size).toBeGreaterThan(10);
    // One material for the streams and one for the pool.
    expect(clocks.size).toBe(2);
    for (const seen of clocks.values()) {
      expect(seen[0]).toBeCloseTo(3 + 30 / 60, 4);
      expect(seen[6]).toBeCloseTo(21 + 30 / 60, 4);
    }
    // Its materials marked for the clock's write, a pair a frame at most.
    expect(lite.dirtied.length).toBeGreaterThan(0);
    expect(lite.dirtied.length).toBeLessThanOrEqual(2 * 7 * 30);
    // A frame whose clock does not move writes nothing.
    const before = lite.dirtied.length;
    side.begin(frame, 1, 0, 1 / 60);
    expect(lite.dirtied.length).toBe(before);
    side.releaseBodies();
  }, timeLimit(120_000));

  it("fades and leaves with the figure", () => {
    const stage = emptyStage();
    const { side } = creaturePartsWith(townPartsWith(COLD_TOWN), stage)(fakeHost());
    side.late(fakeMake);
    const smoke = lite.made.filter((m) => m.name.startsWith(COLD_SMOKE_MESH)).map((m) => m.name);
    stage.creature = { x: 3, y: 0, z: 20, yaw: Math.PI };
    stage.smoke = { visit: 2, clock: 0 };
    stage.fade = 0.4;
    side.begin(frame, 1, 0, 1 / 60);
    expect(lite.visible.get(COLD_CREATURE_MESH)).toBe(true);
    for (const name of smoke) {
      expect(lite.visible.get(name), name).toBe(true);
      expect(lite.opacity.get(name), name).toBe(0.4);
    }
    stage.fade = 1;
    side.begin(frame, 1, 0, 1 / 60);
    for (const name of smoke) expect(lite.opacity.get(name), name).toBe(1);
    // Cut: gone in the same frame as the figure.
    stage.creature = null;
    side.begin(frame, 1, 0, 1 / 60);
    expect(lite.visible.get(COLD_CREATURE_MESH)).toBe(false);
    for (const name of smoke) expect(lite.visible.get(name), name).toBe(false);
    side.releaseBodies();
  }, timeLimit(120_000));
});
