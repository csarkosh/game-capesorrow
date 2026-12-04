import { describe, expect, it } from "vitest";
import { PLAYER_HALF } from "@csarkosh/engine/sim/constants";
import { addPlayer, tickPlayers } from "@csarkosh/engine/sim/tick";
import { carPressed, mayDrive } from "../../src/sim/car/rules.js";
import { doorPlace } from "../../src/sim/car/seats.js";
import { newCar } from "../../src/sim/car/start.js";
import { ENTER_TICKS, INTERACT_BIT, LAMP_BIT } from "../../src/sim/car/tuning.js";
import { ENTERING, FOOT, SEATED, type Car } from "../../src/sim/car/types.js";
import { HOUR_TICKS, consume } from "../../src/sim/needs/needs.js";
import { WALK } from "../../src/net.js";
import { WALK_RULES, type Walker } from "../../src/sim.js";
import { WORLD_SEEDS, groundOf, worldFor } from "../townWorld/world.js";

const seed = WORLD_SEEDS[0] as number;
const world = worldFor(seed);
const ground = groundOf(world);

/** A world with no players and one car, at rest, at tick `t`. */
function reset(t = 0): Car {
  world.state = { tick: t, players: new Map(), nextEntityId: 1, clockShift: 0, rngSeed: seed | 0, cars: [newCar(seed, 1)] };
  return world.state.cars[0] as Car;
}

/** A player on foot at the door of `seat`. */
function atDoor(car: Car, seat: number): Walker {
  const d = { x: 0, z: 0 };
  doorPlace(car, seat, d);
  const p = addPlayer(world, WALK_RULES);
  p.pos = { x: d.x, y: ground.heightAt(d.x, d.z) + PLAYER_HALF.y, z: d.z };
  return p;
}

describe("a drink in you keeps you out of the driver's seat, not the car", () => {
  it("the driver's door: one drink, the press changes nothing", () => {
    const car = reset();
    const p = atDoor(car, 0);
    consume(p.needs, "beer", world.state.tick);
    carPressed(world, p, INTERACT_BIT);
    expect(p.ride.phase).toBe(FOOT);
    expect(car.seats).toEqual([0, 0, 0, 0]);
  });

  for (const door of [1, 2, 3]) {
    it(`passenger door ${door}, empty car: a drinker takes that passenger seat, never the driver's`, () => {
      const car = reset();
      const p = atDoor(car, door);
      consume(p.needs, "beer", world.state.tick);
      carPressed(world, p, INTERACT_BIT);
      expect(p.ride.phase).toBe(ENTERING);
      expect(p.ride.seat).toBe(door);
      expect(car.seats[0]).toBe(0);
      expect(car.seats[door]).toBe(p.id);
    });

    it(`passenger door ${door}, driver's seat held: a drinker rides along (a designated driver)`, () => {
      const car = reset();
      const driver = addPlayer(world, WALK_RULES);
      car.seats[0] = driver.id;
      const p = atDoor(car, door);
      consume(p.needs, "beer", world.state.tick);
      carPressed(world, p, INTERACT_BIT);
      expect(p.ride.phase).toBe(ENTERING);
      expect(car.seats[door]).toBe(p.id);
      expect(car.seats[0]).toBe(driver.id);
    });
  }

  it("a sober player at a passenger door of an empty car still takes the wheel, as before", () => {
    const car = reset();
    const p = atDoor(car, 2);
    carPressed(world, p, INTERACT_BIT);
    expect(p.ride.seat).toBe(0);
    expect(car.seats[0]).toBe(p.id);
  });

  it("any drink: whiskey and wine too, and two of them", () => {
    for (const item of ["whiskey", "wine"] as const) {
      const car = reset();
      const p = atDoor(car, 0);
      consume(p.needs, item, 0);
      consume(p.needs, item, 0);
      carPressed(world, p, INTERACT_BIT);
      expect(p.ride.phase).toBe(FOOT);
      expect(car.seats[0]).toBe(0);
    }
  });

  it("the same through the walk rules' press: no wheel, a passenger seat", () => {
    let car = reset();
    let p = atDoor(car, 0);
    consume(p.needs, "beer", 0);
    WALK.pressed(world, p, INTERACT_BIT);
    expect(p.ride.phase).toBe(FOOT);
    expect(car.seats[0]).toBe(0);
    car = reset();
    p = atDoor(car, 1);
    consume(p.needs, "beer", 0);
    WALK.pressed(world, p, INTERACT_BIT);
    expect(p.ride.seat).toBe(1);
    expect(car.seats[0]).toBe(0);
  });

  it("an hour later the drink is gone and the player boards", () => {
    const car = reset(0);
    const p = atDoor(car, 0);
    consume(p.needs, "beer", 0);
    world.state.tick = HOUR_TICKS - 1;
    expect(mayDrive(p, world.state.tick)).toBe(false);
    carPressed(world, p, INTERACT_BIT);
    expect(p.ride.phase).toBe(FOOT);
    world.state.tick = HOUR_TICKS;
    expect(mayDrive(p, world.state.tick)).toBe(true);
    carPressed(world, p, INTERACT_BIT);
    expect(p.ride.phase).toBe(ENTERING);
    expect(car.seats[0]).toBe(p.id);
  });

  it("with no drinks the player boards as before", () => {
    const car = reset();
    const p = atDoor(car, 0);
    carPressed(world, p, INTERACT_BIT);
    expect(p.ride.phase).toBe(ENTERING);
    expect(car.seats[0]).toBe(p.id);
  });

  it("a seated player with drinks can still get out", () => {
    const car = reset();
    const p = atDoor(car, 0);
    carPressed(world, p, INTERACT_BIT);
    for (let i = 0; i < ENTER_TICKS; i++) tickPlayers(world, new Map(), WALK_RULES);
    expect(p.ride.phase).toBe(SEATED);
    consume(p.needs, "beer", world.state.tick);
    consume(p.needs, "beer", world.state.tick);
    carPressed(world, p, INTERACT_BIT);
    expect(p.ride.phase).not.toBe(SEATED);
  });

  it("the lamp bit still works for a driver with a drink", () => {
    const car = reset();
    const p = atDoor(car, 0);
    carPressed(world, p, INTERACT_BIT);
    for (let i = 0; i < ENTER_TICKS; i++) tickPlayers(world, new Map(), WALK_RULES);
    const before = car.lights;
    consume(p.needs, "beer", world.state.tick);
    carPressed(world, p, LAMP_BIT);
    expect(car.lights).toBe(!before);
  });
});
