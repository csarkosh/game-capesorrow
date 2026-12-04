/**
 * Who is outside in the downtown, and why: people who STAND or SIT somewhere for a reason, at the hours that reason holds. This is the drawing's,
 * not the simulation's, as `people.ts` is: nothing here is in the plan, nothing is kept between frames, and the same plan gives the same people
 * on every machine (every draw is a hash of a unit's, a bench's or a corner's id and the slot's index, never a random function or the clock).
 * `people.ts` keeps the people inside the rooms; this file is the street's.
 *
 * A person outside is a SLOT: a place, a reason, a clip (one of the models' clips; there is no walking clip) and the hours of the day
 * they are there. `REASONS` is the table of reasons as data, a row each, for the owner to read and change: what a reason needs near it, where the
 * person stands against it, the clips and how often each, how many it puts at one place at once, and its bands (the stretches of the day it holds,
 * each with how many stays it tries at a place, and how long each lasts). A slot's own start and its length are drawn from its band by a hash, and its
 * edges are moved by up to a quarter hour, so that a street does not fill or empty on the stroke of an hour. A game hour is two real minutes, so a
 * stay is half an hour at the least (a real minute), mostly 0.6 to 1.5 hours, a bench's 1 to 3 and a corner's 0.3 to 0.5: what the eye turns away
 * from it finds again, and a street changes slowly, since nobody walks in or out.
 *
 * DOWNTOWN is the core, dock and waterfront districts' lots, the benches and corners beside them, and the quay's apron where they stand on it.
 * No one is put on a house street, the highway strip or at the mill.
 *
 * A BUSINESS'S OWN HOURS BIND: a slot tied to a unit is inside that unit's opening hours (`unitHours`); a vacant or shut unit gives none, and a
 * tavern's last people leave at its closing.
 *
 * WHERE EXACTLY. On the sidewalk or the apron: out of every roadway (each street's own width and the curb returns' discs), out of every building,
 * more than `PROP_CLEAR` from any prop's box (`plan.props`, the benches but their own, the sidewalk's signs, the harbour's lights and the quay's
 * bollards), out of every door's way (its width and a step each side, a person's depth in front), at least `PEOPLE_APART` from anyone there at the
 * same time but those who talk together (two 0.9 to 1.1 m apart, each turned to the other and opened toward the street; three 0.9 to 1.2 m from each
 * other in an L or a loose circle open toward the street) and two side by side on a bench, and where the walk is wide enough, with a metre of it clear to
 * pass (on its street side, for two or three, however narrow the walk). ONE ALONE STANDS AT AN EDGE: within `ANCHOR` of a wall, a window, a door's
 * jamb, a pole, a sign, a bench or a prop's box, at a corner's curb or at the quay's bull rail, and never in the middle third of a walk's width; two or
 * three who talk may stand out to `GROUP_OUT`. Every place is a world place, and its height is the town ground's (`outdoorWorld`).
 *
 * HOW MANY. People gather where people are: a reason caps how many it puts at one place at once (`cap`), a trade caps all the reasons at one unit
 * (`unitCap`: five at a cafe's, a restaurant's, a tavern's or the theater's door, three at the grocery's, the post office's or the bank's, two at any
 * other), and the whole downtown is held under a ceiling that follows the hour of the day and the town's open units (`ceilingAt`): the means are tuned
 * to sit under it, and a last pass drops whoever would take it over, the people of the places that do not gather first (`GATHER`, `SOCIAL`, the quay),
 * in the order of a hash.
 *
 * WHICH WAY. Nobody faces a blank wall or a pole with their nose at it (`facingClear`). A person who waits faces the street, turned 20 to 50 degrees
 * toward the way someone would come (`WAIT_TURN`), a person on a phone or with a cup anywhere but into the wall, a window shopper the glass of a display
 * window, a leaner straight out from the wall they lean on, a corner's waiter the crossing, one at the quay's rail the water, three who talk their
 * middle, a bench's sitter as the bench does.
 *
 * The same trade of care keeps neighbours different: nobody within `NEIGHBOUR` of another at the same time is the same model.
 */
import { unitHours, wrapHour, type Hours } from "./hours.js";
import { segDist } from "../../sim/town/geom.js";
import { frontStreetOf } from "../../sim/town/port/frontStreet.js";
import { hashN } from "./groundNoise.js";
import { PERSON_MODELS, type Activity, type PersonModel, type PersonSeat, type PersonWorld } from "./people.js";
import { BOLLARD_STEP, freePieces } from "./quayGeometry.js";
import type { TownGround } from "./townTypes.js";
import { bearingU } from "../../sim/town/bearings.js";
import { POST_BEHIND, junctionSigns, signedJunctions } from "../../sim/town/junctionSigns.js";
import { QUAY_APRON } from "../../sim/town/levels.js";
import type { Block, Building, BuildingUse, District, Junction, Street, StreetEdge, TownPlan, Trade, Unit } from "../../sim/town/types.js";

/** The districts whose streets are downtown. */
export const DOWNTOWN: readonly District[] = ["core", "dock", "waterfront"];
export const isDowntown = (d: District | undefined): boolean => d !== undefined && DOWNTOWN.includes(d);

/** How far a person stands from any prop's box, a roadway's edge and a building's wall, at least (metres). */
export const PROP_CLEAR = 0.4;
export const ROAD_CLEAR = 0.45;
export const WALL_CLEAR = 0.3;
/** How far apart two strangers at the same hour stand, at least; and how far a pair that talk (who face each other) from 0.9 to 1.1. */
export const PEOPLE_APART = 1.6;
export const PAIR_APART = 0.9;
export const PAIR_FAR = 1.1;
/** How far a pair's two turn from facing each other, toward the street (radians: 15 to 30 degrees). */
export const PAIR_OPEN: readonly [number, number] = [0.26, 0.52];
/** Three who talk stand 0.9 to 1.2 m from each other, in an L or a loose circle open toward the street, each turned to the middle and opened toward the street by this much (radians: 6 to 17 degrees). */
export const THREE_NEAR = 0.9;
export const THREE_FAR = 1.2;
export const THREE_OPEN: readonly [number, number] = [0.1, 0.3];
/**
 * A person who stands alone stands at an edge: within `ANCHOR` of a wall, a window, a door's jamb, a pole, a sign, a bench or a prop's box (or at a
 * corner's curb ramp, or the bull rail at the quay's edge), and never in the middle third of the walk's width. Against a front that is `SOLO_OUT` from
 * its face. Two or three who talk may stand out to `GROUP_OUT` from it, with a metre of the walk left to pass on its street side.
 */
export const ANCHOR = 0.7;
export const SOLO_OUT: readonly [number, number] = [0.4, 0.62];
export const GROUP_OUT = 1.3;
/** How far one waiting is turned from square to the street, toward the way someone would come (radians: 20 to 50 degrees). */
export const WAIT_TURN: readonly [number, number] = [0.35, 0.87];
/** Within this, two people at the same time are not the same model. */
export const NEIGHBOUR = 3.5;
/** A step either side of a door, and how far out from the wall the door's way reaches (metres). */
export const DOOR_STEP = 0.9;
export const DOOR_OUT = 2.4;
/** How much of a walk is kept clear to pass, where the walk is as wide as `PASS_FROM`. */
export const PASS = 1;
export const PASS_FROM = 1.7;
/** Half the width of a standing person, which the clear passage is measured from. */
const BODY = 0.3;
/** Where on a bench (1.76 m long) a sitter sits, along it from its middle: one alone near the middle, or one on each half, side by side. */
export const BENCH_MIDDLE = 0.15;
export const BENCH_HALF: readonly [number, number] = [0.4, 0.48];
/** How often one who sits down on an empty bench takes its middle (and so has it to themselves) rather than a half. */
const BENCH_ALONE_MIDDLE = 0.3;
/** The height of the seat of a bench (its plank's top), which `peopleParts` sets a sitter by. */
export const BENCH_SEAT = 0.45;
/** Where the bench's back is drawn: the front face of its back is this far behind the bench's middle (`props/streetGeometry.ts`), and a sitter's hips are `SIT_BEHIND` behind their origin. */
export const BENCH_BACK = 0.3;
export const SIT_BEHIND = 0.14;
/** The open downtown units of the town the table was tuned on ("sorrow"): a quay of a smaller downtown has proportionally fewer people. */
export const REFERENCE_UNITS = 46;
/** A downtown's crowd after dark follows its open units up to this many times the reference town's (`crowdScale`). */
export const NIGHT_CROWD_MAX = 2;
/** What the evening's floor on the front street is doing: mostly two or three together. */
const EVENING_ACTS: readonly (readonly [Act, number])[] = [["pair", 6], ["three", 3], ["phone", 1]];
/** How near the front street (metres) a person counts as on it, and the share of the ceiling the evening's floor on it is: 85 in 100 from half past seven to midnight, 4 in 10 until one (`frontFloor`). */
export const FRONT_NEAR = 10;
export const FRONT_FLOOR = 0.85;
/** The fewest people the evening has outside by the front street at `hour`: none by day, none after one. */
export function frontFloor(hour: number, units: number): number {
  const h = wrapHour(hour);
  return h >= 19.5 ? Math.floor(ceilingAt(h, units) * FRONT_FLOOR) : h < 1 ? Math.floor(ceilingAt(h, units) * 0.4) : 0;
}
/** How far out from the wall's face a leaner's body origin is (metres), which is how far the models' hips and shoulder blades stand from it, and the least width of blank wall a leaner needs. */
export const LEAN_OUT = 0.345;
export const LEAN_BLANK = 0.9;
/** Beyond an opening's, a door's, a unit's edge or a sign's reach, a leaner keeps this far from it along the wall. */
const LEAN_EDGE = 0.25;
/** How far ahead of a person is looked at for a wall or a pole (metres): two points, half this and this. */
export const FACE_REACH = 1;
/** One alone at a door stands by a post near it this often (else at the wall); the grocery's, the post office's and the bank's reasons try this many times as many stays. */
const POST_SHARE = 0.25;
/** How far in from the middle of a corner's curb return one waiting to cross stands (metres): at the curb, on its ramp. */
export const CORNER_IN: readonly [number, number] = [0.5, 0.75];
/** How far along the curb a person at a corner stands from the corner's middle where a post stands there (the street-name blades' is on it), metres: beside the post, not in it. */
export const CORNER_ASIDE = 0.7;
/** The radius a junction's sign is kept clear of, metres: its post's. */
export const SIGN_POST = 0.12;
const GATHER_DRAW = 1.5;
/** How much of the order the downtown is thinned in is whether a place gathers people: those of a place that does not go first, but not all of them first. */
const QUIET_FIRST = 0.4;
/** The share of those who would stand alone at a bar, a restaurant or a cafe who come with someone instead. */
const SOCIAL_COMPANY = 0.2;
/** How far out from a display window's glass a shopper stands is the reason's; this is how far from the glass a wiper stands: an arm's length. */
const WIPE_OUT: readonly [number, number] = [0.45, 0.6];

/** An edge of a band: a clock hour, or an offset from the unit's opening or closing (a closing after midnight is counted past 24). */
export type Edge = readonly ["abs", number] | readonly ["open", number] | readonly ["close", number];
const abs = (h: number): Edge => ["abs", h];
const open = (h: number): Edge => ["open", h];
const close = (h: number): Edge => ["close", h];

/** A stretch of the day that a reason holds: `mean` stays are tried for each place (the whole number below it, or the one above by chance), each of `stay` hours. A try that finds no clear spot at its hours, with no one nearer than they should stand, or a place already as full as it may be, is not there, so the town's room sets how many there are. */
export type Band = { readonly from: Edge; readonly to: Edge; readonly mean: number; readonly stay: readonly [number, number] };

/** Where a person stands against what they are there for. */
export type Spot =
  /** Facing the glass of a display window about `out` from it, in front of the opening. */
  | { readonly kind: "glass"; readonly out: readonly [number, number] }
  /**
   * Beside the door, off the door's way: `gap` from the door's edge along the front, against the wall (`SOLO_OUT` from it) for one alone, and `out`
   * from it for two or three who talk. All of a place's people stand on one side. A leaner is on blank wall instead, and one alone may stand by a
   * pole, a sign or a prop near the door instead of the wall.
   */
  | { readonly kind: "beside"; readonly gap: readonly [number, number]; readonly out: readonly [number, number] }
  /** On a bench. */
  | { readonly kind: "bench" }
  /** At the curb's ramp of a street corner. */
  | { readonly kind: "corner" }
  /** On the quay's apron: `off` metres seaward of the quay line for two or three; one alone stands at the bull rail on its edge. */
  | { readonly kind: "apron"; readonly off: readonly [number, number] };

export type ReasonId =
  | "morning drink" | "lunch" | "errand" | "window shopping" | "shopkeeper" | "break" | "bench" | "corner" | "tavern" | "dinner" | "theater" | "night shop" | "round the clock"
  | "quay at first light" | "quay by day" | "quay at dusk" | "waiting";

/** What a row's acts may be: a clip, a pair (one talks, one listens, or holds a cup in place of listening), a pair with a cup each, or three (one talks, two listen). */
export type Act = Activity | "pair" | "cups" | "three";
const isGroup = (a: Act): a is "pair" | "cups" | "three" => a === "pair" || a === "cups" || a === "three";

export type Reason = {
  readonly id: ReasonId;
  /** Why they are there, in a line. */
  readonly why: string;
  /** What it needs: units of these trades, an always-open unit, a bench, a corner or the quay. */
  readonly needs: { readonly trades: readonly Trade[] } | { readonly roundTheClock: readonly Trade[] } | { readonly place: "bench" | "corner" | "quay" | "any" };
  readonly spot: Spot;
  /** The clips and how often each. */
  readonly acts: readonly (readonly [Act, number])[];
  /** The most people this reason puts at one place at once, and how far apart two of them who are not a pair stand there (metres). */
  readonly cap: number;
  readonly apart: number;
  readonly bands: readonly Band[];
};

const COFFEE: readonly Trade[] = ["cafe", "espresso stand", "bakery"];
const WINDOWS: readonly Trade[] = [
  "clothing", "gift shop", "gallery", "kite shop", "candy shop", "bookstore", "game shop", "jeweler", "antiques", "thrift store", "variety store", "sporting goods",
  "furniture store", "hardware", "pharmacy", "tattoo parlor", "pawn shop", "marine supply", "bait and tackle", "phone shop",
];
const OFFICES: readonly Trade[] = [
  "bank", "credit union", "post office", "insurance office", "real estate office", "law office", "tax office", "title company", "medical clinic", "dentist", "newspaper office", "print shop",
  "union hall",
];
/** Where a paper cup of coffee is right outside, at night as by day. */
const CUP_AT: readonly Trade[] = [...COFFEE, "diner", "convenience store", "gas station"];

/**
 * Where people come in company: outside a bar, a restaurant or a cafe most are two or three who talk, whatever brought them there (a wait for a
 * table, a coffee, a smoke, a lift), and at most one stands alone there at once (the shopkeeper at their own door aside).
 */
export const SOCIAL: readonly Trade[] = ["tavern", "restaurant", "pizza and burgers", "diner", "cafe", "espresso stand", "bakery"];
/** The places people gather by day besides those: the grocery, the post office, the bank. Their people, the SOCIAL places' and the quay's are the last to go when the downtown is over its ceiling, so a few places are busy and the rest quiet. */
export const GATHER: readonly Trade[] = ["grocery", "post office", "bank", "credit union", "movie theater"];

/** The most people at one unit at once, over all its reasons: five at a tavern's, a restaurant's, a cafe's or the theater's door (two pairs and one, or three and a pair), three at the grocery, the post office or the bank, and two anywhere else. */
export function unitCap(trade: Trade): number {
  if (trade === "movie theater" || SOCIAL.includes(trade)) return 5;
  if (GATHER.includes(trade)) return 3;
  return 2;
}

/**
 * The reasons, as the owner reads them. A band's hours are the clock's (a closing after midnight counts past 24); where a band's edge is the unit's
 * opening or closing, the unit's own hours (moved by an hour or none from its trade's) are used; a slot never goes outside the unit's hours.
 * The clips are the models': `wait` (hands in pockets, looks up and down the street), `arms` (folded), `lean` (against a wall), `call`, `phone`, `cup`
 * (a coffee, a sip now and then), `look` (a window), `sit_rest` and `sit_phone` (on a bench), `talk` and `listen` (the two of a pair), `idle` rarely.
 */
export const REASONS: readonly Reason[] = [
  {
    id: "morning drink", why: "a coffee outside a cafe, a bakery or the espresso stand: two or three talking, with a cup each or one of them with one, or one alone with a cup or a phone",
    needs: { trades: [...COFFEE, "diner"] }, spot: { kind: "beside", gap: [0.9, 4.2], out: [0.55, GROUP_OUT] }, cap: 5, apart: PEOPLE_APART,
    acts: [["cups", 3], ["pair", 4], ["three", 1.5], ["cup", 3], ["phone", 1]],
    bands: [{ from: open(0), to: abs(10.5), mean: 5.5, stay: [0.5, 1.2] }],
  },
  {
    id: "lunch", why: "waiting for a table or a pickup at a diner, a restaurant or a pizza place: two or three together, or one on the phone",
    needs: { trades: ["diner", "restaurant", "pizza and burgers", "cafe"] }, spot: { kind: "beside", gap: [0.9, 4.2], out: [0.55, GROUP_OUT] }, cap: 5, apart: PEOPLE_APART,
    acts: [["pair", 3], ["three", 2.5], ["phone", 3], ["wait", 3], ["call", 1]],
    bands: [{ from: abs(11), to: abs(14.5), mean: 4.5, stay: [0.5, 1.1] }
    ],
  },
  {
    id: "window shopping", why: "looking in a display window, more at lunch and after three: one at a window, never a row",
    needs: { trades: WINDOWS }, spot: { kind: "glass", out: [0.55, 0.7] }, cap: 1, apart: PEOPLE_APART,
    acts: [["look", 1]],
    bands: [
      { from: abs(10.5), to: close(-0.3), mean: 9, stay: [0.5, 1.3] },
    ],
  },
  {
    id: "shopkeeper", why: "the shopkeeper at their own door just after opening and just before closing, or at their own glass with a cloth",
    needs: { trades: [...WINDOWS, ...COFFEE, "diner", "barber", "hair salon", "grocery"] }, spot: { kind: "beside", gap: [0.7, 1.1], out: [0.4, 0.6] }, cap: 1, apart: PEOPLE_APART,
    acts: [["arms", 2], ["idle", 2], ["wipe", 1]],
    bands: [
      { from: open(0.05), to: open(1), mean: 1.82, stay: [0.5, 0.8] },
      { from: close(-1.2), to: close(-0.05), mean: 1.82, stay: [0.5, 0.8] },
    ],
  },
  {
    id: "errand", why: "a minute outside the grocery, the pharmacy or the hardware store on the way home: waiting for someone, or on the phone",
    needs: { trades: ["grocery", "pharmacy", "hardware", "convenience store", "liquor store", "bakery"] }, spot: { kind: "beside", gap: [0.9, 4.2], out: [0.5, GROUP_OUT] }, cap: 3, apart: PEOPLE_APART,
    acts: [["phone", 3], ["wait", 3], ["arms", 1], ["call", 2], ["idle", 0.4], ["pair", 1]],
    bands: [
      { from: abs(9.5), to: abs(12), mean: 1.2, stay: [0.5, 1.1] },
      { from: abs(12), to: abs(19), mean: 7, stay: [0.5, 1.1] },
    ],
  },
  {
    id: "break", why: "a break outside an office, a bank or the post office at about ten, noon and three: leaning on the wall, on the phone, with a cup, or two or three talking",
    needs: { trades: OFFICES }, spot: { kind: "beside", gap: [1.1, 4.2], out: [0.45, 0.9] }, cap: 3, apart: 2.5,
    acts: [["pair", 2.6], ["three", 1.2], ["lean", 2.5], ["phone", 2], ["call", 1], ["cup", 2]],
    bands: [
      { from: abs(9.5), to: abs(16.5), mean: 5, stay: [0.5, 1] },
      { from: abs(11.5), to: abs(13.5), mean: 2.5, stay: [0.5, 1] },
    ],
  },
  {
    id: "bench", why: "sitting on a bench: an old man most of the morning, a rest at noon and in the afternoon, never in the dead of night; one in the middle of a bench, or two, one on each half",
    needs: { place: "bench" }, spot: { kind: "bench" }, cap: 2, apart: 0.75,
    acts: [["sit_rest", 4], ["sit_phone", 2]],
    bands: [
      { from: abs(7), to: abs(12), mean: 4.5, stay: [1, 3] },
      { from: abs(12), to: abs(17.5), mean: 5, stay: [1, 2.5] },
      { from: abs(17.5), to: abs(20.5), mean: 2.5, stay: [1, 2] },
    ],
  },
  {
    id: "corner", why: "waiting to cross at a corner of a downtown street: one at a corner, at the curb's ramp, facing the crossing",
    needs: { place: "corner" }, spot: { kind: "corner" }, cap: 1, apart: PEOPLE_APART,
    acts: [["wait", 3], ["phone", 2], ["arms", 1], ["call", 1], ["idle", 0.3]],
    bands: [
      { from: abs(7.5), to: abs(20.5), mean: 3, stay: [0.3, 0.5] },
      { from: abs(11), to: abs(17.5), mean: 2.5, stay: [0.3, 0.5] },
    ],
  },
  {
    id: "tavern", why: "outside a tavern from early evening until it closes: talking in twos and threes, a smoker alone at the wall; the last leave at closing",
    needs: { trades: ["tavern"] }, spot: { kind: "beside", gap: [0.8, 4.5], out: [0.6, GROUP_OUT] }, cap: 5, apart: PEOPLE_APART,
    acts: [["pair", 5], ["three", 3], ["phone", 1], ["lean", 1.5], ["call", 0.5]],
    bands: [
      { from: abs(16.5), to: abs(20), mean: 6.5, stay: [0.6, 1.5] },
      { from: abs(20), to: abs(23), mean: 7.5, stay: [0.6, 1.8] },
      { from: abs(23), to: close(0), mean: 4, stay: [0.5, 1.2] },
    ],
  },
  {
    id: "dinner", why: "outside a restaurant, a diner or a pizza place between six and nine, and on into the evening while it is open late: two or three together, or one waiting for the rest",
    needs: { trades: ["restaurant", "pizza and burgers", "diner"] }, spot: { kind: "beside", gap: [0.9, 4.2], out: [0.6, GROUP_OUT] }, cap: 5, apart: PEOPLE_APART,
    acts: [["pair", 5], ["three", 2.5], ["wait", 1], ["phone", 1]],
    bands: [{ from: abs(18), to: abs(21), mean: 5.5, stay: [0.5, 1] }, { from: abs(21), to: close(-0.5), mean: 4, stay: [0.5, 1.2] }],
  },
  {
    id: "theater", why: "outside the movie theater for the half hour before seven and nine: a small group",
    needs: { trades: ["movie theater"] }, spot: { kind: "beside", gap: [0.9, 2.6], out: [0.6, GROUP_OUT] }, cap: 5, apart: PEOPLE_APART,
    acts: [["pair", 6], ["three", 3], ["wait", 1], ["phone", 1]],
    bands: [
      { from: abs(18.2), to: abs(19.2), mean: 3.0, stay: [0.5, 0.8] },
      { from: abs(20.2), to: abs(21.2), mean: 3.0, stay: [0.5, 0.8] },
    ],
  },
  {
    id: "night shop", why: "outside the convenience store or the laundromat in the evening and at night while it is open: one, on the phone or leaning, with a cup at the convenience store",
    needs: { trades: ["convenience store", "laundromat", "liquor store"] }, spot: { kind: "beside", gap: [0.9, 4.2], out: [0.5, GROUP_OUT] }, cap: 2, apart: PEOPLE_APART,
    acts: [["phone", 3], ["call", 2], ["lean", 2], ["cup", 2]],
    bands: [{ from: abs(18.5), to: close(0), mean: 4.4, stay: [0.5, 1.2] }],
  },
  {
    id: "round the clock", why: "the one person at a business that never shuts, even in the dead of night",
    needs: { roundTheClock: ["hotel", "motel", "gas station"] }, spot: { kind: "beside", gap: [0.9, 2.4], out: [0.5, 1.2] }, cap: 1, apart: PEOPLE_APART,
    acts: [["phone", 3], ["call", 2], ["lean", 2], ["cup", 2]],
    bands: [
      { from: abs(0), to: abs(5), mean: 1.05, stay: [0.5, 1] },
      { from: abs(21), to: abs(24), mean: 2.1, stay: [0.5, 1.1] },
    ],
  },
  {
    id: "quay at first light", why: "the boats' crews by the piers at first light: waiting at the rail, arms folded, on a call, or a pair each with a cup",
    needs: { place: "quay" }, spot: { kind: "apron", off: [3.4, 4.3] }, cap: 3, apart: PEOPLE_APART,
    acts: [["wait", 3], ["arms", 2], ["call", 1], ["cups", 3]],
    bands: [{ from: abs(5), to: abs(8), mean: 0.7, stay: [0.6, 1.5] }],
  },
  {
    id: "quay by day", why: "looking at the water through the day: two or three talking, or one at the rail waiting, arms folded, or on a call",
    needs: { place: "quay" }, spot: { kind: "apron", off: [3.4, 4.3] }, cap: 5, apart: PEOPLE_APART,
    acts: [["pair", 2.2], ["three", 2], ["wait", 3.5], ["arms", 1.5], ["call", 1], ["phone", 2]],
    bands: [{ from: abs(8), to: abs(18), mean: 6, stay: [0.6, 1.5] }],
  },
  {
    id: "quay at dusk", why: "almost nobody after dark: one at the rail looking at the lights on the water",
    needs: { place: "quay" }, spot: { kind: "apron", off: [3.4, 4.3] }, cap: 2, apart: PEOPLE_APART,
    acts: [["wait", 2], ["arms", 1], ["call", 1]],
    bands: [{ from: abs(18), to: abs(22), mean: 0.5, stay: [0.5, 1] }],
  },
  {
    id: "waiting", why: "someone waiting outside any open business for a lift, a friend or a call: only where the day would otherwise leave a small town's street empty (`DAY_FLOOR`)",
    needs: { place: "any" }, spot: { kind: "beside", gap: [0.9, 7], out: [0.5, GROUP_OUT] }, cap: 2, apart: PEOPLE_APART,
    acts: [["pair", 3], ["three", 1], ["wait", 3], ["arms", 1], ["phone", 3], ["call", 1]],
    bands: [{ from: abs(7.5), to: abs(20), mean: 0, stay: [0.5, 0.9] }],
  },
];

/** The fewest people a downtown with a place to stand them has outside, by the hour: about 6 in 10 of the ceiling from half past ten to five, 4 in 10 from half past seven to eight at night, and a person or two for the smallest. */
export const DAY_FLOOR = (hour: number, units: number): number =>
  hour >= 10.5 && hour < 17 ? Math.max(2, Math.floor(ceilingAt(hour, units) * 0.6)) : hour >= 7.5 && hour < 20 ? Math.max(hour >= 10 && hour < 17 ? 2 : 1, Math.floor(ceilingAt(hour, units) * 0.4)) : 0;

/**
 * The most people the downtown may have outside at `hour` (0 up to 24): the late morning's and afternoon's 40, 17 at 08:00 and 20:00, 3 in the small
 * hours, and the ramps between, scaled by how many open units the town has against `REFERENCE_UNITS` (never fewer than two). The table's means are set to sit under it, and a last pass enforces it.
 */
export function ceilingAt(hour: number, units: number): number {
  const h = wrapHour(hour);
  const curve: readonly (readonly [number, number])[] = [[0, 5], [1, 3], [5, 3], [8, 17], [10.5, 40], [17, 40], [20, 17], [23, 11], [24, 5]];
  let v = 3;
  for (let i = 1; i < curve.length; i++) {
    const a = curve[i - 1] as readonly [number, number];
    const b = curve[i] as readonly [number, number];
    if (h <= b[0]) {
      v = a[1] + ((b[1] - a[1]) * (h - a[0])) / (b[0] - a[0]);
      break;
    }
  }
  return Math.max(2, Math.floor(v * crowdScale(h, units)));
}

/**
 * How many times the reference town's crowd a downtown of `units` open units has at `hour`: by day a town of `REFERENCE_UNITS` or more has the curve itself (a downtown built up past it has more places to stand
 * at, not more people out at once), a smaller one less, in proportion; after dark the crowd goes where the lights are, so it follows the open units up to twice the reference (`NIGHT_CROWD_MAX`), which the evening's
 * share (`nightShare`: 0 from the morning to the afternoon, rising from 17:00 to 20:00 to all of it, and falling from 05:00 to 08:00) of the extra is added to.
 */
export function crowdScale(hour: number, units: number): number {
  const base = Math.min(units, REFERENCE_UNITS) / REFERENCE_UNITS;
  const extra = Math.max(0, Math.min(units, REFERENCE_UNITS * NIGHT_CROWD_MAX) - REFERENCE_UNITS) / REFERENCE_UNITS;
  return base + extra * nightShare(hour);
}

/** How much of the night's extra crowd is out at `hour`, 0 to 1. */
export function nightShare(hour: number): number {
  const h = wrapHour(hour);
  if (h >= 20 || h < 5) return 1;
  if (h >= 17) return (h - 17) / 3;
  if (h >= 8) return 0;
  return (8 - h) / 3;
}

/** A person outside: where and which way, what they are doing, and the hours they are there. */
export type OutdoorPerson = {
  readonly id: number;
  readonly reason: ReasonId;
  /** The world's x and z, and the way they face as a yaw (0 looks toward +z, as `PersonWorld`'s). */
  readonly x: number;
  readonly z: number;
  readonly yaw: number;
  /** The same place in the plan's own frame (the world's less the anchor), which the placing and the tests read. */
  readonly px: number;
  readonly pz: number;
  readonly model: PersonModel;
  readonly scale: number;
  readonly offset: number;
  readonly rate: number;
  readonly activity: Activity;
  /** The hours they are there: their own start and end, wrapped (a stay may cross midnight). */
  readonly hours: Hours & object;
  /** The start, from 0 up to 24, and how long they stay, hours. */
  readonly start: number;
  readonly length: number;
  /** The unit they are there for and its building, or -1 for a bench, a corner or the quay. */
  readonly building: number;
  readonly unit: number;
  /** The unit's own opening hours, which this stay is inside, or null where none binds. */
  readonly unitHours: Hours | null;
  /** The block (of the plan's) the place is by, which is downtown, or -1 for the quay. */
  readonly block: number;
  /** The district of the lot, block or stretch of quay the place is by. */
  readonly district: District;
  /** The bench they sit on (a furniture id), or -1. */
  readonly bench: number;
  readonly seat: PersonSeat | null;
  /**
   * The other of a pair that talk, or -1. Of three who talk each has one partner, round the three (the first, who talks, to the last, the last to the
   * middle one, the middle one to the first), so that whoever is with someone is found through it both ways and one talk is had among them.
   */
  readonly partner: number;
  /** Everyone they are with (one for a pair, two for three; none alone). */
  readonly company: readonly number[];
  /** The place they stand at, which caps how many are there at once: a unit, a bench, a corner or a stretch of quay, by a key. */
  readonly place: string;
};

/** The people of a plan's downtown; the world's places are `plan` plus the anchor. */
export type OutdoorPlan = readonly OutdoorPerson[];

// ---------------------------------------------------------------------------------------------------------------------------------
// The plan's obstacles, in the plan's frame, made once for a plan.

export type Rect = { readonly cx: number; readonly cz: number; readonly ux: number; readonly uz: number; readonly hu: number; readonly hv: number };
export type Disc = { readonly x: number; readonly z: number; readonly r: number; /** A junction's sign: a thin post, which one who walks may pass nearer than a thing with a body to it (`walkers.ts`). */ readonly post?: boolean };
/** A curb return: the pavement fills the triangle of its two tangent points and the curbs' meeting point, outside the circle the return is round about (whose centre is in the sidewalk's corner). */
type Fillet = { readonly c: Disc; readonly pts: readonly [{ x: number; z: number }, { x: number; z: number }, { x: number; z: number }] };
export type Seg = {
  readonly street: Street;
  readonly edge: StreetEdge;
  readonly ax: number;
  readonly az: number;
  readonly tx: number;
  readonly tz: number;
  readonly nx: number;
  readonly nz: number;
  readonly len: number;
  /** Half the roadway, from the centre line to the curb. */
  readonly cw: number;
  readonly half: number;
};
type DoorWay = { readonly building: number; readonly ox: number; readonly oz: number; readonly tx: number; readonly tz: number; readonly nx: number; readonly nz: number; readonly s0: number; readonly s1: number };

export type Ground = {
  readonly plan: TownPlan;
  readonly segs: readonly Seg[];
  readonly fillets: readonly Fillet[];
  readonly buildings: readonly Rect[];
  readonly boxes: readonly Rect[];
  readonly benches: readonly (Rect & { readonly id: number })[];
  readonly things: readonly Disc[];
  readonly doors: readonly DoorWay[];
  readonly blocks: readonly { readonly block: Block; readonly box: { x0: number; z0: number; x1: number; z1: number } }[];
};

export const rectDist = (r: Rect, x: number, z: number): number => {
  const dx = x - r.cx;
  const dz = z - r.cz;
  const a = dx * r.ux + dz * r.uz;
  const b = -dx * r.uz + dz * r.ux;
  return Math.hypot(Math.max(Math.abs(a) - r.hu, 0), Math.max(Math.abs(b) - r.hv, 0));
};

/** The distance from (x, z) to a segment, and where along it the nearest point is (metres from its start). */
function segNear(s: Seg, x: number, z: number): { d: number; s: number } {
  const t = Math.min(s.len, Math.max(0, (x - s.ax) * s.tx + (z - s.az) * s.tz));
  return { d: Math.hypot(x - (s.ax + s.tx * t), z - (s.az + s.tz * t)), s: t };
}

const grounds = new WeakMap<TownPlan, Ground>();

export function groundOf(plan: TownPlan): Ground {
  const known = grounds.get(plan);
  if (known !== undefined) return known;
  const segs: Seg[] = plan.streets.map((street) => {
    const dx = street.b.x - street.a.x;
    const dz = street.b.z - street.a.z;
    const len = Math.hypot(dx, dz);
    return {
      street, edge: plan.edges[street.id] as StreetEdge, ax: street.a.x, az: street.a.z, tx: dx / len, tz: dz / len, nx: -dz / len, nz: dx / len, len, cw: street.roadway / 2, half: street.width / 2,
    };
  });
  const fillets: Fillet[] = [];
  for (const j of plan.junctions) for (const c of j.corners) if (c.shape === "arc" && c.c !== null && c.v !== null) fillets.push({ c: { x: c.c.x, z: c.c.z, r: c.radius }, pts: [c.ta, c.v, c.tb] });
  const buildings: Rect[] = plan.buildings.map((b) => {
    const u = bearingU(b.bearing);
    return { cx: b.centre.x, cz: b.centre.z, ux: u.x, uz: u.z, hu: b.halfAlong, hv: b.halfAcross };
  });
  const boxes: Rect[] = plan.props.solids.map((b) => ({ cx: b.cx, cz: b.cz, ux: b.ux, uz: b.uz, hu: b.hu, hv: b.hv }));
  const benches: (Rect & { id: number })[] = [];
  const things: Disc[] = [];
  for (const f of plan.props.furniture) {
    if (f.kind === "bench") benches.push({ id: f.id, cx: f.x, cz: f.z, ux: f.hx, uz: f.hz, hu: 0.88, hv: 0.34 });
    else things.push({ x: f.x, z: f.z, r: f.kind === "planter" ? 0.55 : 0.3 });
  }
  for (const l of plan.harbour.lights) things.push({ x: l.x, z: l.z, r: 0.5 });
  // The junctions' signs (a STOP sign, the street-name blades, a DEAD END, a planter's): each one's post, in the plan's frame.
  for (const sign of junctionSigns(signedJunctions(plan, 0, 0), 0, 0)) things.push(sign.kind === "planter" ? { x: sign.x, z: sign.z, r: 0.55 } : { x: sign.x - sign.nx * POST_BEHIND, z: sign.z - sign.nz * POST_BEHIND, r: SIGN_POST, post: true });
  // The sidewalk's signs: a board or a post at the place its unit's frame says.
  const doors: DoorWay[] = [];
  for (const use of plan.uses) {
    const fr = use.frame;
    if (fr === null) continue;
    const door = (s: number, width: number): void => {
      doors.push({ building: use.building, ox: fr.origin.x, oz: fr.origin.z, tx: fr.t.x, tz: fr.t.z, nx: fr.n.x, nz: fr.n.z, s0: s - width / 2 - DOOR_STEP, s1: s + width / 2 + DOOR_STEP });
    };
    for (const u of use.units) {
      door(u.door.s, u.door.width);
      for (const sign of u.signs) if (sign.place.wall === "sidewalk" || sign.place.wall === "lot edge") things.push({ x: fr.origin.x + fr.t.x * sign.place.s + fr.n.x * sign.place.out, z: fr.origin.z + fr.t.z * sign.place.s + fr.n.z * sign.place.out, r: 0.55 });
    }
    if (use.stair !== null) door(use.stair.s, use.stair.width);
    if (use.door !== null) door(use.door.s, use.door.width);
    for (const sign of use.signs) if (sign.place.wall === "sidewalk" || sign.place.wall === "lot edge") things.push({ x: fr.origin.x + fr.t.x * sign.place.s + fr.n.x * sign.place.out, z: fr.origin.z + fr.t.z * sign.place.s + fr.n.z * sign.place.out, r: 0.55 });
  }
  // The quay's bollards.
  const anchor = { x: 0, z: 0 };
  for (const w of plan.quay.wet) {
    const len = Math.hypot(w.b.x - w.a.x, w.b.z - w.a.z);
    const tx = (w.b.x - w.a.x) / len;
    const tz = (w.b.z - w.a.z) / len;
    for (const [p0, p1] of freePieces({ plan, anchor } as unknown as TownGround, w.a, w.b)) {
      for (let s = p0 + BOLLARD_STEP / 2; s < p1 - 1; s += BOLLARD_STEP) things.push({ x: w.a.x + tx * s + plan.quay.seaward.x * (QUAY_APRON - 1.3), z: w.a.z + tz * s + plan.quay.seaward.z * (QUAY_APRON - 1.3), r: 0.26 });
    }
  }
  const blocks = plan.blocks.map((block) => {
    let x0 = Infinity;
    let z0 = Infinity;
    let x1 = -Infinity;
    let z1 = -Infinity;
    for (const p of block.polygon) {
      x0 = Math.min(x0, p.x);
      z0 = Math.min(z0, p.z);
      x1 = Math.max(x1, p.x);
      z1 = Math.max(z1, p.z);
    }
    return { block, box: { x0, z0, x1, z1 } };
  });
  const made: Ground = { plan, segs, fillets, buildings, boxes, benches, things, doors, blocks };
  grounds.set(plan, made);
  return made;
}

/** The distance from a point to a polygon's edge (0 inside it). */
function polyDist(poly: readonly { x: number; z: number }[], x: number, z: number): number {
  let inside = false;
  let best = Infinity;
  for (let i = 0, k = poly.length - 1; i < poly.length; k = i++) {
    const a = poly[k] as { x: number; z: number };
    const b = poly[i] as { x: number; z: number };
    if (a.z > z !== b.z > z && x < ((b.x - a.x) * (z - a.z)) / (b.z - a.z) + a.x) inside = !inside;
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const t = Math.min(1, Math.max(0, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1)));
    best = Math.min(best, Math.hypot(x - a.x - dx * t, z - a.z - dz * t));
  }
  return inside ? 0 : best;
}

/** The block a point is nearest to (within `within` metres), or null: the district a place is by. */
export function blockNear(plan: TownPlan, x: number, z: number, within: number): { block: Block; d: number } | null {
  const g = groundOf(plan);
  let best: { block: Block; d: number } | null = null;
  for (const { block, box } of g.blocks) {
    if (x < box.x0 - within || x > box.x1 + within || z < box.z0 - within || z > box.z1 + within) continue;
    const d = polyDist(block.polygon, x, z);
    if (d <= within && (best === null || d < best.d)) best = { block, d };
  }
  return best;
}

function inTriangle(t: Fillet["pts"], x: number, z: number): boolean {
  const side = (a: { x: number; z: number }, b: { x: number; z: number }): number => (b.x - a.x) * (z - a.z) - (b.z - a.z) * (x - a.x);
  const d0 = side(t[0], t[1]);
  const d1 = side(t[1], t[2]);
  const d2 = side(t[2], t[0]);
  return !((d0 < 0 || d1 < 0 || d2 < 0) && (d0 > 0 || d1 > 0 || d2 > 0));
}

/** The roadways' segments and curb returns by cell of four metres, so that a point is looked at against the few near it and not all of them (made once for a plan's ground). */
type RoadIndex = Map<number, { segs: Seg[]; fillets: Ground["fillets"][number][] }>;
const roadIndexes = new WeakMap<Ground, RoadIndex>();
/** The most margin a point may be asked about with the index (a longer one looks at everything). */
const ROAD_MARGIN = 1.2;

function roadIndexOf(g: Ground): RoadIndex {
  const known = roadIndexes.get(g);
  if (known !== undefined) return known;
  const index: RoadIndex = new Map();
  const put = (x0: number, z0: number, x1: number, z1: number, add: (cell: { segs: Seg[]; fillets: Ground["fillets"][number][] }) => void): void => {
    for (let cx = Math.floor(x0 / 4); cx <= Math.floor(x1 / 4); cx++) {
      for (let cz = Math.floor(z0 / 4); cz <= Math.floor(z1 / 4); cz++) {
        const key = (cx + 8192) * 16384 + (cz + 8192);
        let cell = index.get(key);
        if (cell === undefined) {
          cell = { segs: [], fillets: [] };
          index.set(key, cell);
        }
        add(cell);
      }
    }
  };
  for (const s of g.segs) {
    const e = s.cw + ROAD_MARGIN;
    put(Math.min(s.ax, s.ax + s.tx * s.len) - e, Math.min(s.az, s.az + s.tz * s.len) - e, Math.max(s.ax, s.ax + s.tx * s.len) + e, Math.max(s.az, s.az + s.tz * s.len) + e, (c) => c.segs.push(s));
  }
  for (const f of g.fillets) {
    const xs = f.pts.map((p) => p.x);
    const zs = f.pts.map((p) => p.z);
    put(Math.min(...xs) - ROAD_MARGIN, Math.min(...zs) - ROAD_MARGIN, Math.max(...xs) + ROAD_MARGIN, Math.max(...zs) + ROAD_MARGIN, (c) => c.fillets.push(f));
  }
  roadIndexes.set(g, index);
  return index;
}

/** Whether a point is in a roadway (a street's, an alley's, a flight of stairs', or a curb return's), with `margin` to spare. */
export function inRoadway(plan: TownPlan, x: number, z: number, margin: number): boolean {
  const g = groundOf(plan);
  if (margin <= ROAD_MARGIN) {
    const cell = roadIndexOf(g).get((Math.floor(x / 4) + 8192) * 16384 + (Math.floor(z / 4) + 8192));
    if (cell === undefined) return false;
    for (const s of cell.segs) if (segNear(s, x, z).d < s.cw + margin) return true;
    for (const f of cell.fillets) {
      if (Math.hypot(x - f.c.x, z - f.c.z) <= f.c.r - margin) continue;
      if (inTriangle(f.pts, x, z)) return true;
    }
    return false;
  }
  for (const s of g.segs) {
    if (segNear(s, x, z).d < s.cw + margin) return true;
  }
  for (const f of g.fillets) {
    if (Math.hypot(x - f.c.x, z - f.c.z) <= f.c.r - margin) continue;
    if (inTriangle(f.pts, x, z)) return true;
  }
  return false;
}

/** The sidewalk under a point: the street, how far from its centre line and the walk's inner and outer edges, or null where none lies there. */
export function walkAt(g: Ground, x: number, z: number): { seg: Seg; d: number; lo: number; hi: number } | null {
  let best: { seg: Seg; d: number; lo: number; hi: number } | null = null;
  for (const seg of g.segs) {
    const k = seg.street.kind;
    if (k !== "main" && k !== "street" && k !== "avenue") continue;
    const near = segNear(seg, x, z);
    if (near.d > seg.half + 0.5) continue;
    // Only the stretch of the street the point lies beside (its end is a junction, whose corners are the corners' own).
    const along = (x - seg.ax) * seg.tx + (z - seg.az) * seg.tz;
    if (along < 0 || along > seg.len) continue;
    const side = (x - seg.ax) * seg.nx + (z - seg.az) * seg.nz > 0 ? 0 : 1;
    const e = seg.edge.sides[side] as StreetEdge["sides"][number];
    if (e.walk <= 0) continue;
    const hi = seg.cw + e.verge + e.walk;
    const lo = seg.cw + e.verge;
    if (near.d < lo + 0.1 || near.d > hi - 0.1) continue;
    if (!e.runs.some((r) => along >= r.s0 + 0.3 && along <= r.s1 - 0.3)) continue;
    if (best === null || Math.abs(near.d - (lo + hi) / 2) < Math.abs(best.d - (best.lo + best.hi) / 2)) best = { seg, d: near.d, lo, hi };
  }
  return best;
}

/** Whether a point is clear of everything it must be clear of, but other people. `own`: the bench they sit on (a furniture id) or -1. */
export function standable(plan: TownPlan, x: number, z: number, own = -1, onWalk = true, postClear = PROP_CLEAR): boolean {
  return whyNot(plan, x, z, own, onWalk, false, postClear) === "";
}

/** Why a point is not standable, or "" where it is (for the tests and for looking). `wallOk`: a building's wall may be near (a leaner's back is on it). */
export function whyNot(plan: TownPlan, x: number, z: number, own = -1, onWalk = true, wallOk = false, postClear = PROP_CLEAR): string {
  const g = groundOf(plan);
  if (inRoadway(plan, x, z, ROAD_CLEAR)) return "roadway";
  for (const b of g.buildings) if (Math.abs(x - b.cx) < b.hu + b.hv + 2 && Math.abs(z - b.cz) < b.hu + b.hv + 2 && rectDist(b, x, z) < (wallOk ? 0.05 : WALL_CLEAR)) return "building";
  for (const b of g.boxes) if (Math.abs(x - b.cx) < b.hu + b.hv + 2 && Math.abs(z - b.cz) < b.hu + b.hv + 2 && rectDist(b, x, z) < PROP_CLEAR) return "prop";
  for (const b of g.benches) if (b.id !== own && rectDist(b, x, z) < PROP_CLEAR) return "bench";
  for (const t of g.things) if (Math.hypot(x - t.x, z - t.z) < t.r + (t.post === true ? postClear : PROP_CLEAR)) return "thing";
  for (const d of g.doors) {
    const dx = x - d.ox;
    const dz = z - d.oz;
    const s = dx * d.tx + dz * d.tz;
    const out = dx * d.nx + dz * d.nz;
    if (s > d.s0 && s < d.s1 && out > -0.6 && out < DOOR_OUT) return "door";
  }
  if (onWalk) {
    const w = walkAt(g, x, z);
    if (w === null) return "no walk";
    // With a walk wide enough to pass on, a metre of it is left clear on one side.
    if (w.hi - w.lo >= PASS_FROM && Math.max(w.d - BODY - w.lo, w.hi - (w.d + BODY)) < PASS) return "passage";
  }
  return "";
}

/** How far a point is from the nearest thing a person may stand by: a building's wall (its windows and its door's jambs are in it), a prop's box, a bench, a post or a sign (to its edge). */
export function anchorDist(plan: TownPlan, x: number, z: number): number {
  const g = groundOf(plan);
  let d = Infinity;
  for (const b of g.buildings) if (Math.abs(x - b.cx) < b.hu + b.hv + 2 && Math.abs(z - b.cz) < b.hu + b.hv + 2) d = Math.min(d, rectDist(b, x, z));
  for (const b of g.boxes) if (Math.abs(x - b.cx) < b.hu + b.hv + 2 && Math.abs(z - b.cz) < b.hu + b.hv + 2) d = Math.min(d, rectDist(b, x, z));
  for (const b of g.benches) if (Math.abs(x - b.cx) < 3 && Math.abs(z - b.cz) < 3) d = Math.min(d, rectDist(b, x, z));
  for (const t of g.things) if (Math.abs(x - t.x) < 3 && Math.abs(z - t.z) < 3) d = Math.min(d, Math.hypot(x - t.x, z - t.z) - t.r);
  return d;
}

/** Whether a point is in the middle third of a sidewalk's width (where nobody stands alone). */
export function midWalk(plan: TownPlan, x: number, z: number): boolean {
  const w = walkAt(groundOf(plan), x, z);
  if (w === null) return false;
  const f = (w.d - w.lo) / (w.hi - w.lo);
  return f > 1 / 3 && f < 2 / 3;
}

/** Whether one of two or three who talk at a front leaves a metre of the walk to pass on its street side (on any walk, however narrow). */
export function groupPasses(plan: TownPlan, x: number, z: number): boolean {
  const w = walkAt(groundOf(plan), x, z);
  return w !== null && w.d - BODY - w.lo >= PASS;
}

/**
 * Three who talk, in the frame of what they stand at (`t` along it, `n` out from it toward the street or the water): one nearer it and two out from
 * them either side, each 0.9 to 1.2 m from the others, so the three are an L or a loose circle open toward `n`; the whole turned a little. Each faces
 * the middle of the three, opened toward `n`. `r` draws. Answers the three places and facings, or null where the draw is out of the band.
 */
export function threeOf(cx: number, cz: number, tx: number, tz: number, nx: number, nz: number, r: (salt: number) => number): { x: number; z: number; fx: number; fz: number }[] | null {
  const a = 0.45 + r(20) * 0.13;
  const side = 0.95 + r(21) * 0.2;
  const b = Math.sqrt(Math.max(0, side * side - a * a));
  const tilt = (r(22) - 0.5) * 0.4;
  // A loose circle as often as an L: one flanker comes in toward the first, or both stand even.
  const lean = r(23) < 0.5 ? 0 : (r(24) - 0.5) * 0.3;
  const local: [number, number][] = [[0, 0], [-a, b + lean], [a, b - lean]];
  const my = (b * 2) / 3;
  const [rtx, rtz] = turn(tx, tz, tilt);
  const [rnx, rnz] = turn(nx, nz, tilt);
  const pts = local.map(([u, v]) => ({ x: cx + rtx * u + rnx * (v - my), z: cz + rtz * u + rnz * (v - my) }));
  for (const [i, p] of pts.entries()) for (const q of pts.slice(i + 1)) {
    const d = Math.hypot(p.x - q.x, p.z - q.z);
    if (d < THREE_NEAR || d > THREE_FAR) return null;
  }
  const mx = pts.reduce((m, p) => m + p.x, 0) / 3;
  const mz = pts.reduce((m, p) => m + p.z, 0) / 3;
  return pts.map((p, i) => {
    const l = Math.hypot(mx - p.x, mz - p.z) || 1;
    const [fx, fz] = openedToward((mx - p.x) / l, (mz - p.z) / l, nx, nz, THREE_OPEN[0] + r(25 + i) * (THREE_OPEN[1] - THREE_OPEN[0]));
    return { ...p, fx, fz };
  });
}

// ---------------------------------------------------------------------------------------------------------------------------------
// The slots

/** A unit's hours as an interval of the clock: from `lo` and until `hi` (past 24 for a closing after midnight). */
export function span(h: Hours): { lo: number; hi: number } {
  if (h === "always") return { lo: 0, hi: 24 };
  return { lo: h.open, hi: h.close <= h.open ? h.close + 24 : h.close };
}

const edgeAt = (e: Edge, lo: number, hi: number): number => (e[0] === "abs" ? e[1] : e[0] === "open" ? lo + e[1] : hi + e[1]);

/** Whether two stays overlap in time (each from 0 up to 24 and `length` long, on a clock that comes round), with `pad` hours to spare. */
export function sameTime(a: { start: number; length: number }, b: { start: number; length: number }, pad = 0): boolean {
  for (const k of [-24, 0, 24]) if (a.start < b.start + k + b.length + pad && b.start + k < a.start + a.length + pad) return true;
  return false;
}

/** Whether a stay holds at `hour` (0 up to 24). */
export function stayHolds(p: { start: number; length: number }, hour: number): boolean {
  const t = wrapHour(hour);
  return (t >= p.start && t < p.start + p.length) || t + 24 < p.start + p.length;
}

const roll = (a: number, b: number, c: number, d: number): number => hashN(a, b, c, d);
const pick = <T>(list: readonly (readonly [T, number])[], r: number): T => {
  let sum = 0;
  for (const [, w] of list) sum += w;
  let at = r * sum;
  for (const [v, w] of list) {
    at -= w;
    if (at < 0) return v;
  }
  return (list[list.length - 1] as readonly [T, number])[0];
};
const turn = (fx: number, fz: number, radians: number): [number, number] => {
  const c = Math.cos(radians);
  const s = Math.sin(radians);
  return [fx * c - fz * s, fx * s + fz * c];
};
const yawOf = (fx: number, fz: number): number => Math.atan2(fx, fz);

/** The vector (fx, fz) turned by `radians` toward the vector (nx, nz), whichever way round that is. */
function openedToward(fx: number, fz: number, nx: number, nz: number, radians: number): [number, number] {
  const cross = fx * nz - fz * nx;
  return turn(fx, fz, cross < 0 ? -radians : radians);
}

type Draft = Omit<OutdoorPerson, "id" | "model" | "partner" | "company" | "px" | "pz">;
type Placed = OutdoorPerson;

type Place = { x: number; z: number; fx: number; fz: number };

const cache = new WeakMap<TownPlan, readonly OutdoorPerson[]>();

/** The district of a unit's lot (the building's), or undefined for a building on piles. */
const lotDistrict = (plan: TownPlan, b: Building): District | undefined => plan.lots[b.lot]?.district;

/** The open units of a plan's downtown, which the ceiling and the quay's share follow. */
export function openDowntownUnits(plan: TownPlan): number {
  return plan.uses.reduce((n, use) => {
    const b = plan.buildings.find((c) => c.id === use.building);
    return n + (b !== undefined && isDowntown(lotDistrict(plan, b)) ? use.units.filter((u) => u.state === "open").length : 0);
  }, 0);
}

/**
 * The stretches of a unit's front wall a person may lean on, as [from, to] along the front: the wall between its openings (a bricked-up one is
 * wall), its door, the stair's door, a sign at a person's height and the unit's own ends, each with `LEAN_EDGE` to spare, kept where at least
 * `LEAN_BLANK` of it is left. A front that tells no more than that is not leaned on.
 */
export function leanStretches(use: BuildingUse, unit: Unit, width: number): readonly (readonly [number, number])[] {
  const bars: [number, number][] = [];
  const bar = (a: number, b: number): void => void bars.push([a - LEAN_EDGE, b + LEAN_EDGE]);
  for (const o of unit.openings) if (o.cover !== "bricked") bar(o.s0, o.s1);
  bar(unit.door.s - unit.door.width / 2, unit.door.s + unit.door.width / 2);
  if (use.stair !== null) bar(use.stair.s - use.stair.width / 2, use.stair.s + use.stair.width / 2);
  for (const sign of [...unit.signs, ...use.signs]) if (sign.place.wall === "front" && sign.place.h < 2.4) bar(sign.place.s - 0.75, sign.place.s + 0.75);
  bars.sort((p, q) => p[0] - q[0]);
  const out: [number, number][] = [];
  let at = Math.max(0, unit.s0) + LEAN_EDGE;
  const end = Math.min(width, unit.s1) - LEAN_EDGE;
  for (const [a, b] of bars) {
    if (a - at >= LEAN_BLANK && Math.min(a, end) - at >= LEAN_BLANK) out.push([at, Math.min(a, end)]);
    at = Math.max(at, b);
  }
  if (end - at >= LEAN_BLANK) out.push([at, end]);
  return out;
}

/**
 * Everyone outside in the downtown, in the plan's own frame plus `anchor` (the world's): the same plan gives the same people.
 */
export function outdoorPeopleFor(plan: TownPlan, anchor: { readonly x: number; readonly z: number }): readonly OutdoorPerson[] {
  const known = cache.get(plan);
  if (known !== undefined) return known;
  let placed: Placed[] = [];
  const byId = new Map<number, Building>();
  for (const b of plan.buildings) byId.set(b.id, b);
  const units = openDowntownUnits(plan);

  /**
   * A place is free if no one at the same time is nearer than they should stand (`apart` for the same place, `PEOPLE_APART` for any other).
   * The caps hold at every moment: the most at one place at once, counting the two of a pair, stays under the reason's and under the unit's.
   */
  const free = (x: number, z: number, start: number, length: number, where: string, apart: number): boolean => {
    for (const q of placed) {
      if (Math.hypot(q.px - x, q.pz - z) < (q.place === where ? apart : PEOPLE_APART) && sameTime(q, { start, length }, 0.05)) return false;
    }
    return true;
  };
  const most = (match: (q: Placed) => boolean, start: number, length: number): number => {
    const mine = { start, length };
    const near = placed.filter((q) => match(q) && sameTime(q, mine));
    let best = 0;
    for (const t of [start, ...near.map((q) => q.start)]) {
      if (!stayHolds(mine, t)) continue;
      best = Math.max(best, near.filter((q) => stayHolds(q, t)).length);
    }
    return best;
  };
  const room = (where: string, reason: ReasonId, caps: readonly [number, number], add: number, start: number, length: number): boolean =>
    most((q) => q.place === where, start, length) + add <= caps[0] && most((q) => q.place === where && q.reason === reason, start, length) + add <= caps[1];

  const modelFor = (x: number, z: number, start: number, length: number, key: number, idx: number): PersonModel => {
    const used = new Set<PersonModel>();
    for (const q of placed) if (Math.hypot(q.px - x, q.pz - z) < NEIGHBOUR && sameTime(q, { start, length }, 0.25)) used.add(q.model);
    const first = Math.floor(roll(key, idx, 0, 31) * PERSON_MODELS.length);
    for (let k = 0; k < PERSON_MODELS.length; k++) {
      const m = PERSON_MODELS[(first + k) % PERSON_MODELS.length] as PersonModel;
      if (!used.has(m)) return m;
    }
    return PERSON_MODELS[first] as PersonModel;
  };
  const commit = (d: Draft, p: Place, key: number, idx: number, partner = -1): number => {
    const id = placed.length;
    placed.push({
      ...d, id, x: p.x + anchor.x, z: p.z + anchor.z, yaw: yawOf(p.fx, p.fz), model: modelFor(p.x, p.z, d.start, d.length, key, idx), partner, company: [], px: p.x, pz: p.z,
    });
    return id;
  };
  /** Makes two or three one company: two each other's partner; three round (the first to the last, the last to the middle, the middle to the first). */
  const link = (ids: readonly number[]): void => {
    for (const [i, id] of ids.entries()) {
      const q = placed[id] as { partner: number; company: readonly number[] };
      q.company = ids.filter((o) => o !== id);
      q.partner = ids.length === 2 ? (ids[1 - i] as number) : (ids[(i + ids.length - 1) % ids.length] as number);
    }
  };
  /** Commits two or three who talk at `pts` (the first of the clips is the talker's, and is committed first), as one company. */
  const commitGroup = (base: Draft, reason: Reason, pts: readonly Place[], clips: readonly Activity[], key: number, idx: number): void => {
    const ids = pts.map((p, i) => commit({ ...base, activity: clips[i] as Activity, ...(i === 0 ? {} : rollStyle(reason, key, idx + 500 * i)) }, p, key, idx + 500 * i));
    link(ids);
  };
  /** The places of three who talk, talker first: which of the three talks is a hash's. */
  const talkerFirst = (pts: readonly Place[], key: number, idx: number): Place[] => {
    const t = Math.floor(roll(key, idx, 17, 39) * 3) % 3;
    return [pts[t] as Place, ...pts.filter((_, i) => i !== t)];
  };
  /** The two clips of a pair: one talks, one listens (or, over a morning coffee, sometimes holds a cup instead); or a cup each. Which of the two talks is a hash's. */
  const pairClips = (act: Act, reason: ReasonId, key: number, idx: number): [Activity, Activity] => {
    if (act === "cups") return ["cup", "cup"];
    const second: Activity = reason === "morning drink" && roll(key, idx, 14, 39) < 0.35 ? "cup" : "listen";
    return roll(key, idx, 15, 39) < 0.5 ? ["talk", second] : [second, "talk"];
  };

  /** The hours a band gives a person of `key`'s idx-th slot, inside the unit's, or null where none is left (or the stay would be shorter than the band's least). */
  const stay = (band: Band, key: number, idx: number, unit: Hours | null): { start: number; length: number } | null => {
    const u = unit === null ? { lo: -Infinity, hi: Infinity } : span(unit);
    const lo0 = unit === null ? 0 : u.lo;
    const hi0 = unit === null ? 24 : u.hi;
    // The band's edges are the person's own: moved by up to a quarter hour.
    const lo = Math.max(edgeAt(band.from, lo0, hi0) + (roll(key, idx, 1, 32) - 0.5) * 0.5, u.lo);
    const hi = Math.min(edgeAt(band.to, lo0, hi0) + (roll(key, idx, 2, 32) - 0.5) * 0.5, u.hi);
    const want = band.stay[0] + roll(key, idx, 3, 32) * (band.stay[1] - band.stay[0]);
    if (hi - lo < band.stay[0]) return null;
    const length = Math.min(want, hi - lo);
    const start = lo + roll(key, idx, 4, 32) * (hi - lo - length);
    return { start: wrapHour(start), length };
  };
  const hoursOfStay = (start: number, length: number): Hours & object => ({ open: wrapHour(start), close: wrapHour(start + length) });

  const rollStyle = (reason: Reason, key: number, idx: number): { scale: number; offset: number; rate: number } => ({
    scale: 0.95 + roll(key, idx, reason.bands.length, 33) * 0.09,
    offset: roll(key, idx, 0, 34) * 60,
    rate: 0.85 + roll(key, idx, 0, 35) * 0.25,
  });

  /** How many stays a band tries at a place: the whole number under its mean, and one more by chance. */
  const count = (band: Band, key: number, b: number): number => Math.floor(band.mean + roll(key, b, 0, 36));

  // --- Reasons tied to a unit.
  const byUnits: { use: BuildingUse; unit: Unit; b: Building; fr: NonNullable<BuildingUse["frame"]>; hours: Hours; trade: Trade; key: number; block: number; district: District }[] = [];
  for (const use of plan.uses) {
    const b = byId.get(use.building);
    const fr = use.frame;
    if (b === undefined || fr === null || !isDowntown(lotDistrict(plan, b))) continue;
    for (const unit of use.units) {
      if (unit.state !== "open" || unit.tenant === null) continue;
      const hours = unitHours(b, unit);
      if (hours === null) continue;
      const trade = unit.tenant.trade;
      const key = b.id * 131 + unit.id;
      const lot = plan.lots[b.lot] as { block: number; district: District };
      byUnits.push({ use, unit, b, fr, hours, trade, key, block: lot.block, district: lot.district });
      for (const reason of REASONS) {
        const needs = reason.needs;
        if ("trades" in needs) {
          if (!needs.trades.includes(trade)) continue;
        } else if ("roundTheClock" in needs) {
          if (hours !== "always" || !needs.roundTheClock.includes(trade)) continue;
        } else continue;
        const rIdx = REASONS.indexOf(reason);
        // A shopkeeper stands at their own door at some of the shops only.
        if (reason.id === "shopkeeper" && roll(key, rIdx, 0, 37) > 0.6) continue;
        const sideBias = roll(key, rIdx, 1, 38) < 0.5 ? -1 : 1;
        // The grocery, the post office and the bank draw more than the shops and offices round them.
        const draw = GATHER.includes(trade) ? GATHER_DRAW : 1;
        for (const [bandIx, band] of reason.bands.entries()) {
          const n = count({ ...band, mean: band.mean * draw }, key * 7 + rIdx, bandIx);
          for (let k = 0; k < n; k++) {
            const idx = rIdx * 1000 + bandIx * 100 + k;
            const when = stay(band, key, idx, hours);
            if (when === null) continue;
            let act = pick(reason.acts, roll(key, idx, 5, 39));
            // A paper cup at night is the convenience store's and the gas station's; anywhere else a phone.
            if (act === "cup" && (reason.id === "night shop" || reason.id === "round the clock") && !CUP_AT.includes(trade)) act = "phone";
            const base: Draft = {
              reason: reason.id, x: 0, z: 0, yaw: 0, ...rollStyle(reason, key, idx), activity: isGroup(act) ? "talk" : act, hours: hoursOfStay(when.start, when.length), start: when.start, length: when.length,
              building: b.id, unit: unit.id, unitHours: hours, block: lot.block, district: lot.district, bench: -1, seat: null, place: `u${b.id}:${unit.id}`,
            };
            placeAtUnit(reason, unit, use, fr, base, act, trade, key, idx, sideBias);
          }
        }
      }
    }
  }

  /**
   * Places a person (or two or three) in front of a unit by its reason's spot and its clip: the first of a few tries that is clear, clear of a wall or
   * a pole ahead of them and with room at the place. One alone is at the wall (or by a post near the door), within `ANCHOR` of it and never mid-walk.
   */
  function placeAtUnit(reason: Reason, unit: Unit, use: BuildingUse, fr: NonNullable<BuildingUse["frame"]>, base: Draft, asked: Act, trade: Trade, key: number, idx: number, sideBias: number): void {
    const spot = reason.spot;
    const where = base.place;
    // Outside a bar, a restaurant or a cafe at most one stands alone at once (the shopkeeper at their own door aside): another is one of two who talk.
    const social = SOCIAL.includes(trade) && reason.id !== "shopkeeper";
    const aloneThere = social && !isGroup(asked) ? most((q) => q.place === where && q.company.length === 0 && q.reason !== "shopkeeper", base.start, base.length) : 0;
    // (And a fifth of the rest at such a door come with someone: a downtown with more of these doors than the ceiling has people for thins the pairs as it does the singles, and the singles are the ones that stay.)
    const act: Act = social && !isGroup(asked) && (aloneThere >= 1 || roll(key, idx, 19, 39) < SOCIAL_COMPANY) ? "pair" : asked;
    const P = (s: number, out: number): { x: number; z: number } => ({ x: fr.origin.x + fr.t.x * s + fr.n.x * out, z: fr.origin.z + fr.t.z * s + fr.n.z * out });
    const pair = act === "pair" || act === "cups";
    const three = act === "three";
    const wipe = act === "wipe";
    const lean = act === "lean";
    const caps: readonly [number, number] = [unitCap(trade), reason.cap];
    // One who looks at glass faces a window, not a wall; every other is held clear of a wall or a pole ahead.
    const glassSpot = spot.kind === "glass" || wipe;
    const stretches = lean ? leanStretches(use, unit, fr.width) : [];
    if (lean && stretches.length === 0) return;
    const [ca, cb] = pairClips(act, reason.id, key, idx);
    // One alone who waits, phones or holds a cup stands by a post, a sign or a prop near the door about one time in four, else at the wall.
    const byPost = !pair && !three && !glassSpot && !lean && spot.kind === "beside" && reason.id !== "shopkeeper" && roll(key, idx, 18, 39) < POST_SHARE;
    for (let attempt = 0; attempt < (reason.id === "waiting" ? 16 : 8); attempt++) {
      const r = (salt: number): number => roll(key, idx, attempt * 8 + salt, 40);
      let s = 0;
      let out = 0;
      let fx = -fr.n.x;
      let fz = -fr.n.z;
      if (spot.kind === "glass" || wipe) {
        // At a display window (a shopkeeper at any glass, an arm's length from it), facing the glass.
        const glass = unit.openings.filter((o) => (wipe ? o.cover === "display" || o.cover === "none" : o.cover === "display") && o.s1 - o.s0 > 0.7);
        if (glass.length === 0) return;
        const o = glass[Math.floor(r(0) * glass.length)] as (typeof glass)[number];
        s = o.s0 + 0.35 + r(1) * (o.s1 - o.s0 - 0.7);
        const range = wipe ? WIPE_OUT : spot.kind === "glass" ? spot.out : WIPE_OUT;
        out = range[0] + r(2) * (range[1] - range[0]);
        [fx, fz] = turn(-fr.n.x, -fr.n.z, (r(3) - 0.5) * (wipe ? 0.2 : 0.4));
      } else if (lean) {
        // Blank wall: the back to it, facing straight out, a few degrees off square.
        const st = stretches[Math.floor(r(0) * stretches.length)] as (typeof stretches)[number];
        s = st[0] + LEAN_BLANK / 2 + r(1) * (st[1] - st[0] - LEAN_BLANK);
        out = LEAN_OUT;
        [fx, fz] = turn(fr.n.x, fr.n.z, (r(3) - 0.5) * 0.14);
      } else if (spot.kind === "beside") {
        // Beside the door, to the side the place keeps (the other side on later tries), out of its way: one alone against the wall, two or three further out.
        const side = attempt % 2 === 0 ? sideBias : -sideBias;
        const gap = spot.gap[0] + r(1) * (spot.gap[1] - spot.gap[0]);
        s = unit.door.s + side * (unit.door.width / 2 + gap);
        const range: readonly [number, number] = pair || three ? [spot.out[0], Math.min(spot.out[1], GROUP_OUT)] : [Math.max(spot.out[0], SOLO_OUT[0]), Math.min(spot.out[1], SOLO_OUT[1])];
        out = range[0] + r(2) * Math.max(0, range[1] - range[0]);
        if (s < unit.s0 + 0.3 || s > unit.s1 - 0.3) continue;
        // Facing: one who waits, the street, turned 20 to 50 degrees toward the way someone would come; one with a phone or a cup anywhere but into the wall.
        const wide = base.activity === "phone" || base.activity === "call" || base.activity === "cup";
        const turnBy = (wide ? 0.1 + r(3) * 1.35 : WAIT_TURN[0] + r(3) * (WAIT_TURN[1] - WAIT_TURN[0])) * (r(4) < 0.5 ? -1 : 1);
        [fx, fz] = turn(fr.n.x, fr.n.z, turnBy);
      } else continue;
      if (three) {
        // Three: one nearer the wall and two out from them, open toward the street.
        const c0 = 0.45 + r(5) * 0.1;
        const raw = threeOf(0, 0, fr.t.x, fr.t.z, fr.n.x, fr.n.z, r);
        if (raw === null) continue;
        // Set so the one nearest the wall is `c0` from it.
        const near = Math.min(...raw.map((q) => q.x * fr.n.x + q.z * fr.n.z));
        const pts = raw.map((q) => {
          const qs = q.x * fr.t.x + q.z * fr.t.z;
          const qo = q.x * fr.n.x + q.z * fr.n.z - near + c0;
          return { ...P(s + qs, qo), fx: q.fx, fz: q.fz, qs, qo };
        });
        if (pts.some((q) => q.qo > GROUP_OUT || s + q.qs < unit.s0 + 0.3 || s + q.qs > unit.s1 - 0.3)) continue;
        if (pts.some((q) => !standable(plan, q.x, q.z) || !groupPasses(plan, q.x, q.z) || !facingClear(plan, q.x, q.z, q.fx, q.fz) || !free(q.x, q.z, base.start, base.length, where, reason.apart))) continue;
        if (!room(where, reason.id, caps, 3, base.start, base.length)) return;
        commitGroup(base, reason, talkerFirst(pts, key, idx), ["talk", "listen", "listen"], key, idx);
        return;
      }
      if (pair) {
        // Two a metre apart along the front, turned to each other and each opened a little toward the street.
        const gap = PAIR_APART + r(5) * (PAIR_FAR - PAIR_APART);
        if (s - gap / 2 < unit.s0 + 0.3 || s + gap / 2 > unit.s1 - 0.3) continue;
        const a = P(s - gap / 2, out);
        const b = P(s + gap / 2, out);
        const [afx, afz] = openedToward(fr.t.x, fr.t.z, fr.n.x, fr.n.z, PAIR_OPEN[0] + r(6) * (PAIR_OPEN[1] - PAIR_OPEN[0]));
        const [bfx, bfz] = openedToward(-fr.t.x, -fr.t.z, fr.n.x, fr.n.z, PAIR_OPEN[0] + r(7) * (PAIR_OPEN[1] - PAIR_OPEN[0]));
        if (!standable(plan, a.x, a.z) || !standable(plan, b.x, b.z) || !facingClear(plan, a.x, a.z, afx, afz) || !facingClear(plan, b.x, b.z, bfx, bfz)) continue;
        if (!groupPasses(plan, a.x, a.z) || !groupPasses(plan, b.x, b.z)) continue;
        if (!free(a.x, a.z, base.start, base.length, where, reason.apart) || !free(b.x, b.z, base.start, base.length, where, reason.apart)) continue;
        if (!room(where, reason.id, caps, 2, base.start, base.length)) return;
        commitGroup(base, reason, [{ ...a, fx: afx, fz: afz }, { ...b, fx: bfx, fz: bfz }], [ca, cb], key, idx);
        return;
      }
      let p = P(s, out);
      if (byPost && attempt < 4) {
        // By a pole, a sign or a prop's box near the door, half a metre off it, facing the street as one at the wall would.
        const by = postSpot(P(unit.door.s, 1.2), r);
        if (by === null) continue;
        p = by;
      }
      if (!standableAt(p.x, p.z, lean) || (!glassSpot && !facingClear(plan, p.x, p.z, fx, fz)) || !free(p.x, p.z, base.start, base.length, where, reason.apart)) continue;
      if (anchorDist(plan, p.x, p.z) > ANCHOR || midWalk(plan, p.x, p.z)) continue;
      if (!room(where, reason.id, caps, 1, base.start, base.length)) return;
      commit(base, { ...p, fx, fz }, key, idx);
      return;
    }
  }
  /** A place half a metre or so off a pole, a sign, a post or a prop's box within 7 m of `at`, by the draws `r`, or null where the draw finds none. */
  function postSpot(at: { x: number; z: number }, r: (salt: number) => number): { x: number; z: number } | null {
    const g = groundOf(plan);
    const near: { x: number; z: number; d: number }[] = [];
    for (const t of g.things) if (Math.hypot(t.x - at.x, t.z - at.z) < 7) near.push({ x: t.x, z: t.z, d: t.r });
    for (const b of g.boxes) if (Math.hypot(b.cx - at.x, b.cz - at.z) < 7 && b.hu < 1.2 && b.hv < 1.2) near.push({ x: b.cx, z: b.cz, d: Math.max(b.hu, b.hv) });
    if (near.length === 0) return null;
    const t = near[Math.floor(r(6) * near.length)] as (typeof near)[number];
    const ang = r(7) * Math.PI * 2;
    const off = t.d + 0.45 + r(5) * 0.17;
    return { x: t.x + Math.cos(ang) * off, z: t.z + Math.sin(ang) * off };
  }
  /** Whether a spot is standable: a leaner's is one that is only too near the wall behind them, which they lean on. */
  function standableAt(x: number, z: number, lean: boolean): boolean {
    if (!lean) return standable(plan, x, z);
    return whyNot(plan, x, z, -1, true, true) === "";
  }

  // The places the floor falls back to when no business has room: a corner's curb ramp, a bench.
  const cornerSpots: { key: number; where: string; mx: number; mz: number; ix: number; iz: number; il: number; block: Block }[] = [];
  const benchSpots: { f: (typeof plan.props.furniture)[number]; block: Block }[] = [];

  // --- Benches.
  for (const f of plan.props.furniture) {
    if (f.kind !== "bench") continue;
    const near = blockNear(plan, f.x, f.z, 16);
    if (near === null || !isDowntown(near.block.district)) continue;
    benchSpots.push({ f, block: near.block });
    const reason = REASONS.find((r) => r.id === "bench") as Reason;
    const rIdx = REASONS.indexOf(reason);
    for (const [bandIx, band] of reason.bands.entries()) {
      const n = count(band, f.id * 7 + rIdx, bandIx);
      for (let k = 0; k < n; k++) {
        const idx = rIdx * 1000 + bandIx * 100 + k;
        const when = stay(band, f.id, idx, null);
        if (when === null) continue;
        sitOnBench(f, near.block, reason, idx, when, pick(reason.acts, roll(f.id, idx, 5, 39)) as Activity);
      }
    }
  }

  /**
   * Sits a person on a bench for `when`, where it has room: they look across its place to the street, as the bench does. One alone sits near the
   * middle or on a half; a second at the same time takes the other half, beside the first, and none sits by one in the middle. Answers whether they sat.
   */
  function sitOnBench(f: (typeof plan.props.furniture)[number], block: Block, reason: Reason, idx: number, when: { start: number; length: number }, act: Activity): boolean {
    const where = `f${f.id}`;
    const left = { x: -f.hz, z: f.hx };
    const lot = plan.lots[f.lot];
    const side = lot === undefined ? 1 : -f.hz * lot.front.x + f.hx * lot.front.z >= 0 ? 1 : -1;
    const [fx, fz] = turn(left.x * side, left.z * side, (roll(f.id, idx, 7, 41) - 0.5) * 0.12);
    // Sat so the back of the hips is on the bench's back (drawn 0.30 m behind the bench's middle: `BENCH_BACK`): near the middle along it, or on a half.
    const there = placed.filter((q) => q.bench === f.id && sameTime(q, when, 0.05));
    if (there.length >= reason.cap) return false;
    // Nor one whom a sitter of the same time already shares the bench with: a sitter who stays over two others' stays (each there at its own hour) sits by both, three on the bench in turn.
    for (const q of there) if (placed.filter((o) => o.bench === f.id && o !== q && sameTime(o, q, 0.05)).length >= reason.cap - 1) return false;
    const half = BENCH_HALF[0] + roll(f.id, idx, 9, 41) * (BENCH_HALF[1] - BENCH_HALF[0]);
    let off: number;
    if (there.length === 1) {
      const o = ((there[0] as Placed).px - f.x) * f.hx + ((there[0] as Placed).pz - f.z) * f.hz;
      if (Math.abs(o) < BENCH_HALF[0] - 0.05) return false;
      off = o > 0 ? -half : half;
    } else off = roll(f.id, idx, 10, 41) < BENCH_ALONE_MIDDLE ? (roll(f.id, idx, 8, 41) - 0.5) * 2 * BENCH_MIDDLE : roll(f.id, idx, 11, 41) < 0.5 ? -half : half;
    const x = f.x + f.hx * off - left.x * side * (BENCH_BACK - SIT_BEHIND);
    const z = f.z + f.hz * off - left.z * side * (BENCH_BACK - SIT_BEHIND);
    if (!free(x, z, when.start, when.length, where, reason.apart) || !room(where, reason.id, [reason.cap, reason.cap], 1, when.start, when.length)) return false;
    const base: Draft = {
      reason: "bench", x: 0, z: 0, yaw: 0, ...rollStyle(reason, f.id, idx), activity: act, hours: hoursOfStay(when.start, when.length), start: when.start, length: when.length,
      building: -1, unit: -1, unitHours: null, block: block.id, district: block.district, bench: f.id, seat: { furnishing: -1, top: BENCH_SEAT, family: "chair" }, place: `f${f.id}`,
    };
    commit(base, { x, z, fx, fz }, f.id, idx);
    return true;
  }

  // --- Corners.
  // (Not at the road inland's junctions: it is the town's back road, 28 m of right of way with no curb return the corner's ramp could stand at.)
  const corners = plan.junctions.filter((j) => j.corners.length > 0 && (j.kind === "four-way" || j.kind === "tee" || j.kind === "skew" || j.kind === "bend") && !j.legs.some((l) => l.kind === "route"));
  for (const j of corners) {
    const near = blockNear(plan, j.x, j.z, 22);
    if (near === null || !isDowntown(near.block.district)) continue;
    cornersOf(j, near.block);
  }

  function cornersOf(j: Junction, block: Block): void {
    const reason = REASONS.find((r) => r.id === "corner") as Reason;
    const rIdx = REASONS.indexOf(reason);
    for (const [ci, c] of j.corners.entries()) {
      if (!c.walk || !c.curb || c.lot === null || c.v === null) continue;
      const key = j.id * 17 + ci;
      const where = `c${j.id}:${ci}`;
      // The middle of the curb return (the corner of the two curbs where it is not round), and in from it toward the sidewalk's corner.
      let mx = c.v.x;
      let mz = c.v.z;
      if (c.shape === "arc" && c.c !== null) {
        const dx = c.v.x - c.c.x;
        const dz = c.v.z - c.c.z;
        const l = Math.hypot(dx, dz) || 1;
        mx = c.c.x + (dx / l) * c.radius;
        mz = c.c.z + (dz / l) * c.radius;
      }
      const ix = c.lot.x - mx;
      const iz = c.lot.z - mz;
      const il = Math.hypot(ix, iz) || 1;
      cornerSpots.push({ key, where, mx, mz, ix, iz, il, block });
      for (const [bandIx, band] of reason.bands.entries()) {
        const n = count(band, key * 7 + rIdx, bandIx);
        for (let k = 0; k < n; k++) {
          const idx = rIdx * 1000 + bandIx * 100 + k;
          const when = stay(band, key, idx, null);
          if (when === null) continue;
          standAtCorner(cornerSpots[cornerSpots.length - 1] as (typeof cornerSpots)[number], when, key, idx, null);
        }
      }
    }
  }

  /** Puts a person at a corner's curb ramp for `when`, at the curb (within `CORNER_IN` of the roadway), facing a crossing, on the first clear try of four; `act` is the clip, or null for the corner reason's own draw. */
  function standAtCorner(c: (typeof cornerSpots)[number], when: { start: number; length: number }, key: number, idx: number, act: Activity | null): boolean {
    const reason = REASONS.find((r) => r.id === "corner") as Reason;
    for (let attempt = 0; attempt < 4; attempt++) {
      const inward = CORNER_IN[0] + ((CORNER_IN[1] - CORNER_IN[0]) * (attempt + roll(key, idx, attempt, 42))) / 4;
      // Across the roadway, along one of the two crossings: out from the sidewalk's corner, turned toward one leg or the other.
      const [fx, fz] = turn(-c.ix / c.il, -c.iz / c.il, (roll(key, idx, 9, 42) < 0.5 ? -1 : 1) * (0.5 + roll(key, idx, 10, 42) * 0.5));
      // On the corner's middle, or to one side of it along the curb where a post stands there.
      const first = roll(key, idx, 11 + attempt, 42) < 0.5 ? -1 : 1;
      let x = 0;
      let z = 0;
      let clear = false;
      for (const aside of [0, first * CORNER_ASIDE, -first * CORNER_ASIDE]) {
        x = c.mx + (c.ix / c.il) * inward - (c.iz / c.il) * aside;
        z = c.mz + (c.iz / c.il) * inward + (c.ix / c.il) * aside;
        clear = standable(plan, x, z, -1, false) && inRoadway(plan, x, z, CORNER_IN[1] + (aside === 0 ? 0 : CORNER_ASIDE / 2)) && facingClear(plan, x, z, fx, fz) && free(x, z, when.start, when.length, c.where, reason.apart);
        if (clear) break;
      }
      if (!clear) continue;
      if (!room(c.where, reason.id, [reason.cap, reason.cap], 1, when.start, when.length)) return false;
      const base: Draft = {
        reason: "corner", x: 0, z: 0, yaw: 0, ...rollStyle(reason, key, idx), activity: act ?? (pick(reason.acts, roll(key, idx, 5, 39)) as Activity), hours: hoursOfStay(when.start, when.length), start: when.start, length: when.length,
        building: -1, unit: -1, unitHours: null, block: c.block.id, district: c.block.district, bench: -1, seat: null, place: c.where,
      };
      commit(base, { x, z, fx, fz }, key, idx);
      return true;
    }
    return false;
  }

  // --- The quay. A small downtown has a small quay's worth of people: the means follow the town's open downtown units.
  const quayShare = Math.min(1, units / REFERENCE_UNITS);
  for (const w of plan.quay.wet) {
    const len = Math.hypot(w.b.x - w.a.x, w.b.z - w.a.z);
    const tx = (w.b.x - w.a.x) / len;
    const tz = (w.b.z - w.a.z) / len;
    const sx = plan.quay.seaward.x;
    const sz = plan.quay.seaward.z;
    const pieces = freePieces({ plan, anchor: { x: 0, z: 0 } } as unknown as TownGround, w.a, w.b);
    // A place every 14 m along the apron, where it is downtown and no deck leaves it.
    for (const [p0, p1] of pieces) {
      const slots = Math.max(1, Math.floor((p1 - p0) / 14));
      for (let q = 0; q < slots; q++) {
        const s0 = p0 + ((p1 - p0) * (q + 0.5)) / slots;
        const key = 900000 + Math.round(s0 * 10);
        const where = `q${key}`;
        const cx = w.a.x + tx * s0;
        const cz = w.a.z + tz * s0;
        const near = blockNear(plan, cx, cz, 70);
        if (near === null || !isDowntown(near.block.district)) continue;
        for (const reason of REASONS) {
          if (!("place" in reason.needs) || reason.needs.place !== "quay") continue;
          const rIdx = REASONS.indexOf(reason);
          const spot = reason.spot as Extract<Spot, { kind: "apron" }>;
          for (const [bandIx, band] of reason.bands.entries()) {
            const n = count({ ...band, mean: band.mean * quayShare }, key * 7 + rIdx, bandIx);
            for (let k = 0; k < n; k++) {
              const idx = rIdx * 1000 + bandIx * 100 + k;
              const when = stay(band, key, idx, null);
              if (when === null) continue;
              const act = pick(reason.acts, roll(key, idx, 5, 39));
              const pair = act === "cups" || act === "pair";
              const three = act === "three";
              const [ca, cb] = pairClips(act, reason.id, key, idx);
              const base: Draft = {
                reason: reason.id, x: 0, z: 0, yaw: 0, ...rollStyle(reason, key, idx), activity: pair ? ca : three ? "talk" : (act as Activity), hours: hoursOfStay(when.start, when.length), start: when.start, length: when.length,
                building: -1, unit: -1, unitHours: null, block: near.block.id, district: near.block.district, bench: -1, seat: null, place: where,
              };
              for (let attempt = 0; attempt < 6; attempt++) {
                const along = s0 + (roll(key, idx, attempt, 43) - 0.5) * 9;
                // Two or three a little in from the edge; one alone at the bull rail on it.
                const off = pair || three ? spot.off[0] + roll(key, idx, attempt, 44) * (spot.off[1] - spot.off[0]) : QUAY_APRON - SOLO_OUT[1] + roll(key, idx, attempt, 44) * (SOLO_OUT[1] - SOLO_OUT[0]);
                const at = (s: number): { x: number; z: number } => ({ x: w.a.x + tx * s + sx * off, z: w.a.z + tz * s + sz * off });
                const onApron = (p: { x: number; z: number }): boolean => {
                  const t = (p.x - w.a.x) * tx + (p.z - w.a.z) * tz;
                  return pieces.some(([a, b]) => t > a + 0.8 && t < b - 0.8);
                };
                if (pair) {
                  const gap = PAIR_APART + roll(key, idx, 16, 43) * (PAIR_FAR - PAIR_APART);
                  const a = at(along - gap / 2);
                  const b = at(along + gap / 2);
                  const [afx, afz] = openedToward(tx, tz, sx, sz, PAIR_OPEN[0] + roll(key, idx, 11, 43) * (PAIR_OPEN[1] - PAIR_OPEN[0]));
                  const [bfx, bfz] = openedToward(-tx, -tz, sx, sz, PAIR_OPEN[0] + roll(key, idx, 12, 43) * (PAIR_OPEN[1] - PAIR_OPEN[0]));
                  if (!onApron(a) || !onApron(b) || !standable(plan, a.x, a.z, -1, false) || !standable(plan, b.x, b.z, -1, false)) continue;
                  if (!facingClear(plan, a.x, a.z, afx, afz) || !facingClear(plan, b.x, b.z, bfx, bfz)) continue;
                  if (!free(a.x, a.z, base.start, base.length, where, reason.apart) || !free(b.x, b.z, base.start, base.length, where, reason.apart)) continue;
                  if (!room(where, reason.id, [reason.cap, reason.cap], 2, base.start, base.length)) break;
                  commitGroup(base, reason, [{ ...a, fx: afx, fz: afz }, { ...b, fx: bfx, fz: bfz }], [ca, cb], key, idx);
                  break;
                }
                if (three) {
                  // Three in an L or a loose circle, open toward the water, none nearer its edge than one alone at the rail.
                  const c = at(along);
                  const pts = threeOf(c.x, c.z, tx, tz, sx, sz, (salt) => roll(key, idx, attempt * 8 + salt, 45));
                  if (pts === null) continue;
                  const offOf = (q: { x: number; z: number }): number => (q.x - w.a.x) * sx + (q.z - w.a.z) * sz;
                  if (pts.some((q) => offOf(q) > QUAY_APRON - SOLO_OUT[0] || offOf(q) < 1 || !onApron(q) || !standable(plan, q.x, q.z, -1, false) || !facingClear(plan, q.x, q.z, q.fx, q.fz))) continue;
                  if (pts.some((q) => !free(q.x, q.z, base.start, base.length, where, reason.apart))) continue;
                  if (!room(where, reason.id, [reason.cap, reason.cap], 3, base.start, base.length)) break;
                  commitGroup(base, reason, talkerFirst(pts, key, idx), ["talk", "listen", "listen"], key, idx);
                  break;
                }
                const p = at(along);
                // Looking at the water, or a little along the quay.
                const [fx, fz] = turn(sx, sz, (roll(key, idx, 13, 43) - 0.5) * 0.7);
                if (!onApron(p) || !standable(plan, p.x, p.z, -1, false) || !facingClear(plan, p.x, p.z, fx, fz) || !free(p.x, p.z, base.start, base.length, where, reason.apart)) continue;
                if (!room(where, reason.id, [reason.cap, reason.cap], 1, base.start, base.length)) break;
                commit(base, { ...p, fx, fz }, key, idx);
                break;
              }
            }
          }
        }
      }
    }
  }

  // --- The floor: a small town's street is not left empty by the day. Walk the day by tenths and, where too few are out, put one more at an open business
  // (the first of them in a hash's order that has the room), staying from then for half an hour or more.
  for (let step = 75; step < 200; step++) {
    const t = step / 10;
    for (let more = 0; more < 8; more++) {
      if (placed.filter((p) => stayHolds(p, t)).length >= DAY_FLOOR(t, units)) break;
      const before = placed.length;
      const order = [...byUnits].sort((a, b) => roll(a.key, step, more, 60) - roll(b.key, step, more, 60) || a.key - b.key);
      for (const c of order) {
        const u = span(c.hours);
        const start = t - roll(c.key, step, more, 61) * 0.1;
        const length = Math.min(0.5 + roll(c.key, step, more, 62) * 0.4, u.hi - start - 0.01);
        if (u.lo > start || length < 0.5) continue;
        const reason = REASONS.find((r) => r.id === "waiting") as Reason;
        const idx = 90000 + step * 8 + more;
        const act = pick(reason.acts, roll(c.key, idx, 5, 39));
        const base: Draft = {
          reason: "waiting", x: 0, z: 0, yaw: 0, ...rollStyle(reason, c.key, idx), activity: act as Activity, hours: hoursOfStay(start, length), start: wrapHour(start), length,
          building: c.b.id, unit: c.unit.id, unitHours: c.hours, block: c.block, district: c.district, bench: -1, seat: null, place: `u${c.b.id}:${c.unit.id}`,
        };
        placeAtUnit(reason, c.unit, c.use, c.fr, base, act, c.trade, c.key, idx, roll(c.key, idx, 1, 38) < 0.5 ? -1 : 1);
        if (placed.length > before) break;
      }
      // No business had room: a corner's curb ramp, or a bench.
      if (placed.length === before) {
        const when = { start: wrapHour(t), length: 0.3 + roll(step, more, 0, 64) * 0.2 };
        const corners = [...cornerSpots].sort((a, b) => roll(a.key, step, more, 65) - roll(b.key, step, more, 65) || a.key - b.key);
        for (const c of corners.slice(0, 6)) if (placed.length === before) standAtCorner(c, when, c.key, 95000 + step * 8 + more, "wait");
      }
      if (placed.length === before) {
        const reason = REASONS.find((r) => r.id === "bench") as Reason;
        const benches = [...benchSpots].sort((a, b) => roll(a.f.id, step, more, 66) - roll(b.f.id, step, more, 66) || a.f.id - b.f.id);
        for (const { f, block } of benches.slice(0, 6)) {
          const length = 1 + roll(f.id, step, more, 67) * 1.5;
          if (sitOnBench(f, block, reason, 95000 + step * 8 + more, { start: wrapHour(t), length }, "sit_rest")) break;
        }
      }
      if (placed.length === before) break;
    }
  }

  // --- The front street's evening floor: the street the town goes out on is not left bare after dark. From half past seven until one, where fewer than `FRONT_FLOOR` of the ceiling are out within `FRONT_NEAR` of the front
  // street, one more waits outside an open business on it (the first in a hash's order that has the room), staying half an hour or more.
  const frontSt = frontStreetOf(plan);
  if (frontSt !== null) {
    const byFront = byUnits.filter((c) => c.unit.onFront === true);
    const nearFront = (q: Placed): boolean => segDist({ x: q.px, z: q.pz }, frontSt.a, frontSt.b) <= FRONT_NEAR;
    for (let step = 195; step < 250; step++) {
      const t = step / 10;
      for (let more = 0; more < 12; more++) {
        if (placed.filter((q) => nearFront(q) && stayHolds(q, t)).length >= frontFloor(t, units)) break;
        const before = placed.length;
        const order = [...byFront].sort((a, b) => roll(a.key, step, more, 70) - roll(b.key, step, more, 70) || a.key - b.key);
        for (const c of order) {
          const u = span(c.hours);
          const start = t - roll(c.key, step, more, 71) * 0.1;
          const length = Math.min(0.5 + roll(c.key, step, more, 72) * 0.5, u.hi - start - 0.01);
          if (u.lo > start || length < 0.5) continue;
          const reason = REASONS.find((r) => r.id === "waiting") as Reason;
          const idx = 91000 + step * 12 + more;
          // (After dark the street's company is two or three together, as outside a bar: mostly pairs.)
          const act = pick(EVENING_ACTS, roll(c.key, idx, 5, 39));
          const base: Draft = {
            reason: "waiting", x: 0, z: 0, yaw: 0, ...rollStyle(reason, c.key, idx), activity: act as Activity, hours: hoursOfStay(start, length), start: wrapHour(start), length,
            building: c.b.id, unit: c.unit.id, unitHours: c.hours, block: c.block, district: c.district, bench: -1, seat: null, place: `u${c.b.id}:${c.unit.id}`,
          };
          placeAtUnit(reason, c.unit, c.use, c.fr, base, act, c.trade, c.key, idx, roll(c.key, idx, 1, 38) < 0.5 ? -1 : 1);
          if (placed.length > before) break;
        }
        if (placed.length === before) break;
      }
    }
  }

  const tradeAt = new Map<string, Trade>();
  for (const c of byUnits) tradeAt.set(`u${c.b.id}:${c.unit.id}`, c.trade);
  const gathers = (p: Placed): boolean => {
    if (p.place.startsWith("q")) return true;
    const t = tradeAt.get(p.place);
    return t !== undefined && (GATHER.includes(t) || SOCIAL.includes(t));
  };
  const nearFrontSt = (q: Placed): boolean => frontSt !== null && segDist({ x: q.px, z: q.pz }, frontSt.a, frontSt.b) <= FRONT_NEAR;
  placed = thinned(placed, units, gathers, nearFrontSt);
  const out: readonly OutdoorPerson[] = placed;
  cache.set(plan, out);
  return out;
}

/**
 * The people left once the downtown is held under `ceilingAt` at every moment (every twentieth of an hour). Where there are too many at a moment, one goes at a time: the one the hash puts last (the two of a pair together) among those who
 * also stand at the most moments over their ceiling, so that the fewest go. (It was the people present at each moment in turn, in the order of the clock, who went for their whole stay, which took the people of the evening's busiest hour for the sake
 * of the small hours' ceiling: at 22:00 a ceiling of 26 left 19.) The people by the front street go last of all (`near`): the street the town goes out on is what the evening's ceiling is spent on.
 */
function thinned(all: readonly Placed[], units: number, gathers: (p: Placed) => boolean, near: (p: Placed) => boolean): Placed[] {
  const gone = new Set<number>();
  // The people of the places that gather (the SOCIAL ones, the grocery, the post office, the bank, the quay) go after the rest: a few places busy, the rest quiet.
  // Under a ceiling the town has more shops than people to stand at them (a built-up downtown has more open units than the ceiling was made for): the shopkeepers at their doors, one to a unit, go first, so that what people there are stand in twos and threes at the places that gather.
  const rank = (p: Placed): number => hashN(Math.min(p.id, ...p.company), 7, 7, 51) * (gathers(p) ? 1 - QUIET_FIRST : 1) + (gathers(p) ? 0 : QUIET_FIRST) + (p.reason === "shopkeeper" ? 2 : 0) + (p.company.length === 0 ? SINGLE_FIRST : 0) - (near(p) ? FRONT_KEPT : 0);
  const N = 24 * 20;
  const cap: number[] = [];
  for (let s = 0; s < N; s++) cap.push(ceilingAt(s / 20, units));
  const present: boolean[][] = all.map((p) => {
    const r: boolean[] = [];
    for (let s = 0; s < N; s++) r.push(stayHolds(p, s / 20));
    return r;
  });
  const count: number[] = [];
  for (let s = 0; s < N; s++) {
    let c = 0;
    for (let k = 0; k < all.length; k++) if ((present[k] as boolean[])[s] === true) c++;
    count.push(c);
  }
  const at = new Map<number, number>();
  all.forEach((p, k) => at.set(p.id, k));
  const remove = (k: number): void => {
    const p = all[k] as Placed;
    if (gone.has(p.id)) return;
    gone.add(p.id);
    for (let s = 0; s < N; s++) if ((present[k] as boolean[])[s] === true) (count[s] as number)--;
  };
  for (;;) {
    let worst = -1;
    let ex = 0;
    for (let s = 0; s < N; s++) {
      const e = (count[s] as number) - (cap[s] as number);
      if (e > ex) {
        ex = e;
        worst = s;
      }
    }
    if (worst < 0) break;
    let best = -1;
    let bestKey = -Infinity;
    for (let k = 0; k < all.length; k++) {
      const p = all[k] as Placed;
      if (gone.has(p.id) || (present[k] as boolean[])[worst] !== true) continue;
      let over = 0;
      for (let s = 0; s < N; s++) if ((present[k] as boolean[])[s] === true && (count[s] as number) > (cap[s] as number)) over++;
      const key = over * OVER_WEIGHT + rank(p) * 100 + (all.length - k) * 1e-6;
      if (key > bestKey) {
        bestKey = key;
        best = k;
      }
    }
    const p = all[best] as Placed;
    remove(best);
    for (const o of p.company) {
      const ko = at.get(o);
      if (ko !== undefined) remove(ko);
    }
  }
  const keep = all.filter((p) => !gone.has(p.id));
  const index = new Map<number, number>();
  for (const [i, p] of keep.entries()) index.set(p.id, i);
  return keep.map((p, i) => ({ ...p, id: i, partner: p.partner < 0 ? -1 : (index.get(p.partner) ?? -1), company: p.company.map((o) => index.get(o) ?? -1) }));
}
/** How much more a person by the front street is kept than another in the order the ceiling takes people in (the rank's scale is 0 to 3), and how much one moment over its ceiling counts against a person against the rank's hundred. */
const FRONT_KEPT = 2.4;
const OVER_WEIGHT = 30;
/** One who stands alone goes before one of two or three together, as far as this much of the rank's scale: the streets' company is what the ceiling keeps (`peopleGroups.test.ts`). */
const SINGLE_FIRST = 0.6;

/** Whether a person at (x, z) facing (fx, fz) has a metre ahead of them clear of a wall, a prop's box and a pole (looked at half a metre and a metre out). */
export function facingClear(plan: TownPlan, x: number, z: number, fx: number, fz: number): boolean {
  const g = groundOf(plan);
  for (const d of [FACE_REACH / 2, FACE_REACH]) {
    const px = x + fx * d;
    const pz = z + fz * d;
    for (const b of g.buildings) if (Math.abs(px - b.cx) < b.hu + b.hv + 2 && Math.abs(pz - b.cz) < b.hu + b.hv + 2 && rectDist(b, px, pz) < 0.1) return false;
    for (const b of g.boxes) if (Math.abs(px - b.cx) < b.hu + b.hv + 2 && Math.abs(pz - b.cz) < b.hu + b.hv + 2 && rectDist(b, px, pz) < 0.15) return false;
    for (const b of g.benches) if (rectDist(b, px, pz) < 0.1) return false;
    for (const t of g.things) if (Math.hypot(px - t.x, pz - t.z) < t.r + 0.1) return false;
  }
  return true;
}

/** Whether a person is there at `hour`. */
export function isThere(p: OutdoorPerson, hour: number): boolean {
  return stayHolds(p, hour);
}

/** Where a person stands in the world: the town ground's height there, or the apron's deck. */
export function outdoorWorld(g: TownGround, p: OutdoorPerson): PersonWorld {
  const deck = g.deckAt(p.x, p.z);
  return { x: p.x, y: Number.isFinite(deck) ? Math.max(deck, g.heightAt(p.x, p.z)) : g.heightAt(p.x, p.z), z: p.z, yaw: p.yaw };
}
