import { describe, expect, it } from "vitest";
import { WALK_SIDE } from "../../src/game.js";
import { awakeCount, createNeedsSide, THOUGHT_SECONDS, waitingLine } from "../../src/game/needs/needsSide.js";
import { DRUNK_VIEW } from "../../src/game/needs/drunkLook.js";
import { THOUGHTS } from "../../src/game/peopleWords.js";
import { ASLEEP, OUTSIDE, SITTING, WASHING } from "../../src/sim/inside/rooms.js";
import { HOUR_TICKS, newNeeds, type Needs } from "../../src/sim/needs/needs.js";
import { newRide } from "../../src/sim/car/rules.js";
import type { WalkState, Walker } from "../../src/sim.js";

type Log = { heard: (string | null)[]; heardDrunk: boolean[]; dark: boolean[]; blur: number[]; prompt: (string | null)[]; growls: number; swallows: number; wet: number[]; shower: boolean[] };

function setup(): { host: never; log: Log; time: { now: number } } {
  const log: Log = { heard: [], heardDrunk: [], dark: [], blur: [], prompt: [], growls: 0, swallows: 0, wet: [], shower: [] };
  const time = { now: 100 };
  const host = {
    base: { hour: 12 }, appliedHour: 12, touchStart: false,
    touchModel: { interactDown: () => undefined, interactUp: () => undefined },
    ambient: { growl: () => log.growls++, swallow: () => log.swallows++, shower: (on: boolean) => log.shower.push(on) },
    hud: {
      setHeard: (l: string | null, drunk?: boolean) => { log.heard.push(l); log.heardDrunk.push(drunk === true); },
      setDark: (d: boolean) => log.dark.push(d),
      setBlur: (px: number) => log.blur.push(px),
      setWet: (w: number) => log.wet.push(w),
      setPrompt: (l: string | null) => log.prompt.push(l),
    },
  };
  return { host: host as never, log, time };
}

function walker(id: number, needs: Needs, phase: number = OUTSIDE): Walker {
  return { id, pos: { x: 0, y: 0, z: 0 }, ride: newRide(), needs, inside: { place: 0, phase, ticks: 0, spot: 0 }, order: { item: -1, ticks: 0 }, key: false } as unknown as Walker;
}
const stateOf = (tick: number, ...ps: Walker[]): WalkState => ({ tick, players: new Map(ps.map((p) => [p.id, p])), cars: [], clockShift: 0, rngSeed: 1, nextEntityId: 9 }) as unknown as WalkState;
const needsAt = (over: Partial<Needs>): Needs => ({ ...newNeeds(), drankAt: 0, ateAt: 0, sleptAt: 0, washedAt: 0, drinksAt: 0, ...over });

describe("the needs' half of a session", () => {
  it("shows a thought as a caption once when a need goes due, and for a few seconds only", () => {
    const { host, log, time } = setup();
    const side = createNeedsSide(host, WALK_SIDE, { clock: () => time.now, reduced: () => false });
    const me = walker(1, needsAt({ drankAt: 0, ateAt: 6 * HOUR_TICKS, sleptAt: 6 * HOUR_TICKS, washedAt: 6 * HOUR_TICKS }));
    const s = stateOf(6 * HOUR_TICKS, me);
    side.afterSync(undefined as never, s, 1, me, null);
    expect(log.heard).toEqual([THOUGHTS.thirst.due[0]]);
    time.now += 1;
    side.afterSync(undefined as never, s, 1, me, null);
    expect(log.heard).toHaveLength(2);
    expect(new Set(log.heard).size).toBe(1);
    time.now += THOUGHT_SECONDS;
    side.afterSync(undefined as never, s, 1, me, null);
    expect(log.heard).toHaveLength(2);
  });
  it("hands a thought said at 4 drinks to the HUD as drunk (slurred there, after translation)", () => {
    const { host, log, time } = setup();
    const side = createNeedsSide(host, WALK_SIDE, { clock: () => time.now, reduced: () => false });
    const me = walker(1, needsAt({ drankAt: 0, ateAt: 6 * HOUR_TICKS, sleptAt: 6 * HOUR_TICKS, washedAt: 6 * HOUR_TICKS, drinks: 9, drinksAt: 6 * HOUR_TICKS }));
    side.afterSync(undefined as never, stateOf(6 * HOUR_TICKS, me), 1, me, null);
    expect(log.heard[0]).toBe(THOUGHTS.thirst.due[0]);
    expect(log.heardDrunk[0]).toBe(true);
  });
  it("takes a voiced thought's place through the one function", () => {
    const { host, time } = setup();
    const said: [string, string, boolean][] = [];
    const side = createNeedsSide(host, WALK_SIDE, { clock: () => time.now, say: (id, text, drunk) => said.push([id, text, drunk]) });
    const me = walker(1, needsAt({ drankAt: 0, ateAt: 6 * HOUR_TICKS, sleptAt: 6 * HOUR_TICKS, washedAt: 6 * HOUR_TICKS }));
    side.afterSync(undefined as never, stateOf(6 * HOUR_TICKS, me), 1, me, null);
    expect(said).toEqual([["detective.needs.thirst.due.1", THOUGHTS.thirst.due[0] as string, false]]);
  });
  it("tells the page its blur only when the value changes", () => {
    const { host, log, time } = setup();
    const side = createNeedsSide(host, WALK_SIDE, { clock: () => time.now, reduced: () => false });
    const drunk = walker(1, needsAt({ drinks: 5 }));
    for (let i = 0; i < 20; i++) side.afterSync(undefined as never, stateOf(10, drunk), 1, drunk, null);
    expect(log.blur).toHaveLength(1);
  });
  it("blurs and sways from the drinks, and not when sober", () => {
    const { host, log, time } = setup();
    const side = createNeedsSide(host, WALK_SIDE, { clock: () => time.now, reduced: () => false });
    const sober = walker(1, needsAt({}));
    side.afterSync(undefined as never, stateOf(10, sober), 1, sober, null);
    expect(log.blur.at(-1)).toBe(0);
    expect(Math.abs(DRUNK_VIEW.roll)).toBe(0);
    const drunk = walker(1, needsAt({ drinks: 5 }));
    time.now = 101.3;
    side.afterSync(undefined as never, stateOf(10, drunk), 1, drunk, null);
    expect(log.blur.at(-1)).toBeGreaterThan(0);
    expect(DRUNK_VIEW.roll).not.toBe(0);
    side.dispose();
    expect(Math.abs(DRUNK_VIEW.roll)).toBe(0);
  });
  it("darkens the screen now and then while sleep is due, and never when it is not", () => {
    for (const [slept, wants] of [[0, true], [6 * HOUR_TICKS, false]] as const) {
      const { host, log, time } = setup();
      const side = createNeedsSide(host, WALK_SIDE, { clock: () => time.now, reduced: () => false });
      const me = walker(1, needsAt({ sleptAt: slept, drankAt: 18 * HOUR_TICKS, ateAt: 18 * HOUR_TICKS, washedAt: 18 * HOUR_TICKS }));
      for (let i = 0; i < 400; i++) {
        time.now += 0.5;
        side.afterSync(undefined as never, stateOf(18 * HOUR_TICKS, me), 1, me, null);
      }
      expect(log.dark.includes(true)).toBe(wants);
    }
  });
  it("shows the waiting line while the local player sleeps and others do not, and gives the door's line back after", () => {
    const { host, log, time } = setup();
    const side = createNeedsSide(host, WALK_SIDE, { clock: () => time.now, reduced: () => false });
    const me = walker(1, needsAt({}), ASLEEP);
    const other = walker(2, needsAt({}), OUTSIDE);
    const other2 = walker(3, needsAt({}), SITTING);
    side.afterSync(undefined as never, stateOf(10, me, other, other2), 1, me, null);
    expect(log.prompt.at(-1)).toBe(waitingLine(2));
    expect(waitingLine(2)).toBe("Waiting for players: 2");
    other.inside.phase = ASLEEP;
    other2.inside.phase = ASLEEP;
    side.afterSync(undefined as never, stateOf(11, me, other, other2), 1, me, null);
    expect(log.prompt.at(-1)).toBeNull();
    expect(awakeCount([me, other, other2].map((p) => p))).toBe(0);
  });
  it("counts the awake from the view's whole-game count, not only the players it holds", () => {
    const { host, log, time } = setup();
    const side = createNeedsSide(host, WALK_SIDE, { clock: () => time.now, reduced: () => false });
    const me = walker(1, needsAt({}), ASLEEP);
    side.afterSync(undefined as never, { ...stateOf(10, me), awakeOthers: 3 }, 1, me, null);
    expect(log.prompt.at(-1)).toBe(waitingLine(3));
  });
  it("makes the body's sounds while hungry or thirsty, rarely", () => {
    const { host, log, time } = setup();
    const side = createNeedsSide(host, WALK_SIDE, { clock: () => time.now, reduced: () => false });
    const me = walker(1, needsAt({ ateAt: 0, drankAt: 100 * HOUR_TICKS, sleptAt: 100 * HOUR_TICKS, washedAt: 100 * HOUR_TICKS }));
    for (let i = 0; i < 1200; i++) {
      time.now += 0.5;
      side.afterSync(undefined as never, stateOf(100 * HOUR_TICKS, me), 1, me, null);
    }
    expect(log.growls).toBeGreaterThan(0);
    expect(log.growls).toBeLessThanOrEqual(10);
    expect(log.swallows).toBe(0);
  });
  it("in the shower: water comes over the screen and the hum and the water are heard, never dark; after, it runs off and stops", () => {
    const { host, log, time } = setup();
    const side = createNeedsSide(host, WALK_SIDE, { clock: () => time.now, reduced: () => false });
    const me = walker(1, needsAt({}), WASHING);
    for (let i = 0; i < 60; i++) {
      side.afterSync(undefined as never, stateOf(10 + i, me), 1, me, null);
      time.now += 1 / 60;
    }
    expect(log.dark.filter((d) => d)).toHaveLength(0);
    expect(log.wet.at(-1)).toBeCloseTo(1, 6);
    expect(log.shower.at(-1)).toBe(true);
    const out = walker(1, needsAt({}), OUTSIDE);
    for (let i = 0; i < 120; i++) {
      side.afterSync(undefined as never, stateOf(70 + i, out), 1, out, null);
      time.now += 1 / 60;
    }
    expect(log.wet.at(-1)).toBe(0);
    expect(log.shower.at(-1)).toBe(false);
  });
});
