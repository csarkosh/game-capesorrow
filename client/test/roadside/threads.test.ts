/**
 * The stops' table in every thread, before the first sample asks: the place hands the engine `prepare`, `install` and `isPrepared` (the prep worker makes the table and keeps it for its own samples, the page takes
 * the clone it posts), a world worker that the page told held the table already makes it when asked for the spawn's cells (`worldStops.ts`, which `world.worker.ts` serves the world through), and nothing in a
 * terrain sample makes it. A thread is a fresh module registry here, as a worker is; what crosses between them is a structured clone.
 */
import { describe, expect, it, vi } from "vitest";

const SEED = 20261121;

/** A thread: modules as a new worker has them, with the game's terrain registered. */
async function thread(): Promise<{
  place: typeof import("../../src/sim/town/place.js");
  prepare: typeof import("../../src/sim/roadside/prepare.js");
  stops: typeof import("../../src/sim/roadside/stops.js");
  lookup: typeof import("../../src/sim/roadside/lookup.js");
  ways: typeof import("../../src/sim/roadside/wayStops.js");
  stair: typeof import("../../src/sim/roadside/stair.js");
  sim: typeof import("@csarkosh/engine/sim/terrain");
  walks: { n: number };
}> {
  vi.resetModules();
  const walks = { n: 0 };
  vi.doMock("../../src/sim/roadside/walk.js", async (original) => {
    const real = (await original()) as typeof import("../../src/sim/roadside/walk.js");
    return { ...real, walkWorld: (seed: number) => (walks.n++, real.walkWorld(seed)) };
  });
  await import("../../src/terrain.js");
  return {
    place: await import("../../src/sim/town/place.js"),
    prepare: await import("../../src/sim/roadside/prepare.js"),
    stops: await import("../../src/sim/roadside/stops.js"),
    lookup: await import("../../src/sim/roadside/lookup.js"),
    ways: await import("../../src/sim/roadside/wayStops.js"),
    stair: await import("../../src/sim/roadside/stair.js"),
    sim: await import("@csarkosh/engine/sim/terrain"),
    walks,
  };
}

/** The ground at a lattice over every pull-off's pad and bank: what two threads that hold the same table must give alike. */
function groundOver(t: Awaited<ReturnType<typeof thread>>, seed: number): number[] {
  const table = t.lookup.stopsFor(seed);
  const out: number[] = [];
  for (let i = 0; i < table.n; i++) {
    if ((table.kind[i] as number) > 1) continue;
    const z = table.z[i] as number;
    for (const dz of [-35, -12, 0, 17, 33]) for (const u of [8, 12, 18, 26, 34]) {
      const x = (table.cx[Math.round(z / 10 + dz / 10) - table.cxFirst] as number) + u;
      out.push(t.sim.elevationSampleAt(seed, x, z + dz).h);
    }
  }
  return out;
}

describe("the table in every thread", () => {
  it("is the place's own prepare, install and isPrepared: a thread that was not given the table does not hold it", async () => {
    const t = await thread();
    expect(typeof t.place.PORTASHTON_PLACE.prepare).toBe("function");
    expect(typeof t.place.PORTASHTON_PLACE.install).toBe("function");
    expect(typeof t.place.PORTASHTON_PLACE.isPrepared).toBe("function");
    const v = t.sim.terrainVariant("olympic");
    expect(v?.isPrepared?.(SEED)).toBe(false);
  });

  it("makes the table in one thread, holds it there, and the clone another thread installs is the same table and the same ground", async () => {
    const a = await thread();
    const made = a.sim.terrainVariant("olympic")?.prepare?.(SEED) as ReturnType<typeof a.prepare.prepareStops>;
    expect(a.walks.n, "one walk made it").toBe(1);
    expect(a.sim.terrainVariant("olympic")?.isPrepared?.(SEED), "the thread that made it holds it").toBe(true);
    const asked = a.sim.terrainVariant("olympic")?.prepare?.(SEED);
    expect(asked, "asked again, the one held").toBe(made);
    expect(a.walks.n).toBe(1);
    const digest = a.stops.stopsDigest(made);
    const clone = structuredClone(made);
    const groundA = groundOver(a, SEED);
    expect(groundA.length).toBeGreaterThan(200);
    expect(a.walks.n, "no sample made a table").toBe(1);

    const b = await thread();
    expect(b.sim.terrainVariant("olympic")?.isPrepared?.(SEED)).toBe(false);
    expect(b.sim.terrainVariant("olympic")?.install?.(SEED, clone)).toBe(true);
    expect(b.sim.terrainVariant("olympic")?.install?.(SEED, structuredClone(made)), "taken once").toBe(false);
    expect(b.sim.terrainVariant("olympic")?.isPrepared?.(SEED)).toBe(true);
    expect(b.stops.stopsDigest(b.lookup.stopsFor(SEED))).toBe(digest);
    expect(groundOver(b, SEED), "the same ground").toEqual(groundA);
    expect(b.walks.n, "no walk in the thread that was given the table, and none in its samples").toBe(0);
  }, 120_000);

  it("holds a beach access's way in the thread that installed the clone as in the one that made it: the same steps near its head and foot and the same distance for the feature mask, and none before it is installed", async () => {
    const a = await thread();
    const made = a.sim.terrainVariant("olympic")?.prepare?.(SEED) as ReturnType<typeof a.prepare.prepareStops>;
    const probe = (t: Awaited<ReturnType<typeof thread>>, table: typeof made): string[] => {
      const out: string[] = [];
      for (let i = 0; i < table.n; i++) {
        if (table.kind[i] !== 1) continue;
        const o = i * t.stair.WAY_STRIDE;
        for (const [fx, fz] of [[t.stair.W_HX, t.stair.W_HZ], [t.stair.W_FX, t.stair.W_FZ], [t.stair.W_CX, t.stair.W_CZ]] as const) {
          const x = table.wayAt[o + fx] as number;
          const z = table.wayAt[o + fz] as number;
          const st = t.ways.stopStepsNear(SEED, x, z);
          out.push(`${i}: ${st === null ? "none" : `${st.stands.length} stands ${st.bars.length} bars ${st.stands.map((q) => q.top.length).join("/")}`}, ${t.lookup.wayDistanceAt(SEED, x + 2, z).toFixed(6)}`);
        }
      }
      return out;
    };
    const inA = probe(a, made);
    expect(inA.length).toBeGreaterThan(8);
    expect(inA.every((l) => !l.includes("none ,") && !l.includes(": none")), "every probe finds the way's steps where the table is held").toBe(true);
    const b = await thread();
    expect(probe(b, made).every((l) => l.includes(": none, Infinity")), "none before the table is installed").toBe(true);
    expect(b.sim.terrainVariant("olympic")?.install?.(SEED, structuredClone(made))).toBe(true);
    expect(probe(b, made)).toEqual(inA);
    expect(b.walks.n, "no walk in the thread that was given the table").toBe(0);
  }, 120_000);

  it("is made by a world worker the page told held the table already, when it is asked for the spawn's cells, and not before or by a sample", async () => {
    vi.resetModules();
    const walks = { n: 0 };
    vi.doMock("../../src/sim/roadside/walk.js", async (original) => {
      const real = (await original()) as typeof import("../../src/sim/roadside/walk.js");
      return { ...real, walkWorld: (seed: number) => (walks.n++, real.walkWorld(seed)) };
    });
    await import("../../src/terrain.js");
    const lookup = await import("../../src/sim/roadside/lookup.js");
    const { withStops } = await import("../../src/worldStops.js");
    const calls: string[] = [];
    const game = withStops({
      startOf: (seed: number) => (calls.push(`startOf ${lookup.held(seed) ? "held" : "bare"}`), null),
      spawnCells: (seed: number) => (calls.push(`spawnCells ${lookup.held(seed) ? "held" : "bare"}`), []),
    });
    expect(lookup.held(SEED)).toBe(false);
    game.spawnCells(SEED, { x: 0.3, y: 0.9, z: 0.3 });
    expect(calls, "the table is held when the game's own code reads the ground").toEqual(["spawnCells held"]);
    expect(walks.n).toBe(1);
    game.startOf(SEED);
    game.spawnCells(SEED, { x: 0.3, y: 0.9, z: 0.3 });
    expect(calls).toEqual(["spawnCells held", "startOf held", "spawnCells held"]);
    expect(walks.n, "made once").toBe(1);
  }, 120_000);
});
