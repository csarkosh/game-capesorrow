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
  position: { x: number; y: number; z: number; set(x: number, y: number, z: number): void };
  rotationQuaternion: { x: number; y: number; z: number; w: number };
  scaling: { x: number; y: number; z: number; set(x: number, y: number, z: number): void };
  positions: Float32Array;
};
const lite = vi.hoisted(() => ({
  made: [] as FakeMesh[],
  visible: new Map<string, boolean>(),
  opacity: new Map<string, number>(),
  refuse: new Set<string>(),
  /** Every call on a mesh or a material, in order: `visible <name> <on>`, `opacity <name> <a>`, `dirty <plugin names>`. */
  calls: [] as string[],
  /** Materials whose buffer cannot be marked (their plugins' names joined), as a renderer that refused would throw. */
  refuseDirty: new Set<string>(),
}));
vi.mock("@babylonjs/lite", async (original) => {
  const real = await original<typeof import("@babylonjs/lite")>();
  return {
    ...real,
    createMeshFromData: (_engine: unknown, name: string, positions: Float32Array) => {
      const mesh: FakeMesh = {
        name,
        positions,
        position: { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } },
        rotationQuaternion: { x: 0, y: 0, z: 0, w: 1 },
        scaling: { x: 1, y: 1, z: 1, set(x: number, y: number, z: number) { this.x = x; this.y = y; this.z = z; } },
      };
      lite.made.push(mesh);
      return mesh;
    },
    createPbrMaterial: (props: Record<string, unknown>) => ({ ...props, plugins: [] }),
    addToScene: () => undefined,
    removeFromScene: () => undefined,
    disposeMeshGpu: () => undefined,
    setMeshVisible: (mesh: FakeMesh & { visible?: boolean }, on: boolean) => {
      lite.visible.set(mesh.name, on);
      mesh.visible = on;
      lite.calls.push(`visible ${mesh.name} ${on}`);
    },
    setMeshOpacity: (mesh: FakeMesh, a: number) => {
      // A material the renderer cannot fade, as Lite throws for one below 1.
      if (a < 1 && lite.refuse.has(mesh.name)) throw new Error(`${mesh.name}: unsupported material below 1`);
      lite.opacity.set(mesh.name, a);
      lite.calls.push(`opacity ${mesh.name} ${a}`);
    },
    getMeshOpacity: (mesh: FakeMesh) => lite.opacity.get(mesh.name) ?? 1,
    markMaterialUboDirty: (material: { plugins?: { name: string }[] }) => {
      const names = (material.plugins ?? []).map((p) => p.name).join(",");
      if (lite.refuseDirty.has(names)) throw new Error(`${names}: no buffer to mark`);
      lite.calls.push(`dirty ${names}`);
    },
  };
});

const { composeMat4 } = await import("@babylonjs/lite");
const { townParts, townPartsWith } = await import("../../src/game/town/townParts.js");
const { COLD_TOWN } = await import("../../src/game/coldOpen/coldGame.js");
const { COLD_CREATURE_MESH, COLD_GLOW_MESH, COLD_HOME_MESH, creaturePartsWith, figureWatch, yawQuaternion } = await import("../../src/game/coldOpen/creatureParts.js");
const { FIGURE_FADE_PLUGIN, FIGURE_FADE_UNIFORM, FIGURE_WHOLE_FROM, figureKeeps } = await import("../../src/game/coldOpen/figureFade.js");
const { emptyStage } = await import("../../src/game/coldOpen/director.js");
const { homeFor } = await import("../../src/game/coldOpen/home.js");
const { HOME_LAMP } = await import("../../src/game/coldOpen/glow.js");
const { creatureGeometry, placeCreature } = await import("../../src/game/coldOpen/creature.js");

const SEED = 20261121;

function fakeHost(): RenderHost {
  return {
    tier: "low",
    chained: true,
    forest: createForest(SEED),
    jobs: { begin: () => undefined, cancel: () => undefined },
    uploads: { count: () => undefined, made: () => undefined, dropped: () => undefined },
  } as unknown as RenderHost;
}

const fakeMake = { engine: {}, scene: {}, shared: {}, air: () => ({ name: "air" }), wetAt: () => ({}), ahead: () => ({ name: "ahead" }), hardCover: undefined } as unknown as RenderMakeLate;
const frame = { tick: 1, players: new Map(), cars: [] } as never;
const named = (name: string): FakeMesh => lite.made.find((m) => m.name === name)!;

type FakePlugin = { name: string; writeUbo?(data: Float32Array, offsets: ReadonlyMap<string, number>): void };
/** The figure's material as the renderer was handed it. */
const skinOf = (mesh: FakeMesh): { alphaBlend?: boolean; plugins: FakePlugin[] } => (mesh as unknown as { material: { alphaBlend?: boolean; plugins: FakePlugin[] } }).material;
/** The dissolve the figure's material would write into its buffer now: its plugin's own `writeUbo`, read back. */
function dissolveOf(mesh: FakeMesh): number {
  const plugin = skinOf(mesh).plugins.find((p) => p.name === FIGURE_FADE_PLUGIN);
  if (plugin?.writeUbo === undefined) throw new Error("the figure wears no dissolve");
  const data = new Float32Array(4);
  plugin.writeUbo(data, new Map([[FIGURE_FADE_UNIFORM, 4]]));
  return data[1] as number;
}

describe("the cold open's part of the renderer", () => {
  afterEach(() => {
    lite.made.length = 0;
    lite.visible.clear();
    lite.opacity.clear();
    lite.calls.length = 0;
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

  it("fades the figure in and out by its material's dissolve, as one with its glow: hidden at nothing, whole at full, never by mesh opacity", () => {
    const stage = emptyStage();
    const watch = figureWatch();
    const { side } = creaturePartsWith(townPartsWith(COLD_TOWN), stage, watch)(fakeHost());
    side.late(fakeMake);
    const body = named(COLD_CREATURE_MESH);
    // The figure's material is the opaque one it always was: no blending of its own, the dissolve before its colour and the air.
    expect(skinOf(body).alphaBlend).toBeUndefined();
    expect(skinOf(body).plugins.map((p) => p.name)).toEqual([FIGURE_FADE_PLUGIN, "BaseColour", "air"]);
    stage.creature = { x: 10, y: 2, z: 30, yaw: 0 };
    stage.card = { x: 20, y: 6, z: 60, yaw: 0, alpha: 0, scale: 1, light: 1 };
    stage.fade = 0;
    side.begin(frame, 1, 0, 1 / 60);
    // Out of the murk, from nothing: not drawn at all.
    expect(lite.visible.get(COLD_CREATURE_MESH)).toBe(false);
    for (const f of [0.25, 0.5, 1]) {
      lite.calls.length = 0;
      stage.fade = f;
      stage.card.alpha = f;
      side.begin(frame, 1, 0, 1 / 60);
      expect(lite.visible.get(COLD_CREATURE_MESH), `fade ${f}`).toBe(true);
      expect(dissolveOf(body), `fade ${f}`).toBe(f);
      expect(lite.opacity.get(COLD_GLOW_MESH), `fade ${f}`).toBe(f);
      // The buffer is marked before the figure is shown: the frame that first draws it draws it at this fade.
      const mine = lite.calls.filter((c) => c.includes(COLD_CREATURE_MESH) || c.startsWith(`dirty ${FIGURE_FADE_PLUGIN}`));
      expect(mine, `fade ${f}`).toEqual(f === 0.25 ? [`dirty ${FIGURE_FADE_PLUGIN},BaseColour,air`, `visible ${COLD_CREATURE_MESH} true`] : [`dirty ${FIGURE_FADE_PLUGIN},BaseColour,air`]);
    }
    // At full the dissolve keeps every pixel, and nothing was ever asked of the figure's own opacity: it is the opaque, depth-writing
    // mesh of 903bf90 in the renderer's opaque pass, whatever the fade did before.
    for (let y = 0.5; y < 64; y += 1) for (let x = 0.5; x < 64; x += 1) if (!figureKeeps(1, x, y)) throw new Error(`fade 1 drops pixel ${x}, ${y}`);
    expect(lite.opacity.has(COLD_CREATURE_MESH)).toBe(false);
    expect(watch.read?.()).toMatchObject({ visible: true, opacity: 1, dissolve: 1, fallback: false, at: { x: 10, y: 2, z: 30 } });
    // A frame that changes nothing marks nothing.
    lite.calls.length = 0;
    side.begin(frame, 1, 0, 1 / 60);
    expect(lite.calls.filter((c) => c.startsWith(`dirty ${FIGURE_FADE_PLUGIN}`))).toEqual([]);
    // Withdrawing into the murk: down again, and gone at nothing.
    stage.fade = 0.4;
    side.begin(frame, 1, 0, 1 / 60);
    // Held as a single-precision float, as the material's buffer holds it.
    expect(dissolveOf(body)).toBeCloseTo(0.4, 6);
    stage.fade = 0;
    side.begin(frame, 1, 0, 1 / 60);
    expect(lite.visible.get(COLD_CREATURE_MESH)).toBe(false);
    expect(watch.read?.()).toMatchObject({ visible: false, opacity: 1 });
    // An appearance out of sight comes in whole, at once.
    stage.fade = 1;
    side.begin(frame, 1, 0, 1 / 60);
    expect(lite.visible.get(COLD_CREATURE_MESH)).toBe(true);
    expect(dissolveOf(body)).toBe(1);
    expect(lite.calls.some((c) => c.startsWith(`opacity ${COLD_CREATURE_MESH}`))).toBe(false);
    side.releaseBodies();
    expect(watch.read).toBeNull();
  }, timeLimit(120_000));

  it("the dissolve is the material's own: one uniform, and a discard before any texture is read, keyed on it", async () => {
    const { figureFadePlugin, figureFadeValues } = await import("../../src/game/coldOpen/figureFade.js");
    const values = figureFadeValues();
    const plugin = figureFadePlugin(values);
    expect(plugin.name).toBe(FIGURE_FADE_PLUGIN);
    expect(plugin.getUniforms?.()).toEqual({ ubo: [{ name: FIGURE_FADE_UNIFORM, type: "f32" }] });
    expect(plugin.getCustomCode?.("vertex")).toBeNull();
    const code = plugin.getCustomCode?.("fragment") as Record<string, string>;
    expect(Object.keys(code).sort()).toEqual(["CUSTOM_FRAGMENT_DEFINITIONS", "CUSTOM_FRAGMENT_MAIN_BEGIN"]);
    expect(code.CUSTOM_FRAGMENT_MAIN_BEGIN).toContain(`material.${FIGURE_FADE_UNIFORM}`);
    expect(code.CUSTOM_FRAGMENT_MAIN_BEGIN).toContain("discard;");
    expect(code.CUSTOM_FRAGMENT_MAIN_BEGIN).toContain("input.clipPos.xy");
    // A new material holds the figure whole.
    expect(Array.from(values[FIGURE_FADE_UNIFORM])).toEqual([1]);
  });

  it("the dissolve keeps about its fade's share of the pixels, in a fixed pattern, all at full and none at nothing", () => {
    const share = (f: number): number => {
      let kept = 0;
      for (let y = 0.5; y < 128; y += 1) for (let x = 0.5; x < 128; x += 1) if (figureKeeps(f, x, y)) kept++;
      return kept / (128 * 128);
    };
    expect(share(0)).toBe(0);
    expect(share(1)).toBe(1);
    for (const f of [0.1, 0.25, 0.5, 0.75, 0.9]) expect(Math.abs(share(f) - f), `fade ${f}`).toBeLessThan(0.03);
    // More fade keeps every pixel fewer fade kept: the figure fills in, it does not swap one stipple for another.
    for (let y = 0.5; y < 32; y += 1) for (let x = 0.5; x < 32; x += 1) if (figureKeeps(0.3, x, y) && !figureKeeps(0.6, x, y)) throw new Error(`${x}, ${y}`);
  });

  it("where the dissolve cannot be written, brings the figure in whole under the glow's fade from half, says so once, and the hook shows it", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    lite.refuseDirty.add(`${FIGURE_FADE_PLUGIN},BaseColour,air`);
    try {
      const stage = emptyStage();
      const watch = figureWatch();
      const { side } = creaturePartsWith(townPartsWith(COLD_TOWN), stage, watch)(fakeHost());
      side.late(fakeMake);
      const body = named(COLD_CREATURE_MESH);
      stage.creature = { x: 10, y: 2, z: 30, yaw: 0 };
      stage.card = { x: 20, y: 6, z: 60, yaw: 0, alpha: 0.3, scale: 1, light: 1 };
      stage.fade = 0.3;
      side.begin(frame, 1, 0, 1 / 60);
      expect(lite.visible.get(COLD_CREATURE_MESH)).toBe(false);
      stage.fade = FIGURE_WHOLE_FROM;
      side.begin(frame, 1, 0, 1 / 60);
      expect(lite.visible.get(COLD_CREATURE_MESH)).toBe(true);
      // Whole: the dissolve the material holds keeps every pixel.
      expect(dissolveOf(body)).toBe(1);
      expect(watch.read?.()).toMatchObject({ visible: true, dissolve: 1, fallback: true });
      stage.fade = 0.2;
      side.begin(frame, 1, 0, 1 / 60);
      expect(lite.visible.get(COLD_CREATURE_MESH)).toBe(false);
      expect(warn.mock.calls.filter((c) => String(c[0]).includes("figure"))).toHaveLength(1);
      expect(lite.calls.some((c) => c.startsWith(`opacity ${COLD_CREATURE_MESH}`))).toBe(false);
      side.releaseBodies();
    } finally {
      lite.refuseDirty.clear();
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
