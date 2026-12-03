import { describe, expect, it } from "vitest";
import { FENCE_ANGRY, FENCE_GRUMBLE, FENCE_SCARED, FENCE_SHOCKED, FENCE_TERROR } from "../../src/game/peopleWords.js";
import { FALL_SECONDS, type Down } from "../../src/game/town/knocked.js";
import {
  FENCE_AGAIN, FENCE_SEEN, fenceHolds, fenceMood, fenceReacts, newFence, stepFence, underPanel, type FenceCar, type FenceSet,
} from "../../src/game/town/peopleFence.js";
import { mindOf, newReact, nudgeOf, stepReact, type Nudge, type ReactPlayer, type ReactSet, type Seen } from "../../src/game/town/peopleReact.js";
import { newTemper, provoke, stepTemper, temperState, type TemperSet } from "../../src/game/town/peopleTemper.js";

const DT = 1 / 60;
const TALL = 1;
const open = (): boolean => false;
const world = { blocked: open, run: null, contact: null };
const player: ReactPlayer = { x: 0, y: 0, z: -12, vx: 0, vz: 0, onFoot: true };
const person = (key: number, x: number, z: number, over: Partial<Seen> = {}): Seen => ({ key, x, y: 0, z, yaw: 0, scale: 1, walking: false, seated: false, sheltered: false, partner: -1, venue: "street", ...over });
/** A panel along x at the origin, 2.4 m long, falling toward +z. */
const panel = (id = 1, over: Partial<Down> = {}): Down => ({ id, kind: "fence", x: 0, z: 0, y: 0, dx: 0, dz: 1, age: 0, rising: 0, ux: 1, uz: 0, hu: 1.35, hv: 0.37, edge: 0.37, ...over });
const car = (over: Partial<FenceCar> = {}): FenceCar => ({ id: 1, x: -5, z: -3, speed: 8, slip: 0, driver: 7, ...over });

type Rig = { react: ReactSet; temper: TemperSet; fence: FenceSet; downs: Down[] };
const SPEC = { seconds: 1.2, travel: Array.from({ length: 37 }, (_, i) => i * 0.05) };
const rig = (): Rig => ({ react: newReact(SPEC, { fall_back: SPEC, fall_front: SPEC, fall_left: SPEC, fall_right: SPEC }), temper: newTemper(), fence: newFence(), downs: [] });

function run(r: Rig, seconds: number, people: () => Seen[], cars: () => FenceCar[] = () => [car()], p: ReactPlayer | null = player): void {
  const n = Math.round(seconds / DT);
  for (let i = 0; i < n; i++) {
    for (const d of r.downs) d.age += DT;
    const list = people();
    stepTemper(r.temper, r.react, list, p, DT, world);
    stepReact(r.react, list, [], p, DT, 12, open);
    stepFence(r.fence, r.react, r.temper, list, r.downs, () => TALL, cars(), 7, p, DT, world);
  }
}
const nudge = (): Nudge => ({ dx: 0, dy: 0, dz: 0, yaw: 0, lx: 1, lz: 0, lean: 0, dive: -1, act: "dive", run: false });
/** Keys whose mood is `mood` in event 1. */
const keysOf = (mood: string, n: number, from = 1): number[] => {
  const out: number[] = [];
  for (let k = from; out.length < n; k++) if (fenceMood(k, 1) === mood) out.push(k);
  return out;
};

describe("a panel that comes down on somebody", () => {
  it("knocks down one under it at the moment it lands and not before, who then runs, and frightens those about once", () => {
    const r = rig();
    r.downs.push(panel());
    const people = (): Seen[] => [person(1, 0, 0.8), person(2, 6, 4), person(3, -6, 5)];
    run(r, FALL_SECONDS - 0.1, people);
    expect(temperState(r.temper, 1)).toBe("calm");
    run(r, 0.15, people);
    expect(temperState(r.temper, 1)).toBe("down");
    const m = mindOf(r.react, 1);
    // Thrown the way it falls (+z).
    expect(m.dvz).toBeCloseTo(1, 6);
    expect(m.dvx).toBeCloseTo(0, 6);
    run(r, 0.3, people);
    for (const k of [2, 3]) expect(["scared", "fleeing"]).toContain(temperState(r.temper, k));
    expect(r.react.said.some((s) => FENCE_TERROR.includes(s.text))).toBe(true);
    // Up again and running, never standing their ground.
    run(r, 4, people);
    expect(["fleeing", "calm"]).toContain(temperState(r.temper, 1));
    expect(temperState(r.temper, 1)).not.toBe("angry");
  });

  it("does not hit one beside its ground, beyond its end or behind its line; they see it go instead", () => {
    const r = rig();
    r.downs.push(panel());
    expect(underPanel(panel(), TALL, 0, 1)).toBe(true);
    expect(underPanel(panel(), TALL, 0, 2)).toBe(false);
    expect(underPanel(panel(), TALL, 3, 0.5)).toBe(false);
    expect(underPanel(panel(), TALL, 0, -1)).toBe(false);
    run(r, FALL_SECONDS + 0.1, () => [person(1, 0, 2.3), person(2, 3, 0.5), person(3, 0, -1.5)]);
    for (const k of [1, 2, 3]) expect(["down", "scared"]).not.toContain(temperState(r.temper, k));
    expect(r.fence.people.size).toBeGreaterThan(0);
  });

  it("leaves seated, sheltered and fixed people, and those already down or diving, as they are", () => {
    const r = rig();
    r.downs.push(panel());
    mindOf(r.react, 4).dive = 0.1;
    provoke(r.temper, r.react, [], person(5, 0.5, 0.5));
    const people = (): Seen[] => [person(1, 0, 0.5, { seated: true }), person(2, 0.5, 0.5, { sheltered: true }), person(3, 1, 0.5, { fixed: true }), person(4, -1, 0.5)];
    run(r, FALL_SECONDS + 0.2, people, undefined);
    for (const k of [1, 2, 3, 4]) expect(temperState(r.temper, k)).not.toBe("down");
  });
});

describe("the mix of those who see it go", () => {
  it("is shocked, angry and scared in roughly 45, 30 and 25 percent", () => {
    const n = { shocked: 0, angry: 0, scared: 0 };
    for (let k = 1; k <= 2000; k++) n[fenceMood(k, 3)]++;
    expect(n.shocked / 2000).toBeGreaterThan(0.4);
    expect(n.shocked / 2000).toBeLessThan(0.5);
    expect(n.angry / 2000).toBeGreaterThan(0.25);
    expect(n.angry / 2000).toBeLessThan(0.35);
    expect(n.scared / 2000).toBeGreaterThan(0.2);
    expect(n.scared / 2000).toBeLessThan(0.3);
  });

  it("has a shocked person look at the fence and at the player within one reaction, and then go home", () => {
    const r = rig();
    r.downs.push(panel());
    const key = keysOf("shocked", 1)[0] as number;
    const p = person(key, 8, 3);
    const yaws = new Set<number>();
    for (let i = 0; i < 6 / DT; i++) {
      run(r, DT, () => [p]);
      const n = nudge();
      if (nudgeOf(r.react, key, 0, n)) yaws.add(Math.round(n.yaw * 5));
    }
    expect(yaws.size).toBeGreaterThan(2);
    expect(fenceReacts(r.fence, key)).toBe(false);
    run(r, 3, () => [p]);
    const back = nudge();
    nudgeOf(r.react, key, 0, back);
    expect(Math.abs(back.yaw)).toBeLessThan(0.01);
    expect(Math.hypot(mindOf(r.react, key).ox, mindOf(r.react, key).oz)).toBeLessThan(1e-6);
    expect(temperState(r.temper, key)).toBe("calm");
  });

  it("ends an angry person angry at the player only when the player's car did it", () => {
    for (const mine of [true, false]) {
      const r = rig();
      r.downs.push(panel());
      const key = keysOf("angry", 1)[0] as number;
      run(r, 3, () => [person(key, 8, 3)], () => [car({ driver: mine ? 7 : 9 })]);
      expect(temperState(r.temper, key)).toBe(mine ? "angry" : "calm");
      if (mine) expect(r.react.said.some((s) => FENCE_ANGRY.includes(s.text))).toBe(true);
    }
  });

  it("sends a scared person hurrying off, and not one with no player to hurry from", () => {
    const r = rig();
    r.downs.push(panel());
    const key = keysOf("scared", 1)[0] as number;
    run(r, 3, () => [person(key, 8, 3)]);
    expect(temperState(r.temper, key)).toBe("fleeing");
    const q = rig();
    q.downs.push(panel());
    run(q, 3, () => [person(key, 8, 3)], undefined, null);
    expect(temperState(q.temper, key)).toBe("calm");
    expect(fenceReacts(q.fence, key)).toBe(true);
  });

  it("does not move those too far off, on another level, indoors or in a room", () => {
    const r = rig();
    r.downs.push(panel());
    run(r, FALL_SECONDS + 0.5, () => [person(1, FENCE_SEEN + 3, 2), person(2, 6, 3, { y: 6 }), person(3, 6, 3, { sheltered: true }), person(4, 6, 3, { seated: true })]);
    expect(r.fence.people.size).toBe(0);
  });
});

describe("a walker whose way it blocks", () => {
  it("is held at it and then let go, once per panel", () => {
    const r = rig();
    r.downs.push(panel(1, { age: FALL_SECONDS + 1 }));
    const key = 11;
    // Far from the first sight of it: walks toward +z from the south... then the panel lies at z 0..1.4.
    let z = -9;
    const walker = (): Seen => person(key, 0, z, { walking: true, yaw: 0 });
    const people = (): Seen[] => {
      z += 1.4 * DT;
      return [walker()];
    };
    run(r, 6, people, () => []);
    expect(fenceHolds(r.fence, key)).toBe(true);
    const held = z;
    expect(held).toBeGreaterThan(-9);
    let released = false;
    for (let i = 0; i < 10 / DT && !released; i++) {
      run(r, DT, people, () => []);
      released = !fenceHolds(r.fence, key);
    }
    expect(released).toBe(true);
    // Not again for the same panel, however long they stay near it.
    run(r, 20, () => [walker()], () => []);
    expect(fenceHolds(r.fence, key)).toBe(false);
  });

  it("is a grumble at the fence, not the temper's anger, for an angry one when the player's car did not do it", () => {
    const r = rig();
    r.downs.push(panel(1, { age: FALL_SECONDS + 1 }));
    const key = keysOf("angry", 1, 20)[0] as number;
    let grumbled = false;
    for (let i = 0; i < 8 / DT; i++) {
      run(r, DT, () => [person(key, 0, -1, { walking: true })], () => []);
      if (r.react.said.some((q) => FENCE_GRUMBLE.includes(q.text))) grumbled = true;
    }
    expect(temperState(r.temper, key)).toBe("calm");
    expect(grumbled).toBe(true);
  });

  it("ignores walkers heading away, and panels that are rising", () => {
    const r = rig();
    r.downs.push(panel(1, { age: FALL_SECONDS + 1 }));
    run(r, 1, () => [person(1, 0, -1, { walking: true, yaw: Math.PI })], () => []);
    expect(fenceHolds(r.fence, 1)).toBe(false);
    r.downs[0]!.rising = 0.2;
    run(r, 1, () => [person(2, 0, -1, { walking: true })], () => []);
    expect(fenceHolds(r.fence, 2)).toBe(false);
  });
});

describe("several panels at once", () => {
  it("are one reaction for a person: no restart and no second line", () => {
    const r = rig();
    r.downs.push(panel(1), panel(2, { x: 2.4 }), panel(3, { x: 4.8 }));
    const key = keysOf("shocked", 1)[0] as number;
    let lines = 0;
    let last = "";
    const p = person(key, 8, 4);
    for (let i = 0; i < 12 / DT; i++) {
      run(r, DT, () => [p]);
      const s = r.react.said.find((q) => q.key === key);
      if (s !== undefined && s.age < 1e-6 && s.text + s.life !== last) {
        lines++;
        last = s.text + s.life;
      }
    }
    expect(lines).toBeLessThanOrEqual(1);
    expect(r.fence.event).toBe(1);
    expect(FENCE_AGAIN).toBeGreaterThan(5);
  });
});

describe("nothing happens", () => {
  it("for kinds other than fences, and the early return keeps no record", () => {
    const r = rig();
    r.downs.push(panel(1, { kind: "trash can" }), panel(2, { kind: "sign post" }));
    run(r, 2, () => [person(1, 0, 0.5), person(2, 3, 3)]);
    expect(r.fence.people.size).toBe(0);
    expect(r.fence.falls.size).toBe(0);
    expect(r.react.said).toHaveLength(0);
  });

  it("stays a number for odd dt", () => {
    const r = rig();
    r.downs.push(panel());
    const people = [person(1, 0, 0.5), person(2, 6, 3), person(3, 8, 3, { walking: true })];
    for (const dt of [0, 1e9, NaN, -1, 0.0001, 5]) {
      stepTemper(r.temper, r.react, people, player, dt, world);
      stepReact(r.react, people, [], player, dt, 12, open);
      for (const d of r.downs) d.age += 0.1;
      stepFence(r.fence, r.react, r.temper, people, r.downs, () => NaN, [car()], 7, player, dt, world);
    }
    for (const [, m] of r.react.minds) {
      expect(Number.isFinite(m.ox)).toBe(true);
      expect(Number.isFinite(m.oz)).toBe(true);
    }
    expect(Number.isFinite(r.fence.clock)).toBe(true);
    expect(FENCE_SHOCKED.length).toBeGreaterThanOrEqual(5);
    expect(FENCE_SCARED.length).toBeGreaterThanOrEqual(5);
  });
});
