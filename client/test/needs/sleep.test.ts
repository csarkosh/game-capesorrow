import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { PLAYER_HALF } from "@csarkosh/engine/sim/constants";
import { addPlayer } from "@csarkosh/engine/sim/tick";
import { WALK } from "../../src/net.js";
import { WALK_RULES, type Walker, type WalkWorld } from "../../src/sim.js";
import { newCar } from "../../src/sim/car/start.js";
import { INTERACT_BIT } from "../../src/sim/car/tuning.js";
import { fromRoom, insideRooms, INSIDE, ASLEEP, type InsideRoom } from "../../src/sim/inside/rooms.js";
import { insidePut } from "../../src/sim/inside/rules.js";
import { HOUR_TICKS, drinksNow, hoursAt, levelOf } from "../../src/sim/needs/needs.js";
import { needsMove, skipToMorning } from "../../src/sim/needs/rules.js";
import { spotsOf } from "../../src/sim/needs/spots.js";
import { clockHour, stepClock, startClock } from "../../src/game/dayClock.js";
import { worldFor } from "../townWorld/world.js";
import { GAME_SEEDS } from "../inside/seeds.js";

const seed = GAME_SEEDS[0] as number;
const H = HOUR_TICKS;

function fresh(baseHour: number, tick = 0, baseTick = 0): WalkWorld {
  const w = worldFor(seed);
  w.state = { tick, players: new Map(), nextEntityId: 1, clockShift: 0, rngSeed: seed | 0, cars: [newCar(seed, 1)] };
  w.clockBase = { hour: baseHour, tick: baseTick, shift: 0 };
  return w;
}
const lodging = (): InsideRoom => insideRooms(seed).find((r) => r.name === "lodging") as InsideRoom;
const hour = (w: WalkWorld): number => hoursAt(w.clockBase, w.state.tick, w.state.clockShift) % 24;
const press = (w: WalkWorld, p: Walker): void => void WALK.pressed(w, p, INTERACT_BIT);

/** A player in the lodging lobby, put to bed. */
function inBed(w: WalkWorld): Walker {
  const r = lodging();
  const p = addPlayer(w, WALK_RULES);
  insidePut(w, p, r.id);
  const bed = spotsOf(r).find((s) => s.kind === "bed") as ReturnType<typeof spotsOf>[number];
  const at = fromRoom(r, r.s0 + bed.s, bed.d);
  p.pos = { x: at.x, y: bed.y + PLAYER_HALF.y, z: at.z };
  press(w, p);
  expect(p.inside.phase).toBe(ASLEEP);
  return p;
}
const host = (w: WalkWorld): void => WALK_RULES.hostStep(w, new Map());

describe("skipToMorning", () => {
  it("is the ticks to the next 07:00", () => {
    expect(skipToMorning(23.5)).toBe(7.5 * H);
    expect(skipToMorning(6.99)).toBe(Math.round(0.01 * H));
    expect(skipToMorning(7)).toBe(0);
    expect(skipToMorning(0)).toBe(7 * H);
    expect(skipToMorning(12)).toBe(19 * H);
  });
});

describe("the night's jump", () => {
  it("one player asleep: the clock jumps to 07:00, eight hours of drinks worn off, up beside the bed", () => {
    const w = fresh(22, 5);
    const p = inBed(w);
    p.needs.drinks = 12;
    p.needs.drinksAt = 5;
    host(w);
    expect(w.state.clockShift).toBe(skipToMorning(22 + 5 / H));
    expect(Math.abs(hour(w) - 7)).toBeLessThan(1 / H);
    expect(drinksNow(p.needs, w.state.tick)).toBe(4);
    expect(p.inside.phase).toBe(INSIDE);
    expect(p.inside.spot).toBe(0);
    expect(levelOf(p.needs, "sleep", w.state.tick)).toBe(0);
  });

  it("two players, one asleep: nothing moves until the second sleeps", () => {
    const w = fresh(22);
    const a = inBed(w);
    const b = addPlayer(w, WALK_RULES);
    insidePut(w, b, lodging().id);
    host(w);
    expect(w.state.clockShift).toBe(0);
    expect(a.inside.phase).toBe(ASLEEP);
    // The bed holds any number: the second player's own press at the same bed puts them to sleep too.
    b.pos = { ...a.pos };
    press(w, b);
    expect(b.inside.phase).toBe(ASLEEP);
    host(w);
    expect(w.state.clockShift).toBe(skipToMorning(22 + w.state.tick / H));
    expect(a.inside.phase).toBe(INSIDE);
    expect(b.inside.phase).toBe(INSIDE);
  });

  it("a console base set late: the sim's hour is the shown hour, and the jump lands on 07:00 in both", () => {
    const w = fresh(9, 50000, 50000);
    expect(hoursAt(w.clockBase, 50000, 0)).toBe(9);
    // the game's side keeps the dayClock's record on the world, as walkSide does each frame
    const step = stepClock(startClock(22), 9, 50000, 22, 0);
    w.clockBase = { hour: step.clock.baseHour, tick: step.clock.baseTick, shift: step.clock.baseShift };
    expect(clockHour(step.clock, 50000, 0)).toBeCloseTo(9, 9);
    inBed(w);
    w.state.tick += 3 * H;
    host(w);
    expect(Math.abs(hour(w) - 7)).toBeLessThan(1 / H);
    expect(clockHour(step.clock, w.state.tick, w.state.clockShift)).toBeCloseTo(7, 6);
    expect(clockHour(step.clock, w.state.tick, w.state.clockShift)).toBeCloseTo(hour(w), 6);
  });

  it("one asleep, the other leaves: the jump happens", () => {
    const w = fresh(23.5);
    const a = inBed(w);
    const b = addPlayer(w, WALK_RULES);
    insidePut(w, b, lodging().id);
    host(w);
    expect(w.state.clockShift).toBe(0);
    w.state.players.delete(b.id);
    host(w);
    expect(w.state.clockShift).toBe(7.5 * H);
    expect(a.inside.phase).toBe(INSIDE);
  });

  it("no players: nothing", () => {
    const w = fresh(3);
    host(w);
    expect(w.state.clockShift).toBe(0);
  });

  it("getting up early (press or move): sleep met, drinks unchanged, no jump", () => {
    for (const how of ["press", "move"]) {
      const w = fresh(22, 100);
      const a = inBed(w);
      const b = addPlayer(w, WALK_RULES);
      insidePut(w, b, lodging().id);
      a.needs.sleptAt = 0;
      a.needs.drinks = 4;
      a.needs.drinksAt = 100;
      if (how === "press") press(w, a);
      else expect(needsMove(w, a, { seq: 1, moveX: 1, moveZ: 0, yaw: 0, pitch: 0, buttons: 0 })).toBe(true);
      expect(a.inside.phase).toBe(INSIDE);
      expect(a.needs.sleptAt).toBe(100);
      expect(drinksNow(a.needs, 100)).toBe(4);
      host(w);
      expect(w.state.clockShift).toBe(0);
    }
  });
});
