import { afterEach, describe, expect, it, vi } from "vitest";
import type { RenderHost, RenderMakeLate } from "@csarkosh/engine/game/lite/renderGame";
import { createForest } from "@csarkosh/engine/sim/forest";
import { timeLimit } from "@csarkosh/engine/testing/timeLimit";
import "../../src/terrain.js";

/**
 * The cold open's part of the renderer, on a host with no device and the renderer's mesh calls written down: it makes the creature, its
 * glow and home's light, and play's town part makes none of them; it places them each frame from the director's stage, turned as the
 * creature's own placement turns it.
 */

type FakeMesh = {
  name: string;
  sortOrigin?: readonly number[];
  colors: Float32Array;
  material?: FakeMaterial;
  renderOrder?: number;
  position: { x: number; y: number; z: number; set(x: number, y: number, z: number): void };
  rotationQuaternion: { x: number; y: number; z: number; w: number };
  scaling: { x: number; y: number; z: number; set(x: number, y: number, z: number): void };
  positions: Float32Array;
};
type FakePlugin = {
  name: string;
  priority?: number;
  getCustomCode(stage: string): { CUSTOM_FRAGMENT_BEFORE_LIGHTS: string } | null;
  getUniforms?(): { ubo?: { name: string; type: string }[] };
  writeUbo?(data: Float32Array, offsets: ReadonlyMap<string, number>): void;
};
type FakeMaterial = { plugins: FakePlugin[]; props: Record<string, unknown> };
const lite = vi.hoisted(() => ({ made: [] as FakeMesh[], visible: new Map<string, boolean>(), opacity: new Map<string, number>(), refuse: new Set<string>(), disposed: [] as unknown[], dirtied: [] as unknown[] }));
vi.mock("@babylonjs/lite", async (original) => {
  const real = await original<typeof import("@babylonjs/lite")>();
  return {
    ...real,
    createMeshFromData: (_engine: unknown, name: string, positions: Float32Array, _n: unknown, _i: unknown, _a: unknown, _b: unknown, _c: unknown, colors: Float32Array) => {
      const mesh: FakeMesh = {
        name,
        positions,
        colors,
        position: { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } },
        rotationQuaternion: { x: 0, y: 0, z: 0, w: 1 },
        scaling: { x: 1, y: 1, z: 1, set(x: number, y: number, z: number) { this.x = x; this.y = y; this.z = z; } },
      };
      lite.made.push(mesh);
      return mesh;
    },
    createPbrMaterial: (props: Record<string, unknown>) => ({ plugins: [], props }),
    markMaterialUboDirty: (material: unknown) => void lite.dirtied.push(material),
    updateMeshPositions: () => undefined,
    addToScene: () => undefined,
    removeFromScene: () => undefined,
    disposeMeshGpu: (mesh: unknown) => void lite.disposed.push(mesh),
    setMeshVisible: (mesh: FakeMesh, on: boolean) => void lite.visible.set(mesh.name, on),
    setMeshOpacity: (mesh: FakeMesh, a: number) => {
      // A material the renderer cannot fade, as Lite throws for one below 1.
      if (a < 1 && lite.refuse.has(mesh.name)) throw new Error(`${mesh.name}: unsupported material below 1`);
      lite.opacity.set(mesh.name, a);
    },
  };
});

const { composeMat4 } = await import("@babylonjs/lite");
const { townParts, townPartsWith } = await import("../../src/game/town/townParts.js");
const { COLD_TOWN } = await import("../../src/game/coldOpen/coldGame.js");
const { COLD_CREATURE_MESH, COLD_DOOR_MESH, COLD_GLOW_MESH, COLD_HOME_MESH, creaturePartsWith, doorLeafGeometry, yawQuaternion } = await import("../../src/game/coldOpen/creatureParts.js");
const { emptyStage } = await import("../../src/game/coldOpen/director.js");
const { homeFor } = await import("../../src/game/coldOpen/home.js");
const { HOME_LAMP, HOME_LIGHT, LAMP_FIRST_CORE, lampFar, homeFalloffAt, homeGainAt, homeScaleAt } = await import("../../src/game/coldOpen/glow.js");
const { PORCH_OUT, WINDOW_OUT } = await import("../../src/game/coldOpen/home.js");
const { SEE_THROUGH_ORDER } = await import("@csarkosh/engine/game/lite/drawOrder");
const { homeLight, homeLightKnob } = await import("../../src/game/coldOpen/creatureParts.js");
const { TITLE_LOOK } = await import("../../src/titleLook.js");
const { creatureGeometry, placeCreature } = await import("../../src/game/coldOpen/creature.js");
const { creatureSkeleton, posePlaces, restAngles } = await import("../../src/game/coldOpen/creatureSkeleton.js");
const { COLD_SMEAR_MESH, SMEAR_OPACITY } = await import("../../src/game/coldOpen/creatureParts.js");
const { SMEAR_LAGS, createTwitch } = await import("../../src/game/coldOpen/twitch.js");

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

const fakeMake = { engine: {}, scene: {}, shared: {}, air: () => ({ name: "air" }), wetAt: () => ({}), ahead: () => ({ name: "ahead" }), hardCover: undefined } as unknown as RenderMakeLate;
const frame = { tick: 1, players: new Map(), cars: [] } as never;
const named = (name: string): FakeMesh => lite.made.find((m) => m.name === name)!;

describe("the cold open's part of the renderer", () => {
  afterEach(() => {
    lite.made.length = 0;
    lite.visible.clear();
    lite.opacity.clear();
    lite.disposed.length = 0;
    lite.dirtied.length = 0;
  });

  it("makes the creature, its glow and home's light; play's town part makes none of them", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    try {
      const play = townParts(fakeHost());
      play.side.late(fakeMake);
      const ours = [COLD_CREATURE_MESH, COLD_GLOW_MESH, COLD_HOME_MESH];
      expect(lite.made.filter((m) => ours.includes(m.name) || m.name.includes("creature") || m.name.includes("glow"))).toEqual([]);
      play.side.releaseBodies();
      lite.made.length = 0;
      const cold = creaturePartsWith(townPartsWith(COLD_TOWN), emptyStage())(fakeHost());
      cold.side.late(fakeMake);
      expect(lite.made.map((m) => m.name).filter((n) => ours.includes(n)).sort()).toEqual([...ours].sort());
      // Nothing stands until the director stands it.
      expect(lite.visible.get(COLD_CREATURE_MESH)).toBe(false);
      expect(lite.visible.get(COLD_GLOW_MESH)).toBe(false);
      cold.side.releaseBodies();
    } finally {
      warn.mockRestore();
    }
  }, timeLimit(120_000));

  it("draws the bar's door's leaf while the stage has one: at its hinge, turned as it stands, the doorway's size; gone when the stage has none", () => {
    const stage = emptyStage();
    const { side } = creaturePartsWith(townPartsWith(COLD_TOWN), stage)(fakeHost());
    side.late(fakeMake);
    side.begin(frame, 1, 0, 1 / 60);
    expect(lite.visible.get(COLD_DOOR_MESH)).toBe(false);
    stage.doors = [{ x: 4, y: 1.2, z: -3, yaw: 0.7, width: 1.3, height: 2.1 }];
    side.begin(frame, 1, 0, 1 / 60);
    const pair = lite.made.filter((m) => m.name === COLD_DOOR_MESH);
    expect(pair).toHaveLength(2);
    const leaf = pair[0]!;
    expect(lite.visible.get(COLD_DOOR_MESH)).toBe(true);
    expect([leaf.position.x, leaf.position.y, leaf.position.z]).toEqual([4, 1.2, -3]);
    expect([leaf.rotationQuaternion.x, leaf.rotationQuaternion.y, leaf.rotationQuaternion.z, leaf.rotationQuaternion.w]).toEqual(yawQuaternion(0.7));
    expect([leaf.scaling.x, leaf.scaling.y, leaf.scaling.z]).toEqual([1.3, 2.1, 1]);
    // A slab a metre along +x from its hinge and a metre up, a few centimetres thick, with flat faces.
    const g = doorLeafGeometry();
    const xs = Array.from(g.positions).filter((_, i) => i % 3 === 0);
    const ys = Array.from(g.positions).filter((_, i) => i % 3 === 1);
    const zs = Array.from(g.positions).filter((_, i) => i % 3 === 2);
    expect([Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]).toEqual([0, 1, 0, 1]);
    expect(Math.max(...zs) - Math.min(...zs)).toBeLessThan(0.1);
    expect(g.indices.length).toBe(36);
    // Wound as the engine's meshes are (`propBoxes.ts`): the turn from a triangle's first edge to its second runs against its face's
    // outward normal, so the face seen from outside is the front and survives the renderer's back-face culling.
    for (let t = 0; t < g.indices.length; t += 3) {
      const [a, b, c] = [g.indices[t]!, g.indices[t + 1]!, g.indices[t + 2]!].map((i) => [g.positions[3 * i]!, g.positions[3 * i + 1]!, g.positions[3 * i + 2]!]);
      const e1 = [b![0]! - a![0]!, b![1]! - a![1]!, b![2]! - a![2]!];
      const e2 = [c![0]! - a![0]!, c![1]! - a![1]!, c![2]! - a![2]!];
      const turn = [e1[1]! * e2[2]! - e1[2]! * e2[1]!, e1[2]! * e2[0]! - e1[0]! * e2[2]!, e1[0]! * e2[1]! - e1[1]! * e2[0]!];
      const i = g.indices[t]!;
      const n = [g.normals[3 * i]!, g.normals[3 * i + 1]!, g.normals[3 * i + 2]!];
      expect(turn[0]! * n[0]! + turn[1]! * n[1]! + turn[2]! * n[2]!, `triangle ${t / 3}`).toBeLessThan(0);
    }
    // A pair: both leaves, each where the stage has it.
    stage.doors = [{ x: 4, y: 1.2, z: -3, yaw: 0.7, width: 0.9, height: 2.1 }, { x: 5.8, y: 1.2, z: -3, yaw: 0.7 + Math.PI, width: 0.9, height: 2.1 }];
    side.begin(frame, 1, 0, 1 / 60);
    expect([pair[0]!.position.x, pair[1]!.position.x]).toEqual([4, 5.8]);
    expect([pair[0]!.scaling.x, pair[1]!.scaling.x]).toEqual([0.9, 0.9]);
    stage.doors = null;
    side.begin(frame, 1, 0, 1 / 60);
    expect(lite.visible.get(COLD_DOOR_MESH)).toBe(false);
    side.releaseBodies();
  }, timeLimit(120_000));

  it("places them each frame from the stage: the creature where it stands, its glow at its fade, home's light turned to the eye", () => {
    const stage = emptyStage();
    const { side } = creaturePartsWith(townPartsWith(COLD_TOWN), stage)(fakeHost());
    side.late(fakeMake);
    side.begin(frame, 1, 0, 1 / 60);
    expect(lite.visible.get(COLD_CREATURE_MESH)).toBe(false);
    stage.creature = { x: 10, y: 2, z: 30, yaw: 1.2 };
    stage.card = { x: 20, y: 6, z: 60, yaw: -2, alpha: 0.4, scale: 1, light: 1 };
    stage.eye = { x: 0, y: 1.6, z: 0 };
    side.begin(frame, 1, 0, 1 / 60);
    const body = named(COLD_CREATURE_MESH);
    expect([body.position.x, body.position.y, body.position.z]).toEqual([10, 2, 30]);
    const q = yawQuaternion(1.2);
    expect([body.rotationQuaternion.x, body.rotationQuaternion.y, body.rotationQuaternion.z, body.rotationQuaternion.w]).toEqual(q);
    expect(lite.visible.get(COLD_CREATURE_MESH)).toBe(true);
    const card = named(COLD_GLOW_MESH);
    expect([card.position.x, card.position.y, card.position.z]).toEqual([20, 6, 60]);
    expect(lite.visible.get(COLD_GLOW_MESH)).toBe(true);
    expect(lite.opacity.get(COLD_GLOW_MESH)).toBe(0.4);
    expect([card.scaling.x, card.scaling.y, card.scaling.z]).toEqual([1, 1, 1]);
    // Nearer a wall: smaller across and up (not in depth), and its fade times its light.
    stage.card.scale = 0.75;
    stage.card.light = 0.5;
    side.begin(frame, 1, 0, 1 / 60);
    expect([card.scaling.x, card.scaling.y, card.scaling.z]).toEqual([0.75, 0.75, 1]);
    expect(lite.opacity.get(COLD_GLOW_MESH)).toBeCloseTo(0.2, 9);
    // Home's light at the porch, its face turned to the eye: a card its halo's width across.
    const home = homeFor(SEED)!;
    const light = named(COLD_HOME_MESH);
    let across = 0;
    for (let i = 0; i < light.positions.length; i += 3) across = Math.max(across, Math.abs(light.positions[i] as number));
    expect(2 * across).toBeCloseTo(HOME_LAMP.halo, 5);
    expect([light.position.x, light.position.y, light.position.z]).toEqual([home.porch.x, home.porch.y, home.porch.z]);
    const r = light.rotationQuaternion;
    const facing = { x: 2 * r.y * r.w, z: 1 - 2 * r.y * r.y };
    const to = { x: -home.porch.x, z: -home.porch.z };
    expect((facing.x * to.x + facing.z * to.z) / Math.hypot(to.x, to.z)).toBeCloseTo(1, 6);
    // Taken off the stage, it goes.
    stage.creature = null;
    stage.card = null;
    side.begin(frame, 1, 0, 1 / 60);
    expect(lite.visible.get(COLD_CREATURE_MESH)).toBe(false);
    expect(lite.visible.get(COLD_GLOW_MESH)).toBe(false);
    side.releaseBodies();
  }, timeLimit(120_000));

  it("draws home's light at its own size from `from` (200 m) outward, and nearer scaled across and up by the eye's distance over it", () => {
    const stage = emptyStage();
    const { side } = creaturePartsWith(townPartsWith(COLD_TOWN), stage)(fakeHost());
    side.late(fakeMake);
    const home = homeFor(SEED)!;
    const light = named(COLD_HOME_MESH);
    for (const d of [50, 100, 250, 400]) {
      stage.eye = { x: home.porch.x + home.front.x * d, y: home.porch.y, z: home.porch.z + home.front.z * d };
      side.begin(frame, 1, 0, 1 / 60);
      const s = d >= 200 ? 1 : ((d / 200) * (1 + d / 200)) / 2;
      expect(light.scaling.x, `${d} m`).toBeCloseTo(s, 9);
      expect(light.scaling.y, `${d} m`).toBeCloseTo(s, 9);
      expect(light.scaling.z, `${d} m`).toBe(1);
      if (d >= 200) expect([light.scaling.x, light.scaling.y, light.scaling.z], `${d} m`).toEqual([1, 1, 1]);
    }
    side.releaseBodies();
  }, timeLimit(120_000));

  describe("home's light near: a beacon far, a porch lamp near", () => {
    const FLOOR = HOME_LAMP.least / HOME_LAMP.core;

    it("keeps its starting numbers in the lamp's record: from 200 m, a 0.25 m globe at least, a gain of 1.5 near", () => {
      expect([HOME_LAMP.from, HOME_LAMP.least, HOME_LAMP.nearGain]).toEqual([200, 0.25, 1.5]);
      expect(HOME_LIGHT).toMatchObject({ from: 200, least: 0.25, nearGain: 1.5 });
    });

    it("scales by the eye's distance over `from` nearer than it, down to the floor where the core is `least` across", () => {
      expect(homeScaleAt(300, HOME_LIGHT)).toBe(1);
      expect(homeScaleAt(200, HOME_LIGHT)).toBe(1);
      // Nearer, the distance over `from`, with the far enlarging (`lampFar`: the core over the first lamp's) eased out as it comes in.
      expect(lampFar(HOME_LIGHT)).toBe(2);
      expect(LAMP_FIRST_CORE).toBe(4.8);
      // It follows the core: at the first lamp's core, the first lamp's near rule, the distance over `from`; never under it.
      expect(lampFar({ core: LAMP_FIRST_CORE })).toBe(1);
      expect(lampFar({ core: 2 })).toBe(1);
      expect(homeScaleAt(100, { ...HOME_LIGHT, core: LAMP_FIRST_CORE })).toBeCloseTo(0.5, 12);
      expect(homeScaleAt(100, { ...HOME_LIGHT, core: 3 * LAMP_FIRST_CORE })).toBeCloseTo((0.5 * (1 + 2 * 0.5)) / 3, 12);
      expect(homeScaleAt(100, HOME_LIGHT)).toBeCloseTo(0.375, 12);
      expect(homeScaleAt(19, HOME_LIGHT)).toBeCloseTo((0.095 * 1.095) / 2, 12);
      // The floor: the core a porch lamp's globe, the halo in proportion; reached about 9.9 m off.
      expect(homeScaleAt(5, HOME_LIGHT)).toBeCloseTo(FLOOR, 12);
      expect(homeScaleAt(1, HOME_LIGHT)).toBeCloseTo(FLOOR, 12);
      expect(homeScaleAt(5, HOME_LIGHT) * HOME_LAMP.core).toBeCloseTo(0.25, 12);
      expect(homeScaleAt(1, HOME_LIGHT) * HOME_LAMP.halo).toBeCloseTo(0.75, 12);
      expect(homeScaleAt(HOME_LAMP.from * FLOOR, HOME_LIGHT)).toBeCloseTo(FLOOR, 12);
      // The core's width on the screen, metres over metres: twice the lamp's first (4.8 m at `from`) from afar, coming down to it near the
      // porch: within a tenth of it from 20 m in.
      for (const d of [200, 150, 100, 50, 19, 10.5]) expect((homeScaleAt(d, HOME_LIGHT) * HOME_LAMP.core) / d, `${d} m`).toBeCloseTo((4.8 / 200) * (1 + d / 200), 12);
      for (const d of [20, 15, 10.5]) expect((homeScaleAt(d, HOME_LIGHT) * HOME_LAMP.core) / d / (4.8 / 200), `${d} m`).toBeLessThanOrEqual(1.1);
      // Nearer than the floor it is that lamp, and grows on the screen.
      expect((homeScaleAt(5, HOME_LIGHT) * HOME_LAMP.core) / 5).toBeGreaterThan(HOME_LAMP.core / 200);
      // Never larger than today's, and never smaller nearer.
      for (let d = 0.5; d < 400; d += 0.5) {
        expect(homeScaleAt(d, HOME_LIGHT)).toBeLessThanOrEqual(1);
        expect(homeScaleAt(d + 0.5, HOME_LIGHT)).toBeGreaterThanOrEqual(homeScaleAt(d, HOME_LIGHT));
      }
      // A floor no smaller than the core is no scaling at all.
      expect(homeScaleAt(19, { ...HOME_LIGHT, least: HOME_LAMP.core })).toBe(1);
    });

    it("eases its gain from today's at `from` to `nearGain` at the floor, with the same distance", () => {
      expect(homeGainAt(300, HOME_LIGHT)).toBe(HOME_LAMP.gain);
      expect(homeGainAt(200, HOME_LIGHT)).toBe(HOME_LAMP.gain);
      const eased = (d: number) => HOME_LAMP.gain + (HOME_LAMP.nearGain - HOME_LAMP.gain) * ((1 - homeScaleAt(d, HOME_LIGHT)) / (1 - FLOOR));
      expect(homeGainAt(100, HOME_LIGHT)).toBeCloseTo(eased(100), 12);
      expect(homeGainAt(19, HOME_LIGHT)).toBeCloseTo(eased(19), 12);
      expect(homeGainAt(HOME_LAMP.from * FLOOR, HOME_LIGHT)).toBeCloseTo(HOME_LAMP.nearGain, 12);
      expect(homeGainAt(5, HOME_LIGHT)).toBeCloseTo(HOME_LAMP.nearGain, 12);
      expect(homeGainAt(1, HOME_LIGHT)).toBeCloseTo(HOME_LAMP.nearGain, 12);
      for (let d = 0.5; d < 400; d += 0.5) expect(homeGainAt(d + 0.5, HOME_LIGHT)).toBeGreaterThanOrEqual(homeGainAt(d, HOME_LIGHT) - 1e-12);
      // `nearGain` at today's gain, or no floor below the core: no ease.
      expect(homeGainAt(19, { ...HOME_LIGHT, nearGain: HOME_LAMP.gain })).toBeCloseTo(HOME_LAMP.gain, 12);
      expect(homeGainAt(19, { ...HOME_LIGHT, least: HOME_LAMP.core })).toBe(HOME_LAMP.gain);
    });

    /** The home card's material's own near plugin, and the factor it writes into the material's buffer. */
    const nearOf = (m: FakeMesh): FakePlugin => m.material!.plugins.find((p) => p.name === "HomeNear")!;
    const dimOf = (m: FakeMesh): number => {
      const data = new Float32Array(8);
      nearOf(m).writeUbo!(data, new Map([["homeNear", 16]]));
      return data[4] as number;
    };

    it("draws the eased gain through its material's buffer, after the glow's gain and before the air: today's to the number from `from` out", () => {
      const home = homeFor(SEED)!;
      const stage = emptyStage();
      const knob = homeLightKnob(TITLE_LOOK);
      const { side } = creaturePartsWith(townPartsWith(COLD_TOWN), stage, knob)(fakeHost());
      side.late(fakeMake);
      const light = named(COLD_HOME_MESH);
      const near = nearOf(light);
      expect(near.getUniforms!().ubo).toEqual([{ name: "homeNear", type: "f32" }]);
      expect(near.getCustomCode("fragment")!.CUSTOM_FRAGMENT_BEFORE_LIGHTS).toBe("emissive=emissive*material.homeNear;");
      const order = light.material!.plugins.map((p) => p.name);
      expect(order.indexOf("FilmGlow")).toBeLessThan(order.indexOf("HomeNear"));
      expect(near.priority!).toBeGreaterThan(light.material!.plugins[0]!.priority!);
      expect(near.priority!).toBeLessThan(900);
      for (const d of [400, 300, 250, 200, 100, 50, 19, 5, 1]) {
        stage.eye = { x: home.porch.x + home.front.x * d, y: home.porch.y, z: home.porch.z + home.front.z * d };
        side.begin(frame, 1, 0, 1 / 60);
        const read = homeLight(knob);
        if (d >= 200) {
          expect(dimOf(light), `${d} m`).toBe(1);
          expect([read.drawnScale, read.drawnGain], `${d} m`).toEqual([1, HOME_LAMP.gain]);
          expect([light.scaling.x, light.scaling.y, light.scaling.z], `${d} m`).toEqual([1, 1, 1]);
        } else {
          expect(dimOf(light), `${d} m`).toBeCloseTo(homeGainAt(d, HOME_LIGHT) / HOME_LAMP.gain, 6);
          expect(read.drawnScale, `${d} m`).toBeCloseTo(homeScaleAt(d, HOME_LIGHT), 9);
          expect(read.drawnGain, `${d} m`).toBeCloseTo(homeGainAt(d, HOME_LIGHT), 9);
          expect(light.scaling.x, `${d} m`).toBeCloseTo(homeScaleAt(d, HOME_LIGHT), 9);
        }
      }
      side.releaseBodies();
    }, timeLimit(120_000));

    it("allocates nothing per frame: no card made or dropped, the same scaling, material and read-out, the buffer marked only when the gain moves", () => {
      const home = homeFor(SEED)!;
      const stage = emptyStage();
      const knob = homeLightKnob(TITLE_LOOK);
      const { side } = creaturePartsWith(townPartsWith(COLD_TOWN), stage, knob)(fakeHost());
      side.late(fakeMake);
      const light = named(COLD_HOME_MESH);
      const scaling = light.scaling;
      const material = light.material;
      const drawn = knob.drawn;
      const made = lite.made.length;
      const ours = (): number => lite.dirtied.filter((m) => m === material).length;
      // A walk in from 300 m to 1 m, then standing still.
      for (let d = 300; d >= 1; d -= 1.5) {
        stage.eye = { x: home.porch.x + home.front.x * d, y: home.porch.y - 0.8, z: home.porch.z + home.front.z * d };
        side.begin(frame, 1, 0, 1 / 60);
      }
      expect(lite.made.length).toBe(made);
      expect(lite.disposed).toEqual([]);
      expect(light.scaling).toBe(scaling);
      expect(light.material).toBe(material);
      expect(knob.drawn).toBe(drawn);
      const marks = ours();
      expect(marks).toBeGreaterThan(0);
      for (let i = 0; i < 30; i++) side.begin(frame, 1, 0, 1 / 60);
      expect(ours()).toBe(marks);
      // From `from` out, no mark at all.
      lite.dirtied.length = 0;
      const far = creaturePartsWith(townPartsWith(COLD_TOWN), { ...emptyStage(), eye: { x: home.porch.x + home.front.x * 250, y: home.porch.y, z: home.porch.z + home.front.z * 250 } })(fakeHost());
      far.side.late(fakeMake);
      for (let i = 0; i < 10; i++) far.side.begin(frame, 1, 0, 1 / 60);
      const farMaterial = lite.made.filter((m) => m.name === COLD_HOME_MESH).at(-1)!.material;
      expect(lite.dirtied.filter((m) => m === farMaterial)).toEqual([]);
      far.side.releaseBodies();
      side.releaseBodies();
    }, timeLimit(120_000));

    it("is drawn with the depth test among the see-through draws, and near the porch never reaches the wall behind it or the ground under it", () => {
      const home = homeFor(SEED)!;
      const stage = emptyStage();
      const { side } = creaturePartsWith(townPartsWith(COLD_TOWN), stage)(fakeHost());
      side.late(fakeMake);
      const light = named(COLD_HOME_MESH);
      // Blended after the opaque walls, fences and posts, read against their depth (Lite's blended PBR pipeline tests depth and does not
      // write it; nothing in the material turns the test off).
      expect(light.renderOrder).toBe(SEE_THROUGH_ORDER.motes - 1);
      expect(light.material!.props.alphaBlend).toBe(true);
      expect(Object.keys(light.material!.props).filter((k) => /depth/i.test(k))).toEqual([]);
      const out = home.light === "porch" ? PORCH_OUT : WINDOW_OUT;
      // The wall's plane, `out` behind the light; the ground under the porch, the lamp's height under it.
      const wall = { x: home.porch.x - home.front.x * out, z: home.porch.z - home.front.z * out };
      for (const d of [19, 10, 5, 3]) {
        for (let a = -80; a <= 80; a += 10) {
          const t = (a * Math.PI) / 180;
          // The front turned by `a` about y.
          const fx = home.front.x * Math.cos(t) + home.front.z * Math.sin(t);
          const fz = -home.front.x * Math.sin(t) + home.front.z * Math.cos(t);
          stage.eye = { x: home.porch.x + fx * d, y: home.porch.y - 0.8, z: home.porch.z + fz * d };
          side.begin(frame, 1, 0, 1 / 60);
          const q = light.rotationQuaternion;
          const yaw = Math.atan2(2 * q.y * q.w, 1 - 2 * q.y * q.y);
          let nearest = Infinity;
          let lowest = Infinity;
          for (let i = 0; i < light.positions.length; i += 3) {
            const u = (light.positions[i] as number) * light.scaling.x;
            const v = (light.positions[i + 1] as number) * light.scaling.y;
            const wx = light.position.x + u * Math.cos(yaw);
            const wz = light.position.z - u * Math.sin(yaw);
            nearest = Math.min(nearest, (wx - wall.x) * home.front.x + (wz - wall.z) * home.front.z);
            lowest = Math.min(lowest, light.position.y + v);
          }
          expect(nearest, `${d} m at ${a} degrees`).toBeGreaterThan(0);
          expect(lowest, `${d} m at ${a} degrees`).toBeGreaterThan(home.porch.y - (home.light === "porch" ? 2.4 : 1.2));
        }
      }
      side.releaseBodies();
    }, timeLimit(120_000));

    it("takes `from`, `least` and `nearGain` on the measuring call, bounded, without making the card again", () => {
      const home = homeFor(SEED)!;
      const stage = { ...emptyStage(), eye: { x: home.porch.x + home.front.x * 19, y: home.porch.y, z: home.porch.z + home.front.z * 19 } };
      const knob = homeLightKnob(TITLE_LOOK);
      const { side } = creaturePartsWith(townPartsWith(COLD_TOWN), stage, knob)(fakeHost());
      side.late(fakeMake);
      side.begin(frame, 1, 0, 1 / 60);
      const card = lite.made.filter((m) => m.name === COLD_HOME_MESH).at(-1)!;
      const made = lite.made.length;
      // Out of bounds: none taken.
      expect(homeLight(knob, { from: 0, least: 0, nearGain: -0.5 })).toMatchObject({ from: 200, least: 0.25, nearGain: 1.5 });
      expect(homeLight(knob, { from: -3, least: -1, nearGain: Number.NaN })).toMatchObject({ from: 200, least: 0.25, nearGain: 1.5 });
      expect(homeLight(knob, { from: Infinity })).toMatchObject({ from: 200 });
      // `least` no larger than the core: refused over it, and dragged down to a core set under it.
      expect(homeLight(knob, { least: HOME_LAMP.core + 1 })).toMatchObject({ least: 0.25 });
      expect(homeLight(knob, { least: HOME_LAMP.core })).toMatchObject({ least: HOME_LAMP.core });
      expect(homeLight(knob, { core: 2 })).toMatchObject({ core: 2, least: 2 });
      homeLight(knob, { core: HOME_LAMP.core, least: 0.25 });
      // In bounds: taken, drawn from the next frame, the same card.
      expect(homeLight(knob, { from: 100, least: 0.5, nearGain: 0 })).toMatchObject({ from: 100, least: 0.5, nearGain: 0 });
      side.begin(frame, 1, 0, 1 / 60);
      expect(lite.made.length).toBe(made);
      expect(lite.made.filter((m) => m.name === COLD_HOME_MESH).at(-1)).toBe(card);
      const v = { ...HOME_LIGHT, from: 100, least: 0.5, nearGain: 0 };
      expect(card.scaling.x).toBeCloseTo(homeScaleAt(19, v), 9);
      expect(card.scaling.x).toBeCloseTo((0.19 * 1.19) / 2, 9);
      expect(homeLight(knob).drawnGain).toBeCloseTo(homeGainAt(19, v), 9);
      expect(dimOf(card)).toBeCloseTo(homeGainAt(19, v) / HOME_LAMP.gain, 6);
      side.releaseBodies();
    }, timeLimit(120_000));
  });

  it("takes the measuring call's values on the live light: colour, size and gain by a new card; the defaults untouched until called", () => {
    const home = homeFor(SEED)!;
    const at = (d: number) => ({ x: home.porch.x + home.front.x * d, y: home.porch.y, z: home.porch.z + home.front.z * d });
    const latest = (): FakeMesh => lite.made.filter((m) => m.name === COLD_HOME_MESH).at(-1)!;
    const across = (m: FakeMesh): number => {
      let most = 0;
      for (let i = 0; i < m.positions.length; i += 3) most = Math.max(most, Math.abs(m.positions[i] as number));
      return 2 * most;
    };
    const gainOf = (m: FakeMesh): string => m.material!.plugins[0]!.getCustomCode("fragment")!.CUSTOM_FRAGMENT_BEFORE_LIGHTS;
    // Without a knob, and with one never called: the same card, colours and gain.
    const plain = creaturePartsWith(townPartsWith(COLD_TOWN), { ...emptyStage(), eye: at(250) })(fakeHost());
    plain.side.late(fakeMake);
    plain.side.begin(frame, 1, 0, 1 / 60);
    const before = latest();
    const stage = { ...emptyStage(), eye: at(250) };
    const knob = homeLightKnob(TITLE_LOOK);
    const { side } = creaturePartsWith(townPartsWith(COLD_TOWN), stage, knob)(fakeHost());
    side.late(fakeMake);
    side.begin(frame, 1, 0, 1 / 60);
    const first = latest();
    expect(first).not.toBe(before);
    expect(Array.from(first.positions)).toEqual(Array.from(before.positions));
    expect(Array.from(first.colors)).toEqual(Array.from(before.colors));
    expect(gainOf(first)).toBe(gainOf(before));
    expect(gainOf(first)).toContain(`baseColor*${Number.isInteger(HOME_LAMP.gain) ? `${HOME_LAMP.gain}.0` : HOME_LAMP.gain};`);
    expect([first.scaling.x, before.scaling.x]).toEqual([1, 1]);
    expect(homeLight(knob)).toMatchObject(HOME_LIGHT);
    plain.side.releaseBodies();

    // The same values again: no new card.
    homeLight(knob, { gain: HOME_LAMP.gain });
    side.begin(frame, 1, 0, 1 / 60);
    expect(latest()).toBe(first);

    // The colour: a new card whose corners carry it, the old one gone, at the same place.
    const made = lite.made.length;
    homeLight(knob, { r: 1, g: 0.8, b: 0.3 });
    side.begin(frame, 1, 0, 1 / 60);
    expect(lite.made.length).toBe(made + 1);
    const tinted = latest();
    expect(lite.disposed).toContain(first);
    expect(Array.from(tinted.colors.slice(0, 3)).map((v) => Number(v.toFixed(6)))).toEqual([1, 0.8, 0.3]);
    expect([tinted.position.x, tinted.position.y, tinted.position.z]).toEqual([home.porch.x, home.porch.y, home.porch.z]);
    expect(lite.visible.get(COLD_HOME_MESH)).not.toBe(false);

    // The gain: a new card whose material gives off its colour times it.
    homeLight(knob, { gain: 7.5 });
    side.begin(frame, 1, 0, 1 / 60);
    expect(gainOf(latest())).toContain("baseColor*7.5;");

    // The core and the halo: a card the halo's width across, its core's edge where the falloff puts it.
    homeLight(knob, { core: 3, halo: 12 });
    side.begin(frame, 1, 0, 1 / 60);
    const sized = latest();
    expect(across(sized)).toBeCloseTo(12, 5);
    // The first ring's corners, a ring's share of the way out (`HOME_LAMP.rings`): the falloff at that core's edge.
    const ring = 1 / HOME_LAMP.rings;
    expect(sized.colors[4 * 1 + 3]).toBeCloseTo(homeFalloffAt(ring, 3 / 12), 6);
    expect(homeLight(knob)).toMatchObject({ r: 1, g: 0.8, b: 0.3, gain: 7.5, core: 3, halo: 12 });
    expect([sized.scaling.x, sized.scaling.y, sized.scaling.z]).toEqual([1, 1, 1]);
    side.releaseBodies();
  }, timeLimit(120_000));

  it("fades the figure in and out with the stage's fade, as one with its glow; hidden at nothing, whole at full", () => {
    const stage = emptyStage();
    const { side } = creaturePartsWith(townPartsWith(COLD_TOWN), stage)(fakeHost());
    side.late(fakeMake);
    stage.creature = { x: 10, y: 2, z: 30, yaw: 0 };
    stage.card = { x: 20, y: 6, z: 60, yaw: 0, alpha: 0, scale: 1, light: 1 };
    stage.fade = 0;
    side.begin(frame, 1, 0, 1 / 60);
    // Out of the murk, from nothing: not drawn at all.
    expect(lite.visible.get(COLD_CREATURE_MESH)).toBe(false);
    for (const f of [0.25, 0.5, 1]) {
      stage.fade = f;
      stage.card.alpha = f;
      side.begin(frame, 1, 0, 1 / 60);
      expect(lite.visible.get(COLD_CREATURE_MESH), `fade ${f}`).toBe(true);
      expect(lite.opacity.get(COLD_CREATURE_MESH), `fade ${f}`).toBe(f);
      expect(lite.opacity.get(COLD_GLOW_MESH), `fade ${f}`).toBe(f);
    }
    // Withdrawing into the murk: down again, and gone at nothing.
    stage.fade = 0.4;
    side.begin(frame, 1, 0, 1 / 60);
    expect(lite.opacity.get(COLD_CREATURE_MESH)).toBe(0.4);
    stage.fade = 0;
    side.begin(frame, 1, 0, 1 / 60);
    expect(lite.visible.get(COLD_CREATURE_MESH)).toBe(false);
    side.releaseBodies();
  }, timeLimit(120_000));

  it("where the renderer cannot fade the figure, brings it in whole under the glow's fade from half, and says so once", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    lite.refuse.add(COLD_CREATURE_MESH);
    try {
      const stage = emptyStage();
      const { side } = creaturePartsWith(townPartsWith(COLD_TOWN), stage)(fakeHost());
      side.late(fakeMake);
      stage.creature = { x: 10, y: 2, z: 30, yaw: 0 };
      stage.card = { x: 20, y: 6, z: 60, yaw: 0, alpha: 0.3, scale: 1, light: 1 };
      stage.fade = 0.3;
      side.begin(frame, 1, 0, 1 / 60);
      expect(lite.visible.get(COLD_CREATURE_MESH)).toBe(false);
      stage.fade = 0.6;
      side.begin(frame, 1, 0, 1 / 60);
      expect(lite.visible.get(COLD_CREATURE_MESH)).toBe(true);
      stage.fade = 0.2;
      side.begin(frame, 1, 0, 1 / 60);
      expect(lite.visible.get(COLD_CREATURE_MESH)).toBe(false);
      expect(warn.mock.calls.filter((c) => String(c[0]).includes("figure"))).toHaveLength(1);
      side.releaseBodies();
    } finally {
      lite.refuse.clear();
      warn.mockRestore();
    }
  }, timeLimit(120_000));

  it("draws the body as its skeleton's segments, each placed each frame by the pose of the stage's joints, and fades and hides them together", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    try {
      const skeleton = creatureSkeleton();
      const stage = emptyStage();
      const { side } = creaturePartsWith(townPartsWith(COLD_TOWN), stage)(fakeHost());
      side.late(fakeMake);
      const parts = lite.made.filter((m) => m.name === COLD_CREATURE_MESH || m.name.startsWith(`${COLD_CREATURE_MESH}.`));
      expect(parts.map((m) => m.name)).toEqual(skeleton.segments.map((s, i) => (i === 0 ? COLD_CREATURE_MESH : `${COLD_CREATURE_MESH}.${s.name}`)));
      parts.forEach((m, i) => expect(m.positions).toEqual(skeleton.segments[i]!.geometry.positions));
      stage.creature = { x: 10, y: 2, z: 30, yaw: 1.2 };
      stage.eye = { x: 0, y: 1.6, z: 0 };
      const angles = restAngles() as Record<string, { yaw: number; pitch: number; roll: number }>;
      angles["arm.upper.left"] = { yaw: 0.2, pitch: -0.6, roll: 0.3 };
      angles["head"] = { yaw: 0.5, pitch: 0, roll: -0.2 };
      stage.joints = angles as never;
      for (const f of [0.3, 1]) {
        stage.fade = f;
        side.begin(frame, 1, 0, 1 / 60);
        const want = posePlaces(skeleton, stage.joints!, stage.creature, stage.eye);
        parts.forEach((m, i) => {
          const p = want[i]!;
          expect([m.position.x, m.position.y, m.position.z], m.name).toEqual([p.x, p.y, p.z]);
          expect([m.rotationQuaternion.x, m.rotationQuaternion.y, m.rotationQuaternion.z, m.rotationQuaternion.w], m.name).toEqual([p.qx, p.qy, p.qz, p.qw]);
          expect(lite.visible.get(m.name), m.name).toBe(true);
          expect(lite.opacity.get(m.name), m.name).toBe(f);
        });
      }
      stage.fade = 0;
      side.begin(frame, 1, 0, 1 / 60);
      for (const m of parts) expect(lite.visible.get(m.name), m.name).toBe(false);
      side.releaseBodies();
      // Where one part refuses to be faded, every part is shown whole from half its fade, and hidden under it.
      lite.made.length = 0;
      lite.opacity.clear();
      lite.refuse.add(`${COLD_CREATURE_MESH}.hand.left`);
      const again = creaturePartsWith(townPartsWith(COLD_TOWN), stage)(fakeHost());
      again.side.late(fakeMake);
      stage.fade = 0.6;
      again.side.begin(frame, 1, 0, 1 / 60);
      const all = lite.made.filter((m) => m.name === COLD_CREATURE_MESH || m.name.startsWith(`${COLD_CREATURE_MESH}.`));
      for (const m of all) {
        expect(lite.visible.get(m.name), m.name).toBe(true);
        expect(lite.opacity.get(m.name) ?? 1, m.name).toBe(1);
      }
      stage.fade = 0.3;
      again.side.begin(frame, 1, 0, 1 / 60);
      for (const m of all) expect(lite.visible.get(m.name), m.name).toBe(false);
      again.side.releaseBodies();
    } finally {
      lite.refuse.clear();
      warn.mockRestore();
    }
  }, timeLimit(120_000));

  it("smears each shaking part: three faded copies of its segment, made once with the figure on the body's material, drawn at its poses 17, 33 and 50 ms ago only while it or what it hangs from shakes, and faded and gone with the figure", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    try {
      const skeleton = creatureSkeleton();
      const segs = skeleton.segments;
      const stage = emptyStage();
      const { side } = creaturePartsWith(townPartsWith(COLD_TOWN), stage)(fakeHost());
      side.late(fakeMake);
      const body = lite.made.filter((m) => m.name === COLD_CREATURE_MESH || m.name.startsWith(`${COLD_CREATURE_MESH}.`));
      const smear = lite.made.filter((m) => m.name.startsWith(`${COLD_SMEAR_MESH}.`));
      // A copy of every segment for each of the poses kept, in the body's order.
      expect(SMEAR_LAGS).toHaveLength(3);
      expect(smear.map((m) => m.name)).toEqual(SMEAR_LAGS.flatMap((_, k) => segs.map((g) => `${COLD_SMEAR_MESH}.${g.name}.${k + 1}`)));
      // The older the fainter, every one under 1 from its making: its draws in the blended form the fading body's are, made at the start.
      expect(SMEAR_OPACITY).toHaveLength(SMEAR_LAGS.length);
      for (let k = 0; k < SMEAR_OPACITY.length; k++) {
        expect(SMEAR_OPACITY[k]!).toBeGreaterThan(0);
        expect(SMEAR_OPACITY[k]!).toBeLessThan(k === 0 ? 1 : SMEAR_OPACITY[k - 1]!);
      }
      smear.forEach((m, n) => {
        const i = n % segs.length;
        expect(m.positions, m.name).toEqual(segs[i]!.geometry.positions);
        expect(m.material, m.name).toBe(body[i]!.material);
        // Among the figure's blended draws, at its one point, in the body's place: after its glow card, before its smoke.
        expect(m.renderOrder, m.name).toBe(SEE_THROUGH_ORDER.motes - 2);
        expect(Array.from(m.sortOrigin ?? []), m.name).toEqual([0, 0, 0]);
        expect(lite.visible.get(m.name), m.name).toBe(false);
        expect(lite.opacity.get(m.name), m.name).toBe(SMEAR_OPACITY[Math.floor(n / segs.length)]);
      });
      const made = lite.made.length;
      /** The joints that move segment `i`: its own and those of the segments it hangs from. */
      const movedBy = (i: number): string[] => {
        const out: string[] = [];
        for (let s = i; s >= 0; s = segs[s]!.parent) if (segs[s]!.joint !== null) out.push(segs[s]!.joint!);
        return out;
      };
      stage.creature = { x: 10, y: 2, z: 30, yaw: 1.2 };
      stage.eye = { x: 0, y: 1.6, z: 0 };
      stage.fade = 1;
      const tw = createTwitch(3);
      // Still: no copies.
      let s = tw.step(1 / 60, 0, false);
      stage.joints = s.angles;
      stage.shake = s;
      side.begin(frame, 1, 0, 1 / 60);
      for (const m of smear) expect(lite.visible.get(m.name), m.name).toBe(false);
      // The hold: frame after frame, each copy where its pose of then puts its segment, shown only where it moves.
      let shown = 0;
      let hidden = 0;
      for (let f = 0; f < 150; f++) {
        s = tw.step(1 / 60, 7, false);
        stage.joints = s.angles;
        stage.shake = s;
        side.begin(frame, 1, 0, 1 / 60);
        const now = posePlaces(skeleton, s.angles, stage.creature, stage.eye, undefined, s.head);
        body.forEach((m, i) => expect([m.position.x, m.position.y, m.position.z], m.name).toEqual([now[i]!.x, now[i]!.y, now[i]!.z]));
        SMEAR_LAGS.forEach((_, k) => {
          const then = posePlaces(skeleton, s.past[k]!.angles, stage.creature!, stage.eye, undefined, s.past[k]!.head);
          segs.forEach((g, i) => {
            const m = smear[k * segs.length + i]!;
            const on = movedBy(i).some((j) => s.shaking[j as keyof typeof s.shaking]);
            expect(lite.visible.get(m.name), `${m.name}, frame ${f}`).toBe(on);
            if (!on) {
              hidden++;
              return;
            }
            shown++;
            const p = then[i]!;
            expect([m.position.x, m.position.y, m.position.z], m.name).toEqual([p.x, p.y, p.z]);
            expect([m.rotationQuaternion.x, m.rotationQuaternion.y, m.rotationQuaternion.z, m.rotationQuaternion.w], m.name).toEqual([p.qx, p.qy, p.qz, p.qw]);
            expect(lite.opacity.get(m.name), m.name).toBe(SMEAR_OPACITY[k]);
          });
        });
      }
      expect(shown).toBeGreaterThan(1000);
      expect(hidden).toBeGreaterThan(0);
      // Faded with the figure.
      stage.fade = 0.5;
      side.begin(frame, 1, 0, 1 / 60);
      SMEAR_LAGS.forEach((_, k) => {
        for (let i = 0; i < segs.length; i++) {
          const m = smear[k * segs.length + i]!;
          if (lite.visible.get(m.name)) expect(lite.opacity.get(m.name), m.name).toBeCloseTo(0.5 * SMEAR_OPACITY[k]!, 12);
        }
      });
      // A shaking part's own draw and its copies, all over one another, sum to the figure's fade, as a still part's one draw does.
      for (const f of [0.5, 0.2, 0.9]) {
        stage.fade = f;
        side.begin(frame, 1, 0, 1 / 60);
        let shaking = 0;
        segs.forEach((g, i) => {
          const name = body[i]!.name;
          if (!lite.visible.get(smear[i]!.name)) {
            expect(lite.opacity.get(name), name).toBeCloseTo(f, 12);
            return;
          }
          shaking++;
          let through = 1 - lite.opacity.get(name)!;
          for (let k = 0; k < SMEAR_LAGS.length; k++) through *= 1 - lite.opacity.get(smear[k * segs.length + i]!.name)!;
          expect(1 - through, `${g.name} at ${f}`).toBeCloseTo(f, 9);
        });
        expect(shaking, `fade ${f}`).toBeGreaterThan(0);
      }
      // Whole again: every part's own draw whole.
      stage.fade = 1;
      side.begin(frame, 1, 0, 1 / 60);
      for (const m of body) expect(lite.opacity.get(m.name), m.name).toBe(1);
      stage.fade = 0.5;
      side.begin(frame, 1, 0, 1 / 60);
      // Gone at nothing, and with the figure off the stage.
      stage.fade = 0;
      side.begin(frame, 1, 0, 1 / 60);
      for (const m of smear) expect(lite.visible.get(m.name), m.name).toBe(false);
      stage.fade = 1;
      side.begin(frame, 1, 0, 1 / 60);
      expect(smear.some((m) => lite.visible.get(m.name))).toBe(true);
      stage.creature = null;
      side.begin(frame, 1, 0, 1 / 60);
      for (const m of smear) expect(lite.visible.get(m.name), m.name).toBe(false);
      // Nothing made as it shook.
      expect(lite.made.length).toBe(made);
      side.releaseBodies();
      // Where the renderer cannot fade the figure, no copies at all.
      lite.made.length = 0;
      lite.visible.clear();
      lite.refuse.add(COLD_CREATURE_MESH);
      const again = creaturePartsWith(townPartsWith(COLD_TOWN), stage)(fakeHost());
      again.side.late(fakeMake);
      stage.creature = { x: 10, y: 2, z: 30, yaw: 1.2 };
      for (let f = 0; f < 60; f++) {
        s = tw.step(1 / 60, 7, false);
        stage.joints = s.angles;
        stage.shake = s;
        stage.fade = f < 30 ? 0.8 : 1;
        again.side.begin(frame, 1, 0, 1 / 60);
        for (const m of lite.made.filter((x) => x.name.startsWith(`${COLD_SMEAR_MESH}.`))) expect(lite.visible.get(m.name), m.name).toBe(false);
      }
      again.side.releaseBodies();
    } finally {
      lite.refuse.clear();
      warn.mockRestore();
    }
  }, timeLimit(120_000));

  it("turns the creature as its own placement does: its geometry under the renderer's matrix lands where placeCreature bakes it", () => {
    const own = creatureGeometry();
    for (const yaw of [0, 0.7, -2.4, Math.PI]) {
      const at = { x: 5, y: 1, z: -8 };
      const baked = placeCreature(own, at, { x: Math.sin(yaw), z: Math.cos(yaw) });
      const [qx, qy, qz, qw] = yawQuaternion(yaw);
      const m = composeMat4(at.x, at.y, at.z, qx, qy, qz, qw, 1, 1, 1) as unknown as ArrayLike<number>;
      for (let i = 0; i < own.positions.length; i += 3 * 37) {
        const x = own.positions[i] as number;
        const y = own.positions[i + 1] as number;
        const z = own.positions[i + 2] as number;
        // A row vector times the matrix, as the renderer composes a mesh's world.
        const wx = x * (m[0] as number) + y * (m[4] as number) + z * (m[8] as number) + (m[12] as number);
        const wy = x * (m[1] as number) + y * (m[5] as number) + z * (m[9] as number) + (m[13] as number);
        const wz = x * (m[2] as number) + y * (m[6] as number) + z * (m[10] as number) + (m[14] as number);
        expect(wx, `yaw ${yaw}`).toBeCloseTo(baked.positions[i] as number, 3);
        expect(wy, `yaw ${yaw}`).toBeCloseTo(baked.positions[i + 1] as number, 3);
        expect(wz, `yaw ${yaw}`).toBeCloseTo(baked.positions[i + 2] as number, 3);
      }
    }
  });
});
