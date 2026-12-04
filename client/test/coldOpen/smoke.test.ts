import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { RenderHost, RenderMakeLate } from "@csarkosh/engine/game/lite/renderGame";
import { createForest } from "@csarkosh/engine/sim/forest";
import { timeLimit } from "@csarkosh/engine/testing/timeLimit";
import "../../src/terrain.js";

/**
 * The creature's smoke: thin black streams from its shoulders and its head, as posed, down the body to a pool on the ground under it,
 * both larger with each visit; never lit; its motion in its shader by a clock that drifts slowly under calm; made once, on a host with
 * no device and the renderer's mesh calls written down, and placed each frame with the figure. Every triangle is wound by the engine's
 * rule (the turn from its first edge to its second runs against the face's outward normal: `propBoxes.ts`, `clipmap.ts`), the only
 * normals the renderer has are the vertices' own turned by the world matrix, and the blended draws are sorted by their origins.
 */

type FakeMesh = {
  name: string;
  positions: Float32Array;
  indices: Uint32Array;
  uvs: Float32Array;
  material?: FakeMaterial;
  renderOrder?: number;
  sortOrigin?: ArrayLike<number>;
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
const lite = vi.hoisted(() => ({
  made: [] as FakeMesh[], visible: new Map<string, boolean>(), opacity: new Map<string, number[]>(), dirtied: [] as unknown[],
  uploads: [] as { name: string; positions: Float32Array }[],
  /** How often the drawn ground has been read (`groundAt` of the props' kit, which the pool is laid by). */
  reads: 0,
}));
vi.mock("../../src/game/town/props/kit.js", async (original) => {
  const real = await original<typeof import("../../src/game/town/props/kit.js")>();
  return { ...real, groundAt: (g: Parameters<typeof real.groundAt>[0], x: number, z: number) => (lite.reads++, real.groundAt(g, x, z)) };
});
vi.mock("@babylonjs/lite", async (original) => {
  const real = await original<typeof import("@babylonjs/lite")>();
  return {
    ...real,
    createMeshFromData: (_engine: unknown, name: string, positions: Float32Array, _n: unknown, indices: Uint32Array, uvs: Float32Array) => {
      const mesh: FakeMesh = {
        name,
        positions,
        indices,
        uvs,
        position: { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } },
        rotationQuaternion: { x: 0, y: 0, z: 0, w: 1 },
        scaling: { x: 1, y: 1, z: 1, set(x: number, y: number, z: number) { this.x = x; this.y = y; this.z = z; } },
      };
      lite.made.push(mesh);
      return mesh;
    },
    createPbrMaterial: (props: Record<string, unknown>) => ({ plugins: [], props }),
    markMaterialUboDirty: (material: unknown) => void lite.dirtied.push(material),
    updateMeshPositions: (_engine: unknown, mesh: FakeMesh, positions: Float32Array) => void lite.uploads.push({ name: mesh.name, positions }),
    addToScene: () => undefined,
    removeFromScene: () => undefined,
    disposeMeshGpu: () => undefined,
    setMeshVisible: (mesh: FakeMesh, on: boolean) => void lite.visible.set(mesh.name, on),
    setMeshOpacity: (mesh: FakeMesh, a: number) => void lite.opacity.set(mesh.name, [...(lite.opacity.get(mesh.name) ?? []), a]),
  };
});

const { townPartsWith } = await import("../../src/game/town/townParts.js");
const { COLD_TOWN } = await import("../../src/game/coldOpen/coldGame.js");
const { COLD_CREATURE_MESH, COLD_GLOW_MESH, COLD_SMOKE_MESH, creaturePartsWith } = await import("../../src/game/coldOpen/creatureParts.js");
const { townGround } = await import("../../src/game/town/townGeometry.js");
const kit = await vi.importActual<typeof import("../../src/game/town/props/kit.js")>("../../src/game/town/props/kit.js");
const { emptyStage } = await import("../../src/game/coldOpen/director.js");
const { CREATURE_COLOUR, CREATURE_TUBES } = await import("../../src/game/coldOpen/creature.js");
const { creatureSkeleton, meanPose, posePlaces, restAngles } = await import("../../src/game/coldOpen/creatureSkeleton.js");
const { createTwitch } = await import("../../src/game/coldOpen/twitch.js");
const {
  SMOKE, SMOKE_COLOUR, SMOKE_OPACITY, SMOKE_STREAMS, SMOKE_TRIANGLES, drapePool, poolGeometry, smokePlugin, smokeSize, stepSmoke, streamGeometry, streamPositions,
} = await import("../../src/game/coldOpen/smoke.js");
const { DRAW_ORDER, SEE_THROUGH_ORDER } = await import("@csarkosh/engine/game/lite/drawOrder");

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

type V3 = [number, number, number];
type Place = { x: number; y: number; z: number; qx: number; qy: number; qz: number; qw: number };
const sub = (a: readonly number[], b: readonly number[]): V3 => [a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!];
const dot = (a: readonly number[], b: readonly number[]): number => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
const cross = (a: readonly number[], b: readonly number[]): V3 => [a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!];
const dist = (a: readonly number[], b: readonly number[]): number => Math.hypot(...sub(a, b));
/** A vector turned by a unit quaternion, or by its inverse. */
function turn(q: Place, v: readonly number[], inverse = false): V3 {
  const s = inverse ? -1 : 1;
  const x = s * q.qx, y = s * q.qy, z = s * q.qz, w = q.qw;
  const cx = y * v[2]! - z * v[1]!;
  const cy = z * v[0]! - x * v[2]!;
  const cz = x * v[1]! - y * v[0]!;
  return [v[0]! + 2 * (w * cx + y * cz - z * cy), v[1]! + 2 * (w * cy + z * cx - x * cz), v[2]! + 2 * (w * cz + x * cy - y * cx)];
}
const vertex = (p: ArrayLike<number>, i: number): V3 => [p[3 * i]!, p[3 * i + 1]!, p[3 * i + 2]!];
/** Each stream's centre line as written: its rings' middles, from its foot (first) to its source (last). */
function centres(positions: Float32Array): V3[][] {
  const out: V3[][] = [];
  const per = SMOKE.streamRings * 2;
  for (let k = 0; k < SMOKE_STREAMS.length; k++) {
    const line: V3[] = [];
    for (let r = 0; r < SMOKE.streamRings; r++) {
      const a = vertex(positions, k * per + 2 * r);
      const b = vertex(positions, k * per + 2 * r + 1);
      line.push([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2]);
    }
    out.push(line);
  }
  return out;
}
/** Where a joint's pivot stands as posed. */
function jointPosed(places: readonly Place[], name: string): V3 {
  const s = creatureSkeleton();
  const i = s.segments.findIndex((g) => g.name === name);
  const p = places[i]!;
  const v = turn(p, s.segments[i]!.pivot);
  return [p.x + v[0], p.y + v[1], p.z + v[2]];
}
/** The engine's rule: whether a triangle's front is the face toward `toward` (the turn from its first edge to its second runs against it). */
const frontToward = (a: V3, b: V3, c: V3, toward: readonly number[]): boolean => dot(cross(sub(b, a), sub(c, a)), toward) < 0;

/**
 * The body as solids for the clearance check: each posed segment's own runs of its tubes (`creature.ts`' parts), between each two rings an
 * elliptic section (its half widths across and through, a margin added), the point taken back into the segment's own frame at rest. The
 * arms are left out: they swing through the smoke as through any smoke.
 */
const SOLIDS: Readonly<Record<string, readonly [string, number, number][]>> = {
  pelvis: [["torso", 0, 1]],
  chest: [["torso", 1, 5], ["blade.right", 0, 2], ["blade.left", 0, 2]],
  neck: [["neck", 0, 2]],
  head: [["head", 0, 4]],
  "thigh.right": [["leg.right", 2, 4]],
  "thigh.left": [["leg.left", 2, 4]],
  "shin.right": [["leg.right", 0, 2], ["foot.right", 0, 2]],
  "shin.left": [["leg.left", 0, 2], ["foot.left", 0, 2]],
};
function insideBody(places: readonly Place[], p: readonly number[], margin: number): string | null {
  const s = creatureSkeleton();
  // The near parts stand their soles at 0: the tubes' rings lowered with them.
  const neck = CREATURE_TUBES.find((t) => t.name === "neck")!;
  const low = neck.rings[0]!.at[1] - s.segments.find((g) => g.name === "neck")!.pivot[1];
  for (const [segment, runs] of Object.entries(SOLIDS)) {
    const i = s.segments.findIndex((g) => g.name === segment);
    const place = places[i]!;
    const v = turn(place, sub(p, [place.x, place.y, place.z]), true);
    v[1] += low;
    for (const [tube, from, to] of runs) {
      const rings = CREATURE_TUBES.find((t) => t.name === tube)!.rings;
      for (let k = from; k < to; k++) {
        const a = rings[k]!, b = rings[k + 1]!;
        const ax = sub(b.at, a.at);
        const t = Math.min(1, Math.max(0, dot(sub(v, a.at), ax) / dot(ax, ax)));
        const c = [a.at[0] + ax[0] * t, a.at[1] + ax[1] * t, a.at[2] + ax[2] * t];
        const rx = a.rx + (b.rx - a.rx) * t + margin;
        const rz = a.rz + (b.rz - a.rz) * t + margin;
        const d = sub(v, c);
        if ((d[0] / rx) ** 2 + (d[2] / rz) ** 2 + (d[1] / ((rx + rz) / 2)) ** 2 < 1) return `${segment} (${tube} ${k})`;
      }
    }
  }
  return null;
}

/** A pose, posed: the twitch of `seed` at `visit` after `steps` frames, the figure at the origin facing an eye at `eye`. */
function posed(seed: number, visit: number, steps: number, eye: V3, yawOff = 0): { places: Place[]; at: { x: number; y: number; z: number; yaw: number } } {
  const tw = createTwitch(seed);
  let angles = null;
  for (let i = 0; i < steps; i++) angles = tw.step(1 / 60, visit, false).angles;
  const at = { x: 0, y: 0, z: 0, yaw: Math.atan2(eye[0], eye[2]) + yawOff };
  return { places: posePlaces(creatureSkeleton(), angles, at, { x: eye[0], y: eye[1], z: eye[2] }).map((p) => ({ ...p })), at };
}

describe("the creature's smoke", () => {
  afterEach(() => {
    lite.made.length = 0;
    lite.visible.clear();
    lite.opacity.clear();
    lite.dirtied.length = 0;
    lite.uploads.length = 0;
    lite.reads = 0;
  });

  it("streams start at the shoulders and the head as posed, so they follow the twitching, and run to the ground in the pool's solid part", () => {
    expect(SMOKE_STREAMS.map((s) => s.name)).toEqual(["shoulder.right", "shoulder.left", "head"]);
    const at = { x: 5, y: 2, z: -3, yaw: 0.8 };
    const eye: V3 = [5 + 30 * Math.sin(0.8), 3.6, -3 + 30 * Math.cos(0.8)];
    const s = creatureSkeleton();
    const twitched = { ...restAngles() };
    twitched.chest = { yaw: 0.2, pitch: 0.3, roll: 0.4 };
    twitched["arm.upper.right"] = { yaw: 0, pitch: -0.6, roll: 0.3 };
    twitched.head = { yaw: 0.5, pitch: 0.2, roll: 0 };
    const tops: V3[][] = [];
    for (const angles of [null, twitched]) {
      const places = posePlaces(s, angles, at, { x: eye[0], y: eye[1], z: eye[2] }).map((p) => ({ ...p }));
      const lines = centres(streamPositions(s, places, { x: eye[0], y: eye[1], z: eye[2] }, 1, new Float32Array(streamGeometry().positions.length)));
      const joints = [jointPosed(places, "arm.upper.right"), jointPosed(places, "arm.upper.left"), jointPosed(places, "head")];
      tops.push(lines.map((l) => l[l.length - 1]!));
      lines.forEach((line, k) => {
        const name = SMOKE_STREAMS[k]!.name;
        const top = line[line.length - 1]!;
        const foot = line[0]!;
        expect(dist(top, joints[k]!), name).toBeLessThan(0.45);
        if (angles === null) expect(top[1] - at.y, name).toBeGreaterThan(7.5);
        // On the ground, in the pool's solid part at its smallest.
        expect(foot[1], name).toBeGreaterThanOrEqual(at.y);
        expect(foot[1], name).toBeLessThan(at.y + 0.05);
        for (let n = 1; n <= 7; n++) expect(Math.hypot(foot[0] - at.x, foot[2] - at.z), `${name} at ${n}`).toBeLessThan((SMOKE.solid * smokeSize(n).pool) / 2);
        // Down all the way: each ring lower than the one over it, or level.
        for (let r = 1; r < line.length; r++) expect(line[r]![1], `${name} ring ${r}`).toBeGreaterThan(line[r - 1]![1] - 0.05);
      });
    }
    expect(dist(tops[0]![0]!, tops[1]![0]!)).toBeGreaterThan(0.2);
    expect(dist(tops[0]![2]!, tops[1]![2]!)).toBeGreaterThan(0.2);
  });

  it("bends with the posed body and never passes through it: 300 poses of the twitch, from eyes 6 to 40 m off", () => {
    let rnd = 12345;
    const random = (): number => ((rnd = (Math.imul(rnd, 1103515245) + 12345) >>> 0) / 4294967296);
    const s = creatureSkeleton();
    const out = new Float32Array(streamGeometry().positions.length);
    let tested = 0;
    for (let k = 0; k < 300; k++) {
      const bearing = (random() - 0.5) * 2;
      const range = 6 + random() * 34;
      const eye: V3 = [range * Math.sin(bearing), 1.6, range * Math.cos(bearing)];
      const { places } = posed(1 + Math.floor(random() * 40), 1 + Math.floor(random() * 7), 10 + Math.floor(random() * 300), eye, (random() - 0.5) * 0.6);
      const lines = centres(streamPositions(s, places, { x: eye[0], y: eye[1], z: eye[2] }, 7, out));
      for (const [j, line] of lines.entries()) {
        for (let r = 0; r < line.length; r++) {
          // Each ring's middle, and halfway to the next.
          const points = r + 1 < line.length ? [line[r]!, line[r]!.map((v, i) => (v + line[r + 1]![i]!) / 2)] : [line[r]!];
          for (const p of points) {
            const hit = insideBody(places, p, 0.02);
            expect(hit, `pose ${k}, ${SMOKE_STREAMS[j]!.name} ring ${r}`).toBeNull();
            tested++;
          }
        }
      }
    }
    expect(tested).toBeGreaterThan(300 * 3 * 20);
  });

  it("holds the streams on the mean of the shaking body's pose now and its kept poses, so they do not flicker with it, clear of that pose's body and near clear of the body as drawn", () => {
    const stage = emptyStage();
    const { side } = creaturePartsWith(townPartsWith(COLD_TOWN), stage)(fakeHost());
    side.late(fakeMake);
    const s = creatureSkeleton();
    stage.creature = { x: 4, y: 1, z: -6, yaw: 0.5 };
    stage.eye = { x: 4 + 6 * Math.sin(0.5), y: 2.6, z: -6 + 6 * Math.cos(0.5) };
    stage.smoke = { visit: 7, clock: 1 };
    stage.fade = 1;
    const tw = createTwitch(17);
    const streamsName = `${COLD_SMOKE_MESH}.streams`;
    let shaking = 0;
    let tested = 0;
    for (let f = 0; f < 240; f++) {
      const t = tw.step(1 / 60, 7, false);
      stage.joints = t.angles;
      stage.shake = t;
      side.begin(frame, 1, 0, 1 / 60);
      const now = posePlaces(s, t.angles, stage.creature, stage.eye, undefined, t.head).map((p) => ({ ...p }));
      const kept = t.past.map((p) => posePlaces(s, p.angles, stage.creature!, stage.eye, undefined, p.head).map((q) => ({ ...q })));
      const any = Object.values(t.shaking).some((on) => on);
      const want = any ? meanPose(now, kept, now.map((p) => ({ ...p }))) : now;
      const expected = streamPositions(s, want, stage.eye, 7, new Float32Array(streamGeometry().positions.length));
      const sent = lite.uploads.filter((u) => u.name === streamsName).at(-1)!.positions;
      for (let i = 0; i < expected.length; i++) expect(sent[i]!, `frame ${f}, value ${i}`).toBeCloseTo(expected[i]!, 5);
      if (!any) continue;
      shaking++;
      // Clear of the body as it is drawn now.
      const lines = centres(expected);
      for (const [j, line] of lines.entries()) {
        for (const p of line) {
          // Clear of the body they are held on, as the streams always are of theirs; and never deeper than 10 cm into the body as it
          // is drawn now, which shakes about that pose by up to a few tens of centimetres at the shoulders.
          expect(insideBody(want, p, 0.02), `frame ${f}, ${SMOKE_STREAMS[j]!.name}`).toBeNull();
          expect(insideBody(now, p, -0.1), `frame ${f}, ${SMOKE_STREAMS[j]!.name}`).toBeNull();
          tested++;
        }
      }
    }
    expect(shaking).toBeGreaterThan(100);
    expect(tested).toBeGreaterThan(1000);
    side.releaseBodies();
  }, timeLimit(120_000));

  it("averages poses as their mean place and their turn's mean, signed alike, whole", () => {
    const a = { x: 0, y: 1, z: 2, qx: 0, qy: 0, qz: 0, qw: 1 };
    const half = Math.SQRT1_2;
    // The same turn written with both signs counts as one.
    const b = { x: 2, y: 3, z: 4, qx: 0, qy: -half, qz: 0, qw: -half };
    const out = meanPose([a], [[b]], [{ ...a }]);
    expect([out[0]!.x, out[0]!.y, out[0]!.z]).toEqual([1, 2, 3]);
    const q = out[0]!;
    expect(Math.hypot(q.qx, q.qy, q.qz, q.qw)).toBeCloseTo(1, 12);
    // Halfway from no turn to a quarter turn about y: an eighth turn.
    expect(q.qy).toBeCloseTo(Math.sin(Math.PI / 8), 9);
    expect(q.qw).toBeCloseTo(Math.cos(Math.PI / 8), 9);
  });

  it("thickens and pools wider with each visit: the pool 1 m across at visit 1, 5 m at visit 7", () => {
    expect(smokeSize(1).pool).toBeCloseTo(1, 9);
    expect(smokeSize(7).pool).toBeCloseTo(5, 9);
    for (let n = 2; n <= 7; n++) {
      expect(smokeSize(n).pool, `visit ${n}`).toBeGreaterThan(smokeSize(n - 1).pool);
      expect(smokeSize(n).stream, `visit ${n}`).toBeGreaterThan(smokeSize(n - 1).stream);
    }
    expect(smokeSize(1).stream).toBeLessThan(0.06);
    expect(smokeSize(7).stream).toBeGreaterThan(3 * smokeSize(1).stream);
    // Written at that size: each stream as wide at its foot as the visit's, the pool's rim at its radius.
    const eye = { x: 0, y: 1.6, z: 20 };
    const { places, at } = posed(7, 4, 40, [0, 1.6, 20]);
    for (const n of [1, 4, 7]) {
      const p = streamPositions(creatureSkeleton(), places, eye, n, new Float32Array(streamGeometry().positions.length));
      for (let k = 0; k < SMOKE_STREAMS.length; k++) {
        const base = k * SMOKE.streamRings * 2;
        expect(dist(vertex(p, base), vertex(p, base + 1)) / 2).toBeCloseTo(smokeSize(n).stream, 6);
      }
      const pool = drapePool(() => 0, at, n, new Float32Array(poolGeometry().positions.length));
      let rim = 0;
      for (let i = 0; i < pool.length; i += 3) rim = Math.max(rim, Math.hypot(pool[i]!, pool[i + 2]!));
      // The grid is square; the disc it draws is the pool's radius from its middle (the uv's length to 1).
      const uv = poolGeometry().uvs;
      for (let i = 0; i < uv.length / 2; i++) {
        const r = Math.hypot(uv[2 * i]!, uv[2 * i + 1]!);
        expect(Math.hypot(pool[3 * i]! - at.x, pool[3 * i + 2]! - at.z)).toBeCloseTo((r * smokeSize(n).pool) / 2, 5);
      }
    }
  });

  it("reads the ground only at its grid's own points, once each", () => {
    let calls = 0;
    drapePool((x, z) => (calls++, 0.1 * x - 0.05 * z), { x: 4, z: -9 }, 6, new Float32Array(poolGeometry().positions.length));
    expect(calls).toBe(SMOKE.poolGrid * SMOKE.poolGrid);
  });

  it("lies on the ground: on a 10 percent slope and at a curb within 2.5 m, never under it, and off it only against the curb's face (two cells of its grid)", () => {
    const at = { x: 30, y: 0, z: -12, yaw: 0.4 };
    const grounds: [string, (x: number, z: number) => number, ((x: number, z: number) => number) | null][] = [
      ["slope", (x, z) => 0.1 * (x - at.x) + 0.03 * (z - at.z), null],
      ["slope across", (x, z) => -0.1 * (z - at.z), null],
    ];
    for (const off of [0.4, 1.2, 2.4]) {
      for (const [dx, dz] of [[1, 0], [0.6, 0.8], [-0.8, 0.6]] as const) {
        // A 15 cm curb `off` metres from the middle, across (dx, dz); how far a point is from it.
        const side = (x: number, z: number): number => (x - at.x) * dx + (z - at.z) * dz - off;
        grounds.push([`curb at ${off} m along (${dx}, ${dz})`, (x, z) => (side(x, z) > 0 ? 0.15 : 0), (x, z) => Math.abs(side(x, z))]);
      }
    }
    const g = poolGeometry();
    for (const n of [1, 4, 7]) {
      const spacing = smokeSize(n).pool / (SMOKE.poolGrid - 1);
      for (const [name, ground, fromStep] of grounds) {
        const p = drapePool(ground, at, n, new Float32Array(g.positions.length));
        let worst = 0;
        for (let t = 0; t < g.indices.length; t += 3) {
          const [a, b, c] = [vertex(p, g.indices[t]!), vertex(p, g.indices[t + 1]!), vertex(p, g.indices[t + 2]!)];
          // Points over each triangle: its corners' blend, the surface the renderer draws.
          for (const [u, v] of [[1 / 3, 1 / 3], [0.1, 0.1], [0.8, 0.1], [0.1, 0.8], [0.45, 0.45], [0.05, 0.5], [0.5, 0.05]] as const) {
            const w = 1 - u - v;
            const x = a[0] * w + b[0] * u + c[0] * v;
            const y = a[1] * w + b[1] * u + c[1] * v;
            const z = a[2] * w + b[2] * u + c[2] * v;
            const over = y - ground(x, z);
            expect(over, `${name}, visit ${n}`).toBeGreaterThanOrEqual(0);
            // Off the ground only where it rises against a curb's face: within the two cells' diagonal that a vertex's reach spans.
            if (fromStep === null || fromStep(x, z) > 2 * Math.SQRT2 * spacing) worst = Math.max(worst, over);
          }
        }
        expect(worst, `${name}, visit ${n}`).toBeLessThan(0.06);
      }
    }
  });

  it("is wound by the engine's rule: the pool's front faces up, and each stream's faces the eye from every side and range", () => {
    const g = poolGeometry();
    const p = drapePool(() => 0, { x: 0, z: 0 }, 4, new Float32Array(g.positions.length));
    for (let t = 0; t < g.indices.length; t += 3) {
      expect(frontToward(vertex(p, g.indices[t]!), vertex(p, g.indices[t + 1]!), vertex(p, g.indices[t + 2]!), [0, 1, 0]), `pool triangle ${t / 3}`).toBe(true);
    }
    const st = streamGeometry();
    for (const range of [6, 18, 40]) {
      for (let b = 0; b < 8; b++) {
        const eye: V3 = [range * Math.sin((b * Math.PI) / 4), 1.6, range * Math.cos((b * Math.PI) / 4)];
        const { places } = posed(3, 5, 25 + b, eye, (b % 3 - 1) * 0.3);
        const q = streamPositions(creatureSkeleton(), places, { x: eye[0], y: eye[1], z: eye[2] }, 7, new Float32Array(st.positions.length));
        for (let t = 0; t < st.indices.length; t += 3) {
          const [a, bb, c] = [vertex(q, st.indices[t]!), vertex(q, st.indices[t + 1]!), vertex(q, st.indices[t + 2]!)];
          const mid = [(a[0] + bb[0] + c[0]) / 3, (a[1] + bb[1] + c[1]) / 3, (a[2] + bb[2] + c[2]) / 3];
          expect(frontToward(a, bb, c, sub(eye, mid)), `${range} m, bearing ${b}, triangle ${t / 3}`).toBe(true);
        }
      }
    }
  });

  it("is solid in each stream's middle its whole length at 6, 18 and 40 m: its edges are across the stream (its uv), not from its normals", () => {
    // The renderer turns a normal by the mesh's world matrix alone, which a stretched mesh bends: the streams stand in the world as written
    // (no matrix), and the shader's stream reads neither the normal nor the view's angle to it.
    const code = (smokePlugin("stream", { clock: 0, reach: 1 }) as FakePlugin).getCustomCode!("fragment")!.CUSTOM_FRAGMENT_BEFORE_LIGHTS!;
    const stream = code.slice(code.indexOf("else"));
    for (const word of ["NdotV", "N,", "N)", "worldNormal", "V)"]) expect(stream.includes(word), word).toBe(false);
    expect(stream).toContain("input.uv.x");
    // Each ring's two vertices are its two edges (uv.x 0 and 1), its middle halfway, as wide across the view as the stream at every range.
    const st = streamGeometry();
    for (let i = 0; i < st.uvs.length / 2; i++) expect(st.uvs[2 * i]).toBe(i % 2);
    for (const range of [6, 18, 40]) {
      const eye: V3 = [0.3 * range, 1.6, range];
      const { places } = posed(5, 6, 60, eye);
      const q = streamPositions(creatureSkeleton(), places, { x: eye[0], y: eye[1], z: eye[2] }, 3, new Float32Array(st.positions.length));
      for (let k = 0; k < SMOKE_STREAMS.length; k++) {
        for (let r = 0; r < SMOKE.streamRings; r++) {
          const i = k * SMOKE.streamRings * 2 + 2 * r;
          const a = vertex(q, i), b = vertex(q, i + 1);
          const mid = a.map((v, j) => (v + b[j]!) / 2);
          const view = sub(eye, mid);
          const across = sub(b, a);
          // Square to the view: its whole width seen.
          expect(Math.abs(dot(across, view)) / (Math.hypot(...across) * Math.hypot(...view)), `${range} m, ring ${r}`).toBeLessThan(1e-4);
          expect(Math.hypot(...across), `${range} m, ring ${r}`).toBeGreaterThan(0.5 * smokeSize(3).stream);
        }
      }
    }
  });

  it("is never lit: its material has no light and no glow, its colour is its own, darker than the creature's, and the air lies over it", () => {
    for (const kind of ["stream", "pool"] as const) {
      const plugin = smokePlugin(kind, { clock: 0, reach: 1 }) as FakePlugin;
      const all = Object.values(plugin.getCustomCode!("fragment")!).join("\n");
      expect(all).toMatch(/surfaceAlbedo\s*=\s*vec3<f32>\(0\.0\)/);
      expect(all).toMatch(/colorF0\s*=\s*vec3<f32>\(0\.0\)/);
      expect(all).toMatch(/emissive\s*=/);
      expect(plugin.priority!).toBeLessThan(900);
      // Its noise hashes integers: no sine of a large argument.
      expect(all.includes("sin(")).toBe(false);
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
    expect(wgsl).toContain("material.smokeReach");
    for (const word of ["vec3<f32>", "fn ", "emissive=", "emissive =", "material."]) expect(ts.includes(word), word).toBe(false);
    const code = Object.values((smokePlugin("stream", { clock: 0, reach: 1 }) as FakePlugin).getCustomCode!("fragment")!).join("\n");
    expect(code).toContain("smokeFbm");
  });

  it("makes nothing in a frame: the functions a frame runs hold no closure and make no object", () => {
    // The suite has no measure of the heap: the frame's functions are read instead, as written.
    const ts = readFileSync(new URL("../../src/game/coldOpen/smoke.ts", import.meta.url), "utf8");
    const bodyOf = (head: string): string => {
      const from = ts.indexOf(head);
      expect(from, head).toBeGreaterThanOrEqual(0);
      return ts.slice(from, ts.indexOf("\n}\n", from));
    };
    for (const head of ["export function streamPositions(", "function curve(", "function pointAt(", "function onSegment("]) {
      const body = bodyOf(head).slice(head.length).replace(/\/\/.*$/gm, "");
      for (const made of ["=>", "new ", "function ", ".map(", ".slice(", "[...", "{ ...", "`"]) expect(body.includes(made), `${head} ${made}`).toBe(false);
    }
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

  it("is made once with the figure, two draws, none made after the scene's first frame; the streams written in place each frame, the pool once a place", () => {
    const stage = emptyStage();
    const { side } = creaturePartsWith(townPartsWith(COLD_TOWN), stage)(fakeHost());
    side.late(fakeMake);
    const smoke = lite.made.filter((m) => m.name.startsWith(COLD_SMOKE_MESH));
    expect(smoke.map((m) => m.name).sort()).toEqual([`${COLD_SMOKE_MESH}.pool`, `${COLD_SMOKE_MESH}.streams`]);
    expect(SMOKE_TRIANGLES).toBe(smoke.reduce((n, m) => n + m.indices.length / 3, 0));
    expect(SMOKE_TRIANGLES).toBeLessThan(1200);
    for (const m of smoke) {
      const mat = m.material!;
      expect(mat.props.directIntensity).toBe(0);
      expect(mat.props.environmentIntensity).toBe(0);
      expect(mat.props.alphaBlend).toBe(true);
      expect(mat.props.doubleSided ?? false).toBe(false);
      expect(mat.plugins.map((p) => p.name)).toEqual(["ColdSmoke", "air"]);
      // In the world as written: no matrix of its own to stretch a normal.
      expect([m.position.x, m.position.y, m.position.z, m.scaling.x, m.scaling.y, m.scaling.z]).toEqual([0, 0, 0, 1, 1, 1]);
      expect(lite.visible.get(m.name)).toBe(false);
    }
    const madeCount = lite.made.length;
    const arrays = lite.made.map((m) => m.positions);
    const streams = smoke.find((m) => m.name.endsWith(".streams"))!;
    const pool = smoke.find((m) => m.name.endsWith(".pool"))!;

    const figure = { x: 12, y: 0.4, z: -7, yaw: 2.2 };
    stage.eye = { x: 0, y: 1.6, z: 0 };
    const angles = { ...restAngles() };
    const clocks = new Map<unknown, number[]>();
    const reaches: number[] = [];
    const tops = new Set<string>();
    let frames = 0;
    for (let n = 1; n <= 7; n++) {
      stage.creature = { ...figure, x: figure.x + n };
      stage.smoke = { visit: n, clock: n * 3 };
      for (let i = 0; i < 30; i++) {
        angles.chest = { yaw: 0, pitch: 0.4 * Math.sin(i / 3), roll: 0.2 };
        stage.joints = angles;
        stage.smoke.clock += 1 / 60;
        side.begin(frame, 1, 0, 1 / 60);
        frames++;
        const line = centres(streams.positions)[0]!;
        tops.add(line[line.length - 1]!.map((v) => v.toFixed(3)).join());
      }
      for (const m of smoke) expect(lite.visible.get(m.name), m.name).toBe(true);
      for (const material of new Set(smoke.map((m) => m.material!))) {
        const plugin = material.plugins[0]!;
        const data = new Float32Array(4);
        plugin.writeUbo!(data, new Map([["smokeClock", 4], ["smokeReach", 8]]));
        clocks.set(material, [...(clocks.get(material) ?? []), data[1]!]);
        reaches.push(data[2]!);
      }
    }
    expect(lite.made.length).toBe(madeCount);
    lite.made.forEach((m, i) => expect(m.positions).toBe(arrays[i]));
    expect(tops.size).toBeGreaterThan(10);
    // The streams' own array sent each frame; the pool's once each place it stands at.
    const sent = (name: string) => lite.uploads.filter((u) => u.name === name);
    expect(sent(streams.name)).toHaveLength(frames);
    for (const u of sent(streams.name)) expect(u.positions).toBe(streams.positions);
    expect(sent(pool.name)).toHaveLength(7);
    for (const u of sent(pool.name)) expect(u.positions).toBe(pool.positions);
    expect(clocks.size).toBe(2);
    for (const seen of clocks.values()) {
      expect(seen[0]).toBeCloseTo(3.5, 4);
      expect(seen[6]).toBeCloseTo(21.5, 4);
    }
    expect(reaches[0]).toBeCloseTo(0.5, 6);
    expect(reaches[reaches.length - 1]).toBeCloseTo(2.5, 6);
    expect(lite.dirtied.length).toBeGreaterThan(0);
    expect(lite.dirtied.length).toBeLessThanOrEqual(2 * frames);
    const before = lite.dirtied.length;
    side.begin(frame, 1, 0, 1 / 60);
    expect(lite.dirtied.length).toBe(before);
    side.releaseBodies();
  }, timeLimit(120_000));

  it("is drawn under the motes, the mist and the rain from every side of the world's origin", () => {
    const stage = emptyStage();
    const { side } = creaturePartsWith(townPartsWith(COLD_TOWN), stage)(fakeHost());
    side.late(fakeMake);
    // The figure stood well off the origin, as every visit is.
    stage.creature = { x: 140, y: 3, z: -95, yaw: 1.1 };
    stage.eye = { x: 150, y: 4.6, z: -80 };
    stage.smoke = { visit: 5, clock: 2 };
    side.begin(frame, 1, 0, 1 / 60);
    const smoke = lite.made.filter((m) => m.name.startsWith(COLD_SMOKE_MESH));
    expect(smoke.length).toBeGreaterThan(0);
    // Lite orders its blended draws farthest first by each one's sort point (`sortOrigin`, else its origin) in the view, then by its place
    // (`renderOrder`); the motes, the mist and the rain stand at the world's origin.
    const effects = [{ name: "motes", at: [0, 0, 0], order: SEE_THROUGH_ORDER.motes }, { name: "mist", at: [0, 0, 0], order: SEE_THROUGH_ORDER.mist }, { name: "rain", at: [0, 0, 0], order: SEE_THROUGH_ORDER.rain }];
    const ours = smoke.map((m) => ({ name: m.name, at: Array.from(m.sortOrigin ?? [m.position.x, m.position.y, m.position.z]), order: m.renderOrder! }));
    for (const r of [5, 300, 2000]) {
      for (let b = 0; b < 12; b++) {
        const a = (b * Math.PI) / 6;
        const eye = [r * Math.sin(a), 2, r * Math.cos(a)];
        const forward = [-Math.sin(a + 0.4), 0, -Math.cos(a + 0.4)];
        const depth = (p: readonly number[]): number => dot(sub(p, eye), forward);
        const drawn = [...effects, ...ours].sort((x, y) => depth(y.at) - depth(x.at) || x.order - y.order).map((d) => d.name);
        const last = Math.max(...ours.map((o) => drawn.indexOf(o.name)));
        expect(last, `from ${r} m at ${b * 30} degrees`).toBeLessThan(drawn.indexOf("motes"));
      }
    }
    side.releaseBodies();
  }, timeLimit(120_000));

  it("lays its pool in the frame after the figure appears, reading the ground not at all in the frame it appears, and on the ground", () => {
    const stage = emptyStage();
    const { side } = creaturePartsWith(townPartsWith(COLD_TOWN), stage)(fakeHost());
    side.late(fakeMake);
    const poolName = `${COLD_SMOKE_MESH}.pool`;
    const pool = lite.made.find((m) => m.name === poolName)!;
    const ground = townGround(SEED);
    stage.eye = { x: 0, y: 1.6, z: 0 };
    // Nothing on the stage: nothing read.
    lite.reads = 0;
    side.begin(frame, 1, 0, 1 / 60);
    expect(lite.reads).toBe(0);
    for (const [n, x, z] of [[3, 25, 40], [6, -30, 12]] as const) {
      stage.creature = { x, y: kit.groundAt(ground, x, z), z, yaw: 2 };
      stage.smoke = { visit: n, clock: 1 };
      // The frame the figure appears: drawn, its pool not yet, and no ground read.
      lite.reads = 0;
      side.begin(frame, 1, 0, 1 / 60);
      expect(lite.visible.get(COLD_CREATURE_MESH), `visit ${n}`).toBe(true);
      expect(lite.visible.get(poolName), `visit ${n}`).toBe(false);
      expect(lite.reads, `visit ${n}`).toBe(0);
      // The next: laid, its grid's points read once each, and shown.
      side.begin(frame, 1, 0, 1 / 60);
      expect(lite.reads, `visit ${n}`).toBe(SMOKE.poolGrid * SMOKE.poolGrid);
      expect(lite.visible.get(poolName), `visit ${n}`).toBe(true);
      // On the ground: every vertex over the drawn ground under it, and the middle at it.
      const p = pool.positions;
      for (let i = 0; i < p.length; i += 3) expect(p[i + 1]! - kit.groundAt(ground, p[i]!, p[i + 2]!), `visit ${n}, vertex ${i / 3}`).toBeGreaterThanOrEqual(SMOKE.lift - 1e-4);
      const mid = 3 * ((SMOKE.poolGrid * SMOKE.poolGrid - 1) / 2);
      expect([p[mid], p[mid + 2]]).toEqual([Math.fround(x), Math.fround(z)]);
      expect(p[mid + 1]! - kit.groundAt(ground, x, z)).toBeLessThan(0.3);
      // And then nothing more read while it stands there.
      lite.reads = 0;
      for (let i = 0; i < 5; i++) side.begin(frame, 1, 0, 1 / 60);
      expect(lite.reads, `visit ${n}`).toBe(0);
    }
    side.releaseBodies();
  }, timeLimit(120_000));

  it("orders its glow card, its body while it fades and its smoke at one point, card then body then smoke then the motes, from every side", () => {
    const stage = emptyStage();
    const { side } = creaturePartsWith(townPartsWith(COLD_TOWN), stage)(fakeHost());
    side.late(fakeMake);
    stage.creature = { x: 140, y: 3, z: -95, yaw: 1.1 };
    stage.card = { x: 150, y: 3, z: -120, yaw: 0.3, alpha: 0.6, scale: 1, light: 1 };
    stage.eye = { x: 150, y: 4.6, z: -80 };
    stage.smoke = { visit: 2, clock: 2 };
    stage.fade = 0.5;
    side.begin(frame, 1, 0, 1 / 60);
    side.begin(frame, 1, 0, 1 / 60);
    const point = (m: FakeMesh): number[] => Array.from(m.sortOrigin ?? [m.position.x, m.position.y, m.position.z]);
    const group = (pick: (m: FakeMesh) => boolean, name: string) => lite.made.filter(pick).map((m) => ({ name, at: point(m), order: m.renderOrder! }));
    const ours = [
      ...group((m) => m.name === COLD_GLOW_MESH, "card"),
      ...group((m) => m.name.startsWith(COLD_CREATURE_MESH), "body"),
      ...group((m) => m.name.startsWith(COLD_SMOKE_MESH), "smoke"),
    ];
    expect(new Set(ours.map((o) => o.name))).toEqual(new Set(["card", "body", "smoke"]));
    const effects = [{ name: "motes", at: [0, 0, 0], order: SEE_THROUGH_ORDER.motes }, { name: "mist", at: [0, 0, 0], order: SEE_THROUGH_ORDER.mist }, { name: "rain", at: [0, 0, 0], order: SEE_THROUGH_ORDER.rain }];
    for (const r of [5, 300, 2000]) {
      for (let b = 0; b < 12; b++) {
        const a = (b * Math.PI) / 6;
        const eye = [r * Math.sin(a), 2, r * Math.cos(a)];
        const forward = [-Math.sin(a + 0.4), 0, -Math.cos(a + 0.4)];
        const depth = (p: readonly number[]): number => dot(sub(p, eye), forward);
        const drawn = [...ours, ...effects].sort((x, y) => depth(y.at) - depth(x.at) || x.order - y.order).map((d) => d.name);
        const where = `from ${r} m at ${b * 30} degrees`;
        expect(drawn.lastIndexOf("card"), where).toBeLessThan(drawn.indexOf("body"));
        expect(drawn.lastIndexOf("body"), where).toBeLessThan(drawn.indexOf("smoke"));
        expect(drawn.lastIndexOf("smoke"), where).toBeLessThan(drawn.indexOf("motes"));
      }
    }
    // Whole again, the body is drawn with the opaque bodies, in their place.
    stage.fade = 1;
    side.begin(frame, 1, 0, 1 / 60);
    for (const m of lite.made.filter((m) => m.name.startsWith(COLD_CREATURE_MESH))) expect(m.renderOrder, m.name).toBe(DRAW_ORDER.bodies);
    side.releaseBodies();
  }, timeLimit(120_000));

  it("fades and leaves with the figure, never at an opacity of 1, so no fade asks the renderer for a pipeline of its own", () => {
    const stage = emptyStage();
    const { side } = creaturePartsWith(townPartsWith(COLD_TOWN), stage)(fakeHost());
    side.late(fakeMake);
    const smoke = lite.made.filter((m) => m.name.startsWith(COLD_SMOKE_MESH)).map((m) => m.name);
    // Below 1 from the scene's start, before any visit: its draws are made in the blended form once, at the start.
    for (const name of smoke) {
      expect(lite.opacity.get(name)?.[0], name).toBe(SMOKE_OPACITY);
      expect(SMOKE_OPACITY).toBeLessThan(1);
    }
    stage.creature = { x: 3, y: 0, z: 20, yaw: Math.PI };
    stage.smoke = { visit: 2, clock: 0 };
    // The frame it appears in, whole; its pool is laid in the next.
    side.begin(frame, 1, 0, 1 / 60);
    for (const fade of [0.4, 1, 0.7, 0, 0.2, 1]) {
      stage.fade = fade;
      side.begin(frame, 1, 0, 1 / 60);
      for (const name of smoke) {
        expect(lite.visible.get(name), name).toBe(fade > 0);
        if (fade > 0) expect(lite.opacity.get(name)!.at(-1), name).toBeCloseTo(fade * SMOKE_OPACITY, 9);
      }
    }
    for (const name of smoke) for (const a of lite.opacity.get(name)!) expect(a, name).toBeLessThan(1);
    stage.creature = null;
    side.begin(frame, 1, 0, 1 / 60);
    expect(lite.visible.get(COLD_CREATURE_MESH)).toBe(false);
    for (const name of smoke) expect(lite.visible.get(name), name).toBe(false);
    side.releaseBodies();
  }, timeLimit(120_000));
});
