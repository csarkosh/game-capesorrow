/**
 * The game's simulation: a world with its players and one car, and the rules of a game with walking and driving. The
 * engine's tick moves the players over the ground, through the forest and round the lakes; a player in the car is moved by
 * the car's rules (`sim/car/rules.ts`), one in a room by the room's (`sim/inside/rules.ts`), one getting in or out of the car or through a door is held still, and the host's step keeps the car.
 */
import { PLAYER_HALF, TICK_DT } from "@csarkosh/engine/sim/constants";
import { stepMovement } from "@csarkosh/engine/sim/movement";
import { containInLakes, waterLevelAt } from "@csarkosh/engine/sim/waters";
import { cloneVec3, type InputCommand } from "@csarkosh/engine/sim/core";
import type { Forest } from "@csarkosh/engine/sim/forest";
import type { GroundField } from "@csarkosh/engine/sim/ground";
import { spiralSpawn } from "@csarkosh/engine/sim/spawnGround";
import { activeTerrainVariant } from "@csarkosh/engine/sim/terrain";
import type { Rules, SimState, SimWorld } from "@csarkosh/engine/sim/tick";
import { newNeeds } from "./sim/needs/needs.js";
import type { ClockBase } from "./sim/needs/needs.js";
import { drunkCmd } from "./sim/needs/drunk.js";
import { drinksNow } from "./sim/needs/needs.js";
import { needsMove, needsStep, nightStep } from "./sim/needs/rules.js";
import { FOOT } from "./sim/car/types.js";
import { carHeld, carHostStep, carMove, constrainByCars, newRide, type CarState, type Rider } from "./sim/car/rules.js";
import { newCar, walkGround } from "./sim/car/start.js";
import { footGround } from "./sim/footGround.js";
import { newInside, OUTSIDE, type Inside } from "./sim/inside/rooms.js";
import { insideHeld, insideMove, insideStep } from "./sim/inside/rules.js";
import { checkInStep } from "./sim/inside/checkIn.js";
import { townConstrain } from "./sim/town/solid.js";
import { constrainSteps } from "./sim/town/steps/field.js";
import { townStart } from "./sim/town/start.js";

/** A player: what the engine moves, where it is in a car, where it is by the rooms that can be walked into (`sim/inside/rooms.ts`), and whether it holds the key to its room at the lodging (`sim/inside/checkIn.ts`). */
export type Walker = Rider & { inside: Inside; order: Order; key: boolean };
/** An order in progress at a counter: the item (-1 none; 0 to 3 as the menu lists it) and the ticks it has been waiting. */
export type Order = { item: number; ticks: number };
/** The state: the tick, the players, the two counters every state carries, and the cars. */
export type WalkState = SimState<Walker> & CarState & {
  clockShift: number;
  /** Set by the client's `view` only: how many players other than the local one are not asleep, in the whole game (the view drops other rooms' players). */
  awakeOthers?: number;
};
/** The world: the state, the ground and the forest it is walked on, and the ground the car drives on, which has no steps. */
export type WalkWorld = SimWorld<Walker> & { forest: Forest; state: WalkState; carGround: GroundField; clockBase: ClockBase };

/** Does a thing of the car's with the car's own ground as the world's: a car is not driven up a house's steps. */
function onCarGround<R>(world: WalkWorld, act: () => R): R {
  const foot = world.ground;
  world.ground = world.carGround;
  const made = act();
  world.ground = foot;
  return made;
}

/**
 * Where the search for a first place to stand begins: the town's start (`townStart`), on the made ground
 * seaward of the highway at the cove. Every peer walks the same spiral out from it to the first place a hull
 * stands free, above the sea and off a lake's bed, so all agree with nothing exchanged.
 */
export function walkFrom(seed: number): { x: number; z: number } {
  const start = townStart(seed);
  return { x: start.x, z: start.z };
}

/**
 * A player on foot who is neither seated in a car nor placed on a spot: the room's move or the street's, made from the command as a drunk walk bends it (`sim/needs/drunk.ts`).
 * `needsMove` has already seen the player's own command, so "any move gets up" is read from what was pressed, not from the drift. In the street the engine's walking step is made
 * here (as `tick.ts`'s `movePlayer` makes it) so the bent command is the one it walks from; sober, or with no move pressed, the move is declined and the engine walks as ever.
 */
function footMove(world: WalkWorld, p: Walker, cmd: InputCommand): boolean {
  const bent = p.ride.phase === FOOT ? drunkCmd(drinksNow(p.needs, world.state.tick), cmd) : cmd;
  if (insideMove(world, p, bent)) return true;
  if (bent === cmd || p.inside.phase !== OUTSIDE) return false;
  streetStep(world, p, bent);
  return true;
}

/** The engine's walking step for one command, as `tick.ts`'s `movePlayer` makes it (the parity test holds the two to the same bits). */
export function streetStep(world: WalkWorld, p: Walker, cmd: InputCommand): void {
  const after = stepMovement({ pos: p.pos, vel: p.vel, grounded: p.grounded }, cmd, TICK_DT, world.boxes, PLAYER_HALF, waterLevelAt(world, p.pos.x, p.pos.z), world.ground, WALK_RULES.floatsInWater === true);
  WALK_RULES.constrain?.(world, after.pos, after.vel);
  containInLakes(world, after.pos, after.vel, PLAYER_HALF);
  p.pos = after.pos;
  p.vel = after.vel;
  p.grounded = after.grounded;
}

export const WALK_RULES: Rules<WalkWorld, Walker> = {
  spawn: (world) => ({ pos: spiralSpawn(world.boxes, world.forest.seed, PLAYER_HALF, walkFrom(world.forest.seed)), yaw: townStart(world.forest.seed).yaw }),
  newPlayer: (id, at) => ({ id, pos: cloneVec3(at.pos), vel: { x: 0, y: 0, z: 0 }, yaw: at.yaw, pitch: 0, grounded: false, lastProcessedInput: 0, ride: newRide(), needs: newNeeds(), inside: newInside(), order: { item: -1, ticks: 0 }, key: false }),
  /**
   * A player getting in or out of the car, or going through a door, is held still. One sitting, asleep or washing is not: a held player presses nothing, and a seated player
   * must press to order and to get up. `needsMove` keeps them in place instead.
   */
  held: (p) => carHeld(p) || insideHeld(p),
  /**
   * A walker in deep water floats, head and shoulders above the surface, and wades out where the bed rises (the engine's
   * `sim/float.ts`). Nothing keeps a walker out of the sea, so the sea is something to swim out into; the renderer is told the same
   * (`walkRenderer`), so the camera rides the waves.
   */
  floatsInWater: true,
  /** A seated player's move is the car's (`sim/car/rules.ts`), one in a room's is the room's (`sim/inside/rules.ts`); a player on foot in the street walks. */
  move: (world, p, cmd) => onCarGround(world, () => carMove(world, p, cmd)) || needsMove(world, p, cmd) || footMove(world, p, cmd),
  /** The town's buildings are walls: a hull is moved out of them and slides along them (`sim/town/solid.ts`), after the sides of the steps at their doors (`sim/town/steps/field.ts`). */
  constrain: (world, pos, vel) => {
    constrainByCars(world, pos, vel);
    constrainSteps(world.forest.seed, world.ground, pos, vel);
    townConstrain(world, pos, vel);
  },
  /** The cars' step, then each player's door, the key of a player found in their room at the lodging, and their needs. */
  hostStep: (world) => {
    onCarGround(world, () => carHostStep(world));
    for (const p of world.state.players.values()) {
      insideStep(world, p);
      checkInStep(world, p);
      needsStep(world, p);
    }
    nightStep(world, [...world.state.players.values()].sort((a, b) => a.id - b.id));
  },
};

/** A world on `forest`: the host's own, or a client's predicted copy. Its ground is the engine's with the streets' trough filled (`streetField.ts`), the harbour's decks, the railroad's trestles and the steps at the doors laid over it (`sim/town/decks.ts`, `railDeck.ts`, `steps/field.ts`), the same on every peer. */
export function createWalkWorld(forest: Forest, authoritative: boolean): WalkWorld {
  return {
    state: { tick: 0, players: new Map(), nextEntityId: 1, rngSeed: forest.seed | 0, cars: [newCar(forest.seed, 1)], clockShift: 0 },
    boxes: forest.grid,
    ground: footGround(forest.seed),
    carGround: walkGround(forest.seed),
    forest,
    clockBase: { hour: 0, tick: 0, shift: 0 },
    authoritative,
    waterLevel: activeTerrainVariant().waterLevel ?? null,
  };
}
