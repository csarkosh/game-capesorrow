import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { PLAYER_HALF } from "@csarkosh/engine/sim/constants";
import type { InputCommand } from "@csarkosh/engine/sim/core";
import { addPlayer, tickPlayers } from "@csarkosh/engine/sim/tick";
import { WALK } from "../../src/net.js";
import { WALK_RULES, type Walker, type WalkWorld } from "../../src/sim.js";
import { newCar } from "../../src/sim/car/start.js";
import { INTERACT_BIT, LAMP_BIT, HORN_BIT, ORDER_BIT } from "../../src/sim/car/tuning.js";
import { doorPlace } from "../../src/sim/car/seats.js";
import { FOOT } from "../../src/sim/car/types.js";
import { fromRoom, insideRooms, INSIDE, SITTING, ASLEEP, newInside, roomDoorAt, type InsideRoom } from "../../src/sim/inside/rooms.js";
import { insidePut } from "../../src/sim/inside/rules.js";
import { drinksNow } from "../../src/sim/needs/needs.js";
import { CUT_OFF, DRINK_TICKS, EAT_TICKS, SERVE_TICKS, doneAt, needsPressed, needsStep } from "../../src/sim/needs/rules.js";
import { spotsOf } from "../../src/sim/needs/spots.js";
import { levelOf } from "../../src/sim/needs/needs.js";
import { worldFor } from "../townWorld/world.js";
import { GAME_SEEDS } from "../inside/seeds.js";

const seed = GAME_SEEDS[0] as number;
const cmd = (seq: number, more: Partial<InputCommand> = {}): InputCommand => ({ seq, moveX: 0, moveZ: 0, yaw: 0, pitch: 0, buttons: 0, ...more });
const order = (index: number): number => ORDER_BIT | (index << 5);

function fresh(): WalkWorld {
  const world = worldFor(seed);
  world.state = { tick: 0, players: new Map(), nextEntityId: 1, clockShift: 0, rngSeed: seed | 0, cars: [newCar(seed, 1)] };
  return world;
}
const room = (name: string): InsideRoom => insideRooms(seed).find((r) => r.name === name) as InsideRoom;
const players = (w: WalkWorld): Walker[] => [...w.state.players.values()].sort((a, b) => a.id - b.id);
const press = (w: WalkWorld, p: Walker, bits: number): void => void WALK.pressed(w, p, bits);

/** A player put in a room, then beside a seat of it (the nth). */
function besideSeat(w: WalkWorld, r: InsideRoom, nth = 0): { p: Walker; id: number } {
  const p = addPlayer(w, WALK_RULES);
  expect(insidePut(w, p, r.id)).toBe(true);
  const seat = spotsOf(r).filter((s) => s.kind === "seat")[nth] as ReturnType<typeof spotsOf>[number];
  const at = fromRoom(r, r.s0 + seat.s, seat.d);
  p.pos = { x: at.x + 0.2, y: seat.y + PLAYER_HALF.y, z: at.z };
  return { p, id: seat.id };
}
function sat(w: WalkWorld, name: string): Walker {
  const { p } = besideSeat(w, room(name));
  press(w, p, INTERACT_BIT);
  expect(p.inside.phase).toBe(SITTING);
  return p;
}
function steps(w: WalkWorld, n: number): void {
  for (let i = 0; i < n; i++) {
    w.state.tick++;
    for (const q of players(w)) needsStep(w, q);
  }
}

describe("sitting and ordering", () => {
  it("sits at a bar stool, orders a beer, and is served after the wait", () => {
    const w = fresh();
    const p = sat(w, "bar");
    expect(p.inside.spot).toBeGreaterThan(0);
    expect(p.vel).toEqual({ x: 0, y: 0, z: 0 });
    steps(w, 1);
    press(w, p, order(0));
    expect(p.order).toEqual({ item: 0, ticks: SERVE_TICKS + EAT_TICKS });
    steps(w, SERVE_TICKS - 1);
    expect(drinksNow(p.needs, w.state.tick)).toBe(0);
    steps(w, 1);
    // On the table: counted now, and drunk in one sip over the next DRINK_TICKS (about 4 s).
    expect(drinksNow(p.needs, w.state.tick)).toBe(1);
    expect(levelOf(p.needs, "thirst", w.state.tick)).toBe(0);
    expect(p.order.item).toBe(0);
    steps(w, DRINK_TICKS - 1);
    expect(p.order.item).toBe(0);
    steps(w, 1);
    expect(p.order.item).toBe(-1);
    expect(drinksNow(p.needs, w.state.tick)).toBe(1);
  });

  it("two players pressing one seat on one tick: exactly one sits", () => {
    const w = fresh();
    const r = room("bar");
    const a = besideSeat(w, r);
    const b = addPlayer(w, WALK_RULES);
    insidePut(w, b, r.id);
    b.pos = { ...a.p.pos, x: a.p.pos.x + 0.1 };
    press(w, a.p, INTERACT_BIT);
    press(w, b, INTERACT_BIT);
    const sitting = players(w).filter((q) => q.inside.phase === SITTING);
    expect(sitting.length).toBe(1);
    // once the first gets up, the seat is free again
    press(w, sitting[0] as Walker, INTERACT_BIT);
    expect((sitting[0] as Walker).inside.phase).toBe(INSIDE);
    press(w, b, INTERACT_BIT);
    expect(players(w).filter((q) => q.inside.phase === SITTING).length).toBe(1);
  });

  it("at the cut-off beer is refused and water accepted", () => {
    const w = fresh();
    const p = sat(w, "bar");
    steps(w, 1);
    p.needs.drinks = CUT_OFF;
    p.needs.drinksAt = w.state.tick;
    press(w, p, order(0));
    expect(p.order.item).toBe(-1);
    press(w, p, order(1));
    expect(p.order.item).toBe(-1);
    press(w, p, order(2));
    expect(p.order.item).toBe(2);
  });

  it("an order in the lodging lobby is refused", () => {
    const w = fresh();
    const lobby = sat(w, "lodging");
    for (let i = 0; i < 4; i++) press(w, lobby, order(i));
    expect(lobby.order.item).toBe(-1);
  });

  it("the cafe's list is its own, and a second order while one is in progress is ignored", () => {
    const w = fresh();
    const cafe = sat(w, "cafe");
    press(w, cafe, ORDER_BIT | LAMP_BIT | HORN_BIT);
    expect(cafe.order.item).toBe(3);
    press(w, cafe, order(1));
    expect(cafe.order.item).toBe(3);
  });

  it("an item index past the list is refused (the lobby lists none, so any index is past it)", () => {
    const w = fresh();
    const lobby = sat(w, "lodging");
    press(w, lobby, order(3));
    expect(lobby.order.item).toBe(-1);
  });

  it("interact at a door while sitting does nothing; with no order it gets up, with one it stays", () => {
    const w = fresh();
    const p = sat(w, "bar");
    const r = room("bar");
    // put the sitter at the door: a press there must not leave the room
    press(w, p, order(2));
    press(w, p, INTERACT_BIT);
    expect(p.inside.phase).toBe(SITTING);
    expect(p.order.item).toBe(2);
    const door = fromRoom(r, r.doorS, 0.4);
    p.pos = { x: door.x, y: p.pos.y, z: door.z };
    expect(roomDoorAt(r, p.pos)).toBe(true);
    press(w, p, INTERACT_BIT);
    expect(p.inside.phase).toBe(SITTING);
    p.order = { item: -1, ticks: 0 };
    press(w, p, INTERACT_BIT);
    expect(p.inside.phase).toBe(INSIDE);
    expect(p.inside.spot).toBe(0);
  });

  it("a move gets a sitter up and drops the order; held is not set while seated", () => {
    const w = fresh();
    const p = sat(w, "bar");
    expect(WALK_RULES.held(p)).toBe(false);
    press(w, p, order(0));
    const seatAt = { ...p.pos };
    // a still command keeps the body on the seat
    tickPlayers(w, new Map([[p.id, cmd(1)]]), WALK_RULES);
    expect(p.inside.phase).toBe(SITTING);
    expect(p.pos).toEqual(seatAt);
    tickPlayers(w, new Map([[p.id, cmd(2, { moveZ: 1 })]]), WALK_RULES);
    expect(p.inside.phase).toBe(INSIDE);
    expect(p.inside.spot).toBe(0);
    expect(p.order.item).toBe(-1);
    expect(Math.hypot(p.pos.x - seatAt.x, p.pos.z - seatAt.z)).toBeLessThan(1.3);
    expect(Math.hypot(p.pos.x - seatAt.x, p.pos.z - seatAt.z)).toBeGreaterThan(0.3);
  });

  it("the bed lays a player down and a second press gets them up; a press on a street never reaches the car from a room", () => {
    const w = fresh();
    const r = room("lodging");
    const p = addPlayer(w, WALK_RULES);
    insidePut(w, p, r.id);
    const bed = spotsOf(r).find((s) => s.kind === "bed") as ReturnType<typeof spotsOf>[number];
    const at = fromRoom(r, r.s0 + bed.s, bed.d);
    p.pos = { x: at.x, y: bed.y + PLAYER_HALF.y, z: at.z };
    press(w, p, INTERACT_BIT);
    expect(p.inside.phase).toBe(ASLEEP);
    press(w, p, INTERACT_BIT);
    expect(p.inside.phase).toBe(INSIDE);
  });

  it("a press to board a car never reaches carPressed from a room", () => {
    const w = fresh();
    const r = room("bar");
    const car = w.state.cars[0]!;
    const inRoomPlayer = addPlayer(w, WALK_RULES);
    insidePut(w, inRoomPlayer, r.id);
    const streetPlayer = addPlayer(w, WALK_RULES);
    // The car stands so that the driver's door is exactly where the player in the room stands, at the same height.
    car.speed = 0;
    car.x = 0;
    car.z = 0;
    const door = { x: 0, z: 0 };
    doorPlace(car, 0, door);
    car.x = inRoomPlayer.pos.x - door.x;
    car.z = inRoomPlayer.pos.z - door.z;
    car.y = inRoomPlayer.pos.y - PLAYER_HALF.y;
    // Control: a player on the street at that very place does board.
    streetPlayer.pos = { ...inRoomPlayer.pos };
    streetPlayer.inside = newInside();
    press(w, streetPlayer, INTERACT_BIT);
    expect(streetPlayer.ride.phase).not.toBe(FOOT);
    expect(car.seats[0]).toBe(streetPlayer.id);
    car.seats[0] = 0;
    // From the room, the same press does not.
    press(w, inRoomPlayer, INTERACT_BIT);
    expect(inRoomPlayer.ride.phase).toBe(FOOT);
    expect(car.seats.every((x) => x === 0)).toBe(true);
  });

  it("every seat of the bar and the cafe lets a player up beside it, never on it", () => {
    for (const name of ["bar", "cafe"]) {
      const r = room(name);
      const n = spotsOf(r).filter((x) => x.kind === "seat").length;
      for (let k = 0; k < n; k++) {
        const w = fresh();
        const { p } = besideSeat(w, r, k);
        press(w, p, INTERACT_BIT);
        if (p.inside.phase !== SITTING) continue;
        const at = { ...p.pos };
        press(w, p, INTERACT_BIT);
        expect(p.inside.phase, `${name} seat ${k}`).toBe(INSIDE);
        expect(Math.hypot(p.pos.x - at.x, p.pos.z - at.z), `${name} seat ${k}`).toBeGreaterThan(0.3);
      }
    }
  });

  it("needsPressed answers false when not in a room", () => {
    const w = fresh();
    const p = addPlayer(w, WALK_RULES);
    expect(needsPressed(w, p, INTERACT_BIT, players(w))).toBe(false);
  });

  it("a player sitting is seen by the others of the room", async () => {
    const { whereIs } = await import("../../src/net.js");
    const w = fresh();
    const p = sat(w, "bar");
    expect(whereIs(p.inside)).toBe(room("bar").id);
  });
  it("a plate takes EAT_TICKS (about 20 s) on the table; a drink is done after one sip", () => {
    expect(doneAt("pretzels")).toBe(0);
    expect(doneAt("meal")).toBe(0);
    for (const d of ["beer", "whiskey", "wine", "water", "coffee"] as const) expect(EAT_TICKS - doneAt(d)).toBe(DRINK_TICKS);
    expect(DRINK_TICKS / 60).toBeLessThanOrEqual(5);
  });
});
