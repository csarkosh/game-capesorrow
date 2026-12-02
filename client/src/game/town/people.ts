/**
 * Who is in the open shops, and what they are doing: standing and sitting people, drawn from the plan's rooms and nothing else. This is the
 * drawing's, not the simulation's: nothing here is in the plan, nothing is kept between frames, and the same plan gives the same people on
 * every machine (each draw is a hash of the building's id, the unit's id and the person's index, never a random function or the clock).
 *
 * WHAT CAUSES A PERSON. A unit is open: then it has people (a unit shut for the day or vacant has none). They are in the front of the room,
 * within `FRONT_ZONE` of the glass, which is where the room is lit and seen. Each does what people do in that kind of room, at something it
 * holds: staff stand behind the service point and work the till (a bartender wipes the bar); in an office someone sits at a desk and types;
 * in a dining room, a cafe or a counter service room customers sit at tables and booths and eat; at a bar they sit on the stools, stand at
 * a high table with a drink or play pool; in a shop they browse the shelves, racks and cases or wait at the till; in a laundromat they load
 * a washer, fold, wait on a bench or look at their phone; in a workshop someone works at a bench. Where the service point is deeper than the
 * zone, the staff work at something in it instead (stock a shelf, wipe a front table), and if nothing there gives them work they wait in the front of the room, facing into it.
 *
 * WHERE THEY SIT is where the room is drawn with a seat (`seatsOf`, the drawing's own arithmetic, so a sitter is on a seat that stands).
 * Every spot is tried against the room's floor: a standing person is inside it with a margin to each wall, clear of every furnishing's
 * footprint and of the chairs, out of the door's zone and clear of the people already placed, and never faces the glass (unless their task
 * is at something in the window); a person with no clear spot among those tried is not there. What the hash draws: who, which model, which
 * way a standing person faces (a little off square), how tall, how fast and where in the clip they start, so that no two move in step.
 */
import { isOpen, unitHours, type Hours } from "./hours.js";
import { hashN } from "./groundNoise.js";
import { buildingLevels } from "./buildingGeometry.js";
import { feetOf, roomSeats, styleOf, type Seat, type SeatCtx } from "./roomFill.js";
import { BACKDROP_AT } from "./roomLight.js";
import { FACE_D, xd, xp } from "./roomKit.js";
import type { Xf } from "./roomKit.js";
import type { TownGround } from "./townTypes.js";
import type { Building, Furnishing, FurnishingKind, InteriorType, TownPlan, Unit } from "../../sim/town/types.js";

/** The six bodies, by id (`client/assets/models/people.json`): three women's and three men's, each carrying the heads its people wear (`peopleHeads.ts`). */
export const PERSON_MODELS = ["person.f-rainjacket", "person.f-parka", "person.f-fleece", "person.m-puffer", "person.m-hoodie", "person.m-workjacket"] as const;
export type PersonModel = (typeof PERSON_MODELS)[number];

/** The clips the models carry: what a person can be doing. A model that lacks one plays `idle` in its place (said once on the console). */
export const ACTIVITIES = [
  "idle", "browse", "till", "phone", "talk", "drink", "wipe", "fold", "sit_table", "sit_eat", "sit_type", "sit_stool",
  "wait", "arms", "lean", "call", "cup", "listen", "look", "sit_rest", "sit_phone", "walk",
] as const;
export type Activity = (typeof ACTIVITIES)[number];

export type PersonRole = "staff" | "customer";

/** A place to sit that a person is on: which furnishing it belongs to, the height of its top over the floor and its family of clips. */
export type PersonSeat = { readonly furnishing: number; readonly top: number; readonly family: "chair" | "stool" };

/** A person's place in their building's own frame (`s` along the front, `d` into the room, as a `Furnishing`'s) and what is needed to draw them. A sitter's place is the floor under the middle of their seat. */
export type Person = {
  readonly building: number;
  readonly unit: number;
  readonly s: number;
  readonly d: number;
  /** The way they face, a unit vector in (s, d). */
  readonly face: { readonly s: number; readonly d: number };
  readonly model: PersonModel;
  /** Their height against the model's own, 0.95 to 1.04. */
  readonly scale: number;
  /** Where in their clip they start, seconds (they are worked on by the clip's own length). */
  readonly offset: number;
  /** How fast the clip runs for them, 0.85 to 1.1. */
  readonly rate: number;
  /** Their unit's opening hours (`hours.ts`): they are shown only while it is open. Null where the unit has none (it is always shown). */
  readonly hours: Hours | null;
  readonly role: PersonRole;
  /** The clip they play. */
  readonly activity: Activity;
  /** The seat they sit on, or null for a standing person. */
  readonly seat: PersonSeat | null;
  /** The index of the furnishing their task is at (the till, the shelf, the table), or null. */
  readonly target: number | null;
};

/** How far from the glass people are placed, metres (`d`): in front of the room's painted sheet (`roomBackdrop.ts`), which is the part of the room that is drawn. */
export const FRONT_ZONE = BACKDROP_AT - 0.35;
/** How close to a wall (and the back partition) a standing person stands, metres. */
export const WALL_MARGIN = 0.35;
/** How far a person stands from any furnishing's footprint, at least. */
export const FURNITURE_CLEAR = 0.3;
/** How far apart two standing people stand, at least; with a sitter in the pair, `SEATED_APART`. */
export const PEOPLE_APART = 0.7;
export const SEATED_APART = 0.45;
/** How near two who are together in a bar, a restaurant or a cafe are: across a table, on stools side by side, one behind the other at the counter (metres). */
export const TOGETHER = 1.7;
/** How far a standing person stands from a chair, at least. */
const CHAIR_CLEAR = 0.4;
/** Past the door's width on each side, and how deep from the glass, the door's zone reaches. */
export const DOOR_SIDE = 0.45;
export const DOOR_DEEP = 1.6;
/** A furnishing whose centre is within this of the glass stands in the window: a task at it may face the street. */
export const WINDOW_DEPTH = 1.7;
/** A standing person's facing is never within this many degrees of straight out through the glass. */
export const GLASS_ARC = 60;
/** How far behind a service point staff stand, from its edge. */
const STAFF_OFF = 0.45;
/** A hair more than the least distances above, so that a spot is clear by the tests' own arithmetic too. */
const SLACK = 0.01;

/**
 * How far a body reaches from the point it is placed at (its feet's middle, or the floor under a sitter's seat), metres, at the tallest scale:
 * behind it (the back, a hood, a lean), ahead of it (the arms, a cup, a phone or a paper held out; a sitter's knees and feet) and to each side
 * (shoulders and elbows). The models are 0.33 to 0.35 m deep behind their origin at rest (`people.json`'s files, scaled to their height), and their
 * clips bend and reach; these are that with room to spare. A person's body is held inside the room by this, not their feet alone: a spot 0.35 m
 * from the street face of the front wall put the back of someone facing into the room through the glass, which stands 0.15 m in.
 */
export const BODY_REACH = { back: 0.4, ahead: 0.5, side: 0.35 } as const;
export const SEATED_REACH = { back: 0.35, ahead: 0.6, side: 0.3 } as const;
/** How far inside the room's inner faces (and clear of the door's recess) a whole body keeps, metres. */
export const BODY_CLEAR = 0.05;

/** The room a unit's people stand in, in the building's frame: from the inside faces of its side walls (as the room is drawn, 4 cm in from the unit's line) and of its front wall (`FACE_D`, where its glass also stands) to its back wall; and the door's recess, which the room is drawn round. */
export type RoomInner = { readonly s0: number; readonly s1: number; readonly d0: number; readonly d1: number; readonly recess: { readonly s0: number; readonly s1: number; readonly d1: number } | null };

export function roomInner(unit: Unit): RoomInner {
  const r = unit.door.recess;
  return {
    s0: unit.s0 + 0.04, s1: unit.s1 - 0.04, d0: FACE_D, d1: unit.interior.depth,
    // The recess's returns are a wall's thickness either side of the door's opening, and its back is the leaf with its frame.
    recess: r > 0 ? { s0: unit.door.s - unit.door.width / 2 - 0.1, s1: unit.door.s + unit.door.width / 2 + 0.1, d1: r + 0.1 } : null,
  };
}

/** The four corners (s, d) of the rectangle a body at (s, d), facing `face`, covers on the floor (`BODY_REACH`, or `SEATED_REACH` for a sitter). */
export function bodyFootprint(s: number, d: number, face: { readonly s: number; readonly d: number }, seated: boolean): [number, number][] {
  const r = seated ? SEATED_REACH : BODY_REACH;
  const fs = face.s;
  const fd = face.d;
  // The side axis is the facing turned a quarter.
  const ss = -fd;
  const sd = fs;
  const out: [number, number][] = [];
  for (const a of [r.ahead, -r.back]) for (const b of [r.side, -r.side]) out.push([s + fs * a + ss * b, d + fd * a + sd * b]);
  return out;
}

/** Whether a body's whole footprint is inside the room by `BODY_CLEAR`: off every wall, the glass included, and out of the door's recess. */
export function bodyInside(room: RoomInner, s: number, d: number, face: { readonly s: number; readonly d: number }, seated: boolean): boolean {
  const corners = bodyFootprint(s, d, face, seated);
  let s0 = Infinity;
  let s1 = -Infinity;
  let d0 = Infinity;
  let d1 = -Infinity;
  for (const [cs, cd] of corners) {
    if (cs < room.s0 + BODY_CLEAR || cs > room.s1 - BODY_CLEAR || cd < room.d0 + BODY_CLEAR || cd > room.d1 - BODY_CLEAR) return false;
    s0 = Math.min(s0, cs);
    s1 = Math.max(s1, cs);
    d0 = Math.min(d0, cd);
    d1 = Math.max(d1, cd);
  }
  // The recess is a box at the front: its bounds against the footprint's own (a little more than the rectangle, never less).
  const rc = room.recess;
  if (rc !== null && s1 > rc.s0 - BODY_CLEAR && s0 < rc.s1 + BODY_CLEAR && d0 < rc.d1 + BODY_CLEAR) return false;
  return true;
}

/** Most customers a room of each kind has, and the fewest (a bar is never empty). Seated ones in rooms that serve food and drink are more. */
const CUSTOMERS: Record<InteriorType, readonly [number, number]> = {
  "retail aisles": [0, 2], "counter service": [0, 4], "dining room": [0, 4], bar: [1, 5], laundromat: [0, 2], office: [0, 1], workshop: [0, 0], lobby: [0, 1], empty: [0, 0],
};

/** The most customers a bar and a dining room that are open in the evening have at the peak. */
/** How deep behind the glass (metres) the evening's crowd of a bar or a dining room stands. */
export const PEAK_ZONE = { bar: 7.4, dining: 4.6 } as const;
export const BAR_PEAK_MOST = 12;
export const DINING_PEAK_MOST = 8;

/**
 * The hours the evening's extra customers are there: a bar's peak is from 20:00 to 01:00 (not its trough, as the small hours and the afternoon are), a dining room's from 18:00 to 22:00. Null where the unit is not open through
 * the whole of it (a cafe that shuts at five has no evening), and where the room is neither.
 */
export function peakOf(b: Building, unit: Unit, type: InteriorType): Hours | null {
  const hours = unitHours(b, unit);
  if (hours === null || hours === "always") return null;
  const bar = type === "bar";
  if (!bar && type !== "dining room" && type !== "counter service") return null;
  const samples = bar ? [20, 21.5, 23.5, 0.5] : [18, 19.5, 21.5];
  return samples.every((h) => isOpen(hours, h)) ? (bar ? { open: 20, close: 1 } : { open: 18, close: 22 }) : null;
}

const SERVICE: readonly FurnishingKind[] = ["checkout", "counter", "desk"];
const BROWSED = new Set<FurnishingKind>(["shelf run", "rack", "cooler", "display case", "bin", "stand", "endcap"]);
const WORKED = new Set<FurnishingKind>(["bench", "rack", "machine", "lift"]);

/** A draw in [0, 1) for a person of a unit: the building, the unit, the person's index and what the draw is for. */
const roll = (building: number, unit: number, index: number, salt: number): number => hashN(building, unit, index, salt);

/** A furnishing's long axis (a unit vector), its length, its width. A thing wider than it is long is turned a quarter. */
function longAxis(f: Furnishing): { ax: number; ad: number; len: number; wid: number } {
  if (f.sx >= f.sd) return { ax: f.dir.x, ad: f.dir.z, len: f.sx, wid: f.sd };
  return { ax: -f.dir.z, ad: f.dir.x, len: f.sd, wid: f.sx };
}

/** The distance from a point to a furnishing's footprint (0 inside it). */
export function distanceToFootprint(f: Furnishing, s: number, d: number): number {
  const ds = s - f.s;
  const dd = d - f.d;
  const along = ds * f.dir.x + dd * f.dir.z;
  const across = -ds * f.dir.z + dd * f.dir.x;
  return Math.hypot(Math.max(Math.abs(along) - f.sx / 2, 0), Math.max(Math.abs(across) - f.sd / 2, 0));
}

/** How far a ray from (s, d) toward the unit vector (ns, nd) goes before it meets a wall of the room. */
function toWall(unit: { s0: number; s1: number; depth: number }, s: number, d: number, ns: number, nd: number): number {
  let t = Infinity;
  if (ns > 1e-9) t = Math.min(t, (unit.s1 - s) / ns);
  if (ns < -1e-9) t = Math.min(t, (unit.s0 - s) / ns);
  if (nd > 1e-9) t = Math.min(t, (unit.depth - d) / nd);
  if (nd < -1e-9) t = Math.min(t, (0 - d) / nd);
  return t;
}

/** A place and the way to face there. */
type Spot = { s: number; d: number; fs: number; fd: number };
/** A thing to do at a spot: the clip, the furnishing it is at, and the seat if it is a sitter's. */
type Task = Spot & { activity: Activity; target: number | null; seat: Seat | null };

/** Turns a facing by `radians`. */
function turned(fs: number, fd: number, radians: number): { s: number; d: number } {
  const c = Math.cos(radians);
  const n = Math.sin(radians);
  return { s: fs * c - fd * n, d: fs * n + fd * c };
}

/**
 * The spots beside a furnishing's long side: `sides` in the order tried (+1 and -1 are the two normals of the long axis), each at `off`
 * metres from the edge, slid along the furnishing by each of `slides` (a fraction of half its length), facing it.
 */
function besideLong(f: Furnishing, off: number, sides: readonly number[], slides: readonly number[]): Spot[] {
  const { ax, ad, len, wid } = longAxis(f);
  const out: Spot[] = [];
  for (const t of slides) {
    const u = Math.max(-1, Math.min(1, t)) * Math.max(0, len / 2 - 0.2);
    for (const sg of sides) {
      const ns = -ad * sg;
      const nd = ax * sg;
      const reach = wid / 2 + off;
      out.push({ s: f.s + ax * u + ns * reach, d: f.d + ad * u + nd * reach, fs: -ns, fd: -nd });
    }
  }
  return out;
}

/** The spots at either end of a furnishing's long axis, in line with it, facing the furnishing (the end of a counter, where a cashier stands). `first` says which end is tried first. */
function atEnds(f: Furnishing, first: boolean): Spot[] {
  const { ax, ad, len } = longAxis(f);
  const reach = len / 2 + STAFF_OFF;
  const ends = first ? [1, -1] : [-1, 1];
  return ends.map((e) => ({ s: f.s + ax * reach * e, d: f.d + ad * reach * e, fs: -ax * e, fd: -ad * e }));
}

function modelFor(building: number, unit: number, index: number, used: Set<PersonModel>): PersonModel {
  const start = Math.floor(roll(building, unit, index, 10) * PERSON_MODELS.length);
  for (let k = 0; k < PERSON_MODELS.length; k++) {
    const m = PERSON_MODELS[(start + k) % PERSON_MODELS.length] as PersonModel;
    if (!used.has(m)) {
      used.add(m);
      return m;
    }
  }
  return PERSON_MODELS[start] as PersonModel;
}

/** The facing of a standing person at a spot: up to 15 degrees either way from square to what they face. A sitter faces as the seat does. */
function facingOf(building: number, unit: number, index: number, spot: Spot, sitting: boolean): { s: number; d: number } {
  if (sitting) return { s: spot.fs, d: spot.fd };
  return turned(spot.fs, spot.fd, (roll(building, unit, index, 11) * 2 - 1) * ((15 * Math.PI) / 180));
}

/** Whether a facing points out through the glass: within `GLASS_ARC` degrees of straight out (toward d = 0). */
export function facesGlass(face: { readonly s: number; readonly d: number }): boolean {
  return -face.d > Math.cos((GLASS_ARC * Math.PI) / 180);
}

/** The seats a unit's room is drawn with, by furnishing, from the drawing's own arithmetic (`roomSeats`). */
export function unitSeats(b: Building, unit: Unit): Seat[][] {
  const inner = { s0: unit.s0 + 0.04, s1: unit.s1 - 0.04 };
  const seed = b.id * 31 + unit.id;
  const trade = unit.tenant?.trade ?? null;
  const ctx: SeatCtx = {
    seed, style: styleOf(seed, trade, b.era, unit.tenant?.opened ?? 0, unit.remodel?.decade ?? 0), feet: feetOf(unit.interior.furnishings),
    door: { s: unit.door.s, w: unit.door.width }, s0: inner.s0, s1: inner.s1, d1: unit.interior.depth, chairs: [], detail: "full", trade,
  };
  return roomSeats(ctx, unit.interior.furnishings);
}

/**
 * The people of one open unit, standing within `zone` metres of the glass (the front of the room, where it is seen from the street, unless a room's
 * whole depth is asked for: `roomPeople`).
 */
function unitPeople(b: Building, unit: Unit, zone: number = FRONT_ZONE): Person[] {
  const id = b.id;
  const uid = unit.id;
  const room = unit.interior;
  const furn = room.furnishings;
  const top = Math.min(room.depth - WALL_MARGIN, zone);
  // The evening's crowd of a bar or a dining room stands and sits a little deeper than the day's (the room is drawn whole to its back wall: `peakOf`): from this customer's index on, to this depth.
  let crowdFrom = Infinity;
  const topOf = (index: number): number => (index >= crowdFrom ? Math.min(room.depth - WALL_MARGIN, Math.max(zone, room.type === "bar" ? PEAK_ZONE.bar : PEAK_ZONE.dining)) : top);
  const inner = { s0: unit.s0 + 0.04, s1: unit.s1 - 0.04 };
  const bounds = { s0: inner.s0, s1: inner.s1, depth: room.depth };
  const body = roomInner(unit);
  const doorS0 = unit.door.s - unit.door.width / 2 - DOOR_SIDE;
  const doorS1 = unit.door.s + unit.door.width / 2 + DOOR_SIDE;
  const seatsBy = unitSeats(b, unit);
  const allSeats = seatsBy.flat();
  // Chairs are in the way of a person standing; seats drawn at tables and desks only (a stool row's and a bench's are in their furnishing's footprint).
  const chairObstacles = allSeats.filter((q) => q.family === "chair" && (furn[q.furnishing] as Furnishing).kind !== "booth" && (furn[q.furnishing] as Furnishing).kind !== "bench" && (furn[q.furnishing] as Furnishing).kind !== "couch");

  type Draft = { s: number; d: number; sitting: boolean; role: PersonRole; index: number; activity: Activity; face: { s: number; d: number }; seat: Seat | null; target: number | null; zoneCounter: boolean };
  const drafts: Draft[] = [];
  const taken = new Set<string>();
  const seatKey = (q: Seat): string => `${q.furnishing}:${q.s.toFixed(3)}:${q.d.toFixed(3)}`;

  /** Whether a standing person may stand here, with this facing, for a task at `target`. */
  const standClear = (t: Spot, index: number, target: number | null): boolean => {
    const face = facingOf(id, uid, index, t, false);
    const inWindow = target !== null && (furn[target] as Furnishing).d <= WINDOW_DEPTH;
    if (facesGlass(face) && !inWindow) return false;
    if (t.s < inner.s0 + WALL_MARGIN || t.s > inner.s1 - WALL_MARGIN || t.d < WALL_MARGIN || t.d > topOf(index)) return false;
    if (t.s > doorS0 - SLACK && t.s < doorS1 + SLACK && t.d < DOOR_DEEP + SLACK) return false;
    if (!bodyInside(body, t.s, t.d, face, false)) return false;
    for (const f of furn) if (distanceToFootprint(f, t.s, t.d) < FURNITURE_CLEAR + SLACK) return false;
    for (const q of chairObstacles) if (Math.hypot(q.s - t.s, q.d - t.d) < CHAIR_CLEAR + SLACK) return false;
    for (const p of drafts) if (Math.hypot(p.s - t.s, p.d - t.d) < (p.sitting ? SEATED_APART : PEOPLE_APART) + SLACK) return false;
    return true;
  };
  /** Whether a seat may be sat on: free, in the front zone, inside the room and no other furnishing's, apart from the people there. */
  const seatClear = (q: Seat, index: number): boolean => {
    const side = index >= crowdFrom ? WALL_MARGIN : 0.2;
    if (taken.has(seatKey(q)) || q.d > topOf(index) || q.d < 0.2 || q.s < inner.s0 + side || q.s > inner.s1 - side) return false;
    if (!bodyInside(body, q.s, q.d, { s: q.fs, d: q.fd }, true)) return false;
    for (const [k, f] of furn.entries()) if (k !== q.furnishing && distanceToFootprint(f, q.s, q.d) < 0.05) return false;
    for (const p of drafts) if (Math.hypot(p.s - q.s, p.d - q.d) < SEATED_APART + SLACK) return false;
    return true;
  };
  const place = (t: Task, index: number, role: PersonRole, zoneCounter = false): boolean => {
    if (t.seat !== null) {
      if (!seatClear(t.seat, index)) return false;
      taken.add(seatKey(t.seat));
    } else if (!standClear(t, index, t.target)) return false;
    drafts.push({ s: t.s, d: t.d, sitting: t.seat !== null, role, index, activity: t.activity, face: facingOf(id, uid, index, t, t.seat !== null), seat: t.seat, target: t.target, zoneCounter });
    return true;
  };
  const firstTask = (tasks: readonly Task[], index: number, role: PersonRole, zoneCounter = false): boolean => {
    for (const t of tasks) if (place(t, index, role, zoneCounter)) return true;
    return false;
  };
  const stand = (f: Furnishing, k: number, spots: readonly Spot[], activity: Activity): Task[] => spots.map((s) => ({ ...s, activity, target: k, seat: null }));
  const sit = (q: Seat, activity: Activity): Task => ({ s: q.s, d: q.d, fs: q.fs, fd: q.fd, activity, target: q.furnishing, seat: q });
  const indexed = furn.map((f, k) => ({ f, k }));

  // ---- Staff
  const index0 = 0;
  const staffOn = roll(id, uid, 0, 1) < 0.9;
  const slideA = (roll(id, uid, 0, 4) - 0.5) * 0.9;
  const front = [slideA, 0, slideA * -0.6, 0.5, -0.5, 0.25, -0.25];
  let service: { f: Furnishing; k: number } | null = null;
  for (const kind of SERVICE) {
    const hit = indexed.find((q) => q.f.kind === kind);
    if (hit !== undefined) {
      service = hit;
      break;
    }
  }
  /** Spots behind a counter (the long side with less clear floor to a wall), a little nearer, and at its end; facing it. */
  const behindOf = (f: Furnishing): { sg: number; spots: Spot[] } => {
    const { ax, ad, wid } = longAxis(f);
    const clear = (sg: number): number => toWall(bounds, f.s, f.d, -ad * sg, ax * sg) - wid / 2;
    const a = clear(1);
    const c = clear(-1);
    const sg = a < c - 1e-9 ? 1 : c < a - 1e-9 ? -1 : roll(id, uid, 0, 3) < 0.5 ? 1 : -1;
    return { sg, spots: [...besideLong(f, STAFF_OFF, [sg], front), ...besideLong(f, STAFF_OFF - 0.1, [sg], [slideA, 0]), ...atEnds(f, roll(id, uid, 0, 9) < 0.5)] };
  };
  let behind = 1;
  if (service !== null) behind = behindOf(service.f).sg;
  const office = room.type === "office" || room.type === "lobby";
  const deskSeats = indexed.filter((q) => q.f.kind === "desk").flatMap((q) => seatsBy[q.k] as Seat[]);
  let staffAtCounter = false;
  if (staffOn && room.type !== "laundromat" && room.type !== "empty") {
    let done = false;
    if (room.type === "workshop") {
      for (const { f, k } of indexed) {
        if (done || !WORKED.has(f.kind)) continue;
        done = firstTask(stand(f, k, besideLong(f, 0.5, roll(id, uid, 0, 5) < 0.5 ? [1, -1] : [-1, 1], front), "till"), index0, "staff");
      }
    } else {
      if (office) for (const q of deskSeats) if (!done) done = firstTask([sit(q, "sit_type")], index0, "staff");
      if (!done && service !== null) {
        const bar = room.type === "bar";
        const activity: Activity = bar && roll(id, uid, 0, 15) < 0.5 ? "wipe" : "till";
        done = firstTask(stand(service.f, service.k, behindOf(service.f).spots, activity), index0, "staff", true);
        staffAtCounter = done;
      }
      if (!done) {
        // The service point is out of the front zone (or has no room behind it): work at something in it instead.
        for (const { f, k } of indexed) {
          if (done || f.d > top + 1) continue;
          const sides = roll(id, uid, 0, 5) < 0.5 ? [1, -1] : [-1, 1];
          if (BROWSED.has(f.kind) && f.kind !== "stand") done = firstTask(stand(f, k, besideLong(f, 0.55, sides, front), "browse"), index0, "staff");
          else if ((f.kind === "table" || f.kind === "hightable" || f.kind === "pool table") && (room.type === "dining room" || room.type === "counter service" || room.type === "bar")) done = firstTask(stand(f, k, besideLong(f, 0.5, sides, front), "wipe"), index0, "staff");
          else if (f.kind === "counter" || f.kind === "checkout") done = firstTask(stand(f, k, behindOf(f).spots, "till"), index0, "staff", true);
        }
      }
      if (!done && service !== null) {
        // Nothing in the front zone gives them work (the counter is deeper than the zone and the front holds a bench, a window bar and plants): they wait in the front of the room,
        // between the door and the counter, facing into it, where a customer coming in finds them. Not at a task, so not at a furnishing.
        const waits: Task[] = [];
        for (const dd of [1.6, 1.2, 1.9, 0.9]) for (const ds of [0, 0.9, -0.9, 1.8, -1.8]) waits.push({ s: service.f.s + ds, d: dd, fs: 0, fd: 1, activity: "wait", target: null, seat: null });
        done = firstTask(waits, index0, "staff");
      }
    }
  }

  // ---- Customers
  const [least, mostDay] = CUSTOMERS[room.type];
  const r = roll(id, uid, 1, 2);
  const seatedRoom = room.type === "dining room" || room.type === "counter service";
  const raw = room.type === "bar" ? 1 + (r < 0.15 ? 0 : r < 0.4 ? 1 : r < 0.65 ? 2 : r < 0.85 ? 3 : 4) : seatedRoom ? (r < 0.25 ? 0 : r < 0.5 ? 1 : r < 0.7 ? 2 : r < 0.88 ? 3 : 4) : r < 0.3 ? 0 : r < 0.7 ? 1 : r < 0.9 ? 2 : 3;
  // At a bar, a restaurant or a cafe nobody is on their own: the customers come two together (an odd one out has someone to be with: one is never one).
  const social = room.type === "bar" || seatedRoom;
  const evenOf = (n: number, most: number): number => (social && n % 2 === 1 ? (n + 1 <= most ? n + 1 : n - 1) : n);
  // The day's customers; and, in a bar or a dining room that is open into the evening, the evening's crowd on top, who are there only in its peak (`peakOf`).
  const peak = peakOf(b, unit, room.type);
  const baseWant = evenOf(Math.max(least, Math.min(mostDay, raw)), mostDay);
  const crowd = peak === null ? 0 : room.type === "bar" ? 5 + Math.floor(roll(id, uid, 1, 25) * 4) : 2 + Math.floor(roll(id, uid, 1, 25) * 3);
  const most = peak === null ? mostDay : room.type === "bar" ? BAR_PEAK_MOST : DINING_PEAK_MOST;
  const want = peak === null ? baseWant : evenOf(Math.min(most, baseWant + crowd), most);
  if (peak !== null) crowdFrom = 1 + baseWant;
  type Kind = "queue" | "aisle" | "seat" | "stool" | "hightable" | "pool" | "wash" | "fold" | "bench" | "wall" | "work";
  const kinds: Kind[] = [];
  switch (room.type) {
    case "retail aisles": kinds.push("aisle", "queue"); break;
    case "counter service": case "dining room": kinds.push("seat", "seat", "stool", "queue", "aisle"); break;
    case "bar": kinds.push("stool", "stool", "hightable", "pool", "seat"); break;
    case "laundromat": kinds.push("wash", "fold", "bench", "wall"); break;
    case "office": kinds.push("work", "bench", "queue"); break;
    case "lobby": kinds.push("bench", "wall", "queue"); break;
    default: break;
  }
  let queued = 0;
  let queueFirst: Task | null = null;
  let lastTable = -1;
  // The first of two who are together: what they were put at and where, so that the second is put with them.
  let mateKind: Kind | null = null;
  let mateAt: { s: number; d: number } | null = null;
  const seatsOfKinds = (ks: FurnishingKind[]): Seat[] => indexed.filter((q) => ks.includes(q.f.kind)).flatMap((q) => seatsBy[q.k] as Seat[]);
  for (let k = 0; k < want && kinds.length > 0; k++) {
    const index = 1 + k;
    // The first of two found no place: the second does not come in alone.
    if (social && k % 2 === 1 && mateKind === null) continue;
    const sides = roll(id, uid, index, 5) < 0.5 ? [1, -1] : [-1, 1];
    const t0 = (roll(id, uid, index, 6) - 0.5) * 1.2;
    const slides = [t0, 0, -t0, 0.5, -0.5, 0.8, -0.8];
    const start = Math.floor(roll(id, uid, index, 7) * kinds.length);
    const shuffled = (list: readonly { f: Furnishing; k: number }[], salt: number): { f: Furnishing; k: number }[] => {
      const n = list.length;
      const at = n === 0 ? 0 : Math.floor(roll(id, uid, index, salt) * n);
      return list.map((_, j) => list[(at + j) % n] as { f: Furnishing; k: number });
    };
    let done = false;
    // The second of two goes where the first went: the same table, the next stool, behind them in the line. Elsewhere only if there is no room there.
    const second = social && k % 2 === 1 && mateKind !== null && mateAt !== null;
    const turn: Kind[] = second ? [mateKind as Kind, ...kinds.filter((q) => q !== mateKind)] : kinds.map((_, a) => kinds[(start + a) % kinds.length] as Kind);
    const with_ = mateAt;
    let used: Kind | null = null;
    for (let a = 0; a < turn.length && !done; a++) {
      const kind = turn[a] as Kind;
      const phoneOrTalk: Activity = roll(id, uid, index, 16) < 0.5 ? "phone" : "talk";
      switch (kind) {
        case "queue": {
          if (service === null) break;
          if (queued === 0) {
            const tasks: Task[] = [];
            for (const off of [0.5, 0.8, 1.1, 1.4]) tasks.push(...stand(service.f, service.k, besideLong(service.f, off, [-behind], [slideA, slideA * 0.5, 0, 0.4, -0.4]), phoneOrTalk));
            for (const t of tasks) {
              if (place(t, index, "customer")) {
                queueFirst = t;
                queued = 1;
                done = true;
                break;
              }
            }
          } else if (queueFirst !== null) {
            // The next in line, 0.8 m behind the first, on the same line.
            const back: Task = { ...queueFirst, s: queueFirst.s - queueFirst.fs * 0.8, d: queueFirst.d - queueFirst.fd * 0.8 };
            if (place(back, index, "customer")) {
              queued++;
              done = true;
            }
          }
          break;
        }
        case "aisle": {
          const act: Activity = roll(id, uid, index, 17) < 0.75 ? "browse" : "phone";
          for (const { f, k: fk } of shuffled(indexed.filter((q) => BROWSED.has(q.f.kind)), 8)) {
            if (done) break;
            done = firstTask(stand(f, fk, besideLong(f, 0.55, sides, slides), act), index, "customer");
          }
          break;
        }
        case "seat": {
          const seats = seatsOfKinds(["table", "booth"]);
          // The same table as the last sitter half the time: two at one table face each other.
          const order = seats.map((_, j) => seats[(Math.floor(roll(id, uid, index, 8) * seats.length) + j) % seats.length] as Seat);
          const same = lastTable >= 0 && (second || roll(id, uid, index, 18) < 0.5) ? order.filter((q) => q.furnishing === lastTable) : [];
          const act: Activity = roll(id, uid, index, 19) < 0.6 ? "sit_eat" : "sit_table";
          for (const q of [...same, ...order]) {
            if (place(sit(q, act), index, "customer")) {
              lastTable = q.furnishing;
              done = true;
              break;
            }
          }
          break;
        }
        case "stool": {
          const stools = seatsOfKinds(["stool row", "windowbar"]);
          const shuffledStools = stools.map((_, j) => stools[(Math.floor(roll(id, uid, index, 8) * stools.length) + j) % stools.length] as Seat);
          // The second of two takes the stool nearest the first.
          const order = second && with_ !== null ? [...shuffledStools].sort((p, q) => Math.hypot(p.s - with_.s, p.d - with_.d) - Math.hypot(q.s - with_.s, q.d - with_.d)) : shuffledStools;
          for (const q of order) {
            // Seated at a window bar, side-on to the glass: not looking out through it.
            const turnedQ: Seat = (furn[q.furnishing] as Furnishing).kind === "windowbar" ? { ...q, fs: roll(id, uid, index, 12) < 0.5 ? 1 : -1, fd: 0 } : q;
            if (place(sit(turnedQ, "sit_stool"), index, "customer")) {
              done = true;
              break;
            }
          }
          break;
        }
        case "hightable": {
          const tables = indexed.filter((q) => q.f.kind === "hightable");
          // The table of the last person at one, the other side of it, if there is one: two facing each other across it.
          const ordered = [...tables.filter((q) => q.k === lastTable), ...shuffled(tables.filter((q) => q.k !== lastTable), 8)];
          const act: Activity = roll(id, uid, index, 20) < 0.6 ? "drink" : "talk";
          for (const { f, k: fk } of ordered) {
            if (done) break;
            done = firstTask(stand(f, fk, besideLong(f, 0.55, sides, [0]), act), index, "customer");
            if (done) lastTable = fk;
          }
          break;
        }
        case "pool": {
          const act: Activity = roll(id, uid, index, 21) < 0.6 ? "talk" : "idle";
          for (const { f, k: fk } of indexed.filter((q) => q.f.kind === "pool table")) if (!done) done = firstTask(stand(f, fk, besideLong(f, 0.6, sides, slides), act), index, "customer");
          break;
        }
        case "wash": {
          for (const { f, k: fk } of shuffled(indexed.filter((q) => q.f.kind === "washer row"), 8)) if (!done) done = firstTask(stand(f, fk, besideLong(f, 0.55, sides, slides), "browse"), index, "customer");
          break;
        }
        case "fold": {
          for (const { f, k: fk } of shuffled(indexed.filter((q) => q.f.kind === "table" || q.f.kind === "leaner"), 8)) if (!done) done = firstTask(stand(f, fk, besideLong(f, 0.5, sides, slides), "fold"), index, "customer");
          break;
        }
        case "bench": {
          const seats = seatsOfKinds(["bench", "couch"]);
          const order = seats.map((_, j) => seats[(Math.floor(roll(id, uid, index, 8) * seats.length) + j) % seats.length] as Seat);
          for (const q of order) {
            if (place(sit(q, "sit_table"), index, "customer")) {
              done = true;
              break;
            }
          }
          break;
        }
        case "wall": {
          // By a side wall looking at a phone, turned toward the room.
          const left = roll(id, uid, index, 22) < 0.5;
          // Their back to the wall, the whole of them off it.
          const off = Math.max(WALL_MARGIN, BODY_REACH.back + BODY_CLEAR + SLACK);
          const wallS = left ? inner.s0 + off : inner.s1 - off;
          const tasks: Task[] = [];
          for (const dd of [2.2, 3.0, 3.7, 2.6, 3.4]) for (const inset of [0.02, 0.5]) tasks.push({ s: wallS + (left ? inset : -inset), d: dd, fs: left ? 1 : -1, fd: 0, activity: "phone", target: null, seat: null });
          done = firstTask(tasks, index, "customer");
          break;
        }
        case "work": {
          // Standing by a cabinet or the water cooler, or the copier: on the phone or looking something up.
          const act: Activity = roll(id, uid, index, 23) < 0.5 ? "phone" : "browse";
          for (const { f, k: fk } of shuffled(indexed.filter((q) => q.f.kind === "cabinet" || q.f.kind === "water cooler" || q.f.kind === "machine" || q.f.kind === "rack"), 8)) {
            if (!done) done = firstTask(stand(f, fk, besideLong(f, 0.55, sides, slides), act), index, "customer");
          }
          break;
        }
      }
      if (done) used = kind;
    }
    if (done && used !== null && k % 2 === 0) {
      const put = drafts[drafts.length - 1] as { s: number; d: number };
      mateKind = used;
      mateAt = { s: put.s, d: put.d };
    }
    if (social && k % 2 === 1) {
      // Two together, or neither: where the second found no place within `TOGETHER` of the first (the next table was full, the bar had one stool), both are
      // left out, and their seats and their place in the line are free again.
      const mine = done ? (drafts[drafts.length - 1] as { s: number; d: number }) : null;
      const apart = mine === null || with_ === null ? Infinity : Math.hypot(mine.s - with_.s, mine.d - with_.d);
      if (apart > TOGETHER) {
        for (let back = 0; back < (done ? 2 : 1); back++) {
          const gone = drafts[drafts.length - 1];
          if (gone === undefined || gone.role !== "customer") break;
          drafts.pop();
          if (gone.seat !== null) taken.delete(seatKey(gone.seat));
          if (queueFirst !== null && gone.target === queueFirst.target && !gone.sitting && queued > 0) {
            queued--;
            if (queued === 0) queueFirst = null;
          }
        }
      }
      mateKind = null;
      mateAt = null;
    }
  }

  // A customer at the counter and the clerk across it: about half the time they talk.
  if (staffAtCounter && queueFirst !== null && roll(id, uid, 1, 24) < 0.5) {
    const clerk = drafts.find((p) => p.role === "staff" && p.zoneCounter);
    const guest = drafts.find((p) => p.role === "customer" && !p.sitting && p.target === (service === null ? -2 : service.k));
    if (clerk !== undefined && guest !== undefined) {
      clerk.activity = "talk";
      guest.activity = "talk";
    }
  }

  const used = new Set<PersonModel>();
  return drafts.map((p) => ({
    building: id, unit: uid, s: Math.round(p.s * 1000) / 1000, d: Math.round(p.d * 1000) / 1000, face: p.face,
    model: modelFor(id, uid, p.index, used),
    scale: 0.95 + roll(id, uid, p.index, 12) * 0.09,
    offset: roll(id, uid, p.index, 13) * 60,
    rate: 0.85 + roll(id, uid, p.index, 14) * 0.25,
    hours: p.role === "customer" && peak !== null && p.index - 1 >= baseWant ? peak : unitHours(b, unit), role: p.role, activity: p.activity,
    seat: p.seat === null ? null : { furnishing: p.seat.furnishing, top: p.seat.top, family: p.seat.family },
    target: p.target,
  }));
}

/** The people of one open unit placed over the whole room, to its back wall less a margin: for the copy of the room a player walks into (`insideParts.ts`), where they are not only seen through the glass. */
export function roomPeople(b: Building, unit: Unit): readonly Person[] {
  return unit.state === "open" ? unitPeople(b, unit, Infinity) : [];
}

const cache = new WeakMap<TownPlan, readonly Person[]>();

/** Everyone standing in the town's open shops. The same plan gives the same people. */
export function peopleFor(plan: TownPlan): readonly Person[] {
  const known = cache.get(plan);
  if (known !== undefined) return known;
  const byId = new Map<number, Building>();
  for (const b of plan.buildings) byId.set(b.id, b);
  const out: Person[] = [];
  for (const use of plan.uses) {
    const b = byId.get(use.building);
    if (b === undefined || use.frame === null) continue;
    for (const unit of use.units) if (unit.state === "open") out.push(...unitPeople(b, unit));
  }
  cache.set(plan, out);
  return out;
}

/** Where a person stands in the world, and which way they face (yaw 0 looks toward +z; a body's matrix turns +z toward +x with it). */
export type PersonWorld = { readonly x: number; readonly y: number; readonly z: number; readonly yaw: number };

const frames = new WeakMap<TownGround, Map<number, { xf: Xf; floorY: number } | null>>();

/** The building's front frame in the world and the height of its rooms' floor, as the town draws them (`buildingLevels`). */
function frameOf(g: TownGround, plan: TownPlan, building: number): { xf: Xf; floorY: number } | null {
  let byBuilding = frames.get(g);
  if (byBuilding === undefined) {
    byBuilding = new Map();
    frames.set(g, byBuilding);
  }
  const known = byBuilding.get(building);
  if (known !== undefined) return known;
  const b = plan.buildings.find((c) => c.id === building);
  const levels = b === undefined ? null : buildingLevels(g, b);
  const made = levels === null || levels.xf === null ? null : { xf: levels.xf, floorY: levels.frontFloorY };
  byBuilding.set(building, made);
  return made;
}

export function personWorld(g: TownGround, plan: TownPlan, person: Person): PersonWorld {
  const frame = frameOf(g, plan, person.building);
  if (frame === null) throw new Error(`building ${person.building} has no front to stand in`);
  const at = xp(frame.xf, person.s, person.d, frame.floorY);
  const way = xd(frame.xf, person.face.s, person.face.d);
  return { x: at[0], y: at[1], z: at[2], yaw: Math.atan2(way[0], way[2]) };
}
