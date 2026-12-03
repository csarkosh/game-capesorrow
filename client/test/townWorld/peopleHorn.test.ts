import { describe, expect, it } from "vitest";
import { HONKED } from "../../src/game/peopleWords.js";
import { COVER_CLIPS, COVER_HELD_CLIPS } from "../../src/game/town/peopleParts.js";
import {
  HORN_AGAIN, HORN_CONE, HORN_COVER_AFTER, HORN_HEARD, HORN_LOOK, HORN_NEAR, coverOf, hornHolds, hornLooks, inFront, newHorn, stepHorn, type HornCar, type HornSet,
} from "../../src/game/town/peopleHorn.js";
import { mindOf, newReact, nudgeOf, stepReact, type Nudge, type ReactPlayer, type ReactSet, type Seen } from "../../src/game/town/peopleReact.js";
import { newTemper, provoke, stepTemper, temperState, type TemperSet } from "../../src/game/town/peopleTemper.js";
import { CAR_LENGTH } from "../../src/sim/car/tuning.js";

const DT = 1 / 60;
const NOSE = CAR_LENGTH / 2;
const open = (): boolean => false;
const world = { blocked: open, run: null, contact: null };
const player: ReactPlayer = { x: 0, y: 0, z: -3, vx: 0, vz: 0, onFoot: true };
/** A car at the origin heading +z, honking or not. */
const car = (horn: boolean, over: Partial<HornCar> = {}): HornCar => ({ id: 1, x: 0, y: 0, z: 0, hx: 0, hz: 1, horn, ...over });
const person = (key: number, x: number, z: number, over: Partial<Seen> = {}): Seen => ({ key, x, y: 0, z, yaw: 0, scale: 1, walking: false, seated: false, sheltered: false, partner: -1, venue: "street", ...over });
const nudge = (): Nudge => ({ dx: 0, dy: 0, dz: 0, yaw: 0, lx: 1, lz: 0, lean: 0, dive: -1, act: "dive", run: false });

type Rig = { react: ReactSet; temper: TemperSet; horn: HornSet };
const rig = (): Rig => ({ react: newReact(), temper: newTemper(), horn: newHorn() });

/** Runs the town's order for `seconds`: the temper, the reactions, then the horn. */
function run(r: Rig, seconds: number, people: () => Seen[], cars: () => HornCar[], p: ReactPlayer | null = player): void {
  const n = Math.round(seconds / DT);
  for (let i = 0; i < n; i++) {
    const list = people();
    stepTemper(r.temper, r.react, list, p, DT, world);
    stepReact(r.react, list, [], p, DT, 12, open);
    stepHorn(r.horn, r.react, r.temper, list, cars(), p, DT);
  }
}

/** Where the nose is, and a person `d` metres from it along a way `deg` off the heading (+z), to the right (+x). */
const fromNose = (d: number, deg: number): { x: number; z: number } => ({ x: d * Math.sin((deg * Math.PI) / 180), z: NOSE + d * Math.cos((deg * Math.PI) / 180) });

describe("who a horn is pointed at", () => {
  it("is a person within the reach of the nose, ahead of it, inside the cone", () => {
    const c = car(true);
    expect(inFront(c, 0, 1, 0, NOSE + 5)).toBe(true);
    expect(inFront(c, 0, 1, 0, NOSE + HORN_NEAR + 0.5)).toBe(false);
    expect(inFront(c, 0, 1, 0, -NOSE - 5)).toBe(false);
    const inside = fromNose(5, 30), outside = fromNose(5, 60);
    expect(inFront(c, 0, 1, inside.x, inside.z)).toBe(true);
    expect(inFront(c, 0, 1, outside.x, outside.z)).toBe(false);
    expect(HORN_CONE).toBeCloseTo(Math.cos((35 * Math.PI) / 180), 12);
  });
});

describe("a horn heard on the street", () => {
  it("turns a stander 15 m to the side to face the car while it sounds, and lets them go `HORN_LOOK` after it stops", () => {
    const r = rig();
    const p = person(1, 15, 0);
    run(r, 0.6, () => [p], () => [car(true)]);
    expect(hornLooks(r.horn, 1)).toBe(true);
    const n = nudge();
    expect(nudgeOf(r.react, 1, 0, n)).toBe(true);
    // The car is at -x of them: facing it from yaw 0 is a quarter turn to the left.
    expect(n.yaw).toBeCloseTo(-Math.PI / 2, 2);
    // Still looking just short of `HORN_LOOK` after the horn stops, and not a moment past it.
    run(r, HORN_LOOK - 0.2, () => [p], () => [car(false)]);
    expect(hornLooks(r.horn, 1)).toBe(true);
    run(r, 0.3, () => [p], () => [car(false)]);
    expect(hornLooks(r.horn, 1)).toBe(false);
    // And they turn back to what they were doing.
    run(r, 0.6, () => [p], () => [car(false)]);
    const back = nudge();
    nudgeOf(r.react, 1, 0, back);
    expect(Math.abs(back.yaw)).toBeLessThan(0.01);
    expect(coverOf(r.horn, 1)).toBe(0);
    expect(temperState(r.temper, 1)).toBe("calm");
  });

  it("does not turn one 40 m away, past `HORN_HEARD`, or one on another level", () => {
    expect(HORN_HEARD).toBe(28);
    const r = rig();
    const far = person(1, 0, 40), high = person(2, 10, 0, { y: 6 });
    run(r, 0.5, () => [far, high], () => [car(true)]);
    for (const key of [1, 2]) {
      expect(hornLooks(r.horn, key)).toBe(false);
      expect(r.react.minds.get(key)).toBeUndefined();
    }
  });

  it("holds a walker where they are while it sounds, stood facing the car, and lets them walk home to their path after", () => {
    const r = rig();
    // A walker whose schedule has them going along x at 1.4 m/s, 12 m off to the side.
    let t = 0;
    const walker = (): Seen => person(1, 12 + 1.4 * t, 0, { walking: true });
    const people = (): Seen[] => {
      t += DT;
      return [walker()];
    };
    run(r, 0.5, people, () => [car(true)]);
    expect(hornHolds(r.horn, 1)).toBe(true);
    const m = mindOf(r.react, 1);
    const where = (): number => walker().x + m.ox;
    const held = where();
    run(r, 1, people, () => [car(true)]);
    expect(where()).toBeCloseTo(held, 6);
    run(r, HORN_LOOK - 0.3, people, () => [car(false)]);
    expect(hornHolds(r.horn, 1)).toBe(true);
    expect(where()).toBeCloseTo(held, 6);
    run(r, 0.5, people, () => [car(false)]);
    expect(hornHolds(r.horn, 1)).toBe(false);
    // On their way back to their path, and then on it.
    expect(m.home).toBe(true);
    run(r, 8, people, () => [car(false)]);
    expect(Math.hypot(m.ox, m.oz)).toBeLessThan(1e-6);
    expect(m.home).toBe(false);
  });

  it("does nothing for a car that does not honk, for one seated, or for one in a room", () => {
    const r = rig();
    run(r, 1, () => [person(1, 0, NOSE + 5), person(2, 0, NOSE + 5, { seated: true }), person(3, 0, NOSE + 5, { sheltered: true })], () => [car(true)].map((c) => ({ ...c, horn: false })));
    expect(r.horn.people.size).toBe(0);
    expect(r.react.minds.size).toBe(0);
    run(r, 1, () => [person(2, 0, NOSE + 5, { seated: true }), person(3, 0, NOSE + 5, { sheltered: true })], () => [car(true)]);
    expect(r.horn.people.size).toBe(0);
    expect(r.react.minds.size).toBe(0);
    expect(temperState(r.temper, 2)).toBe("calm");
  });
});

describe("a horn sounded in a person's face", () => {
  it("has them cover their ears while it sounds, and put their hands down within a second of its end", () => {
    const r = rig();
    const p = person(1, 0, NOSE + 5);
    run(r, 0.6, () => [p], () => [car(true)]);
    expect(coverOf(r.horn, 1)).toBeGreaterThan(0.9);
    // Kept up a moment after it stops, and down a second after.
    run(r, HORN_COVER_AFTER - 0.1, () => [p], () => [car(false)]);
    expect(coverOf(r.horn, 1)).toBeGreaterThan(0.9);
    run(r, 1.1 - HORN_COVER_AFTER, () => [p], () => [car(false)]);
    expect(coverOf(r.horn, 1)).toBe(0);
    // Both hands; and for one who holds something in the right, the left alone.
    expect(COVER_CLIPS[0]).toBe("cover");
    expect(COVER_HELD_CLIPS[0]).toBe("cover_left");
  });

  it("makes them angry at the player once, with a line of `HONKED`, and not again within `HORN_AGAIN`", () => {
    const r = rig();
    const p = person(1, 0, NOSE + 5);
    run(r, 0.3, () => [p], () => [car(true)]);
    expect(temperState(r.temper, 1)).toBe("angry");
    expect(r.react.said).toHaveLength(1);
    expect(HONKED).toContain(r.react.said[0]?.text);
    expect(r.react.said[0]?.kind).toBe("angry");
    // The hand stays up while they are angry and the horn sounds.
    expect(coverOf(r.horn, 1)).toBeGreaterThan(0.9);
    run(r, 0.4, () => [p], () => [car(false)]);
    // Another honk while they stay angry says nothing new in their name.
    const said = r.react.said[0]?.text;
    run(r, 0.3, () => [p], () => [car(true)]);
    expect(r.react.said[0]?.text).toBe(said);
    // Calmed (a fresh temper: the horn's own memory stays), a honk within `HORN_AGAIN` of the first does not anger them again, one after it does.
    run(r, 0.5, () => [p], () => [car(false)]);
    r.temper = newTemper();
    run(r, 0.1, () => [p], () => [car(true)]);
    expect(temperState(r.temper, 1)).toBe("calm");
    run(r, 0.1, () => [p], () => [car(false)]);
    run(r, HORN_AGAIN, () => [p], () => [car(false)]);
    r.temper = newTemper();
    run(r, 0.1, () => [p], () => [car(true)]);
    expect(temperState(r.temper, 1)).toBe("angry");
  });

  it("makes angry nobody behind the car or 60 degrees off its heading: they only look", () => {
    const r = rig();
    const off = fromNose(5, 60);
    const people = (): Seen[] => [person(1, 0, -NOSE - 5), person(2, off.x, off.z), person(3, -off.x, off.z)];
    run(r, 0.6, people, () => [car(true)]);
    for (const key of [1, 2, 3]) {
      expect(hornLooks(r.horn, key)).toBe(true);
      expect(coverOf(r.horn, key)).toBe(0);
      expect(temperState(r.temper, key)).toBe("calm");
    }
    expect(r.react.said).toHaveLength(0);
  });

  it("angers one who walks into the cone while the horn is already sounding, once, at the moment they are in it", () => {
    const r = rig();
    let z = NOSE + 30;
    const people = (): Seen[] => [person(1, 0, z)];
    run(r, 2, people, () => [car(true)]);
    expect(temperState(r.temper, 1)).toBe("calm");
    z = NOSE + 5;
    run(r, 0.3, people, () => [car(true)]);
    expect(coverOf(r.horn, 1)).toBeGreaterThan(0.9);
    expect(temperState(r.temper, 1)).toBe("angry");
    expect(r.react.said).toHaveLength(1);
    expect(HONKED).toContain(r.react.said[0]?.text);
  });

  it("angers one held in the cone through a ten second blast exactly once, with exactly one line", () => {
    const r = rig();
    const p = person(1, 0, NOSE + 5);
    run(r, 10, () => [p], () => [car(true)]);
    expect(temperState(r.temper, 1)).toBe("angry");
    expect(r.react.said.filter((s) => s.key === 1)).toHaveLength(1);
  });

  it("angers whoever is with a person the horn angers, though they stand outside the cone", () => {
    const r = rig();
    const away = fromNose(5, 80);
    const people = (): Seen[] => [
      person(1, 0, NOSE + 5, { partner: 2 }),
      person(2, away.x, away.z, { partner: 1 }),
      person(4, 20, 20),
    ];
    run(r, 0.3, people, () => [car(true)]);
    expect(temperState(r.temper, 1)).toBe("angry");
    expect(temperState(r.temper, 2)).toBe("angry");
    expect(temperState(r.temper, 4)).toBe("calm");
    expect(r.react.said.filter((s) => s.key === 1)).toHaveLength(1);
    expect(r.react.said.filter((s) => s.key === 2).length).toBeLessThanOrEqual(1);
  });

  it("leaves alone one who is diving, hopping, running or already angry, and angers nobody with no player to be angry at", () => {
    const r = rig();
    const people = (): Seen[] => [person(1, 0, NOSE + 5), person(2, 1, NOSE + 5), person(3, -1, NOSE + 5), person(4, 2, NOSE + 5), person(5, -2, NOSE + 5)];
    mindOf(r.react, 1).dive = 0.2;
    const hop = mindOf(r.react, 2);
    hop.dur = 0.3;
    hop.hop = 0.2;
    mindOf(r.react, 3).run = true;
    provoke(r.temper, r.react, people(), person(4, 2, NOSE + 5));
    const saying = r.react.said.length;
    stepHorn(r.horn, r.react, r.temper, people(), [car(true)], player, DT);
    for (const key of [1, 2, 3, 4]) {
      expect(hornLooks(r.horn, key)).toBe(false);
      expect(coverOf(r.horn, key)).toBe(0);
    }
    // (Person 5 is not left alone: they are the one this was run for.)
    expect(r.react.said.filter((s) => s.key !== 5).length).toBe(saying);
    expect(temperState(r.temper, 1)).toBe("calm");
    // With no player they look and cover but are not angry.
    stepHorn(r.horn, r.react, r.temper, [person(6, -3, NOSE + 5)], [car(true, { id: 2 })], null, DT);
    expect(hornLooks(r.horn, 6)).toBe(true);
    expect(temperState(r.temper, 6)).toBe("calm");
  });

  it("sets no dive, no hop and no jump, so nobody near is scared into running", () => {
    const r = rig();
    const people = (): Seen[] => [person(1, 0, NOSE + 5), person(2, 3, NOSE + 6), person(3, 15, 0), person(4, 12, 3, { walking: true })];
    run(r, 3, people, () => [car(true)]);
    run(r, 5, people, () => [car(false)]);
    for (const [, m] of r.react.minds) {
      expect(m.dive).toBe(-1);
      expect(m.hop).toBe(0);
      expect(m.leapt).toBe(-1e9);
    }
    for (const key of [1, 2, 3, 4]) expect(["calm", "angry"]).toContain(temperState(r.temper, key));
  });

  it("counts a car parked and honking as one that moves, and a pose's horn as the car's own", () => {
    const r = rig();
    run(r, 0.4, () => [person(1, 0, NOSE + 5)], () => [car(true, { id: 9 })]);
    expect(temperState(r.temper, 1)).toBe("angry");
  });
});
