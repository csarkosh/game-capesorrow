/**
 * Resuming far from the town, and a joiner whose host is far away (`farKeep.ts`). A saved game is put back at the first frame's end (`game/save/saveSide.ts`, `afterSync`), so until then every body of the session is at the town: the
 * windows `holdStops` held during loading for the saved places must not be let go as the first frames find no body near them, and the restore that moves the player there must find them held (no late walk). A body that appears far away
 * (a joiner's host in the first snapshot, a teleport) is an arrival, not a late walk.
 */
import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { ANCHOR_FRAMES, AT, createFarKeeper, type FarKeeper, type FarTransport } from "../../src/farKeep.js";
import { holdStops } from "../../src/worldStops.js";
import { FAR_LENGTH } from "../../src/sim/roadside/farLattice.js";
import { farCounts, resetFarCounts } from "../../src/sim/roadside/farHold.js";
import { farHeld } from "../../src/sim/roadside/farWalk.js";
import { farMissed, padAtU, stopsFor } from "../../src/sim/roadside/lookup.js";

const SEED = 20261121;
const silent: FarTransport = { ask: () => false, relay: () => undefined, drop: () => undefined };

function frame(keeper: FarKeeper, zs: readonly number[], ticks = true): void {
  if (ticks) {
    AT[0] = zs[0] as number;
    keeper.ensureOne(SEED);
  }
  keeper.begin();
  for (const z of zs) {
    AT[0] = z;
    keeper.add();
  }
  keeper.step(SEED);
}

describe("a game resumed far from the town", () => {
  it("keeps the windows held for the saved places through the frames before the restore, and the restore finds them: late 0, dropped 0", () => {
    stopsFor(SEED);
    const keeper = createFarKeeper(silent, () => 0);
    keeper.release(SEED);
    resetFarCounts();
    const missed0 = farMissed();
    // Loading: the windows round the saved player and car (both at the gas station at z 27,300).
    holdStops({ seed: SEED }, [27300, 27300]);
    expect([farHeld(SEED, 3), farHeld(SEED, 4)]).toEqual([true, true]);
    const walked = farCounts().walked;
    // The first frames: every body is at the town (the save is put back at the end of the first frame).
    for (let k = 0; k < 3; k++) frame(keeper, [0]);
    expect([farHeld(SEED, 3), farHeld(SEED, 4)], "not let go while the restore is waited for").toEqual([true, true]);
    // The restore: the player is at the station.
    for (let k = 0; k < 120; k++) {
      frame(keeper, [27300 + k]);
      padAtU(SEED, 14, 27300 + k);
    }
    const s = keeper.stats();
    expect([s.late, s.dropped], "late and dropped").toEqual([0, 0]);
    expect(farCounts().walked, "nothing walked after loading").toBe(walked);
    expect(farCounts().dropped).toBe(0);
    expect(farMissed() - missed0).toBe(0);
    expect([farHeld(SEED, 3), farHeld(SEED, 4)]).toEqual([true, true]);
    keeper.release(SEED);
  }, 120_000);

  it("lets the saved places go if the save is never restored: after ANCHOR_FRAMES frames with no body near them", () => {
    stopsFor(SEED);
    const keeper = createFarKeeper(silent, () => 0);
    keeper.release(SEED);
    holdStops({ seed: SEED }, [60000]);
    const w = Math.floor(60000 / FAR_LENGTH);
    expect(farHeld(SEED, w)).toBe(true);
    for (let k = 0; k < ANCHOR_FRAMES - 1; k++) frame(keeper, [0], false);
    expect(farHeld(SEED, w), "still held within the bound").toBe(true);
    for (let k = 0; k < 3; k++) frame(keeper, [0], false);
    expect(farHeld(SEED, w), "let go after it").toBe(false);
    expect(keeper.stats().dropped).toBeGreaterThan(0);
    keeper.release(SEED);
  }, 120_000);

  it("takes the saved places as seen once a body has been near them: later the ordinary rule lets them go", () => {
    stopsFor(SEED);
    const keeper = createFarKeeper(silent, () => 0);
    keeper.release(SEED);
    holdStops({ seed: SEED }, [27300]);
    frame(keeper, [0]);
    frame(keeper, [27300]);
    // The body goes home: the windows are let go by the ordinary rule at once (the anchor is spent).
    frame(keeper, [0]);
    expect(farHeld(SEED, 3)).toBe(false);
    keeper.release(SEED);
  }, 120_000);
});

describe("a body that appears far away", () => {
  it("is an arrival and not a late walk: a joiner's host in the first snapshot, a teleport of the local player", () => {
    stopsFor(SEED);
    const keeper = createFarKeeper(silent, () => 0);
    keeper.release(SEED);
    resetFarCounts();
    // The joiner's own player at the town for a while.
    for (let k = 0; k < 30; k++) frame(keeper, [0]);
    expect(keeper.stats().late).toBe(0);
    // The first snapshot puts the host 60 km away.
    frame(keeper, [0, 60000]);
    const s = keeper.stats();
    expect(s.arrived, "the windows round the host were walked as an arrival").toBeGreaterThan(0);
    expect(s.late).toBe(0);
    expect(farHeld(SEED, Math.floor(60000 / FAR_LENGTH))).toBe(true);
    // The host drives on, a continuous body: nothing more walked while its windows are held; a window not yet held is late as ever.
    const walked = farCounts().walked;
    for (let k = 0; k < 60; k++) frame(keeper, [0, 60000 + k]);
    expect(farCounts().walked).toBe(walked);
    expect(keeper.stats().late).toBe(0);
    // The local player is moved 30 km (a teleport): its tick's ensure walks, counted as an arrival.
    AT[0] = -30000;
    keeper.ensureOne(SEED);
    const after = keeper.stats();
    expect(after.late).toBe(0);
    expect(after.arrived).toBeGreaterThan(s.arrived);
    keeper.release(SEED);
  }, 120_000);
});
