import { describe, expect, it } from "vitest";
import { CLOCK_ASK, clockAt, clockHour, stepClock } from "../../src/game/dayClock.js";
import { clearSave, needAges, needsFrom, parseSave, readSave, saveKey, saveOf, saveVerdict, steady, worldStamp, writeSave, type SaveFrame, type SaveStore } from "../../src/game/save/saveData.js";
import { FOOT, SEATED } from "../../src/sim/car/types.js";
import { GOING_IN, INSIDE, OUTSIDE } from "../../src/sim/inside/rooms.js";
import { HOUR_TICKS, newNeeds } from "../../src/sim/needs/needs.js";

const WORLD = { stamp: "8/abcdef01", levelId: "forest/8/x/7/1/2", token: "abc", seed: 7 };

function memory(): SaveStore & { map: Map<string, string> } {
  const map = new Map<string, string>();
  return { map, getItem: (k) => map.get(k) ?? null, setItem: (k, v) => void map.set(k, v), removeItem: (k) => void map.delete(k) };
}

function frame(over: Partial<SaveFrame["player"]> = {}): SaveFrame {
  const car = { id: 1, x: 10, z: 20, hx: 0.6, hz: 0.8, lights: true } as unknown as SaveFrame["car"];
  return {
    tick: 50_000,
    hour: 17.25,
    player: {
      pos: { x: 1, y: 2, z: 3 },
      yaw: 0.5,
      pitch: -0.1,
      inside: { place: 0, phase: OUTSIDE, ticks: 0, spot: 0 },
      ride: { phase: FOOT, seat: 0, car: 0 },
      needs: { drankAt: 49_000, ateAt: 30_000, sleptAt: -1, washedAt: 0, drinks: 3, drinksAt: 48_000 },
      key: false,
      ...over,
    },
    car,
    torch: true,
    watch: false,
    sport: true,
    map: { waypoints: [{ id: 2, x: 5, z: 6 }], dest: { kind: "waypoint", id: 2 }, next: 3 },
  };
}

describe("the saved game", () => {
  it("is written under the game's storage prefix and read back whole", () => {
    const store = memory();
    const save = saveOf(frame(), WORLD, 123);
    writeSave(store, "capesorrow", save);
    expect([...store.map.keys()]).toEqual(["capesorrow.save"]);
    expect(saveKey("capesorrow")).toBe("capesorrow.save");
    expect(readSave(store, "capesorrow")).toEqual(save);
    clearSave(store, "capesorrow");
    expect(readSave(store, "capesorrow")).toBeNull();
  });

  it("keeps where the player is and faces, the car, the hour, the torch, the watch and the map", () => {
    const s = saveOf(frame(), WORLD, 123);
    expect(s.player).toEqual({ x: 1, y: 2, z: 3, yaw: 0.5, pitch: -0.1 });
    expect(s.room).toEqual({ place: 0, standing: false });
    expect(s.driving).toBe(false);
    expect(s.car).toEqual({ x: 10, z: 20, hx: 0.6, hz: 0.8, lights: true });
    expect(s.hour).toBe(17.25);
    expect([s.torch, s.watch, s.sport]).toEqual([true, false, true]);
    expect(s.map).toEqual({ waypoints: [{ id: 2, x: 5, z: 6 }], dest: { kind: "waypoint", id: 2 }, next: 3 });
    expect([s.token, s.seed, s.levelId, s.stamp]).toEqual(["abc", 7, WORLD.levelId, WORLD.stamp]);
  });

  it("keeps a room the player stands in, and one they sit in to be put back at its door", () => {
    expect(saveOf(frame({ inside: { place: 3, phase: INSIDE, ticks: 0, spot: 0 } }), WORLD, 0).room).toEqual({ place: 3, standing: true });
    expect(saveOf(frame({ inside: { place: 1, phase: 4, ticks: 0, spot: 2 } }), WORLD, 0).room).toEqual({ place: 1, standing: false });
  });

  it("is never taken on the way through a door or into the car, nor from a passenger", () => {
    expect(steady(frame())).toBe(true);
    expect(steady(frame({ inside: { place: 2, phase: GOING_IN, ticks: 3, spot: 0 } }))).toBe(false);
    expect(steady(frame({ ride: { phase: 1, seat: 0, car: 1 } }))).toBe(false);
    expect(steady(frame({ ride: { phase: SEATED, seat: 0, car: 1 } }))).toBe(true);
    expect(steady(frame({ ride: { phase: SEATED, seat: 2, car: 1 } }))).toBe(false);
  });

  it("is not read where it is damaged or of another format", () => {
    const good = JSON.stringify(saveOf(frame(), WORLD, 0));
    expect(parseSave(good)).not.toBeNull();
    expect(parseSave(null)).toBeNull();
    expect(parseSave("{")).toBeNull();
    expect(parseSave(JSON.stringify({ ...JSON.parse(good), format: 2 }))).toBeNull();
    expect(parseSave(JSON.stringify({ ...JSON.parse(good), player: { x: 1 } }))).toBeNull();
    expect(parseSave(JSON.stringify({ ...JSON.parse(good), hour: "noon" }))).toBeNull();
  });

  it("keeps the key, reads a save written before it as none, and refuses a key that is not true or false", () => {
    const keyed = saveOf(frame({ key: true }), WORLD, 0);
    expect(keyed.key).toBe(true);
    expect(saveOf(frame(), WORLD, 0).key).toBe(false);
    expect(parseSave(JSON.stringify(keyed))?.key).toBe(true);
    const old = JSON.parse(JSON.stringify(keyed)) as Record<string, unknown>;
    delete old.key;
    const before = parseSave(JSON.stringify(old));
    expect(before).not.toBeNull();
    expect(before?.key).toBeUndefined();
    for (const bad of ["yes", 1, 0, null]) expect(parseSave(JSON.stringify({ ...keyed, key: bad })), `${String(bad)}`).toBeNull();
  });

  it("is resumed only into this build's town: another stamp is stale", () => {
    const s = saveOf(frame(), WORLD, 0);
    expect(saveVerdict(null, WORLD.stamp)).toBe("none");
    expect(saveVerdict(s, WORLD.stamp)).toBe("resume");
    expect(saveVerdict(s, "8/00000000")).toBe("stale");
  });

  it("stamps the world by the engine's generator and the town's tunables, TOWN_GEN among them", () => {
    expect(worldStamp(8, { TOWN_GEN: 44 })).toBe(worldStamp(8, { TOWN_GEN: 44 }));
    expect(worldStamp(8, { TOWN_GEN: 44 })).not.toBe(worldStamp(8, { TOWN_GEN: 45 }));
    expect(worldStamp(8, { TOWN_GEN: 44 })).not.toBe(worldStamp(9, { TOWN_GEN: 44 }));
  });
});

describe("the needs, carried into a new world", () => {
  it("keep how long ago each was met, whatever tick the new world is at", () => {
    const n = frame().player.needs;
    const ages = needAges(n, 50_000);
    expect(ages).toEqual({ drank: 1000, ate: 20_000, slept: null, washed: 50_000, drinks: 3, drinksAge: 2000 });
    const back = needsFrom(ages, 0);
    expect(back).toEqual({ drankAt: -1000, ateAt: -20_000, sleptAt: -1, washedAt: -50_000, drinks: 3, drinksAt: -2000 });
    // The same ages read at any tick of the new world.
    expect(needAges(back, 0)).toEqual(ages);
    expect(needAges(needsFrom(ages, 9000), 9000)).toEqual(ages);
  });

  it("never land on the tick that means a need not started", () => {
    const back = needsFrom({ drank: 1, ate: null, slept: null, washed: null, drinks: 0, drinksAge: null }, 0);
    expect(back.drankAt).toBe(-2);
    expect(back.ateAt).toBe(-1);
    expect(newNeeds().ateAt).toBe(-1);
  });
});

describe("the hour, carried into a new world", () => {
  it("reads the saved hour from the tick it is put back at, on the console's own base hour", () => {
    for (const [base, hour, tick] of [[12, 17.25, 0], [12, 3, 500], [7.5, 7.5, 100], [22, 21.9, 0]] as const) {
      const clock = clockAt(base, hour, tick, 0);
      expect(clock.baseTick).toBeLessThanOrEqual(tick);
      expect(clockHour(clock, tick)).toBeCloseTo(hour, 3);
      // The frame's step keeps it: the base hour is the console's, and the base tick is not ahead of the world's.
      const step = stepClock(clock, base, tick + HOUR_TICKS, -1);
      expect(step.clock).toEqual(clock);
      expect(clockHour(step.clock, tick + HOUR_TICKS)).toBeCloseTo((hour + 1) % 24, 3);
    }
    expect(CLOCK_ASK.hour).toBeNull();
  });
});
