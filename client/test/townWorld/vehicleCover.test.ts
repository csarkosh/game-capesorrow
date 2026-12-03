import { describe, expect, it, vi } from "vitest";

// No GPU: a mesh is a plain record, and a model's file is two parts.
vi.mock("@babylonjs/lite", () => ({
  addToScene: () => undefined,
  removeFromScene: () => undefined,
  disposeMeshGpu: () => undefined,
  flushThinInstances: () => undefined,
  markThinInstancePluginData: () => undefined,
  setMeshVisible: () => undefined,
  setThinInstanceCount: () => undefined,
  setThinInstances: (mesh: { thinInstances?: object }) => {
    mesh.thinInstances = {};
  },
  createPbrMaterial: () => ({ plugins: [] }),
  createMeshFromData: (_engine: unknown, name: string) => ({ name }),
}));
vi.mock("@csarkosh/engine/game/lite/forestModels", () => {
  const part = (material: string) => ({
    positions: new Float32Array([0, 1, 0, 1, 1, 0, 0, 1, 1]), normals: new Float32Array(9), indices: new Uint32Array([0, 1, 2]), uvs: new Float32Array(6),
    tangents: null, material: {}, facts: { material },
  });
  return { loadModel: () => Promise.resolve(new Map([["LOD0", [part("body"), part("glass")]]])) };
});
vi.mock("@csarkosh/engine/game/assetUrls", () => ({ modelUrl: (path: string) => path }));
vi.mock("@csarkosh/engine/game/lite/forestPlugins", () => ({ baseColourPlugin: () => ({ name: "base" }), surfaceWetPlugin: () => ({ name: "wet" }) }));

const { createVehicleParts } = await import("../../src/game/town/props/vehicleParts.js");
type Host = Parameters<typeof createVehicleParts>[0];
type Instances = Parameters<typeof createVehicleParts>[1];

/** A parked van at (`x`, 0, 0), its matrix the identity moved there. */
const van = (x: number): Instances[number] => ({
  vehicle: { id: x } as unknown as Instances[number]["vehicle"], model: "vehicle.van",
  matrix: new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, 0, 0, 1]), x, y: 0, z: 0, radius: 3,
  data: new Float32Array(12), look: {} as Instances[number]["look"], contacts: [],
});

/** The parts with a host whose jobs run at once, whose cover map records what it is handed, and the planes of a view that holds `x` in `[lo, hi]`. */
function made(instances: Instances) {
  const added: string[] = [];
  const removed: string[] = [];
  let redraws = 0;
  const host = {
    engine: {}, tier: "high", scene: {}, shared: {}, air: () => ({ name: "air" }), wet: {},
    jobs: { begin: (_owner: object, job: Generator) => [...job], cancel: () => undefined, idle: () => undefined },
    eye: { x: 0, y: 0, z: 0 },
    cover: { add: (mesh: { name: string }) => added.push(mesh.name), remove: (mesh: { name: string }) => removed.push(mesh.name) },
    redrawCover: () => {
      redraws++;
    },
  } as unknown as Host;
  const parts = createVehicleParts(host, instances);
  const view = (lo: number, hi: number) => [
    { normal: { x: 1, y: 0, z: 0 }, d: -lo + 3.5 },
    { normal: { x: -1, y: 0, z: 0 }, d: hi + 3.5 },
  ];
  return { parts, added, removed, redraws: () => redraws, view: view as (lo: number, hi: number) => Parameters<typeof parts.seen>[0] };
}

describe("the parked vehicles' models in the rain's cover map", () => {
  it("are registered as each mesh is made, and taken out when the parts go", async () => {
    const { parts, added, removed } = made([van(0), van(10)]);
    expect(added).toEqual([]);
    parts.begin();
    await parts.settled;
    expect(added).toEqual(["vehicle.van.body.0", "vehicle.van.glass.1"]);
    parts.dispose();
    expect(removed).toEqual(added);
  });

  it("have the map drawn again when a vehicle comes into view, and not when one goes out of it", async () => {
    const { parts, redraws, view } = made([van(0), van(10), van(20)]);
    parts.begin();
    await parts.settled;
    parts.seen(view(-1, 1));
    expect(redraws()).toBe(1);
    // The same view: nothing.
    parts.seen(view(-1, 1));
    expect(redraws()).toBe(1);
    // A second comes in.
    parts.seen(view(-1, 11));
    expect(redraws()).toBe(2);
    // The first goes out: the map keeps it.
    parts.seen(view(9, 11));
    expect(redraws()).toBe(2);
    // All go: nothing; one comes back: drawn again.
    parts.seen(view(100, 110));
    expect(redraws()).toBe(2);
    parts.seen(view(19, 21));
    expect(redraws()).toBe(3);
  });
});
