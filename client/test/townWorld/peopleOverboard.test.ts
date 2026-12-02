// Over the harbour's edge: a person knocked down, or diving out of a car's way, where their fall needs ground that is water goes over the edge
// into it (fall, splash, afloat, under, back once no longer drawn); inland they fall as before. Whoever is about is scared and runs, and so does
// one who dived out of a car's way, once they are up. Nobody runs into the water.
import { describe, expect, it } from "vitest";
import { IN_WATER, OVERBOARD, SCARED } from "../../src/game/peopleWords.js";
import { SEA_HEIGHT } from "../../src/sim/town/levels.js";
import { GONE_DEEP, LIE_AT, PLUNGE_DEEP, SPLASH_BOB, SPLASH_IN, isWater, overboardAt, planOverboard, splashesBetween, waterAhead } from "../../src/game/town/peopleOverboard.js";
import { newReact, nudgeOf, stepReact, type ActSpecs, type DiveSpec, type Nudge, type ReactCar, type ReactPlayer, type ReactSet, type Seen } from "../../src/game/town/peopleReact.js";
import { SCARE_BEAT, SCARE_FAR_BEAT, SCARE_NEAR, newTemper, stepTemper, temperState, type TemperSet, type TemperWorld } from "../../src/game/town/peopleTemper.js";
import { COLUMN, DROP, PER_SPLASH, RING, splashInstances } from "../../src/game/town/splashParts.js";

const DT = 1 / 60;
const open = (): boolean => false;
/** A quay: its deck stands 2.6 m over the sea up to z = 5, and past that is the harbour's water over a bed 3 m down. */
const QUAY_EDGE = 5;
const quay = (x: number, z: number): number => (z < QUAY_EDGE ? 2.6 + 0 * x : -3);
const person = (key: number, x: number, z: number, over: Partial<Seen> = {}): Seen => ({ key, x, y: 2.6, z, yaw: 0, scale: 1, walking: false, seated: false, sheltered: false, partner: -1, venue: "street", ...over });
const at = (x: number, z: number, vx = 0, vz = 0, onFoot = true): ReactPlayer => ({ x, y: 2.6, z, vx, vz, onFoot });
const nudge = (): Nudge => ({ dx: 0, dy: 0, dz: 0, yaw: 0, lx: 1, lz: 0, lean: 0, dive: -1, act: "dive", run: false });
/** A fall of 3.2 s that carries a body 1.2 m in its first 0.8 s, as the models' do; and the dive, 2 s and 2.78 m. */
const FALL: DiveSpec = { seconds: 3.2, travel: Array.from({ length: 97 }, (_, i) => 1.2 * Math.min(1, i / 24)) };
const DIVE: DiveSpec = { seconds: 2, travel: Array.from({ length: 61 }, (_, i) => 2.78 * Math.min(1, i / 30)) };
const SHOVE: DiveSpec = { seconds: 1, travel: Array.from({ length: 31 }, () => 0) };
const ACTS: ActSpecs = { fall_back: FALL, fall_front: FALL, fall_left: FALL, fall_right: FALL, shove: SHOVE };
const world = (blocked: (x: number, z: number) => boolean = open, surface: ((x: number, z: number) => number) | null = quay): TemperWorld => ({ blocked, run: 3.2, contact: 0.3, surface });
const frame = (temper: TemperSet, react: ReactSet, people: readonly Seen[], player: ReactPlayer | null, w: TemperWorld, cars: readonly ReactCar[] = []): void => {
  stepTemper(temper, react, people, player, DT, w);
  stepReact(react, people, cars, player, DT, 12, w.blocked);
};
const run = (seconds: number, temper: TemperSet, react: ReactSet, people: readonly Seen[], player: ReactPlayer | null, w: TemperWorld, cars: readonly ReactCar[] = []): void => {
  for (let t = 0; t < seconds; t += DT) frame(temper, react, people, player, w, cars);
};
/** Where a person is drawn now: their place, moved, and the height their feet are held at (not a number: on the ground). */
const where = (react: ReactSet, p: Seen): { x: number; z: number; wy: number; dive: number; act: string; held: boolean } => {
  const n = nudge();
  const moved = nudgeOf(react, p.key, p.yaw, n);
  return { x: p.x + (moved ? n.dx : 0), z: p.z + (moved ? n.dz : 0), wy: moved && n.wy !== undefined ? n.wy : NaN, dive: n.dive, act: n.act, held: n.held === true };
};

describe("where the water is", () => {
  it("is found along the way a body is thrown, within the reach of its fall, and not where the ground holds or a wall comes first", () => {
    expect(isWater(quay, 0, 4.9)).toBe(false);
    expect(isWater(quay, 0, 5.1)).toBe(true);
    // At the edge, thrown toward the water: it is the edge's distance off (to a step of the search).
    expect(waterAhead(open, quay, 0, 3.5, 0, 1, 2.1)).toBeCloseTo(1.5, 6);
    // Thrown inland, or too far from the edge for the fall to reach it: none.
    expect(waterAhead(open, quay, 0, 3.5, 0, -1, 2.1)).toBeNull();
    expect(waterAhead(open, quay, 0, 0, 0, 1, 2.1)).toBeNull();
    // Thrown along the edge: none.
    expect(waterAhead(open, quay, 0, 4.5, 1, 0, 2.1)).toBeNull();
    // A wall between them and the water: none.
    expect(waterAhead((x, z) => z > 4.2 && z < 4.4 && x * 0 === 0, quay, 0, 3.5, 0, 1, 2.1)).toBeNull();
    // Already in it: none.
    expect(waterAhead(open, quay, 0, 6, 0, 1, 2.1)).toBeNull();
  });
});

describe("a fall over the edge", () => {
  it("goes level to the edge, drops to the water, plunges, floats bobbing, then sinks out of sight", () => {
    const o = planOverboard(0, 2.6, 4, 0, 1, 1);
    expect(o.atEdge).toBeGreaterThan(0);
    expect(o.atEdge).toBeLessThanOrEqual(0.45 + 1e-9);
    expect(o.atWater).toBeCloseTo(o.atEdge + Math.sqrt((2 * 2.6) / 9.81), 9);
    // Level until the edge, then lower each moment until the water.
    expect(overboardAt(o, o.atEdge * 0.5).y).toBe(2.6);
    let last = Infinity;
    for (let t = o.atEdge; t < o.atWater; t += 0.05) {
      const p = overboardAt(o, t);
      expect(p.y).toBeLessThanOrEqual(last);
      expect(p.phase).toBe("falling");
      last = p.y;
    }
    // In the water past the edge, under at the plunge, afloat near the surface, and at last gone deep.
    const inWater = overboardAt(o, o.atWater);
    expect(inWater.z).toBeGreaterThan(QUAY_EDGE);
    expect(inWater.y).toBeCloseTo(SEA_HEIGHT, 6);
    expect(overboardAt(o, o.atWater + 0.35).y).toBeCloseTo(SEA_HEIGHT - PLUNGE_DEEP, 6);
    const afloat = overboardAt(o, o.atWater + 3);
    expect(afloat.phase).toBe("afloat");
    expect(Math.abs(afloat.y - SEA_HEIGHT)).toBeLessThan(0.25);
    const gone = overboardAt(o, o.atWater + 40);
    expect(gone.phase).toBe("gone");
    expect(gone.y).toBeCloseTo(SEA_HEIGHT - GONE_DEEP, 6);
    // Nothing is not a number however far in.
    for (const t of [-1, 0, 1e9, NaN]) for (const v of Object.values(overboardAt(o, t))) if (typeof v === "number") expect(Number.isFinite(v)).toBe(true);
  });

  it("splashes once large where it goes in, and small as it bobs and goes under, each once however the frames fall", () => {
    const o = planOverboard(0, 2.6, 4, 0, 1, 1);
    const all = splashesBetween(o, 100, -1, 60);
    expect(all.filter((s) => s.size === SPLASH_IN)).toHaveLength(1);
    expect(all[0]!.at).toBeCloseTo(100 + o.atWater, 9);
    expect(all.filter((s) => s.size === SPLASH_BOB).length).toBeGreaterThan(2);
    let stepped = 0;
    for (let t = 0; t < 60; t += DT) stepped += splashesBetween(o, 100, t, t + DT).length;
    expect(stepped).toBe(all.length);
  });

  it("is drawn as a ring, a column and drops while it lasts, and as nothing once it is over", () => {
    const m = new Float32Array(16 * PER_SPLASH * 2);
    const d = new Float32Array(4 * PER_SPLASH * 2);
    const big = { x: 1, z: 2, at: 10, size: SPLASH_IN };
    const n = splashInstances([big], 10.2, m, d);
    const kinds = Array.from({ length: n }, (_, i) => d[i * 4]);
    expect(kinds).toContain(RING);
    expect(kinds).toContain(COLUMN);
    expect(kinds).toContain(DROP);
    for (let i = 0; i < n * 16; i++) expect(Number.isFinite(m[i])).toBe(true);
    // A bob's ring throws no column.
    const k2 = splashInstances([{ ...big, size: SPLASH_BOB }], 10.2, m, d);
    expect(Array.from({ length: k2 }, (_, i) => d[i * 4])).not.toContain(COLUMN);
    expect(splashInstances([big], 20, m, d)).toBe(0);
  });
});

describe("a person run into at a sprint at the harbour's edge", () => {
  it("goes over it into the water, lies held in the fall's clip, splashes, cries out, sinks, and is back where their day has them once not drawn", () => {
    const temper = newTemper();
    const react = newReact(null, ACTS);
    const p = person(7, 0, 4);
    const w = world();
    // From behind them (they face +z, the water), toward the water.
    frame(temper, react, [p], at(0, 3.1, 0, 7), w);
    expect(temperState(temper, p.key)).toBe("overboard");
    expect(OVERBOARD).toContain(react.said.at(-1)!.text);
    expect(where(react, p).act).toBe("fall_front");
    run(1.4, temper, react, [p], null, w);
    // Over the edge and in the water.
    const wet = where(react, p);
    expect(wet.z).toBeGreaterThan(QUAY_EDGE);
    expect(wet.wy).toBeLessThan(SEA_HEIGHT + 0.01);
    expect(temper.splashes.some((s) => s.size === SPLASH_IN && s.z > QUAY_EDGE)).toBe(true);
    // Lying still in the clip, where it lies flat.
    run(2, temper, react, [p], null, w);
    const lying = where(react, p);
    expect(lying.held).toBe(true);
    expect(lying.dive).toBeCloseTo(LIE_AT, 6);
    expect(react.said.some((s) => s.key === p.key && IN_WATER.includes(s.text))).toBe(true);
    // Gone under.
    run(20, temper, react, [p], null, w);
    expect(where(react, p).wy).toBeCloseTo(SEA_HEIGHT - GONE_DEEP, 6);
    expect(temperState(temper, p.key)).toBe("overboard");
    // Not drawn for a frame: back as their day has them.
    frame(temper, react, [], null, w);
    expect(temperState(temper, p.key)).toBe("calm");
    expect(nudgeOf(react, p.key, p.yaw, nudge())).toBe(false);
  });

  it("falls on the deck as before where the water is out of the fall's reach, and nothing splashes", () => {
    const temper = newTemper();
    const react = newReact(null, ACTS);
    const p = person(7, 0, 0);
    const w = world();
    frame(temper, react, [p], at(0, -0.9, 0, 7), w);
    expect(temperState(temper, p.key)).toBe("down");
    run(1.5, temper, react, [p], null, w);
    expect(Number.isNaN(where(react, p).wy)).toBe(true);
    expect(where(react, p).z).toBeLessThan(QUAY_EDGE);
    expect(temper.splashes).toHaveLength(0);
    // Thrown inland from the edge: on the deck too.
    const q = person(8, 0, 4.5, { yaw: Math.PI });
    frame(temper, react, [q], at(0, 5.4, 0, -7), w);
    expect(temperState(temper, q.key)).toBe("down");
    // And with no water known at all (in a room), never in.
    const r = person(9, 0, 4);
    frame(temper, react, [r], at(0, 3.1, 0, 7), world(open, null));
    expect(temperState(temper, r.key)).toBe("down");
  });
});

describe("a person walked into at the harbour's edge", () => {
  it("is never left standing over the water: stepped back past the edge, they go in, and those about are scared", () => {
    const temper = newTemper();
    const react = newReact(null, ACTS);
    const p = person(7, 0, 4.8);
    const by = person(22, 3, 2);
    const w = world();
    for (let t = 0; t < 1; t += DT) frame(temper, react, [p, by], at(0, 4.2, 0, 2), w);
    expect(temperState(temper, p.key)).toBe("overboard");
    expect(["scared", "fleeing"]).toContain(temperState(temper, by.key));
    expect(where(react, p).wy).toBeLessThanOrEqual(2.6);
  });

  it("is only stepped back where there is deck behind them", () => {
    const temper = newTemper();
    const react = newReact(null, ACTS);
    const p = person(7, 0, 0);
    for (let t = 0; t < 1; t += DT) frame(temper, react, [p], at(0, -0.6, 0, 2), world());
    expect(temperState(temper, p.key)).not.toBe("overboard");
  });
});

describe("those about a fall into the water", () => {
  it("are scared for a beat, then run from the player and keep out of the water; those far off, inside, seated or in a room are not", () => {
    const temper = newTemper();
    const react = newReact(null, ACTS);
    const p = person(7, 0, 4);
    const near = person(21, 4, 4.2);
    const by = person(22, -3, 1);
    const far = person(23, SCARE_NEAR + 6, 0);
    const inside = person(24, 2, 1, { sheltered: true });
    const seated = person(25, -2, 2, { seated: true });
    const everyone = [p, near, by, far, inside, seated];
    const w = world();
    // The player sprints into the one at the edge from inland.
    const player = at(0, 3.1, 0, 7);
    frame(temper, react, everyone, player, w);
    expect(temperState(temper, p.key)).toBe("overboard");
    for (const q of [near, by]) expect(temperState(temper, q.key)).toBe("scared");
    for (const q of [far, inside, seated]) expect(temperState(temper, q.key)).toBe("calm");
    expect(react.said.some((s) => SCARED.includes(s.text))).toBe(true);
    // The beat: they have not gone anywhere much yet.
    const stood = where(react, near);
    run(SCARE_BEAT[0] * 0.5, temper, react, everyone, at(0, 3.6), w);
    expect(Math.hypot(where(react, near).x - stood.x, where(react, near).z - stood.z)).toBeLessThan(0.5);
    // Then they run, away from the player, and never into the water.
    const still = at(0, 3.6);
    let wetFoot = false;
    for (let t = 0; t < SCARE_BEAT[1] + SCARE_NEAR * SCARE_FAR_BEAT + 0.3; t += DT) frame(temper, react, everyone, still, w);
    for (const q of [near, by]) expect(temperState(temper, q.key)).toBe("fleeing");
    const before = [near, by].map((q) => Math.hypot(where(react, q).x - still.x, where(react, q).z - still.z));
    for (let t = 0; t < 2; t += DT) {
      frame(temper, react, everyone, still, w);
      for (const q of [near, by]) if (isWater(quay, where(react, q).x, where(react, q).z)) wetFoot = true;
    }
    [near, by].forEach((q, i) => expect(Math.hypot(where(react, q).x - still.x, where(react, q).z - still.z)).toBeGreaterThan(before[i]! + 2));
    expect(wetFoot).toBe(false);
  });

  it("are not scared by a fall on the deck inland", () => {
    const temper = newTemper();
    const react = newReact(null, ACTS);
    const p = person(7, 0, 0);
    const by = person(22, 3, 0);
    frame(temper, react, [p, by], at(0, -0.9, 0, 7), world());
    expect(temperState(temper, p.key)).toBe("down");
    expect(temperState(temper, by.key)).toBe("calm");
  });
});

describe("one who dives out of a car's way", () => {
  /** A car at (x, z) coming down -z at 9 m/s, driven by the player. */
  const car = (x: number, z: number): ReactCar => ({ x, z, hx: 0, hz: -1, speed: 9, slip: 0 });
  const driver = (x: number, z: number): ReactPlayer => at(x, z, 0, -9, false);

  it("runs from the player once up, and whoever is about runs too", () => {
    const temper = newTemper();
    const react = newReact(DIVE, ACTS);
    // Inland, on open ground with no water near.
    const p = person(7, 0.4, -20);
    const by = person(22, 5, -21);
    const people = [p, by];
    const w = world(open, () => 0.5);
    const c = car(0, -14);
    frame(temper, react, people, driver(c.x, c.z), w, [c]);
    expect(where(react, p).dive).toBeGreaterThanOrEqual(0);
    frame(temper, react, people, driver(c.x, c.z), w, [c]);
    expect(temperState(temper, p.key)).toBe("diving");
    expect(temperState(temper, by.key)).toBe("scared");
    // The car goes by and off; the diver is up and running from the player, who has stopped further on.
    const stopped = driver(0, -30);
    run(DIVE.seconds + 0.2, temper, react, people, stopped, w);
    expect(temperState(temper, p.key)).toBe("fleeing");
    expect(temperState(temper, by.key)).toBe("fleeing");
    const d0 = Math.hypot(where(react, p).x - stopped.x, where(react, p).z - stopped.z);
    run(1.5, temper, react, people, stopped, w);
    expect(Math.hypot(where(react, p).x - stopped.x, where(react, p).z - stopped.z)).toBeGreaterThan(d0 + 2);
  });

  it("runs after a hop too, where there is no room for a dive, with whoever is about; and a hop that would end in the water goes into it", () => {
    const temper = newTemper();
    // (No dive in the models: they hop.)
    const react = newReact(null, ACTS);
    const p = person(7, 0.4, -20);
    const by = person(22, 5, -21);
    const w = world(open, () => 0.5);
    const c = car(0, -14);
    frame(temper, react, [p, by], driver(c.x, c.z), w, [c]);
    frame(temper, react, [p, by], driver(c.x, c.z), w, [c]);
    expect(temperState(temper, p.key)).toBe("diving");
    expect(temperState(temper, by.key)).toBe("scared");
    run(1.8, temper, react, [p, by], driver(0, -30), w);
    for (const q of [p, by]) expect(temperState(temper, q.key)).toBe("fleeing");
    // At an edge: water past x = 1, on the side they hop to.
    const temper2 = newTemper();
    const react2 = newReact(null, ACTS);
    const w2 = world(open, (x) => (x < 1 ? 2.6 : -3));
    frame(temper2, react2, [p], driver(c.x, c.z), w2, [c]);
    frame(temper2, react2, [p], driver(c.x, c.z), w2, [c]);
    expect(temperState(temper2, p.key)).toBe("overboard");
  });

  it("who leaves for the day in the middle of it is calm, where their day has them, the next time they are drawn", () => {
    const temper = newTemper();
    const react = newReact(DIVE, ACTS);
    const p = person(7, 0.4, -20);
    const by = person(22, 5, -21);
    const w = world(open, () => 0.5);
    const c = car(0, -14);
    frame(temper, react, [p, by], driver(c.x, c.z), w, [c]);
    run(0.5, temper, react, [p, by], driver(0, -60), w);
    expect(temperState(temper, p.key)).toBe("diving");
    // Nobody is drawn for a while; then both are, with nothing near.
    run(1, temper, react, [], driver(0, -60), w);
    run(1.5, temper, react, [p, by], driver(0, -60), w);
    for (const q of [p, by]) {
      expect(temperState(temper, q.key)).toBe("calm");
      expect(Math.hypot(where(react, q).x - q.x, where(react, q).z - q.z)).toBeLessThan(1e-9);
    }
  });

  it("goes over the edge into the water where the dive would end in it", () => {
    const temper = newTemper();
    const react = newReact(DIVE, ACTS);
    // On a pier's end: water past x = 2; a wall at x < -0.6 keeps the dive to the water's side.
    const pier = (x: number, z: number): number => (x < 2 ? 2.6 + 0 * z : -3);
    const wall = (x: number): boolean => x < -0.6;
    const p = person(7, 0, -20);
    const w = world((x) => wall(x), pier);
    const c = car(0, -14);
    frame(temper, react, [p], driver(c.x, c.z), w, [c]);
    frame(temper, react, [p], driver(c.x, c.z), w, [c]);
    expect(temperState(temper, p.key)).toBe("overboard");
    expect(where(react, p).act).toBe("fall_front");
    run(1.5, temper, react, [p], driver(0, -40), w);
    expect(where(react, p).x).toBeGreaterThan(2);
    expect(where(react, p).wy).toBeLessThan(SEA_HEIGHT + 0.01);
    expect(temper.splashes.some((s) => s.size === SPLASH_IN)).toBe(true);
  });
});
