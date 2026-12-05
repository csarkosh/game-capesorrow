/**
 * The page's keeper of the far windows (`farKeep.ts`) over a drive: bodies (the page's players and cars) that move along the highway while the keeper asks for the windows ahead, adopts what comes back, makes the ones that have not
 * come and lets go of the ones behind. Held here: **the invariant** (every sample of a drive, at the body and at the reach of what it draws, finds its window held: `farMissed` stays at zero) with the prefetch answering at once, with it never
 * answering (the late fallback, counted) and with no worker to ask; hysteresis (a body that stands at the edge of the reaches makes and lets go of no window again and again); a party of two bodies 40 km apart; a session that starts or
 * resumes far from the town; and the page's end of the channels (`farPage.ts`) over real message channels and a worker that is a stand-in.
 */
import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { DROP_REACH, ENSURE_REACH, PREFETCH_REACH, createFarKeeper, AT, type FarKeeper, type FarTransport } from "../../src/farKeep.js";
import { holdStops, withStops } from "../../src/worldStops.js";
import { FAR_LENGTH, farKey, farWindowEmpty } from "../../src/sim/roadside/farLattice.js";
import { dropFar, ensureFarFor, farCounts, resetFarCounts } from "../../src/sim/roadside/farHold.js";
import { createFarHolder, requestSpan } from "../../src/farWorker.js";
import { dropFarWindow, farHeld, walkWindowLattice, type FarTable } from "../../src/sim/roadside/farWalk.js";
import { farMissed, padAtU, stopsFor } from "../../src/sim/roadside/lookup.js";
import { HOME_KEY, windowsOf } from "../../src/sim/roadside/windows.js";

const SEED = 20261121;

const TABLES = new Map<number, FarTable>();
/** A far window's table, walked once for the file (the same function the workers walk). */
function made(w: number): FarTable {
  let t = TABLES.get(w);
  if (t === undefined) {
    t = walkWindowLattice(SEED, w);
    TABLES.set(w, t);
  }
  return t;
}

function farHeldList(): number[] {
  return windowsOf(SEED).filter((x) => x.key !== HOME_KEY).map((x) => x.key - farKey(0)).sort((a, b) => a - b);
}

function reset(keeper: FarKeeper): void {
  keeper.release(SEED);
  resetFarCounts();
}

/** A transport that answers at once: the stand-in worker walks the window (a pure function, as the worker's) and the table is sent through a structured clone. */
function instant(keeperOf: () => FarKeeper, log: { asked: number[]; dropped: number[]; relayed: number[] }): FarTransport {
  return {
    ask(seed, w) {
      log.asked.push(w);
      const f = made(w);
      keeperOf().received(seed, w, structuredClone(f.table), structuredClone(f.lattice), 0);
      return true;
    },
    relay(_seed, w) {
      log.relayed.push(w);
    },
    drop(_seed, w) {
      log.dropped.push(w);
    },
  };
}

type Probe = { z: number; u: number };
/** The places of a window's stops a car drives over: a point on each stop's lot. */
function stopsOf(w: number): Probe[] {
  const t = made(w).table;
  const out: Probe[] = [];
  for (let i = 0; i < t.n; i++) {
    const side = t.side[i] as number;
    out.push({ z: t.z[i] as number, u: side > 0 ? (t.near[i] as number) + (t.depth[i] as number) / 2 : (t.near[i] as number) - (t.depth[i] as number) / 2 });
  }
  return out;
}

/** A drive along the highway from `z0` to `z1` at `speed`, frames of 1/30 s and two ticks to the frame: the keeper's calls in the order the page's are (the tick's ensure, then the frame's step), and at each tick the samples a car and its frame make (at the body, ahead, behind and at the rings' reach). */
function drive(keeper: FarKeeper, z0: number, z1: number, speed: number, onFrame?: (z: number, t: number) => void): { frames: number; stopsFound: number; stopsSeen: number } {
  const dir = z1 >= z0 ? 1 : -1;
  const dz = (speed * dir) / 30;
  let frames = 0;
  let found = 0;
  let seen = 0;
  const probes = new Map<number, Probe[]>();
  for (let z = z0; dir > 0 ? z <= z1 : z >= z1; z += dz) {
    frames++;
    for (let tick = 0; tick < 2; tick++) {
      AT[0] = z;
      keeper.ensureOne(SEED);
      // What a tick's step samples: under the car and a little round it.
      for (const off of [0, 3, -3, 40, -40]) padAtU(SEED, 14, z + off);
    }
    keeper.begin();
    AT[0] = z;
    keeper.add();
    keeper.step(SEED);
    onFrame?.(z, frames / 30);
    // The stops the body passes within a frame: asked on their own lots.
    const w = Math.floor(z / FAR_LENGTH);
    if (!probes.has(w) && !farWindowEmpty(w)) probes.set(w, stopsOf(w));
    for (const p of probes.get(w) ?? []) {
      if (Math.abs(p.z - z) < Math.abs(dz) / 2 + 0.01) {
        seen++;
        if (padAtU(SEED, p.u, p.z) >= 0) found++;
      }
    }
  }
  return { frames, stopsFound: found, stopsSeen: seen };
}

describe("the far windows over a drive from z 15 km to 60 km at 30 m/s", () => {
  it("with the prefetch answering at once: every sample finds its window held, none is walked on the page, windows behind are let go", () => {
    stopsFor(SEED);
    const log = { asked: [] as number[], dropped: [] as number[], relayed: [] as number[] };
    const keeper: FarKeeper = createFarKeeper(instant(() => keeper, log), () => 0);
    resetFarCounts();
    const missed0 = farMissed();
    let most = 0;
    const r = drive(keeper, 15000, 60000, 30, () => {
      most = Math.max(most, farHeldList().length);
    });
    expect(r.frames).toBeGreaterThan(40000);
    expect(farMissed() - missed0, "no sample found a far window it did not hold").toBe(0);
    expect(r.stopsSeen).toBeGreaterThan(8);
    expect(r.stopsFound, "every stop the drive passed was found on its lot").toBe(r.stopsSeen);
    expect(keeper.stats().late, "nothing walked on the page").toBe(0);
    expect(farCounts().walked).toBe(0);
    expect(farCounts().adopted).toBeGreaterThanOrEqual(5);
    // Held at most the windows within the drop reach of the body (two either way of a window's length, and the one it is in), and the ones behind are gone.
    expect(most).toBeLessThanOrEqual(Math.ceil((2 * DROP_REACH) / FAR_LENGTH) + 2);
    expect(farHeld(SEED, 3)).toBe(false);
    expect(log.dropped).toContain(3);
    expect(log.dropped.length).toBe(keeper.stats().dropped);
    // The windows are asked for in the order they are reached, each once, and relayed once each.
    expect(log.asked).toEqual([...new Set(log.asked)].sort((a, b) => a - b));
    expect(log.relayed.length).toBe(keeper.stats().adopted);
    reset(keeper);
    expect(farHeldList()).toEqual([]);
  }, 300_000);

  it("with the prefetch never answering: the late fallback holds every window, counted, and every sample still finds its window held", () => {
    stopsFor(SEED);
    let clock = 0;
    const asks: number[] = [];
    const silent: FarTransport = { ask: (_s, w) => (asks.push(w), true), relay: () => undefined, drop: () => undefined };
    const keeper = createFarKeeper(silent, () => clock);
    resetFarCounts();
    const missed0 = farMissed();
    const r = drive(keeper, 15000, 60000, 30, (_z, t) => {
      clock = t * 1000;
    });
    expect(farMissed() - missed0).toBe(0);
    expect(r.stopsFound).toBe(r.stopsSeen);
    expect(r.stopsSeen).toBeGreaterThan(8);
    // The page walked the windows itself, each once (windows 3 to 8: the home window's reach is the town's), and says so.
    const late = keeper.stats().late;
    expect(late).toBeGreaterThanOrEqual(5);
    expect(late).toBeLessThanOrEqual(7);
    expect(farCounts().walked).toBe(late);
    // A window not answered is asked again after the timeout, not on every frame.
    expect(asks.length).toBeGreaterThan(0);
    expect(asks.length).toBeLessThan(200);
    reset(keeper);
  }, 300_000);

  it("with no worker to ask (a test, a browser without them): correct through the synchronous ensure alone", () => {
    stopsFor(SEED);
    const none: FarTransport = { ask: () => false, relay: () => undefined, drop: () => undefined };
    const keeper = createFarKeeper(none, () => 0);
    resetFarCounts();
    const missed0 = farMissed();
    const r = drive(keeper, 15000, 36000, 30);
    expect(farMissed() - missed0).toBe(0);
    expect(r.stopsFound).toBe(r.stopsSeen);
    expect(keeper.stats().late).toBeGreaterThanOrEqual(3);
    expect(keeper.stats().asked).toBe(0);
    reset(keeper);
  }, 300_000);

  it("drives south as it does north (z 15 km to -60 km)", () => {
    stopsFor(SEED);
    const log = { asked: [] as number[], dropped: [] as number[], relayed: [] as number[] };
    const keeper: FarKeeper = createFarKeeper(instant(() => keeper, log), () => 0);
    resetFarCounts();
    const missed0 = farMissed();
    const r = drive(keeper, -15000, -60000, 30);
    expect(farMissed() - missed0).toBe(0);
    expect(r.stopsFound).toBe(r.stopsSeen);
    expect(keeper.stats().late).toBe(0);
    expect(log.asked.length).toBeGreaterThanOrEqual(5);
    reset(keeper);
  }, 300_000);
});

describe("letting go", () => {
  it("makes and lets go of no window again and again at the edge of the reaches (hysteresis), and never lets go of the home window", () => {
    stopsFor(SEED);
    const log = { asked: [] as number[], dropped: [] as number[], relayed: [] as number[] };
    const keeper: FarKeeper = createFarKeeper(instant(() => keeper, log), () => 0);
    resetFarCounts();
    // Window 5 (40,960 to 49,152): a body at its prefetch edge, then hovering across the whole band between the reaches.
    const w5lo = 5 * FAR_LENGTH;
    const place = (z: number): void => {
      keeper.begin();
      AT[0] = z;
      keeper.add();
      keeper.step(SEED);
    };
    place(w5lo - PREFETCH_REACH + 5);
    expect(farHeld(SEED, 5)).toBe(true);
    const asked = log.asked.filter((w) => w === 5).length;
    expect(asked).toBe(1);
    // Hover between the prefetch edge and just under the drop edge: forty passes, nothing made or dropped.
    for (let k = 0; k < 40; k++) place(w5lo - (k % 2 === 0 ? PREFETCH_REACH - 50 : DROP_REACH - 50));
    expect(log.asked.filter((w) => w === 5).length, "asked once").toBe(1);
    expect(log.dropped.filter((w) => w === 5), "not dropped").toEqual([]);
    expect(farHeld(SEED, 5)).toBe(true);
    // Past the drop edge it goes, and coming back makes it once more (the cost of leaving the band).
    place(w5lo - DROP_REACH - 10);
    expect(farHeld(SEED, 5)).toBe(false);
    expect(log.dropped.filter((w) => w === 5)).toEqual([5]);
    place(w5lo - PREFETCH_REACH + 5);
    expect(farHeld(SEED, 5)).toBe(true);
    expect(log.asked.filter((w) => w === 5).length).toBe(2);
    // The home window: a body 80 km out lets go of everything far near the town and not the home window.
    place(80000);
    expect(windowsOf(SEED).some((x) => x.key === HOME_KEY)).toBe(true);
    expect(farHeld(SEED, 5)).toBe(false);
    reset(keeper);
  }, 300_000);

  it("lets go of nothing while there is no body, and takes no table for a window no body is near", () => {
    stopsFor(SEED);
    const log = { asked: [] as number[], dropped: [] as number[], relayed: [] as number[] };
    const keeper: FarKeeper = createFarKeeper(instant(() => keeper, log), () => 0);
    resetFarCounts();
    keeper.begin();
    AT[0] = 30000;
    keeper.add();
    keeper.step(SEED);
    expect(farHeld(SEED, 3)).toBe(true);
    keeper.begin();
    keeper.step(SEED);
    expect(farHeld(SEED, 3), "no body: nothing let go").toBe(true);
    // A table that comes for a window the bodies have left behind is not taken.
    keeper.begin();
    AT[0] = 100000;
    keeper.add();
    keeper.step(SEED);
    expect(farHeld(SEED, 3)).toBe(false);
    const f = made(4);
    keeper.received(SEED, 4, structuredClone(f.table), structuredClone(f.lattice), 0);
    expect(farHeld(SEED, 4)).toBe(false);
    reset(keeper);
    void dropFarWindow;
  }, 300_000);
});

describe("a party and a start far from the town", () => {
  it("keeps both neighbourhoods of two bodies 40 km apart, and nothing between them", () => {
    stopsFor(SEED);
    const log = { asked: [] as number[], dropped: [] as number[], relayed: [] as number[] };
    const keeper: FarKeeper = createFarKeeper(instant(() => keeper, log), () => 0);
    resetFarCounts();
    const missed0 = farMissed();
    // A session starts with its windows held (`holdStops`), as the page's does.
    holdStops({ seed: SEED }, [26000, -14000]);
    const frame = (a: number, b: number): void => {
      for (const z of [a, b]) {
        AT[0] = z;
        keeper.ensureOne(SEED);
      }
      keeper.begin();
      AT[0] = a;
      keeper.add();
      AT[0] = b;
      keeper.add();
      keeper.step(SEED);
    };
    // One at 26 km driving north, the other at -14 km driving south: 40 km apart, moving apart.
    for (let k = 0; k < 600; k++) {
      const a = 26000 + k * 1;
      const b = -14000 - k * 1;
      frame(a, b);
      for (const z of [a, b, a + 4000, b - 4000]) padAtU(SEED, 14, z);
    }
    const held = farHeldList();
    // Round a: windows 3 to 5; round b: windows -4 to -6 (the ones the drop reach holds); the home stretch's between them is the home window's.
    expect(held.some((w) => w >= 3 && w <= 5)).toBe(true);
    expect(held.some((w) => w <= -4 && w >= -7)).toBe(true);
    expect(farHeld(SEED, 12)).toBe(false);
    expect(farHeld(SEED, -12)).toBe(false);
    expect(farMissed() - missed0).toBe(0);
    expect(keeper.stats().late).toBe(0);
    reset(keeper);
  }, 300_000);

  it("holds the windows round a start at z 60 km and z -60 km during loading, before the first sample, through holdStops", () => {
    for (const z of [60000, -60000]) {
      resetFarCounts();
      const missed0 = farMissed();
      const w = Math.floor(z / FAR_LENGTH);
      expect(farHeld(SEED, w)).toBe(false);
      holdStops({ seed: SEED }, [z]);
      expect(farHeld(SEED, w), `the window of ${z}`).toBe(true);
      expect(farHeld(SEED, w + 1) || farWindowEmpty(w + 1)).toBe(true);
      expect(farHeld(SEED, w - 1) || farWindowEmpty(w - 1)).toBe(true);
      for (const off of [0, 100, -100, 3000, -3000, ENSURE_REACH - 1, -(ENSURE_REACH - 1)]) padAtU(SEED, 14, z + off);
      expect(farMissed() - missed0, `samples round ${z}`).toBe(0);
      // Again is a no-op.
      const walked = farCounts().walked;
      holdStops({ seed: SEED }, [z]);
      expect(farCounts().walked).toBe(walked);
    }
    const keeper = createFarKeeper({ ask: () => false, relay: () => undefined, drop: () => undefined }, () => 0);
    reset(keeper);
  }, 300_000);

  it("holds them in a world worker too: the start the worker serves (a far start: the first scene's centre) is held before its first sample", () => {
    for (const z of [60000, -60000]) {
      const keeper = createFarKeeper({ ask: () => false, relay: () => undefined, drop: () => undefined }, () => 0);
      reset(keeper);
      const game = withStops({ startOf: () => ({ x: 0, z }), spawnCells: () => [] });
      const missed0 = farMissed();
      game.startOf(SEED);
      expect(farHeld(SEED, Math.floor(z / FAR_LENGTH))).toBe(true);
      for (const off of [0, 500, -500, ENSURE_REACH - 1, -(ENSURE_REACH - 1)]) padAtU(SEED, 14, z + off);
      expect(farMissed() - missed0).toBe(0);
      reset(keeper);
      // And the world's own request (the prepare, the first spawn's cells) and each request after it: the worker's wrapper holds what the request reads before the engine serves it.
      const held = createFarHolder((seed, lo, hi) => void ensureFarFor(seed, lo, hi), (seed, w) => void dropFar(seed, w));
      const span = requestSpan({ id: 1, seed: SEED, variant: "v" }, () => z) as { lo: number; hi: number };
      held.request("scene", SEED, span);
      expect(farHeld(SEED, Math.floor(z / FAR_LENGTH))).toBe(true);
      for (const off of [0, 500, -500, ENSURE_REACH - 1, -(ENSURE_REACH - 1)]) padAtU(SEED, 14, z + off);
      expect(farMissed() - missed0).toBe(0);
      reset(keeper);
    }
  }, 300_000);
});

describe("the count of samples that find a far window not held", () => {
  it("counts a sample in a far window this thread does not hold, and not one in the stretch no window holds (it meets the home stretch)", () => {
    stopsFor(SEED);
    const keeper = createFarKeeper({ ask: () => false, relay: () => undefined, drop: () => undefined }, () => 0);
    reset(keeper);
    const missed0 = farMissed();
    padAtU(SEED, 14, 22000);
    padAtU(SEED, 14, 17000);
    expect(farMissed() - missed0, "the home window and the stretch beside it are no miss").toBe(0);
    padAtU(SEED, 14, 40000);
    padAtU(SEED, 14, -40000);
    expect(farMissed() - missed0).toBe(2);
    keeper.release(SEED);
    holdStops({ seed: SEED }, [40000]);
    padAtU(SEED, 14, 40000);
    expect(farMissed() - missed0).toBe(2);
    reset(keeper);
  });
});
