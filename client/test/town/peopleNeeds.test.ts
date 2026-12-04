import { describe, expect, it } from "vitest";
import { DRUNK_REMARKS, HUNGER_REMARKS, SLEEP_REMARKS, SMELL_DUE_REMARKS, SMELL_STRONG_REMARKS, THIRST_REMARKS } from "../../src/game/peopleWords.js";
import { NOSE_NEAR, noseOf, stepNeeds, type NeedsPlayer } from "../../src/game/town/peopleNeeds.js";
import { GREET_AGAIN, mindOf, newReact, nudgeOf, say, stepReact, type Nudge, type ReactSet, type Seen } from "../../src/game/town/peopleReact.js";
import { COVER_CLIPS, NOSE_CLIPS } from "../../src/game/town/peopleParts.js";

const DT = 1 / 30;
const person = (key: number, x: number, z: number, over: Partial<Seen> = {}): Seen => ({ key, x, y: 0, z, yaw: 0, scale: 1, walking: false, seated: false, sheltered: false, partner: -1, venue: "street", ...over });
const player = (x: number, z: number, over: Partial<NeedsPlayer> = {}): NeedsPlayer => ({ x, y: 0, z, smell: 0, drunk: 0, hunger: 0, thirst: 0, sleep: 0, place: 0, ...over });
const nudge = (): Nudge => ({ dx: 0, dy: 0, dz: 0, yaw: 0, lx: 1, lz: 0, lean: 0, dive: -1, act: "dive", run: false });

/** Runs `seconds` of frames; the set's clock is moved by `stepReact`, as the screen does each frame. */
function run(set: ReactSet, people: readonly Seen[], players: readonly NeedsPlayer[], seconds: number, here = 0): void {
  for (let t = 0; t < seconds; t += DT) {
    stepReact(set, people, [], null, DT, 12, () => false);
    stepNeeds(set, people, players, DT, 12, here, () => false);
  }
}
const offset = (set: ReactSet, key: number): number => {
  const n = nudge();
  return nudgeOf(set, key, 0, n) ? Math.hypot(n.dx, n.dz) : 0;
};
const said = (set: ReactSet): string[] => set.said.map((s) => s.text);

describe("the town notices a smell", () => {
  it("holds a nose and leans away within 2 m of a player who smells, and does nothing at 3 m", () => {
    const set = newReact();
    run(set, [person(1, 0, 1.5), person(2, 0, 3)], [player(0, 0, { smell: 1 })], 1.2);
    expect(noseOf(1)).toBeGreaterThan(0.9);
    expect(noseOf(2)).toBe(0);
    const m = set.minds.get(1);
    expect(m).toBeDefined();
    // Away from the player (+z), a small lean.
    expect((m as { tz: number }).tz).toBeGreaterThan(0.1);
    expect(set.minds.get(2)?.dur ?? 0).toBe(0);
    expect(NOSE_NEAR).toBeLessThan(3);
    expect(NOSE_NEAR).toBeGreaterThan(1.5);
  });

  it("lets the hand down once the player is gone", () => {
    const set = newReact();
    const ps = [player(0, 0, { smell: 1 })];
    run(set, [person(1, 0, 1.5)], ps, 1);
    expect(noseOf(1)).toBeGreaterThan(0.9);
    ps[0] = player(50, 50, { smell: 1 });
    run(set, [person(1, 0, 1.5)], ps, 3);
    expect(noseOf(1)).toBe(0);
  });

  it("steps back further at a strong smell than at one that is due", () => {
    const due = newReact();
    run(due, [person(1, 0, 1.5)], [player(0, 0, { smell: 1 })], 1);
    const strong = newReact();
    run(strong, [person(1, 0, 1.5)], [player(0, 0, { smell: 2 })], 1);
    expect(offset(strong, 1)).toBeGreaterThan(offset(due, 1) + 0.2);
  });

  it("says a line from the smell tables, strong ones in place of a greeting, and not at 3 m or more of a clean player", () => {
    const due = newReact();
    const crowd = Array.from({ length: 12 }, (_, i) => person(i + 1, 0.2 * i, 2.5));
    run(due, crowd, [player(0, 0, { smell: 1 })], 1);
    expect(due.said.length).toBeGreaterThan(0);
    for (const t of said(due)) expect(SMELL_DUE_REMARKS).toContain(t);
    const strong = newReact();
    run(strong, crowd, [player(0, 0, { smell: 2 })], 1);
    for (const t of said(strong)) expect(SMELL_STRONG_REMARKS).toContain(t);
    const clean = newReact();
    run(clean, crowd, [player(0, 0)], 2);
    expect(clean.said.length).toBe(0);
    expect(noseOf(1)).toBe(0);
  });

  it("a greeting just said to a player who stinks becomes a remark, and one said to a player who only smells a little stays", () => {
    for (const [smell, becomes] of [[2, true], [1, false]] as const) {
      const set = newReact();
      const p = person(7, 0, 2.2);
      // (A greeting the screen has just said, at this frame.)
      set.clock = 100;
      const m = mindOf(set, 7);
      m.greeted = set.clock;
      set.lastGreeting = set.clock;
      say(set, p, "Hey there, detective.", "greeting");
      stepNeeds(set, [p], [player(0, 0, { smell })], 0, 12, 0, () => false);
      expect(said(set).includes("Hey there, detective."), `smell ${smell}`).toBe(!becomes);
      if (becomes) expect(SMELL_STRONG_REMARKS).toContain(said(set)[0]);
    }
  });
});

describe("the other needs", () => {
  it("gives drunk 1 a line from the drunk table and a step of room", () => {
    const set = newReact();
    const crowd = Array.from({ length: 12 }, (_, i) => person(i + 1, 0.2 * i, 1.8));
    run(set, crowd, [player(0, 0, { drunk: 1 })], 1);
    expect(set.said.length).toBeGreaterThan(0);
    for (const t of said(set)) expect(DRUNK_REMARKS).toContain(t);
    expect(offset(set, 1)).toBeGreaterThan(0.1);
    expect(noseOf(1)).toBe(0);
  });

  it("gives strong hunger, thirst and sleep their own tables, and a due one nothing", () => {
    const crowd = Array.from({ length: 12 }, (_, i) => person(i + 1, 0.2 * i, 2.5));
    for (const [need, table] of [["hunger", HUNGER_REMARKS], ["thirst", THIRST_REMARKS], ["sleep", SLEEP_REMARKS]] as const) {
      const set = newReact();
      run(set, crowd, [player(0, 0, { [need]: 2 })], 1);
      expect(set.said.length, need).toBeGreaterThan(0);
      for (const t of said(set)) expect(table, need).toContain(t);
      const due = newReact();
      run(due, crowd, [player(0, 0, { [need]: 1 })], 2);
      expect(due.said.length, need).toBe(0);
    }
  });

  it("says a line to a person no more often than the greeting's limit", () => {
    const set = newReact();
    const crowd = Array.from({ length: 12 }, (_, i) => person(i + 1, 0.2 * i, 2.5));
    const ps = [player(0, 0, { hunger: 2 })];
    const counts = new Map<number, number>();
    let before = new Map<number, string>();
    const frames = Math.round((GREET_AGAIN - 5) / DT);
    for (let i = 0; i < frames; i++) {
      stepReact(set, crowd, [], null, DT, 12, () => false);
      stepNeeds(set, crowd, ps, DT, 12, 0, () => false);
      for (const s of set.said) if (before.get(s.key) !== s.text + s.age.toFixed(1) && s.age === 0) counts.set(s.key, (counts.get(s.key) ?? 0) + 1);
      before = new Map(set.said.map((s) => [s.key, s.text + s.age.toFixed(1)]));
    }
    expect(counts.size).toBeGreaterThan(0);
    for (const n of counts.values()) expect(n).toBeLessThanOrEqual(1);
  });
});

describe("whom the people answer", () => {
  it("does not answer a player in another place", () => {
    const set = newReact();
    const crowd = [person(1, 0, 1.5), person(2, 0.3, 1.5)];
    run(set, crowd, [player(0, 0, { smell: 2, drunk: 2, hunger: 2, place: 3 })], 2, 0);
    expect(set.said.length).toBe(0);
    expect(noseOf(1)).toBe(0);
    expect(offset(set, 1)).toBe(0);
  });

  it("does not answer a player in the street from a room that is drawn (the reverse)", () => {
    const set = newReact();
    run(set, [person(1, 0, 1.5, { sheltered: true, fixed: true })], [player(0, 0, { smell: 2, place: 0 })], 2, 3);
    expect(set.said.length).toBe(0);
    expect(noseOf(1)).toBe(0);
    expect(offset(set, 1)).toBe(0);
  });

  it("leaves alone one the temper says is not calm: no step, no nose, no word over their curse", () => {
    const set = newReact();
    const p = person(1, 0, 1.5);
    set.clock = 50;
    say(set, p, "Watch it!", "angry");
    for (let t = 0; t < 2; t += DT) {
      set.clock += DT;
      stepNeeds(set, [p], [player(0, 0, { smell: 2 })], DT, 12, 0, () => false, (k) => k === 1);
    }
    expect(said(set)).toEqual(["Watch it!"]);
    expect(noseOf(1)).toBe(0);
    expect(offset(set, 1)).toBe(0);
  });

  it("answers the most pressing player in reach: a smelly one beyond a hungry one still gets the nose, the step and the smell's word", () => {
    const set = newReact();
    const crowd = Array.from({ length: 12 }, (_, i) => person(i + 1, 0.2 * i, 1.9));
    // A hungry-only player stands nearer (1.4 m) than the smelly one (1.9 m).
    const both = [player(0, 0.5, { hunger: 2 }), player(0, 0, { smell: 2 })];
    run(set, crowd, both, 0.25);
    expect(noseOf(1)).toBeGreaterThan(0.5);
    run(set, crowd, both, 1);
    expect(offset(set, 1)).toBeGreaterThan(0.5);
    expect(set.said.length).toBeGreaterThan(0);
    for (const t of said(set)) expect(SMELL_STRONG_REMARKS).toContain(t);
  });

  it("does not answer through a wall: one in a building says nothing to the street", () => {
    const set = newReact();
    run(set, [person(1, 0, 1.5, { sheltered: true })], [player(0, 0, { smell: 2 })], 2);
    expect(set.said.length).toBe(0);
    expect(noseOf(1)).toBe(0);
  });

  it("answers only those near the smelly one of two players", () => {
    const set = newReact();
    const near = person(1, 0, 1.5);
    const far = person(2, 40, 1.5);
    run(set, [near, far], [player(0, 0, { smell: 1 }), player(40, 20)], 1.2);
    expect(noseOf(1)).toBeGreaterThan(0.9);
    expect(noseOf(2)).toBe(0);
    // And a person beside the clean one is untouched even though a smelly player is in the world.
    const both = newReact();
    run(both, [person(3, 40, 1.5)], [player(0, 0, { smell: 1 }), player(40, 0)], 1.2);
    expect(noseOf(3)).toBe(0);
  });

  it("does nothing when no player is in any need", () => {
    const set = newReact();
    run(set, [person(1, 0, 1)], [player(0, 0, { hunger: 1, thirst: 1, sleep: 1 })], 2);
    expect(set.minds.size).toBe(0);
    expect(set.said.length).toBe(0);
  });

  it("leaves one who is seated where they sit, though they hold their nose", () => {
    const set = newReact();
    run(set, [person(1, 0, 1.5, { seated: true })], [player(0, 0, { smell: 2 })], 1.2);
    expect(noseOf(1)).toBeGreaterThan(0.9);
    expect(offset(set, 1)).toBe(0);
  });
});

describe("the clips", () => {
  it("falls back to the call clip where a model has no nose clip", () => {
    expect(NOSE_CLIPS).toEqual(["nose", "call"]);
    expect(COVER_CLIPS[0]).toBe("cover");
  });
});
