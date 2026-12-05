import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { timeLimit } from "@csarkosh/engine/testing/timeLimit";
import { PLAYER_HALF } from "@csarkosh/engine/sim/constants";
import type { InputCommand } from "@csarkosh/engine/sim/core";
import { WALK_SIDE } from "../../src/game.js";
import { createCheckInSide } from "../../src/game/checkIn/checkInSide.js";
import { clerkPoint, DESK_LEAVE_M } from "../../src/game/checkIn/deskTalk.js";
import { KEYS_PEAK, KEYS_SECONDS, keySound } from "../../src/game/checkIn/keySound.js";
import { SIDE_SAID } from "../../src/game/town/speech.js";
import { CLERK_ENJOY, CLERK_HELLO, DETECTIVE_RESERVATION } from "../../src/game/words.js";
import type { WalkState, Walker } from "../../src/sim.js";
import { newRide } from "../../src/sim/car/rules.js";
import { INTERACT_BIT } from "../../src/sim/car/tuning.js";
import { fromRoom, INSIDE, OUTSIDE, roomOf, type Inside, type InsideRoom } from "../../src/sim/inside/rooms.js";
import { newNeeds } from "../../src/sim/needs/needs.js";
import { FakeContext, FakeNode, reaches } from "../car/fakeAudio.js";

const SEED = 20261121;
const lodging = (): InsideRoom => roomOf(SEED, 3) as InsideRoom;
const WORLD = { forest: { seed: SEED } } as never;

type Log = { heard: (string | null)[]; keys: number };

function setup(): { host: never; log: Log; time: { now: number } } {
  const log: Log = { heard: [], keys: 0 };
  const time = { now: 100 };
  const host = {
    ambient: { keys: () => log.keys++ },
    hud: { setHeard: (l: string | null) => log.heard.push(l) },
  };
  return { host: host as never, log, time };
}

/** Where a hull's centre stands at a place of the lodging's design, its feet at `y` over the floor. */
const place = (s: number, d: number, y: number): { x: number; y: number; z: number } => {
  const room = lodging();
  const p = fromRoom(room, room.s0 + s, d);
  return { x: p.x, y: room.floorY + y + PLAYER_HALF.y, z: p.z };
};
const atDesk = (): { x: number; y: number; z: number } => {
  const z = lodging().design.desk!;
  return place((z.s0 + z.s1) / 2, (z.d0 + z.d1) / 2, z.y);
};
const IN_LODGING: Inside = { place: 3, phase: INSIDE, ticks: 0, spot: 0 };
const walker = (pos: { x: number; y: number; z: number }, key = false, inside: Inside = IN_LODGING): Walker =>
  ({ id: 1, pos, vel: { x: 0, y: 0, z: 0 }, yaw: 0, pitch: 0, grounded: true, lastProcessedInput: 0, ride: newRide(), needs: newNeeds(), inside: { ...inside }, order: { item: -1, ticks: 0 }, key }) as Walker;
const stateOf = (me: Walker): WalkState => ({ tick: 10, players: new Map([[me.id, me]]), cars: [], clockShift: 0, rngSeed: 1, nextEntityId: 9 }) as unknown as WalkState;
const cmd = (down: boolean): InputCommand => ({ seq: 0, moveX: 0, moveZ: 0, yaw: 0, pitch: 0, buttons: down ? INTERACT_BIT : 0 });

/** A frame at `t` seconds: the player as given, the interact button down or not. */
function frame(side: ReturnType<typeof createCheckInSide>, time: { now: number }, t: number, me: Walker, down: boolean | null): void {
  time.now = t;
  side.afterSync(WORLD, stateOf(me), 1, me, down === null ? null : cmd(down));
}

describe("the front desk on the screen", () => {
  it("plays the exchange on a press at the desk: the clerk over the desk, the detective at the foot, the keys once", () => {
    const { host, log, time } = setup();
    const side = createCheckInSide(host, WALK_SIDE, () => time.now);
    const me = walker(atDesk());
    frame(side, time, 100, me, false);
    expect(SIDE_SAID).toHaveLength(0);
    // The host's own screen: the press has already given the key in the frame's ticks, and the exchange is still the first one.
    me.key = true;
    frame(side, time, 100.1, me, true);
    const at = clerkPoint(lodging());
    expect(SIDE_SAID).toEqual([{ key: expect.any(Number), text: CLERK_HELLO, x: at.x, y: at.y, z: at.z, age: 0, life: 1.6, kind: "greeting" }]);
    expect(log.heard).toEqual([]);
    frame(side, time, 101.1, me, true);
    expect(SIDE_SAID[0]?.age).toBeCloseTo(1, 9);
    frame(side, time, 101.8, me, false);
    expect(SIDE_SAID).toHaveLength(0);
    expect(log.heard.at(-1)).toBe(DETECTIVE_RESERVATION);
    frame(side, time, 103.4, me, false);
    const lock = lodging().design.lock!;
    expect(SIDE_SAID[0]?.text).toBe(`Got it. Room ${lock.number}, ${lock.upstairs ? "up the stairs" : "down the corridor"}. Here's your key.`);
    expect(log.keys).toBe(0);
    frame(side, time, 104.8, me, false);
    expect(log.keys).toBe(1);
    frame(side, time, 105.2, me, false);
    expect(log.keys).toBe(1);
    const heard = log.heard.length;
    frame(side, time, 105.6, me, false);
    expect(SIDE_SAID).toHaveLength(0);
    expect(log.keys).toBe(1);
    expect(log.heard).toHaveLength(heard);
  }, timeLimit(60_000));

  it("does nothing on a press while it plays, and with the key says only enjoy your stay", () => {
    const { host, log, time } = setup();
    const side = createCheckInSide(host, WALK_SIDE, () => time.now);
    const me = walker(atDesk());
    frame(side, time, 100, me, false);
    frame(side, time, 100, me, true);
    frame(side, time, 101, me, false);
    frame(side, time, 101.7, me, true);
    // Still the first exchange, at its second line.
    expect(log.heard.at(-1)).toBe(DETECTIVE_RESERVATION);
    expect(SIDE_SAID).toHaveLength(0);
    frame(side, time, 106, me, false);
    expect(log.keys).toBe(1);
    // With the key (the host's word has come since): the short line alone.
    me.key = true;
    frame(side, time, 106.5, me, false);
    frame(side, time, 107, me, true);
    expect(SIDE_SAID.map((s) => s.text)).toEqual([CLERK_ENJOY]);
    expect(SIDE_SAID[0]?.life).toBe(1.8);
    frame(side, time, 108, me, false);
    expect(SIDE_SAID.map((s) => s.text)).toEqual([CLERK_ENJOY]);
    frame(side, time, 108.9, me, false);
    expect(SIDE_SAID).toHaveLength(0);
    expect(log.keys).toBe(1);
  }, timeLimit(60_000));

  it("cuts the captions when the player walks off, and never sounds the keys after", () => {
    const z = lodging().design.desk!;
    const off = place(z.s1 + DESK_LEAVE_M + 0.3, (z.d0 + z.d1) / 2, z.y);
    for (const gone of [walker(off), walker(atDesk(), false, { place: 0, phase: OUTSIDE, ticks: 0, spot: 0 })]) {
      const { host, log, time } = setup();
      const side = createCheckInSide(host, WALK_SIDE, () => time.now);
      const me = walker(atDesk());
      frame(side, time, 100, me, false);
      frame(side, time, 100, me, true);
      frame(side, time, 101.8, me, false);
      expect(log.heard.at(-1)).toBe(DETECTIVE_RESERVATION);
      const heard = log.heard.length;
      frame(side, time, 102, gone, false);
      expect(SIDE_SAID).toHaveLength(0);
      expect(log.heard).toHaveLength(heard);
      // Back at the desk with no press: nothing comes back.
      for (const t of [103.4, 104.8, 106]) frame(side, time, t, me, false);
      expect(SIDE_SAID).toHaveLength(0);
      expect(log.keys).toBe(0);
      expect(log.heard).toHaveLength(heard);
    }
  }, timeLimit(60_000));

  it("says nothing for a press away from the desk or with no press", () => {
    const z = lodging().design.desk!;
    const away = walker(place(z.s1 + 1, (z.d0 + z.d1) / 2, z.y));
    for (const [me, down] of [[away, true], [walker(atDesk()), false], [walker(atDesk()), null]] as const) {
      const { host, log, time } = setup();
      const side = createCheckInSide(host, WALK_SIDE, () => time.now);
      frame(side, time, 100, me, false);
      frame(side, time, 100.1, me, down);
      frame(side, time, 101.8, me, false);
      frame(side, time, 104.8, me, false);
      expect(SIDE_SAID).toHaveLength(0);
      expect(log.heard).toEqual([]);
      expect(log.keys).toBe(0);
    }
  }, timeLimit(60_000));

  it("leaves no line at the desk once the session goes", () => {
    const { host, time } = setup();
    const side = createCheckInSide(host, WALK_SIDE, () => time.now);
    const me = walker(atDesk());
    frame(side, time, 100, me, false);
    frame(side, time, 100, me, true);
    expect(SIDE_SAID).toHaveLength(1);
    side.dispose();
    expect(SIDE_SAID).toHaveLength(0);
  }, timeLimit(60_000));
});

describe("the keys' sound", () => {
  it("clinks under its peak and its length, reaching the world's bus, and lets its nodes go when it ends", () => {
    const { side, api } = keySound();
    expect(() => api.keys()).not.toThrow();
    const ctx = new FakeContext();
    const bus = new FakeNode("world", ctx);
    side.unlocked({ ctx, noise: { duration: 2 }, world: bus, scene: new FakeNode("scene", ctx), master: new FakeNode("master", ctx), ear: {}, random: () => 0.5, muffle: () => undefined } as never);
    api.keys();
    const sources = [...ctx.of("oscillator"), ...ctx.of("source")];
    expect(ctx.of("oscillator").length).toBeGreaterThanOrEqual(2);
    expect(ctx.of("source").length).toBeGreaterThanOrEqual(1);
    for (const s of sources) {
      expect(s.started).toBe(1);
      expect(s.stopped).toBe(1);
      expect(reaches(s, bus)).toBe(true);
    }
    for (const g of ctx.of("gain")) for (const c of g.gain.calls) {
      expect(c.value).toBeLessThanOrEqual(KEYS_PEAK + 1e-9);
      expect(c.at).toBeLessThanOrEqual(KEYS_SECONDS);
    }
    for (const s of sources) s.onended?.();
    for (const n of ctx.nodes) expect(n.disconnected, n.kind).toBeGreaterThanOrEqual(1);
    side.disposed();
  });
});
