import { describe, expect, it, vi } from "vitest";
import { AHEAD_AFTER, JOIN_QUIET_MS, JOIN_WAIT_MS, createAhead, createArmLoad, whenJoined } from "../../src/game/hand/armLoad.js";
import { WARM_LEVEL, WARM_OFF, createWarmUp, warmAt } from "../../src/game/hand/handLight.js";

const tick = async (): Promise<void> => { for (let i = 0; i < 5; i++) await Promise.resolve(); };
const arm = () => ({ dispose: vi.fn() });

describe("when an arm is loaded", () => {
  it("begins at the first ask and not again, and frees an arm that comes after the end", async () => {
    const a = arm();
    const load = vi.fn(async () => a);
    const l = createArmLoad(load, () => undefined);
    expect(l.begun()).toBe(false);
    l.ask(true);
    l.ask(true);
    expect(load).toHaveBeenCalledTimes(1);
    expect(l.loading()).toBe(true);
    expect(l.made()).toBeNull();
    l.dispose();
    await tick();
    expect(l.made()).toBeNull();
    expect(a.dispose).toHaveBeenCalledTimes(1);
  });

  it("tries again when wanted after a load that failed unasked, and says only a wanted one's failure, once", async () => {
    const failed = vi.fn();
    const load = vi.fn(async (): Promise<ReturnType<typeof arm>> => { throw new Error("offline"); });
    const l = createArmLoad(load, failed);
    l.ask(false);
    await tick();
    l.ask(false);
    expect(load).toHaveBeenCalledTimes(1);
    expect(failed).not.toHaveBeenCalled();
    l.ask(true);
    await tick();
    l.ask(true);
    expect(load).toHaveBeenCalledTimes(2);
    expect(failed).toHaveBeenCalledTimes(1);
    expect(l.loading()).toBe(false);
  });

  it("loads the arms unasked only after the world has stood a while, one after the other", async () => {
    const loads = [vi.fn(async () => arm()), vi.fn(async () => arm())];
    const arms = loads.map((f) => createArmLoad(f, () => undefined));
    const ahead = createAhead();
    for (let t = 0; t < AHEAD_AFTER - 1; t++) ahead.step(1, true, arms);
    ahead.step(1, false, arms);
    for (let t = 0; t < AHEAD_AFTER - 1; t++) ahead.step(1, true, arms);
    expect(loads[0]).not.toHaveBeenCalled();
    ahead.step(1, true, arms);
    ahead.step(1, true, arms);
    expect(loads[0]).toHaveBeenCalledTimes(1);
    expect(loads[1]).not.toHaveBeenCalled();
    await tick();
    ahead.step(1, true, arms);
    expect(loads[1]).toHaveBeenCalledTimes(1);
  });
});

describe("the bodies an arm waits for", () => {
  it("are waited for, then a quiet moment, and not for ever", async () => {
    const timers: { ms: number; go: () => void }[] = [];
    const after = (ms: number): Promise<void> => new Promise((go) => timers.push({ ms, go }));
    let land = (): void => undefined;
    let done = false;
    void whenJoined([undefined, new Promise<void>((r) => { land = r; })], after).then(() => { done = true; });
    await tick();
    expect(timers.map((t) => t.ms)).toEqual([JOIN_WAIT_MS]);
    land();
    await tick();
    await tick();
    expect(timers.map((t) => t.ms)).toEqual([JOIN_WAIT_MS, JOIN_QUIET_MS]);
    expect(done).toBe(false);
    timers[1]?.go();
    await tick();
    expect(done).toBe(true);
    // Bodies that never land: the wait ends by itself.
    timers.length = 0;
    let late = false;
    void whenJoined([new Promise<void>(() => undefined)], after).then(() => { late = true; });
    timers[0]?.go();
    await tick();
    await tick();
    timers[1]?.go();
    await tick();
    expect(late).toBe(true);
  });
});

describe("the torch's dim light while its arm is loading", () => {
  it("never dips more than twice in any second, and not at all with less motion", () => {
    const dips: number[] = [];
    for (let i = 1; i < 10000; i++) {
      const [a, b, c] = [i - 1, i, i + 1].map((k) => warmAt(k / 1000, false)) as [number, number, number];
      if (b < a && b <= c && b < WARM_LEVEL * 0.9) dips.push(i / 1000);
      expect(b).toBeGreaterThanOrEqual(0);
      expect(b).toBeLessThanOrEqual(WARM_LEVEL);
    }
    expect(dips.length).toBeGreaterThan(8);
    for (const t of dips) expect(dips.filter((d) => d >= t && d < t + 1).length).toBeLessThanOrEqual(2);
    for (let t = 0.2; t < 5; t += 0.01) expect(warmAt(t, true)).toBe(WARM_LEVEL);
  });

  it("is none where the arm is ready at the press, and gives way once it comes", () => {
    const warm = createWarmUp(() => false);
    for (let i = 0; i < 60; i++) expect(warm(1 / 60, true, false)).toBe(0);
    warm(0.3, true, true);
    expect(warm(0.1, true, true)).toBeGreaterThan(0);
    warm(WARM_OFF / 2, true, false);
    expect(warm(WARM_OFF, true, false)).toBe(0);
    warm(0.3, true, true);
    expect(warm(0.1, false, true)).toBe(0);
  });
});
