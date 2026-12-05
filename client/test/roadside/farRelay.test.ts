/**
 * What crosses between threads about a far window (`farWire.ts`): a table made in one thread, sent through a structured clone and adopted in another builds the same window as walking it there (the same digest, pads, ways, furniture
 * spans, numbers and ids), and a thread fed only by the relay answers every ground sample across a far stop as the thread that walked it does. The second thread is a second copy of the whole module graph (`vi.resetModules`), so the
 * two hold their own registries, as a page and a worker do. And the worker's side: the span of z each request reads (`requestSpan`), a drop held back while a request in hand reads the window (`createFarHolder`), and the page's
 * end of the channels (`farPage.ts`) over real message channels and a worker that is a stand-in.
 */
import "../../src/terrain.js";
import { describe, expect, it, vi } from "vitest";
import { elevationSampleAt } from "@csarkosh/engine/sim/terrain";
import { roadCenterX } from "@csarkosh/engine/sim/olympic";
import { FAR_LENGTH } from "../../src/sim/roadside/farLattice.js";
import { adoptFar } from "../../src/sim/roadside/farHold.js";
import { holdFarWindow, walkWindowLattice } from "../../src/sim/roadside/farWalk.js";
import { padsOfWindow } from "../../src/sim/roadside/pad.js";
import { waysOfWindow } from "../../src/sim/roadside/wayStops.js";
import { mouthSpansOfWindow } from "../../src/sim/roadside/mouth.js";
import { stopsDigest } from "../../src/sim/roadside/stops.js";
import { stopsFor } from "../../src/sim/roadside/lookup.js";
import { HOME_KEY, windowsOf, type StopWindow } from "../../src/sim/roadside/windows.js";
import { createFarHolder, needsWindow, requestSpan } from "../../src/farWorker.js";
import { attachFar, farChannels, FAR_KEEPER, AT } from "../../src/farPage.js";
import { isFarHello } from "../../src/farWire.js";

const SEED = 20261121;

function farHeldList(): number[] {
  return windowsOf(SEED).filter((x) => x.key !== HOME_KEY).map((x) => x.key - 1048577).sort((a, b) => a - b);
}

/** Everything a window derives from its table, as plain numbers and text (typed arrays as arrays), to be compared whole. */
function shape(w: StopWindow): string {
  const seen = (k: string, v: unknown): unknown => (ArrayBuffer.isView(v) ? Array.from(v as unknown as ArrayLike<number>) : typeof v === "number" && !Number.isFinite(v) ? String(v) : v);
  return JSON.stringify(
    { key: w.key, first: w.firstNumber, zLo: w.zLo, zHi: w.zHi, lattice: Array.from(w.lattice ?? []), ready: w.ready, pads: padsOfWindow(w), ways: waysOfWindow(w), spans: mouthSpansOfWindow(w) },
    (k, v) => (k === "table" ? undefined : seen(k, v)),
  );
}

/** A second copy of the module graph, with its own registries: a worker's. */
async function worker() {
  vi.resetModules();
  await import("../../src/terrain.js");
  const walk = await import("../../src/sim/roadside/farWalk.js");
  const hold = await import("../../src/sim/roadside/farHold.js");
  const lookup = await import("../../src/sim/roadside/lookup.js");
  const pad = await import("../../src/sim/roadside/pad.js");
  const ways = await import("../../src/sim/roadside/wayStops.js");
  const mouth = await import("../../src/sim/roadside/mouth.js");
  const stops = await import("../../src/sim/roadside/stops.js");
  const windows = await import("../../src/sim/roadside/windows.js");
  const terrain = await import("@csarkosh/engine/sim/terrain");
  return { walk, hold, lookup, pad, ways, mouth, stops, windows, terrain };
}

describe("a table sent to another thread", () => {
  it("builds there the window that walking it builds: digest, lattice, numbers, pads, ways, spans, and every ground sample across the stops", async () => {
    stopsFor(SEED);
    const there = await worker();
    there.lookup.stopsFor(SEED);
    let checked = 0;
    let differs = 0;
    for (const w of [3, 4, -4, -5, 40, -40]) {
      const mine = holdFarWindow(SEED, w);
      expect(mine, `window ${w}`).not.toBeNull();
      const win = mine as StopWindow;
      // Before the table has come, the other thread's ground at a stop's lot is the land's: it differs (the test can tell).
      const probes: { x: number; z: number }[] = [];
      for (let i = 0; i < win.table.n; i++) {
        const side = win.table.side[i] as number;
        const uMid = side > 0 ? (win.table.near[i] as number) + (win.table.depth[i] as number) / 2 : (win.table.near[i] as number) - (win.table.depth[i] as number) / 2;
        const z0 = win.table.z[i] as number;
        for (let dz = -45; dz <= 45; dz += 5) for (const du of [-14, -6, 0, 6, 14, 22]) probes.push({ x: roadCenterX(SEED, z0 + dz) + uMid + du, z: z0 + dz });
      }
      const before = probes.map((p) => there.terrain.elevationSampleAt(SEED, p.x, p.z));
      expect(there.hold.farCounts().adopted).toBe(w === 3 ? 0 : there.hold.farCounts().adopted);
      const ok = there.hold.adoptFar(SEED, w, structuredClone(win.table), structuredClone(win.lattice));
      expect(ok, `window ${w} adopted from the clone`).toBe(true);
      const theirs = there.windows.windowsOf(SEED).find((x) => x.key === win.key) as StopWindow;
      expect(theirs, "held there").toBeDefined();
      expect(there.stops.stopsDigest(theirs.table)).toBe(stopsDigest(win.table));
      expect(shape(theirs).length).toBeGreaterThan(100);
      expect(JSON.stringify(Array.from(theirs.lattice as Uint8Array))).toBe(JSON.stringify(Array.from(win.lattice as Uint8Array)));
      expect(theirs.firstNumber).toBe(win.firstNumber);
      expect([theirs.zLo, theirs.zHi]).toEqual([win.zLo, win.zHi]);
      // The derived things, from the table in each thread.
      const themShape = JSON.stringify(
        { key: theirs.key, first: theirs.firstNumber, zLo: theirs.zLo, zHi: theirs.zHi, lattice: Array.from(theirs.lattice ?? []), ready: theirs.ready, pads: there.pad.padsOfWindow(theirs), ways: there.ways.waysOfWindow(theirs), spans: there.mouth.mouthSpansOfWindow(theirs) },
        (k, v) => (k === "table" ? undefined : ArrayBuffer.isView(v) ? Array.from(v as unknown as ArrayLike<number>) : typeof v === "number" && !Number.isFinite(v) ? String(v) : v),
      );
      expect(themShape).toBe(shape(win));
      // And the ground, sample for sample.
      for (let i = 0; i < probes.length; i++) {
        const p = probes[i] as { x: number; z: number };
        const a = elevationSampleAt(SEED, p.x, p.z);
        const b = there.terrain.elevationSampleAt(SEED, p.x, p.z);
        expect([b.h, b.dx, b.dz], `window ${w} at (${p.x.toFixed(1)}, ${p.z})`).toEqual([a.h, a.dx, a.dz]);
        if ((before[i] as { h: number }).h !== a.h) differs++;
        checked++;
      }
      // The same walked window is the same whether made here or there (a pure function of the seed and w).
      expect(there.stops.stopsDigest(there.walk.walkWindowLattice(SEED, w).table)).toBe(stopsDigest(walkWindowLattice(SEED, w).table));
    }
    expect(checked).toBeGreaterThan(1000);
    expect(differs, "the stops' lots change the ground there: the comparison is not vacuous").toBeGreaterThan(50);
  }, 300_000);

  it("is refused where it is not a whole table of that window: another seed's, another window's, one cut short, a lattice of the wrong length, a window that meets the home stretch; and a window held is not taken again", () => {
    stopsFor(SEED);
    FAR_KEEPER.release(SEED);
    const f = walkWindowLattice(SEED, 4);
    const g = walkWindowLattice(SEED, 5);
    const clone = <T,>(v: T): T => structuredClone(v);
    expect(adoptFar(SEED, 4, g.table, g.lattice), "the table of another window").toBe(false);
    expect(adoptFar(SEED + 1, 4, f.table, f.lattice), "the table of another seed").toBe(false);
    expect(adoptFar(SEED, 4, { ...clone(f.table), z: new Float64Array(0) }, f.lattice), "an array cut short").toBe(f.table.n === 0);
    expect(adoptFar(SEED, 4, f.table, new Uint8Array(f.table.n + 1)), "a lattice of the wrong length").toBe(false);
    expect(adoptFar(SEED, 4, f.table, Uint8Array.from(f.lattice, () => 9)), "a lattice position past the seven").toBe(f.table.n === 0);
    expect(adoptFar(SEED, 4, null, null)).toBe(false);
    expect(adoptFar(SEED, 4, "table", f.lattice)).toBe(false);
    expect(adoptFar(SEED, 2, walkWindowLattice(SEED, 2).table, new Uint8Array(0)), "a window that meets the home stretch holds nothing").toBe(false);
    expect(farHeldList()).toEqual([]);
    expect(adoptFar(SEED, 4, clone(f.table), clone(f.lattice))).toBe(true);
    expect(adoptFar(SEED, 4, clone(f.table), clone(f.lattice)), "held: not taken again").toBe(false);
    expect(farHeldList()).toEqual([4]);
    expect(f.table.firstSlot).toBe(4 * (FAR_LENGTH / 256));
    FAR_KEEPER.release(SEED);
  });
});

describe("the worker's side of the far windows", () => {
  it("reads the span of z each request reads", () => {
    const start = (seed: number): number | null => (seed === SEED ? 60000 : null);
    expect(requestSpan({ id: 1, kind: "rings", seed: SEED, variant: "v", set: 1, camX: 5, camZ: 30000 }, start)).toEqual({ lo: 30000 - 8448, hi: 30000 + 8448 });
    expect(requestSpan({ id: 1, kind: "rings", seed: SEED, variant: "v", set: 1, camX: 5, camZ: 30000, stop: true }, start)).toBeNull();
    expect(requestSpan({ id: 2, kind: "scene", seed: SEED, variant: "v", tier: "high" }, start)).toEqual({ lo: 60000 - 8448, hi: 60000 + 8448 });
    expect(requestSpan({ id: 3, seed: SEED, variant: "v" }, start)).toEqual({ lo: 60000 - 8448, hi: 60000 + 8448 });
    expect(requestSpan({ id: 3, seed: 5, variant: "v" }, start)).toBeNull();
    const patches = requestSpan({ id: 4, kind: "patches", seed: SEED, variant: "v", set: 1, cells: [{ ci: 3, cj: 1000, spacing: 1, stitch: 0 }, { ci: 3, cj: 1003, spacing: 1, stitch: 0 }] }, start);
    expect(patches?.lo).toBeLessThan(1000 * 16);
    expect(patches?.hi).toBeGreaterThan(1004 * 16);
    // Clutter strips: class, x0, x1, z0, z1 in cells of the class (grass cells are 3 m).
    const clutter = requestSpan({ id: 5, kind: "clutter", seed: SEED, variant: "v", set: 1, strips: Int32Array.from([0, 10, 20, 8000, 8010]) }, start);
    expect(clutter?.lo).toBeLessThanOrEqual(8000 * 3);
    expect(clutter?.hi).toBeGreaterThanOrEqual(8011 * 3);
    expect(requestSpan("x", start)).toBeNull();
  });

  it("lets a window go only when no request in hand reads it, and holds before each request", () => {
    const held: [number, number][] = [];
    const dropped: number[] = [];
    const h = createFarHolder((_s, lo, hi) => void held.push([lo, hi]), (_s, w) => void dropped.push(w));
    h.request("rings", SEED, { lo: 40000, hi: 50000 });
    expect(held).toEqual([[40000, 50000]]);
    // Window 5 (40,960 to 49,152) is read by the rings in hand: the page's drop waits.
    h.drop(SEED, 5);
    expect(dropped).toEqual([]);
    expect(h.held()).toBe(1);
    // Window 12 is read by none: let go at once.
    h.drop(SEED, 12);
    expect(dropped).toEqual([12]);
    // The next rings are elsewhere: the waiting drop goes.
    h.request("rings", SEED, { lo: 70000, hi: 80000 });
    expect(dropped).toEqual([12, 5]);
    expect(h.held()).toBe(0);
    // A drop waits for the clutter strips in hand too (the engine queues them: the last eight are kept), and goes when they have moved on.
    h.request("clutter", SEED, { lo: 65536, hi: 66000 });
    h.drop(SEED, 8);
    h.request("rings", SEED, { lo: 0, hi: 100 });
    expect(dropped).toEqual([12, 5]);
    expect(h.held()).toBe(1);
    for (let k = 0; k < 7; k++) h.request("clutter", SEED, { lo: 100, hi: 200 });
    expect(dropped).toEqual([12, 5]);
    h.request("clutter", SEED, { lo: 100, hi: 200 });
    expect(dropped).toEqual([12, 5, 8]);
    // A window the page makes anew while its drop waits is not let go after all.
    h.request("clutter", SEED, { lo: 65536, hi: 66000 });
    h.drop(SEED, 8);
    h.keep(SEED, 8);
    for (let k = 0; k < 8; k++) h.request("clutter", SEED, { lo: 100, hi: 200 });
    expect(dropped).toEqual([12, 5, 8]);
    expect(needsWindow([{ lo: 0, hi: 8192 }], 1)).toBe(true);
    expect(needsWindow([null, { lo: 0, hi: 8000 }], 1)).toBe(false);
  });
});

/** Waits for a condition, polling it each turn of the event loop, for at most `ms`: the replies come over message channels, whose turns a slow machine takes late; the test asks what it means (that the thing has happened), not how long it took. */
async function until(cond: () => boolean, ms = 30_000): Promise<void> {
  const end = Date.now() + ms;
  while (!cond() && Date.now() < end) await new Promise((r) => setTimeout(r, 5));
}

describe("the page's end of the channels", () => {
  it("gives each worker its channel, asks one of them, adopts what comes back and relays it to the others", async () => {
    stopsFor(SEED);
    // (The windows the first test held are let go.)
    FAR_KEEPER.release(SEED);
    // Two stand-in workers: they take the hello with the port and answer `make` as a worker does, with a table a pure walk makes.
    const stand = () => {
      const box: { port: MessagePort | null; got: unknown[] } = { port: null, got: [] };
      const fake = {
        postMessage(data: unknown, transfer?: Transferable[]): void {
          if (!isFarHello(data)) return;
          const port = transfer?.[0] as MessagePort;
          box.port = port;
          port.onmessage = (e: MessageEvent): void => {
            box.got.push(e.data);
            const m = e.data as { op: string; seed: number; w: number };
            if (m.op === "make") {
              const f = walkWindowLattice(m.seed, m.w);
              port.postMessage({ op: "made", seed: m.seed, w: m.w, table: f.table, lattice: f.lattice, ms: 1 });
            }
          };
        },
      } as unknown as Worker;
      return { fake, box };
    };
    const a = stand();
    const b = stand();
    attachFar(a.fake);
    attachFar(b.fake);
    expect(farChannels()).toBeGreaterThanOrEqual(2);
    // A body at z 12,000, 12.6 km from window 3 (and so within the prefetch reach and outside the ensure's): window 3 is asked of one worker.
    FAR_KEEPER.begin();
    AT[0] = 12000;
    FAR_KEEPER.add();
    FAR_KEEPER.step(SEED);
    expect(FAR_KEEPER.stats().asked).toBeGreaterThan(0);
    // The stand-in walks the window and answers; the page adopts it and relays it to the other worker.
    await until(() => FAR_KEEPER.stats().adopted > 0 && [a, b].some((x) => x.box.got.some((m) => (m as { op: string }).op === "adopt")));
    const asked = [...a.box.got, ...b.box.got].filter((m) => (m as { op: string }).op === "make");
    expect(asked.length).toBeGreaterThan(0);
    expect(FAR_KEEPER.stats().adopted).toBeGreaterThan(0);
    // The relay went to the worker that did not make it (the one that did has it already).
    const relayedTo = [a, b].filter((x) => x.box.got.some((m) => (m as { op: string }).op === "adopt"));
    expect(relayedTo.length).toBeGreaterThanOrEqual(1);
    const made = [a, b].filter((x) => x.box.got.some((m) => (m as { op: string }).op === "make"));
    for (const m of made) {
      const w = (m.box.got.find((g) => (g as { op: string }).op === "make") as { w: number }).w;
      expect(m.box.got.some((g) => (g as { op: string; w: number }).op === "adopt" && (g as { w: number }).w === w), "not sent back to the one that made it").toBe(false);
    }
    FAR_KEEPER.release(SEED);
    await until(() => [...a.box.got, ...b.box.got].some((m) => (m as { op: string }).op === "drop"));
    expect([...a.box.got, ...b.box.got].some((m) => (m as { op: string }).op === "drop")).toBe(true);
  }, 120_000);
});
