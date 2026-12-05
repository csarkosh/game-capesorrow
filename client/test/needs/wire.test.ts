import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { createForest } from "@csarkosh/engine/sim/forest";
import { addPlayer } from "@csarkosh/engine/sim/tick";
import { decodeWalkSnapshot, encodeWalkSnapshot, MOVER_BYTES, WALK, WALK_PROTOCOL, whereIs, type WalkMover, type WalkSnapshot } from "../../src/net.js";
import { createWalkWorld, WALK_RULES } from "../../src/sim.js";
import { FOOT } from "../../src/sim/car/types.js";
import { ASLEEP, INSIDE, newInside, SITTING, WASHING, type Inside } from "../../src/sim/inside/rooms.js";
import { newNeeds } from "../../src/sim/needs/needs.js";

const HEAD = 14;
const mover = (inside: Inside, over: Partial<WalkMover> = {}): WalkMover => ({
  id: 1, pos: { x: 0, y: 3, z: 4 }, vel: { x: 0, y: 0, z: 0 }, yaw: 0, pitch: 0, grounded: true, ride: { car: 0, seat: 0, phase: FOOT, ticks: 0 }, inside,
  needs: newNeeds(), order: { item: -1, ticks: 0 }, key: false, ...over,
});
const snapOf = (players: WalkMover[], clockShift = 0): WalkSnapshot => ({ tick: 9, lastProcessedInput: 3, clockShift, players, cars: [] });

describe("the needs and the clock on the wire", () => {
  it("is protocol 9", () => {
    expect(WALK_PROTOCOL).toBe(9);
    expect(WALK.protocolVersion).toBe(9);
  });

  it("carries the key through encode and decode, and refuses a key byte other than 0 or 1", () => {
    const shot = snapOf([mover({ place: 3, phase: INSIDE, ticks: 0, spot: 0 }, { key: true }), mover(newInside(), { id: 2 })]);
    const bytes = encodeWalkSnapshot(shot);
    expect(MOVER_BYTES).toBe(59);
    expect([new DataView(bytes).getUint8(HEAD + 58), new DataView(bytes).getUint8(HEAD + MOVER_BYTES + 58)]).toEqual([1, 0]);
    expect(decodeWalkSnapshot(bytes)).toEqual(shot);
    new DataView(bytes).setUint8(HEAD + 58, 2);
    expect(() => decodeWalkSnapshot(bytes)).toThrow("a snapshot of the game with a key of neither 0 nor 1");
  });

  it("round-trips needs, drinks, a seated phase, an order in progress and the clock's shift", () => {
    const seated = mover({ place: 1, phase: SITTING, ticks: 0, spot: 7 }, {
      needs: { drankAt: 100, ateAt: -1, sleptAt: 70000, washedAt: 5, drinks: 4, drinksAt: -1 },
      order: { item: 2, ticks: 300 },
    });
    const bed = mover({ place: 3, phase: ASLEEP, ticks: 9, spot: 11 }, { id: 2 });
    const wash = mover({ place: 3, phase: WASHING, ticks: 0, spot: 13 }, { id: 3, needs: { ...newNeeds(), drinks: 15, drinksAt: 123456 } });
    const shot = snapOf([seated, bed, wash], 12345);
    const bytes = encodeWalkSnapshot(shot);
    expect(bytes.byteLength).toBe(HEAD + 3 * MOVER_BYTES + 1);
    expect(decodeWalkSnapshot(bytes)).toEqual(shot);
  });

  it("round-trips the ticks of a wash over 255", () => {
    const wash = mover({ place: 3, phase: WASHING, ticks: 300, spot: 13 });
    expect(decodeWalkSnapshot(encodeWalkSnapshot(snapOf([wash]))).players[0]?.inside.ticks).toBe(300);
  });

  it("throws on drinks of 16 or more, an order of no item, and a seat or bed of no room", () => {
    const base = (): ArrayBuffer => encodeWalkSnapshot(snapOf([mover({ place: 1, phase: SITTING, ticks: 0, spot: 3 })]));
    const drinks = base();
    new DataView(drinks).setUint8(HEAD + 48, 16);
    expect(() => decodeWalkSnapshot(drinks)).toThrow();
    const item = base();
    new DataView(item).setInt8(HEAD + 55, 4);
    expect(() => decodeWalkSnapshot(item)).toThrow();
    const item2 = base();
    new DataView(item2).setInt8(HEAD + 55, -2);
    expect(() => decodeWalkSnapshot(item2)).toThrow();
    const room = base();
    new DataView(room).setUint8(HEAD + 28, 0);
    expect(() => decodeWalkSnapshot(room)).toThrow();
    const spot = base();
    new DataView(spot).setUint16(HEAD + 53, 0, true);
    expect(() => decodeWalkSnapshot(spot)).toThrow();
    const stray = encodeWalkSnapshot(snapOf([mover({ place: 1, phase: INSIDE, ticks: 0, spot: 0 })]));
    new DataView(stray).setUint16(HEAD + 53, 5, true);
    expect(() => decodeWalkSnapshot(stray)).toThrow();
  });

  it("holds a player sitting, asleep or washing in the room", () => {
    for (const phase of [SITTING, ASLEEP, WASHING] as const) expect(whereIs({ place: 2, phase, ticks: 0, spot: 1 })).toBe(2);
    expect(whereIs(newInside())).toBe(0);
  });

  it("carries needs, order and the shift through snapshot, correct, blend and view", () => {
    const forest = createForest(20261121);
    const host = createWalkWorld(forest, true);
    const p = addPlayer(host, WALK_RULES);
    const me = p.id;
    p.needs = { drankAt: 1, ateAt: 2, sleptAt: 3, washedAt: 4, drinks: 6, drinksAt: 5 };
    p.order = { item: 1, ticks: 40 };
    host.state.clockShift = 777;
    const shot = WALK.snapshot(host, 0);
    expect(shot.clockShift).toBe(777);
    const local = createWalkWorld(forest, false);
    addPlayer(local, WALK_RULES);
    const mine = local.state.players.get(me)!;
    WALK.correct(local, mine, shot.players[0] as WalkMover, shot);
    expect(mine.needs).toEqual(p.needs);
    expect(mine.needs).not.toBe(p.needs);
    expect(mine.order).toEqual({ item: 1, ticks: 40 });
    expect(local.state.clockShift).toBe(777);
    const other = { ...(shot.players[0] as WalkMover), id: 99 };
    const blended = WALK.blend(shot, { ...shot, players: [other] }, 0.5);
    expect(blended.clockShift).toBe(777);
    const view = WALK.view(local, me, blended, blended);
    expect(view.players.get(99)?.needs).toEqual(p.needs);
    expect(view.players.get(99)?.order).toEqual({ item: 1, ticks: 40 });
  });

  it("carries the key through snapshot, correct and view", () => {
    const forest = createForest(20261121);
    const host = createWalkWorld(forest, true);
    const p = addPlayer(host, WALK_RULES);
    expect(p.key).toBe(false);
    p.key = true;
    const shot = WALK.snapshot(host, 0);
    expect((shot.players[0] as WalkMover).key).toBe(true);
    const local = createWalkWorld(forest, false);
    addPlayer(local, WALK_RULES);
    const mine = local.state.players.get(p.id)!;
    WALK.correct(local, mine, shot.players[0] as WalkMover, shot);
    expect(mine.key).toBe(true);
    const other = { ...(shot.players[0] as WalkMover), id: 99 };
    const blended = WALK.blend(shot, { ...shot, players: [other] }, 0.5);
    expect(WALK.view(local, p.id, blended, blended).players.get(99)?.key).toBe(true);
    const keyless = { ...shot, players: [{ ...other, key: false }] };
    expect(WALK.view(local, p.id, keyless, keyless).players.get(99)?.key).toBe(false);
  });

  it("counts every other player not asleep over the whole game, whatever room they are in", () => {
    const forest = createForest(20261121);
    const local = createWalkWorld(forest, false);
    const me = addPlayer(local, WALK_RULES);
    const street = { ...mover(newInside()), id: 50 };
    const lodging = { ...mover({ place: 3, phase: INSIDE, ticks: 0, spot: 0 }), id: 51 };
    const sleeper = { ...mover({ place: 3, phase: ASLEEP, ticks: 0, spot: 4 }), id: 52 };
    const shot = snapOf([{ ...mover(newInside()), id: me.id }, street, lodging, sleeper]);
    me.inside = { place: 2, phase: ASLEEP, ticks: 0, spot: 5 };
    const view = WALK.view(local, me.id, shot, shot);
    expect(view.players.size).toBe(1);
    expect(view.awakeOthers).toBe(2);
    expect(WALK.view(local, me.id, null, null).awakeOthers).toBeUndefined();
  });
});
