/**
 * The console's `carat`, a development command: the host's car put at a place of the world, at rest, with the host's own player in the
 * driver's seat, so that a bridge, a jetty or a trestle can be looked at on a local page without driving there.
 *
 * - `carat bridge [f]`: on the highway's bridge, `f` of the way from its south end (`zA`) to its north end (`zB`), 0 to 1 (0.5 when left out).
 * - `carat townbridge [f]`: on the town bridge, the same way.
 * - `carat trestle [n] [f]`: on the `n`th trestle of the town's spur, then the main line's near the town (0 when left out), `f` of the way along it.
 *
 * No jetty: the simulation holds a car out of a jetty's whole cap (`constrainJetty`), so a car put there is pushed off it at the next tick.
 * - `carat x z [heading]`: at a world place, heading `heading` radians from +z toward +x (0 when left out).
 * - `carat north|south|east|west`: as the place, the heading only, from where the car is.
 *
 * Nothing of this is in the simulation's rules: it moves the host's own record between its ticks, as `carhome` does.
 */
import type { CommandSpec } from "@csarkosh/engine/game/commands";
import { seatPlace } from "../../sim/car/seats.js";
import { groundCar } from "../../sim/car/start.js";
import { IDLE_RPM } from "../../sim/car/tuning.js";
import { FOOT, SEATED, type Car } from "../../sim/car/types.js";
import { worldSpans } from "../../sim/town/bridgeDeck.js";
import { railCenterX } from "../../sim/town/rail.js";
import { railSpansIn } from "../../sim/town/railSpans.js";
import { spurOf } from "../../sim/town/railSpur.js";
import { siteFor } from "../../sim/town/siteFor.js";
import { townSpanOf } from "../../sim/town/townBridgeDeck.js";
import type { WalkWorld } from "../../sim.js";

/** A place for a car: where its centre stands and the way it faces (a unit vector). */
export type CarPlace = { x: number; z: number; hx: number; hz: number };

const NAMED = ["bridge", "townbridge", "trestle"];
const HEADINGS: Readonly<Record<string, [number, number]>> = { north: [0, 1], south: [0, -1], east: [1, 0], west: [-1, 0] };
/** How far either side of the town the main line's trestles are looked for, metres. */
const TRESTLE_REACH = 3000;

const isNumber = (s: string | undefined): boolean => s !== undefined && /^-?\d+(\.\d+)?$/.test(s);

/** Whether `carat`'s words make sense, before any world stands: null, or what is wrong. */
export function caratProblem(args: readonly string[]): string | null {
  const [a, b, c] = args;
  if (a !== undefined && HEADINGS[a] !== undefined && args.length === 1) return null;
  if (a !== undefined && NAMED.includes(a) && args.length <= 3 && args.slice(1).every(isNumber)) return null;
  if (isNumber(a) && isNumber(b) && args.length <= 3 && (c === undefined || isNumber(c))) return null;
  return "carat takes bridge, townbridge or trestle (then a number and a fraction along it), x z [heading], or north, south, east or west";
}

/** The trestles of a world, as runs from (x0, z0) to (x1, z1): the town's spur's first, then the main line's within `TRESTLE_REACH` of the town. */
export function trestleRuns(seed: number): { x0: number; z0: number; x1: number; z1: number }[] {
  const out: { x0: number; z0: number; x1: number; z1: number }[] = [];
  const spur = spurOf(seed);
  if (spur !== null) {
    for (const run of spur.trestles) {
      const p = spur.points[run.from];
      const q = spur.points[run.to];
      if (p !== undefined && q !== undefined) out.push({ x0: p.x, z0: p.z, x1: q.x, z1: q.z });
    }
  }
  const z = siteFor(seed).anchor.z;
  for (const s of railSpansIn(seed, z - TRESTLE_REACH, z + TRESTLE_REACH)) {
    if (s.kind === "trestle") out.push({ x0: railCenterX(seed, s.a), z0: s.a, x1: railCenterX(seed, s.b), z1: s.b });
  }
  return out;
}

const along = (a: number, b: number, f: number): number => a + (b - a) * f;
const facing = (x0: number, z0: number, x1: number, z1: number): [number, number] => {
  const d = Math.hypot(x1 - x0, z1 - z0);
  return d > 1e-9 ? [(x1 - x0) / d, (z1 - z0) / d] : [0, 1];
};

/** The place `carat`'s words name in a world, or what is wrong. `from` is the car as it is, for a heading alone. */
export function caratPlace(seed: number, args: readonly string[], from: CarPlace): CarPlace | string {
  const problem = caratProblem(args);
  if (problem !== null) return problem;
  const [a, b, c] = args as [string, string | undefined, string | undefined];
  const heading = HEADINGS[a];
  if (heading !== undefined) return { x: from.x, z: from.z, hx: heading[0], hz: heading[1] };
  if (isNumber(a)) {
    const yaw = c === undefined ? 0 : Number(c);
    return { x: Number(a), z: Number(b), hx: Math.sin(yaw), hz: Math.cos(yaw) };
  }
  // A named span: the number of it (jetty, trestle) then the fraction along it.
  const indexed = a === "trestle";
  const n = indexed && b !== undefined ? Math.floor(Number(b)) : 0;
  const fWord = indexed ? c : b;
  const f = Math.max(0, Math.min(1, fWord === undefined ? 0.5 : Number(fWord)));
  if (a === "bridge") {
    const span = worldSpans(seed)[0];
    if (span === undefined) return "this world has no highway bridge";
    const z = along(span.zA, span.zB, f);
    return { x: span.centreX(z), z, hx: 0, hz: 1 };
  }
  if (a === "townbridge") {
    const span = townSpanOf(seed);
    if (span === null) return "this world has no town bridge";
    return { x: span.x, z: along(span.zA, span.zB, f), hx: 0, hz: 1 };
  }
  const runs = trestleRuns(seed);
  const r = runs[n];
  if (r === undefined) return `this world has ${runs.length} trestles near the town`;
  const [hx, hz] = facing(r.x0, r.z0, r.x1, r.z1);
  return { x: along(r.x0, r.x1, f), z: along(r.z0, r.z1, f), hx, hz };
}

/** Puts a car at a place, at rest, grounded on the world's ground; its riders stay in their seats, and `driver` (on foot, a player of the world) is seated at the wheel if the seat is free. */
export function putCar(world: WalkWorld, car: Car, at: CarPlace, driver: number): void {
  car.x = at.x;
  car.z = at.z;
  car.hx = at.hx;
  car.hz = at.hz;
  car.speed = 0;
  car.slip = 0;
  car.steer = 0;
  car.yaw = 0;
  car.gear = 1;
  car.rpm = IDLE_RPM;
  car.shift = 0;
  car.controls = { throttle: 0, turn: 0, handbrake: false, boost: false, horn: false };
  car.owed = 0;
  groundCar(world.carGround, car);
  const p = world.state.players.get(driver);
  if (p !== undefined && p.ride.phase === FOOT && car.seats[0] === 0) {
    car.seats[0] = driver;
    p.ride = { car: car.id, seat: 0, phase: SEATED, ticks: 0 };
  }
  // Everyone in it (the driver just seated too) is put at their seat now, not at the next tick.
  const spot = { x: 0, y: 0, z: 0 };
  for (let seat = 0; seat < 4; seat++) {
    const rider = world.state.players.get(car.seats[seat] as number);
    if (rider === undefined) continue;
    seatPlace(car, seat, spot);
    rider.pos = { x: spot.x, y: spot.y, z: spot.z };
    rider.vel = { x: 0, y: 0, z: 0 };
    rider.grounded = true;
  }
}

/** The console's `carat`: applied by the host's own half (`side.ts`), when a world stands; kept out of the address. */
export const CARAT_COMMANDS: readonly CommandSpec[] = [
  {
    name: "carat",
    kind: "view",
    validate: (args) => caratProblem(args),
    scriptValue: (args) => args.join(" "),
    defaultValue: "",
  },
];
