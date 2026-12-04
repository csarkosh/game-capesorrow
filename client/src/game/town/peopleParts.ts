/**
 * The people who stand in the open shops (`people.ts`), drawn: the renderer's side, made as the vehicles' is (`props/vehicleParts.ts`).
 *
 * - **A body each, a model's bodies one draw.** Each of the six models is the engine's skinned model (`loadSkinnedModel`): its clips are
 *   baked once into a table, and each person is an instance with a matrix of their own and a place in their clip of their own (a start
 *   offset and a rate), so no two move in step. The clock is the renderer's (`skinClock`): a body that plays on costs nothing a frame.
 * - **The files hold the clips faster than life.** The table has sixty rows for each second of a file's clip, and a row is every bone's
 *   matrix. People who stand and sit move slowly, so the files hold each clip two and a half times too fast and a body plays it at
 *   `CLIP_STORED` of its rate. Those clips are baked at half the table's rate and their rows mixed (`peopleClips.ts`): twelve rows to a second of movement, drawn as smoothly as the frame rate.
 * - **A bone is two texels of the table, not four.** The table holds each bone as a turn, a place and one size (`clipLayout`), and the
 *   shader rebuilds its matrix: half the table's memory (1.6 MB a model). The models' matrices are that but for a
 *   shear of a few parts in a hundred thousand, which moves no point of a body by more than 0.055 mm.
 * - **They arrive when their files have.** Nothing holds the first frame: the loads begin once the town's geometry is made (`begin`), and a
 *   model that does not load is left out, said once on the console; the town stands without that person.
 * - **Only the near ones are drawn.** Every quarter second the people within `REACH` of the eye (less on the low tier) are written to their
 *   models' matrices and clip parameters and shown; a quarter second in which the set has not changed writes nothing.
 * - **A cup or a phone only in the hand that holds one.** Each model has two small primitives skinned to the right hand, with materials named
 *   `prop.cup` and `prop.phone`. A model's primitives draw the same bodies, so as they came everyone would hold both. Each is asked to have
 *   bodies of its own instead (the loader's `own`): one for each body that holds that thing (`handHeld.ts`), given that body's matrix and its
 *   place in its clip, and none for anyone else, so the thing's vertices are worked only where one is held. It stays in the hand through everything its
 *   body does: it is written with its holder's matrix and clips whenever they are.
* - **Walkers** (`walkers.ts`) are bodies of the same models playing `walk`, after the standers in each model's matrices. Where a walker is is a function of
 *   the hour alone, so their matrices are written every frame they are shown (a few dozen at most), from an hour that runs on between the day clock's
 *   pushes by the skin clock's own seconds; their clip floats are written once, when the set shown changes: the clip's rate is the speed over the stride
 *   the model's file says (`walk` in `people.json`), so that a foot planted on the pavement stays where it is. A walker comes out of a door and goes in at
 *   one in full view: nothing holds them back at the two ends, and they hold nothing.
 * - **A soft dark under each one shown** (`peopleShade.ts`): written with the set a model shows, in one draw for everyone, and let go with the part. A walker's is written every frame, with its body, under one key of its own for all of them (`walkers`), and taken away the frame the last one is not shown.
 * - **They wear the town's air, and are darker than the open sky would make them**, since they stand indoors (`dress`).
 */
import { markMaterialUboDirty, markThinInstancePluginData, type EngineContext, type MaterialPlugin, type PbrMaterialProps, type SceneContext } from "@babylonjs/lite";
import { modelUrl } from "@csarkosh/engine/game/assetUrls";
import { createBakeTurns } from "@csarkosh/engine/game/bakeTurns";
import { modelsAhead } from "./modelsAhead.js";
import { DRAW_ORDER, createDrawOrders } from "@csarkosh/engine/game/lite/drawOrder";
import { loadSkinnedModel, type PartBodies, type SkinClock, type SkinnedModel, type SkinnedPart } from "@csarkosh/engine/game/lite/skinnedModels";
import type { FrameUploads } from "@csarkosh/engine/game/lite/frameUploads";
import { CLIP_FLOATS, SKIN_CLOCK_FOLD, writeBodyMatrix, writeClipBlend, writeClipParams, type BakedClip } from "@csarkosh/engine/game/skinInstances";
import manifest from "../../../assets/models/people.json" with { type: "json" };
import { isOpen, wrapHour, type Hours } from "./hours.js";
import type { Held } from "./handHeld.js";
import { clipBake } from "./peopleClips.js";
import { HOUR_S } from "../dayClock.js";
import { PERSON_MODELS, type Activity, type PersonModel, type PersonSeat, type PersonWorld } from "./people.js";
import { alongAt, pathSpeed, type Walker } from "./walkers.js";
import type { LampList } from "./lampLight.js";
import { emptyPeopleLamps, peopleLampPlugin, writePeopleLamps } from "./peopleLight.js";
import { personShade, type PeopleShade, type ShadePlace } from "./peopleShade.js";
import { RUN, actStored } from "./dive.js";
import { LOOK_FLOATS, SKIN_LIFT, lookOf, lookRegions, lookTraits, peopleLookPlugin, widen, writeLook, type Look } from "./peopleLook.js";
import { headFor, headIdOf, headsOf, type WornHead } from "./peopleHeads.js";
import { ACTS, WAITER_PACE, WALK_VENUE, type Nudge, type Seen } from "./peopleReact.js";
import type { Venue } from "../peopleWords.js";

/** How far from the eye a person is drawn (m), and on the low tier. */
export const PEOPLE_REACH = 60;
export const PEOPLE_REACH_LOW = 35;
/** The same for the people outside, who are seen along a whole street (and on the low tier). */
export const OUTDOOR_REACH = 110;
export const OUTDOOR_REACH_LOW = 60;
/** A person outside is shown or hidden only farther than this from the eye, or out of the view (half the width of it, radians, which is wider than any view the game has). */
export const NO_POP_DISTANCE = 35;
export const OUT_OF_VIEW = (80 * Math.PI) / 180;
/** How much of a frame the people's clip tables are baked in, all six models together (ms): they stand some frames after their files are read, and none is a block of the page. */
export const PEOPLE_BAKE_MS = 4;
/** How often the set drawn is worked out again, seconds. */
export const PEOPLE_STEP = 0.25;
/** Seconds of a model file's clip to a second of the movement it holds: the files' clips are stored two and a half times too fast. */
export const CLIP_STORED = 0.4;

/**
 * How much the base colour is darkened: the models' textures were lit for the open sky, and these people stand in a room. Only a little:
 * they stand at the front of the room, which is its bright part, behind glass that keeps back a third of them already (at 0.6 they were
 * grey ghosts).
 */
export const INDOOR_DARKEN = 0.92;

/** The clips an arm raised against a light is taken from, the first a model has: one made for it (`shield`), else the nearest the models carry, a hand raised to the head (`call`). */
export const SHIELD_CLIPS: readonly string[] = ["shield", "call"];
/** The clips of a body covering its ears against a noise, the first a model has: both hands over them (`cover`), else a hand raised to the head (`call`). */
export const COVER_CLIPS: readonly string[] = ["cover", "call", "shield"];
/** The clips of a body holding its nose against a smell, the first a model has: a hand over the nose and mouth (`nose`), else a hand raised to the head (`call`). */
export const NOSE_CLIPS: readonly string[] = ["nose", "call"];
/** The same for a body with a cup or a phone in its right hand: the left hand over its ear and the right left low with what it holds. */
export const COVER_HELD_CLIPS: readonly string[] = ["cover_left", ...COVER_CLIPS];

/** The height of the seat the sitting clips were made for (m): a chair's, and a bar stool's. */
export const CHAIR_CLIP_SEAT = 0.46;
export const STOOL_CLIP_SEAT = 0.75;

export type PeoplePartsHost = {
  readonly engine: EngineContext;
  readonly scene: SceneContext;
  readonly air: () => MaterialPlugin;
  readonly clock: SkinClock;
  readonly uploads: FrameUploads;
  /** The eye and the way it looks (yaw 0 faces +z, growing toward +x). */
  readonly eye: { readonly x: number; readonly y: number; readonly z: number; readonly yaw: number };
  readonly low: boolean;
  /** Resolves when meshes that have joined the scene can be drawn (`lateJoin.ts`): a model's people are shown only then. Absent, at once. */
  readonly joined?: (meshes: readonly object[], gone?: () => boolean) => Promise<void>;
  /** The dark under each person shown (`peopleShade.ts`): written with the set shown; none on the low tier. */
  readonly shade?: PeopleShade;
  /** Where the files are fetched ahead of their reading (`modelsAhead.ts`): what to wait for before a file is read, or null where it is in. Absent: each is fetched and read at once. */
  readonly fileAhead?: (url: string) => Promise<void> | null;
  /** The height of the ground a person outside stands on at a world place (the town's ground, or a deck over it): what one moved off their place is stood on (`groundMoved`). Without it they keep the height of the place they left. */
  readonly groundAt?: (x: number, z: number) => number;
};

/** Along the way a body was moved, the places its ground is read at about where it now is (m), and the distance moved over which the height of the place it left gives way to theirs (m). */
export const GROUND_TAPS: readonly number[] = [-0.4, -0.2, 0, 0.2, 0.4];
export const GROUND_EASE = 0.4;

/**
 * How much higher the ground is under a body moved (`dx`, `dz`) from (`x`, `z`), where the ground is `y`, than where it stood: the mean of the
 * ground over `GROUND_TAPS` of its way, so that a curb is a short ramp and not a drop, and none of it for one who has not moved (it comes in over
 * the first `GROUND_EASE` of the way). A town's street climbs as much as 15 in 100: one who has run eleven metres up it and kept the height of the
 * place they left would stand chest deep in the pavement.
 */
export function groundMoved(ground: (x: number, z: number) => number, x: number, y: number, z: number, dx: number, dz: number): number {
  const d = Math.hypot(dx, dz);
  if (d < 1e-3) return 0;
  let sum = 0;
  for (const t of GROUND_TAPS) {
    const f = Math.max(0, 1 + t / d);
    sum += ground(x + dx * f, z + dz * f);
  }
  return (sum / GROUND_TAPS.length - y) * Math.min(1, d / GROUND_EASE);
}

/** What a body needs of a person: the model, the clip, the seat, and how they vary. A person of a room (`people.ts`) and one outside (`outdoorPeople.ts`) both are. */
export type Body = {
  readonly model: PersonModel;
  readonly activity: Activity;
  readonly seat: PersonSeat | null;
  readonly scale: number;
  readonly offset: number;
  readonly rate: number;
  /** For one of a unit's people (`people.ts`): whether they work there, and which building's which unit it is. */
  readonly role?: "staff" | "customer";
  readonly building?: number;
  readonly unit?: number;
};

/**
 * A person with the place they stand at in the world. `hours`: the hours they are shown. A person of a room (`outdoor` false) is shown at the hour
 * as it is (their unit's opening hours; null: always). A person outside (`outdoor`) changes only out of sight (`mayChange`).
 */
export type PlacedPerson = {
  readonly person: Body; readonly at: PersonWorld; readonly hours: Hours | null; readonly outdoor: boolean; /** What they hold in the right hand (`heldBy`). */ readonly held: Held;
  /** The one they stand or sit with, as a place in the list the parts were made with, and the kind of place they are at (what two together talk of): `peopleReact.ts` reads both. */
  readonly partner?: number;
  readonly venue?: Venue;
  /** The id of the room (`sim/inside/rooms.ts`) this person stands in the hidden copy of, over the street: shown only while the local player is where that room is (`setInside`), and nobody else is shown then. */
  readonly room?: number;
};

/** The things the models carry in a hand, by the name of the primitive's material. */
export const PROP_MATERIALS: ReadonlyMap<string, Exclude<Held, null>> = new Map([["prop.cup", "cup"], ["prop.phone", "phone"]]);

/** The people who walk: the list, and where each is at an hour (null where not walking). */
export type Walking = {
  /** The most walkers at once: each model's batch has room for that many. */
  readonly cap: number;
  /** The walkers, or null until they have been made (they are a job of the scheduler's, not wanted on the first frame). */
  readonly get: () => readonly Walker[] | null;
  readonly at: (w: Walker, hour: number) => PersonWorld | null;
  /** How far along their path a walker is at an hour, where it is not the hour's own (`alongAt`): one the player has stopped is late (`walkerTime.ts`). */
  readonly along?: (w: Walker, hour: number) => number;
  /** Whether a walker stands now, held where they are: then they are drawn standing (`STILL_CLIPS`), not walking on the spot. */
  readonly still?: (w: Walker) => boolean;
};

/** The clips a walker who stands is drawn in, the first a model has. */
export const STILL_CLIPS: readonly string[] = ["wait", "idle"];

/** The key of a walker among the people (`Seen.key`): past every stander's, which is their place in the list the parts were made with. */
export const WALKER_KEY = 1_000_000;

export type PeopleParts = {
  /** Begins loading the models the people use: once, or those that had not landed when it was held. */
  begin(): void;
  /** Lets go of what is still being loaded, until `begin` is called again. What is in the scene stays, and lands hidden as its pipelines do. */
  hold(): void;
  /** Models still being loaded; and whether a file is still being fetched or read, one let go of by `hold` included: a read cannot be stopped half way. */
  waiting(): number;
  busy(): boolean;
  /** Calls `visit` with each person drawn at the last step, where their schedule has them (before any nudge): the standers by their place in the list, the walkers by `WALKER_KEY` and their id. */
  each(visit: (p: Seen) => void): void;
  /** What moves a body off its schedule from now on (`peopleReact.ts`, `nudgeOf`), or null for nothing: asked for every body drawn, every frame, with the body's key and the yaw its schedule gives it. */
  setNudge(nudge: ((key: number, yaw: number, out: Nudge) => boolean) | null): void;
  /**
   * How far a body has thrown an arm up against a light, 0 to 1, asked for every body drawn every frame with the body's key: the weight at which the clip
   * `SHIELD_CLIPS` names first (that a model has) is mixed into the clip the body plays, by the table's own cross-fade of two clips (`setInstancesBlend`), so the
   * arm comes up and goes down by the weight and the body is back in its own clip at 0. A body held up is not holding what it was holding.
   */
  setShield(shield: ((key: number) => number) | null): void;
  /**
   * How far a body has covered its ears against a noise, 0 to 1, asked for as `setShield` is: the clip `COVER_CLIPS` names first (that a model has) is mixed in at that weight
   * (`COVER_HELD_CLIPS` for a body that holds something).
   * Where a body is asked for both, the larger weight is the one written, with its own clip.
   */
  setCover(cover: ((key: number) => number) | null): void;
  /**
   * How far a body has a hand over its nose against a smell, 0 to 1, asked for as `setCover` is, with the clip `NOSE_CLIPS` names first (that a model has). Where a body is asked for
   * more than one of the three, the largest weight is the one written, with its own clip.
   */
  setNose(nose: ((key: number) => number) | null): void;
  /** One frame: `dt` seconds on. Works out who is near on each quarter second and writes them; sends the clock on a frame that shows anyone. */
  step(dt: number): void;
  /** The hour of day, 0 to 24: who is shown is worked out again at once when it moves. */
  setHour(hour: number): void;
  /** The id of the room the local player is where (0 in the street): only the people of that room are shown, or, in the street, only those of no room. */
  setInside(room: number): void;
  /** The hour of day the people are drawn at now (the last hour pushed, run on by the skin clock): the doors that open for the walkers use this one (`openDoors.ts`). */
  hourNow(): number;
  /** The lamps nearest the eye, and the hour's glow gain: the light the people take (`peopleLight.ts`). */
  setLamps(list: LampList, glow: number): void;
  /** Models landed, and the people shown now. */
  stats(): { models: number; shown: number };
  /** Resolves once every model has landed (or failed). */
  readonly settled: Promise<void>;
  dispose(): void;
};

type Batch = {
  readonly id: PersonModel;
  readonly people: PlacedPerson[];
  model: SkinnedModel | null;
  /** The people shown, as indices into `people`, in the order they are written. */
  shown: number[];
  /** For each person, whether they are shown (a person outside keeps what they were until they change out of sight) and whether that has been decided at all. */
  on: Uint8Array;
  decided: Uint8Array;
  /** The walkers of this model, and which are shown now (indices into `walkers`, in the order written after the standers), and where each of those was at the last step. */
  walkers: Walker[];
  walking: number[];
  wplaces: (PersonWorld | null)[];
  /** For each person, whether their body was written moved off its schedule at the last step (so it is written back when the move is over). */
  nudged: Uint8Array;
  /** For each person and for each walker, whether their body is playing the `dive` clip (so their own clip is written back when the dive is over). */
  diving: Uint8Array;
  wdiving: Uint8Array;
  /** Each drawn body's look (`peopleLook.ts`, `LOOK_FLOATS` each, in the order the bodies are written), or null for a model whose picture has no regions; and how broad each person and each walker is drawn. */
  looks: Float32Array | null;
  wide: Float32Array;
  wwide: Float32Array;
  /** For each walker: where in the clip they were (clip seconds) at the clock's run `wat`, the clip rate written, and the 5 percent step of their ground speed it was made for. */
  wphase: Float64Array;
  wat: Float64Array;
  wrate: Float64Array;
  wbin: Float64Array;
  /** For each person and each walker, the weight of the shielding clip mixed into their clip at the last step (`setShield`). */
  shielded: Float32Array;
  wshielded: Float32Array;
  /**
   * The things in the hand: the primitive, the bodies of its own it is drawn with (`SkinnedPart.own`: only those who hold it), and for each body of
   * the model shown, which of the thing's bodies is theirs (-1 for one who does not hold it).
   */
  things: { readonly kind: Exclude<Held, null>; readonly part: SkinnedPart; readonly bodies: PartBodies; readonly slot: Int32Array }[];
  /**
   * The heads the model carries (`peopleHeads.ts`; none for a model that is a whole person), in the manifest's order, and how often each is worn.
   * `heads` is each one's primitive once the model has landed (null for one the file lacks): the bodies of its own it is drawn with, the looks of
   * those bodies, which of them belongs to each body of the model drawn (-1: another head's), and how many there are.
   */
  readonly worn: readonly WornHead[];
  readonly weights: readonly number[];
  heads: ({ readonly part: SkinnedPart; readonly bodies: PartBodies; readonly looks: Float32Array; readonly slot: Int32Array; count: number } | null)[];
  /** For each person and for each walker, which of `worn` is their head (-1 for a model that is a whole person). */
  head: Int8Array;
  whead: Int8Array;
};

/** The file's size in the manifest, counted as uploaded once its model has landed. */
function bytesOf(id: string): number {
  return manifest.people.find((p) => p.id === id)?.bytes ?? 0;
}

/**
 * Whether a person at (`dx`, `dz`) from the eye (squared distance `d2`), the eye looking along `yaw`, may be shown or hidden without being seen to
 * pop: when they are farther than `NO_POP_DISTANCE`, or behind or beside the view (the way the eye looks is known, its width is taken as the widest
 * the game has). A person who has not changed waits, so a smoker outstays closing by a minute if you stand and watch them.
 */
export function mayChange(dx: number, dz: number, d2: number, yaw: number): boolean {
  if (d2 > NO_POP_DISTANCE * NO_POP_DISTANCE) return true;
  const d = Math.sqrt(d2);
  if (d < 1e-6) return false;
  return (dx * Math.sin(yaw) + dz * Math.cos(yaw)) / d < Math.cos(OUT_OF_VIEW);
}

/**
 * A body's matrix with a nudge over it: shifted, lifted and turned, and leaned by `n.lean` radians toward (`n.lx`, `n.lz`) about its feet (with d the
 * way of the lean and u up, R = I + (cos - 1)(d d^T + u u^T) + sin (d u^T - u d^T) takes u toward d: the three axes are turned, the feet stay).
 */
export function writeNudged(out: Float32Array, index: number, x: number, y: number, z: number, yaw: number, scale: number, n: Nudge): void {
  writeBodyMatrix(out, index, x + n.dx, y + n.dy, z + n.dz, yaw + n.yaw, scale);
  if (n.lean === 0) return;
  const c = Math.cos(n.lean);
  const s = Math.sin(n.lean);
  const k1 = c - 1;
  const at = index * 16;
  for (let col = 0; col < 3; col++) {
    const vx = out[at + col * 4] as number;
    const vy = out[at + col * 4 + 1] as number;
    const vz = out[at + col * 4 + 2] as number;
    const along = n.lx * vx + n.lz * vz;
    out[at + col * 4] = vx + k1 * n.lx * along + s * n.lx * vy;
    out[at + col * 4 + 1] = vy + k1 * vy - s * along;
    out[at + col * 4 + 2] = vz + k1 * n.lz * along + s * n.lz * vy;
  }
}

export function createPeopleParts(host: PeoplePartsHost, placed: readonly PlacedPerson[], walk: Walking = { cap: 0, get: () => [], at: () => null }): PeopleParts {
  const batches = new Map<PersonModel, Batch>();
  for (const id of PERSON_MODELS) {
    // A chair is not drawn on the low tier, so nobody sits there.
    const people = placed.filter((p) => p.person.model === id && !(host.low && !p.outdoor && p.person.seat !== null));
    if (people.length > 0 || walk.cap > 0) {
      const worn = headsOf(id);
      batches.set(id, {
        worn, weights: worn.map((h) => h.weight), heads: [], head: new Int8Array(people.length).fill(-1), whead: new Int8Array(0),
        id, people, model: null, shown: [], on: new Uint8Array(people.length), decided: new Uint8Array(people.length), walkers: [], walking: [], wplaces: [], nudged: new Uint8Array(people.length), diving: new Uint8Array(people.length), wdiving: new Uint8Array(0), looks: null, wide: new Float32Array(people.length).fill(1), wwide: new Float32Array(0),
        wphase: new Float64Array(0), wat: new Float64Array(0), wrate: new Float64Array(0), wbin: new Float64Array(0), shielded: new Float32Array(people.length), wshielded: new Float32Array(0), things: [],
      });
    }
  }
  // Each person's key: their place in the list the parts were made with.
  const keyOf = new Map<PlacedPerson, number>();
  for (const [i, p] of placed.entries()) keyOf.set(p, i);
  // Whose head each wears, and how broad each is drawn: a part of their look, for a model whose picture has regions.
  for (const batch of batches.values()) {
    for (const [i, p] of batch.people.entries()) batch.head[i] = headFor(keyOf.get(p) as number, batch.weights);
    if (lookRegions(batch.id) === null) continue;
    for (const [i, p] of batch.people.entries()) batch.wide[i] = lookOf(keyOf.get(p) as number, lookTraits(batch.id)).wide;
  }
  /**
   * The look of the person with this key who wears this head of the batch's (-1: the model's own). A head's hair is its own: a head is a person of
   * an age, with that person's hair, so the look's hair is the mean of the head's (the recolouring then draws the picture's hair all but as it is).
   */
  const lookFor = (batch: Batch, key: number, head: number): Look => {
    const look = lookOf(key, lookTraits(batch.id));
    const own = batch.worn[head]?.regions?.hair.mean;
    return own === undefined ? look : { ...look, hair: [own[0] ?? 0, own[1] ?? 0, own[2] ?? 0] };
  };
  let nudge: ((key: number, yaw: number, out: Nudge) => boolean) | null = null;
  let shield: ((key: number) => number) | null = null;
  let cover: ((key: number) => number) | null = null;
  let nose: ((key: number) => number) | null = null;
  const moved: Nudge = { dx: 0, dy: 0, dz: 0, yaw: 0, lx: 1, lz: 0, lean: 0, dive: -1, act: "dive", run: false };
  // The people whose bodies were last written in the water (`Nudge.wy`): no dark is laid under them.
  const wetNow = new Set<PlacedPerson>();
  /** A sitter's body is on the floor under the middle of the seat, raised by the seat's height less the one the clip was made for. */
  const seatLift = (person: Body, sitting: boolean): number => (person.seat === null || !sitting ? 0 : person.seat.top - (person.seat.family === "stool" ? STOOL_CLIP_SEAT : CHAIR_CLIP_SEAT));
  let loads = new AbortController();
  const bakeTurns = createBakeTurns(PEOPLE_BAKE_MS);
  const missing = new Set<string>();
  const orders = createDrawOrders(DRAW_ORDER.bodies);
  const reach = host.low ? PEOPLE_REACH_LOW : PEOPLE_REACH;
  const outReach = host.low ? OUTDOOR_REACH_LOW : OUTDOOR_REACH;
  // The lamps' light on the bodies: one record, the materials of every model read it.
  const lamps = emptyPeopleLamps();
  const dressed: PbrMaterialProps[] = [];
  let pending = 0;
  /** The loads that have not answered, whoever still wants them, and the models that will never be. */
  let out = 0;
  const gone = new Set<PersonModel>();
  /** The models in the scene whose pipelines are still coming: drawn only after. */
  const joining = new Set<PersonModel>();
  let landed = 0;
  let began = false;
  let disposed = false;
  let since = PEOPLE_STEP;
  // The room the local player is where (0: the street).
  let inside = 0;
  // The hour of day: nobody is shown in a unit that is shut at it. `hourRun` is the clock's run when it was pushed.
  let hour = 12;
  let hourRun = 0;
  // The clock's folds when the first model lands (it is not read before then).
  let folds = -1;
  let resolveSettled: () => void = () => undefined;
  const settled = new Promise<void>((resolve) => {
    resolveSettled = resolve;
  });
  if (batches.size === 0) resolveSettled();

  /** One more is in, or will never be. Where others were let go of meanwhile (`hold`), the last is still to come. */
  const done = (): void => {
    pending--;
    if ([...batches.values()].every((b) => b.model !== null || gone.has(b.id))) resolveSettled();
  };

  function begin(): void {
    if (began || disposed) return;
    began = true;
    const wanted = [...batches.values()].filter((b) => b.model === null && !joining.has(b.id) && !gone.has(b.id));
    // (Those a hold kept, still joining, are counted already.)
    pending += wanted.length;
    const mine = loads;
    const read = (batch: Batch): void => {
      const url = modelUrl(`models/${batch.id}.glb`);
      out++;
      modelsAhead.began();
      void loadSkinnedModel(host.engine, host.scene, url, {
        capacity: batch.people.length + walk.cap,
        clipLayout: "rigid",
        clipBake,
        bakeTurns,
        clock: host.clock,
        signal: loads.signal,
        // The material keeps the file's own textures and wears the town's air; indoors, so darker than the sky would light it.
        // A thing in the hand has bodies of its own: it is drawn for those who hold it, not as nothing for everyone.
        // So has a head: a model carries several, and a body wears one.
        own: (part) => PROP_MATERIALS.has(part.name) || headIdOf(part.name) !== null,
        dress(part) {
          const base = part.material.baseColorFactor ?? [1, 1, 1, 1];
          part.material.baseColorFactor = [base[0] * INDOOR_DARKEN, base[1] * INDOOR_DARKEN, base[2] * INDOOR_DARKEN, base[3]];
          part.material.usePhysicalLightFalloff = true;
          // A body whose picture says what is cloth, hair and skin wears its people's own looks; a thing in the hand is as its picture is.
          part.material.plugins = lookRegions(batch.id) !== null && !PROP_MATERIALS.has(part.name) ? [host.air(), peopleLookPlugin(), peopleLampPlugin(lamps)] : [host.air(), peopleLampPlugin(lamps)];
          dressed.push(part.material);
          orders.take(part.material);
          part.mesh.renderOrder = orders.of(part.material) ?? DRAW_ORDER.bodies;
          return true;
        },
        uploads: host.uploads,
      }).then((model) => {
        out--;
        modelsAhead.ended(url, true);
        if (disposed || mine !== loads) {
          model.dispose();
          return null;
        }
        if (host.joined === undefined) return model;
        joining.add(batch.id);
        return host.joined(model.parts.map((p) => p.mesh), () => disposed).then(() => {
          joining.delete(batch.id);
          return model;
        });
      }).then(
        (model) => {
          if (model === null) return;
          if (disposed) {
            model.dispose();
            return;
          }
          if (!model.clips.has("idle")) {
            gone.add(batch.id);
            model.dispose();
            console.warn(`the person model ${batch.id} has no idle clip; its people are not drawn`);
            done();
            return;
          }
          batch.model = model;
          // The looks ride beside the bodies' matrices, on the body's own mesh.
          if (lookRegions(batch.id) !== null) {
            batch.looks = new Float32Array(model.capacity * LOOK_FLOATS);
            for (const part of model.parts) {
              if (PROP_MATERIALS.has(part.name) || headIdOf(part.name) !== null || part.mesh.thinInstances === undefined || part.mesh.thinInstances === null) continue;
              part.mesh.thinInstances.pluginData = batch.looks;
            }
          }
          // The heads, each with bodies and looks of its own.
          batch.heads = batch.worn.map((worn) => {
            const part = model.parts.find((q) => headIdOf(q.name) === worn.spec.id);
            if (part === undefined || part.own === null) {
              console.warn(`the person model ${batch.id} has no head ${worn.spec.id}; those who wear it are drawn without one`);
              return null;
            }
            const looks = new Float32Array(model.capacity * LOOK_FLOATS);
            if (part.mesh.thinInstances !== undefined && part.mesh.thinInstances !== null) part.mesh.thinInstances.pluginData = looks;
            return { part, bodies: part.own, looks, slot: new Int32Array(model.capacity).fill(-1), count: 0 };
          });
          for (const part of model.parts) {
            const kind = PROP_MATERIALS.get(part.name);
            if (kind === undefined || part.own === null) continue;
            batch.things.push({ kind, part, bodies: part.own, slot: new Int32Array(model.capacity).fill(-1) });
          }
          landed++;
          host.uploads.count("geometry", bytesOf(batch.id), 4);
          since = PEOPLE_STEP;
          done();
        },
        (error: unknown) => {
          out--;
          modelsAhead.ended(url, false);
          if (disposed || mine.signal.aborted) return;
          gone.add(batch.id);
          console.warn(`the person model ${batch.id} could not be loaded; its people are not drawn:`, error);
          done();
        },
      );
    };
    for (const batch of wanted) {
      const first = host.fileAhead?.(modelUrl(`models/${batch.id}.glb`)) ?? null;
      if (first === null) read(batch);
      // Held meanwhile, or let go: the file is in the browser's cache, and is read when it is wanted again.
      else void first.then(() => void (!disposed && mine === loads && read(batch)));
    }
  }

  /** The clock's whole run, seconds (the skin clock's, which folds). */
  const runNow = (): number => host.clock.folds * SKIN_CLOCK_FOLD + host.clock.seconds;
  /** The hour of day now: the last hour pushed, run on by the clock's own seconds since (the day clock pushes only every hundredth of an hour). */
  const hourNow = (): number => wrapHour(hour + ((runNow() - hourRun) / HOUR_S));
  // The walkers: the real seconds of a clip cycle and the metres of a stride the file says, for a model.
  // `stored` is the seconds of the file's walk clip to a second of the movement it holds: 1 where the other clips hold their movement at `CLIP_STORED`.
  const walkSpec = (id: PersonModel): { stride: number; stored: number } => {
    const entry = manifest.people.find((p) => p.id === id);
    return { stride: entry?.walk.stride_m ?? 1.25, stored: entry?.walk.stored ?? 1 };
  };
  // Once the walkers have been made, each model's are taken from the list.
  let walkersMade = walk.cap === 0;
  let walkShadeDrawn = false;

  /** How far along their path a walker is now: by their own clock where the host keeps one. */
  const alongOf = (w: Walker, hour: number): number => (walk.along === undefined ? alongAt(w, hour) : walk.along(w, hour));

  /** Writes a walker's clip floats at the rate that matches their ground speed now (speed x the path's, over the stride and size), from where in the clip they are. */
  function writeWalker(batch: Batch, model: SkinnedModel, i: number, k: number, clip: BakedClip, spec: { stride: number; stored: number }, now: number): void {
    const w = batch.walkers[i] as Walker;
    const run = runNow();
    const bin = Math.round(pathSpeed(w, Math.max(alongOf(w, now), 0)) * 20) / 20;
    const rate = (w.speed * bin * spec.stored) / (spec.stride * w.scale);
    // Where they are in the clip now: from the start (their own offset) at the rate they had until now.
    const phase = batch.wat[i] === -1 ? w.offset * spec.stored : (batch.wphase[i] as number) + (run - (batch.wat[i] as number)) * (batch.wrate[i] as number);
    const at = ((phase % clip.seconds) + clip.seconds) % clip.seconds;
    batch.wphase[i] = at;
    batch.wat[i] = run;
    batch.wrate[i] = rate;
    batch.wbin[i] = bin;
    model.clipParams[k * 8] = -1;
    writeClipParams(model.clipParams, k, clip, at, rate, host.clock.seconds, true);
  }

  /**
   * Writes a stander's own clip's floats. A fold of the clock writes every body's floats again. Where in the clip a body is now is worked out from
   * the clock's whole run, so a body that was already shown goes on from where it was when the set changes, and does not start again.
   */
  function writeOwnClip(model: SkinnedModel, k: number, person: PlacedPerson["person"], clip: BakedClip): void {
    model.clipParams[k * 8] = -1;
    const run = runNow();
    writeClipParams(model.clipParams, k, clip, ((person.offset + run * person.rate) * CLIP_STORED) % clip.seconds, person.rate * CLIP_STORED, host.clock.seconds, true);
  }

  /**
   * What a body moved off its schedule plays, as a number kept for each body: 0 its own clip; 1 and up one of the clips played once (`ACTS`, the
   * dive first), where the model holds it; `RUNS` the run. Any other of them than its own is written when the number changes.
   */
  const RUNS = 100;
  /** And a walker who stands (`Walking.still`): the clip of one who waits, in place of the walk. */
  const STILL = 101;
  /** And the walk, for a person of a room moved across it (`Nudge.walk`): the walkers' clip at the walkers' stride. */
  const WALKS = 102;
  /** And one of the clips played once, held still where it is (one lying in the water): this and up. */
  const HELD = 200;
  const playing = (model: SkinnedModel, off: boolean, n: Nudge): number => {
    if (!off) return 0;
    if (n.dive >= 0) return model.clips.has(n.act) ? (n.held === true ? HELD : 1) + ACTS.indexOf(n.act) : 0;
    if (n.run && model.clips.has("run")) return RUNS;
    return n.walk === true && model.clips.has("walk") ? WALKS : 0;
  };
  /** Writes the floats of what a body plays now, for any but its own clip: a clip played once from `n.dive` seconds in at the speed the file stores it, or the run from its start, looped, at its own stride. */
  function writePlayed(batch: Batch, model: SkinnedModel, k: number, plays: number, n: Nudge): void {
    model.clipParams[k * 8] = -1;
    if (plays === RUNS) {
      writeClipParams(model.clipParams, k, model.clips.get("run") as BakedClip, 0, RUN?.stored ?? 1, host.clock.seconds, true);
      return;
    }
    if (plays === WALKS) {
      // The walkers' own clip and stride, at the pace a server walks (`waiter.ts`): from its start, looped.
      const spec = walkSpec(batch.id);
      writeClipParams(model.clipParams, k, model.clips.get("walk") as BakedClip, 0, (WAITER_PACE * spec.stored) / spec.stride, host.clock.seconds, true);
      return;
    }
    if (plays === STILL) {
      const clip = STILL_CLIPS.map((name) => model.clips.get(name)).find((c) => c !== undefined) as BakedClip;
      writeClipParams(model.clipParams, k, clip, ((runNow() + k * 0.37) * CLIP_STORED) % clip.seconds, CLIP_STORED, host.clock.seconds, true);
      return;
    }
    const clip = model.clips.get(n.act) as BakedClip;
    const stored = actStored(batch.id, n.act);
    // (Held: at that moment of it, played at no speed.)
    writeClipParams(model.clipParams, k, clip, Math.min(n.dive * stored, clip.seconds), plays >= HELD ? 0 : stored, host.clock.seconds, false);
  }

  function step(dt: number): void {
    if (disposed) return;
    since += dt;
    if (folds < 0) folds = host.clock.folds;
    const refold = host.clock.folds !== folds;
    let any = false;
    const standerStep = since >= PEOPLE_STEP || refold;
    if (standerStep) {
      since = 0;
      folds = host.clock.folds;
    }
    const eye = host.eye;
    const reach2 = reach * reach;
    const outReach2 = outReach * outReach;
    const now = hourNow();
    const walkShade: ShadePlace[] = [];
    if (!walkersMade) {
      const list = walk.get();
      if (list !== null) {
        walkersMade = true;
        for (const batch of batches.values()) {
          batch.walkers = list.filter((w) => w.model === batch.id);
          batch.wphase = new Float64Array(batch.walkers.length);
          batch.wat = new Float64Array(batch.walkers.length).fill(-1);
          batch.wrate = new Float64Array(batch.walkers.length);
          batch.wbin = new Float64Array(batch.walkers.length).fill(-1);
          batch.wshielded = new Float32Array(batch.walkers.length);
          batch.wdiving = new Uint8Array(batch.walkers.length);
          batch.wwide = Float32Array.from(batch.walkers, (w) => (lookRegions(batch.id) !== null ? lookOf(WALKER_KEY + w.id, lookTraits(batch.id)).wide : 1));
          batch.whead = Int8Array.from(batch.walkers, (w) => headFor(WALKER_KEY + w.id, batch.weights));
        }
      }
    }
    for (const batch of batches.values()) {
      const model = batch.model;
      if (model === null) continue;
      // The walkers shown: walking now and within the eye's reach. Looked at every frame, so one is shown the frame they leave a door and hidden the frame they arrive.
      const wnext: number[] = [];
      const places: (PersonWorld | null)[] = [];
      for (const [i, w] of inside === 0 ? batch.walkers.entries() : []) {
        const at = walk.at(w, now);
        if (at === null) continue;
        const dx = at.x - eye.x;
        const dz = at.z - eye.z;
        if (dx * dx + dz * dz > outReach2) continue;
        // The batch has room for `walk.cap` walkers at once (the town's ceiling, which the trips keep under): one more is not drawn.
        if (wnext.length >= walk.cap) break;
        wnext.push(i);
        places.push(at);
      }
      const wsame = wnext.length === batch.walking.length && wnext.every((v, k) => v === batch.walking[k]);
      let changed = !wsame;
      let next = batch.shown;
      if (standerStep) {
        next = [];
        for (const [i, p] of batch.people.entries()) {
          // Where the player is in a room, that room's people are shown and nobody else; in the street, not a room's.
          if ((p.room ?? 0) !== inside) continue;
          const dx = p.at.x - eye.x;
          const dz = p.at.z - eye.z;
          const d2 = dx * dx + dz * dz;
          if (!p.outdoor) {
            if (d2 <= reach2 && (p.hours === null || isOpen(p.hours, hour))) next.push(i);
            continue;
          }
          const inReach = d2 <= outReach2;
          const want = inReach && (p.hours === null || isOpen(p.hours, hour));
          if (batch.decided[i] === 0) {
            batch.decided[i] = 1;
            batch.on[i] = want ? 1 : 0;
          } else if (want !== (batch.on[i] === 1)) {
            // Beyond the reach no one sees them; within it, a change waits until they are far or out of the view.
            if (!inReach || mayChange(dx, dz, d2, eye.yaw)) batch.on[i] = want ? 1 : 0;
          }
          if (batch.on[i] === 1) next.push(i);
        }
        const same = next.length === batch.shown.length && next.every((v, k) => v === batch.shown[k]);
        if (!same || refold) changed = true;
      }
      const idle = model.clips.get("idle");
      if (idle === undefined) continue;
      const regions = lookRegions(batch.id);
      if (changed) {
        batch.shown = next;
        batch.walking = wnext;
        for (const [k, i] of next.entries()) {
          const { person, at } = batch.people[i] as PlacedPerson;
          // The clip they play: their activity's, or idle (said once) where this model lacks it.
          let clip = model.clips.get(person.activity);
          if (clip === undefined) {
            if (!missing.has(`${batch.id}:${person.activity}`)) {
              missing.add(`${batch.id}:${person.activity}`);
              console.warn(`the person model ${batch.id} has no ${person.activity} clip; its people do that standing idle`);
            }
            clip = idle;
          }
          const y = at.y + seatLift(person, clip !== idle);
          writeBodyMatrix(model.matrices, k, at.x, y, at.z, at.yaw, person.scale);
          widen(model.matrices, k, batch.wide[i] as number);
          // (Their hands are the skin of the head they wear.)
          if (batch.looks !== null && regions !== null) writeLook(batch.looks, k, lookFor(batch, keyOf.get(batch.people[i] as PlacedPerson) as number, batch.head[i] as number), regions, batch.worn[batch.head[i] as number]?.regions?.skin.mean, batch.worn[batch.head[i] as number] === undefined ? undefined : SKIN_LIFT);
          batch.nudged[i] = 0;
          // (One in the middle of a dive is given their own clip here with everyone, and the dive again below, from where in it they are.)
          batch.diving[i] = 0;
          writeOwnClip(model, k, person, clip);
        }
        batch.wdiving.fill(0);
        // The walkers follow the standers: their clip floats are written once, with a rate that makes the feet keep to the ground (speed = stride x size x rate).
        const spec = walkSpec(batch.id);
        const walkClip = model.clips.get("walk");
        if (walkClip === undefined && wnext.length > 0 && !missing.has(`${batch.id}:walk`)) {
          missing.add(`${batch.id}:walk`);
          console.warn(`the person model ${batch.id} has no walk clip; its walkers glide standing idle`);
        }
        for (const [q, i] of wnext.entries()) {
          writeWalker(batch, model, i, next.length + q, walkClip ?? idle, spec, now);
          if (batch.looks !== null && regions !== null) writeLook(batch.looks, next.length + q, lookFor(batch, WALKER_KEY + (batch.walkers[i] as Walker).id, batch.whead[i] as number), regions, batch.worn[batch.whead[i] as number]?.regions?.skin.mean, batch.worn[batch.whead[i] as number] === undefined ? undefined : SKIN_LIFT);
        }
        // The heads: a body of the head's own for each body that wears it, stander and walker, with that person's look on it.
        for (const head of batch.heads) {
          if (head === null) continue;
          head.slot.fill(-1);
          head.count = 0;
        }
        for (let k = 0; k < next.length + wnext.length; k++) {
          const walker = k < next.length ? null : (batch.walkers[wnext[k - next.length] as number] as Walker);
          const wears = walker === null ? (batch.head[next[k] as number] as number) : (batch.whead[wnext[k - next.length] as number] as number);
          const head = batch.heads[wears];
          if (head === null || head === undefined) continue;
          head.slot[k] = head.count;
          const key = walker === null ? (keyOf.get(batch.people[next[k] as number] as PlacedPerson) as number) : WALKER_KEY + walker.id;
          writeLook(head.looks, head.count, lookFor(batch, key, wears), batch.worn[wears]?.regions ?? {}, undefined, SKIN_LIFT);
          head.count++;
        }
        for (const head of batch.heads) if (head !== null) markThinInstancePluginData(head.part.mesh, 0, head.count * LOOK_FLOATS);
        // The looks of the bodies now drawn, in their order.
        if (batch.looks !== null) {
          for (const part of model.parts) if (!PROP_MATERIALS.has(part.name) && headIdOf(part.name) === null) markThinInstancePluginData(part.mesh, 0, (next.length + wnext.length) * LOOK_FLOATS);
        }
        host.shade?.write(batch.id, next.map((i) => personShade(batch.people[i] as PlacedPerson)));
        // The things in the hand: a body of the thing's own for each body that holds one (a walker holds nothing), written below with the heads.
        for (const thing of batch.things) {
          thing.slot.fill(-1);
          let holders = 0;
          for (const [k, i] of next.entries()) if ((batch.people[i] as PlacedPerson).held === thing.kind) thing.slot[k] = holders++;
        }
      }
      // A stander who is moved off their schedule (`setNudge`: made to jump, knocked back, turned to the player) is written every frame they are, and
      // once more, back where they stand, when it is over; what they hold goes with them.
      let restood = false;
      let reclipped = changed;
      const diveClip = model.clips.get("dive");
      if (diveClip === undefined && nudge !== null && !missing.has(`${batch.id}:dive`) && (batch.shown.length > 0 || wnext.length > 0)) {
        missing.add(`${batch.id}:dive`);
        console.warn(`the person model ${batch.id} has no dive clip; its people slide out of a car's way as they stand`);
      }
      if (nudge !== null || batch.nudged.some((v) => v === 1)) {
        let shadeMoved = false;
        for (const [k, i] of batch.shown.entries()) {
          const { person, at } = batch.people[i] as PlacedPerson;
          const off = nudge !== null && nudge(keyOf.get(batch.people[i] as PlacedPerson) as number, at.yaw, moved);
          if (!off && batch.nudged[i] === 0) continue;
          // One outside who is moved stands on the ground where they now are, not at the height of the place they left; one in the water is where it holds them.
          if (off && host.groundAt !== undefined && (batch.people[i] as PlacedPerson).outdoor) moved.dy += groundMoved(host.groundAt, at.x, at.y, at.z, moved.dx, moved.dz);
          const y = at.y + seatLift(person, model.clips.has(person.activity));
          const wet = off && moved.wy !== undefined && Number.isFinite(moved.wy);
          if (wet) moved.dy = (moved.wy as number) - y;
          if (wet) wetNow.add(batch.people[i] as PlacedPerson);
          else wetNow.delete(batch.people[i] as PlacedPerson);
          if (off) writeNudged(model.matrices, k, at.x, y, at.z, at.yaw, person.scale, moved);
          else writeBodyMatrix(model.matrices, k, at.x, y, at.z, at.yaw, person.scale);
          widen(model.matrices, k, batch.wide[i] as number);
          batch.nudged[i] = off ? 1 : 0;
          restood = true;
          shadeMoved = true;
          // The dive's clip (or a fall's, a shove's, the run) from the frame it begins, and their own again the frame it is over.
          const plays = playing(model, off, moved);
          if (plays !== batch.diving[i]) {
            if (plays !== 0) writePlayed(batch, model, k, plays, moved);
            else writeOwnClip(model, k, person, model.clips.get(person.activity) ?? idle);
            batch.diving[i] = plays;
            reclipped = true;
          }
        }
        // The dark under each goes where the body went (a dive is metres from where they stood): read back from the matrices just written.
        if (shadeMoved) {
          host.shade?.write(batch.id, batch.shown.map((i, k) => {
            const placedHere = batch.people[i] as PlacedPerson;
            if (batch.nudged[i] === 0) return personShade(placedHere);
            // (Nothing is dark under one in the water.)
            if (wetNow.has(placedHere)) return { ...personShade(placedHere), strength: 0 };
            const sx = model.matrices[k * 16 + 12] as number;
            const sz = model.matrices[k * 16 + 14] as number;
            // (On the ground where they now are: a hop does not lift the dark under them.)
            const sy = host.groundAt !== undefined && placedHere.outdoor ? placedHere.at.y + groundMoved(host.groundAt, placedHere.at.x, placedHere.at.y, placedHere.at.z, sx - placedHere.at.x, sz - placedHere.at.z) : placedHere.at.y;
            return personShade({ at: { x: sx, y: sy, z: sz, yaw: placedHere.at.yaw }, person: placedHere.person });
          }));
        }
      }
      // The walkers' matrices, every frame they are shown; and a walker whose ground speed has moved by a twentieth (a pair's outer one in a bend) has
      // their clip's rate written again, from where in the clip they are, so that their feet keep to the ground.
      const walkClip2 = model.clips.get("walk") ?? idle;
      const spec2 = walkSpec(batch.id);
      for (const [q, i] of wnext.entries()) {
        const w = batch.walkers[i] as Walker;
        const at = places[q] as PersonWorld;
        const slot = batch.shown.length + q;
        const off = nudge !== null && nudge(WALKER_KEY + w.id, at.yaw, moved);
        if (off && host.groundAt !== undefined) moved.dy += groundMoved(host.groundAt, at.x, at.y, at.z, moved.dx, moved.dz);
        const wwet = off && moved.wy !== undefined && Number.isFinite(moved.wy);
        if (wwet) moved.dy = (moved.wy as number) - at.y;
        if (off) writeNudged(model.matrices, slot, at.x, at.y, at.z, at.yaw, w.scale, moved);
        else writeBodyMatrix(model.matrices, slot, at.x, at.y, at.z, at.yaw, w.scale);
        widen(model.matrices, slot, batch.wwide[i] as number);
        if (!wwet) walkShade.push(personShade({ at: off ? { x: at.x + moved.dx, y: host.groundAt === undefined ? at.y : at.y + groundMoved(host.groundAt, at.x, at.y, at.z, moved.dx, moved.dz), z: at.z + moved.dz, yaw: at.yaw } : at, person: { seat: null, scale: w.scale } }));
        // A walker who dives plays the dive (and one knocked down the fall, one who runs the run), and walks again from where in their stride they were when it is over.
        // One held where they stand does not walk on the spot: they stand as one who waits, until they are moved or let go.
        const acts = playing(model, off, moved);
        const plays = acts === 0 && walk.still !== undefined && walk.still(w) ? STILL : acts;
        if (plays !== batch.wdiving[i]) {
          if (plays !== 0) writePlayed(batch, model, slot, plays, moved);
          else writeWalker(batch, model, i, slot, walkClip2, spec2, now);
          batch.wdiving[i] = plays;
          reclipped = true;
        } else if (plays === 0 && !changed && Math.abs(Math.round(pathSpeed(w, alongOf(w, now)) * 20) / 20 - (batch.wbin[i] as number)) > 1e-6) {
          writeWalker(batch, model, i, slot, walkClip2, spec2, now);
          reclipped = true;
        }
      }
      // A body with an arm up against a light, or its hands over its ears against a noise: that clip mixed into its own, by the weight it is asked for (`setShield`, `setCover`); where both are asked, the larger.
      const arm = shield === null ? undefined : SHIELD_CLIPS.map((name) => model.clips.get(name)).find((c) => c !== undefined);
      const ear = cover === null ? undefined : COVER_CLIPS.map((name) => model.clips.get(name)).find((c) => c !== undefined);
      const pinch = nose === null ? undefined : NOSE_CLIPS.map((name) => model.clips.get(name)).find((c) => c !== undefined);
      const earHeld = cover === null ? undefined : COVER_HELD_CLIPS.map((name) => model.clips.get(name)).find((c) => c !== undefined);
      if (arm !== undefined || ear !== undefined || pinch !== undefined) {
        // (At the standing clips' own speed, whatever the body's clip runs at; `own` is that clip, which the body is in alone again at a weight of 0.)
        const put = (k: number, w: number, clip: NonNullable<typeof arm>, own: BakedClip | undefined): void =>
          writeClipBlend(model.clipParams, k, clip, w, CLIP_STORED, own?.mixed === true);
        const stands = STILL_CLIPS.map((name) => model.clips.get(name)).find((c) => c !== undefined);
        /** The larger of what the light and the noise ask of a body, and the clip it is: none where neither asks. */
        const asked = (key: number, holds: boolean): { w: number; clip: NonNullable<typeof arm> | undefined } => {
          const a = shield !== null && arm !== undefined ? shield(key) : 0;
          const e = cover !== null && ear !== undefined ? cover(key) : 0;
          const n = nose !== null && pinch !== undefined ? nose(key) : 0;
          if (n > a && n > e) return { w: n, clip: pinch };
          return e > a ? { w: e, clip: holds ? earHeld : ear } : { w: a, clip: arm };
        };
        for (const [k, i] of batch.shown.entries()) {
          const person = batch.people[i] as PlacedPerson;
          // A body in a dive, a fall, a shove or the run keeps that clip whole: no hand goes up until it is over.
          const ask = batch.diving[i] !== 0 ? { w: 0, clip: arm ?? ear ?? pinch } : asked(keyOf.get(person) as number, person.held !== null);
          const w = ask.w;
          const was = batch.shielded[i] as number;
          if (w === 0 && was === 0) continue;
          put(k, w, (ask.clip ?? arm ?? ear ?? pinch) as NonNullable<typeof arm>, batch.diving[i] !== 0 ? undefined : (model.clips.get(person.person.activity) ?? idle));
          batch.shielded[i] = w;
          reclipped = true;
        }
        for (const [q, i] of wnext.entries()) {
          const ask = batch.wdiving[i] !== 0 && batch.wdiving[i] !== STILL ? { w: 0, clip: arm ?? ear ?? pinch } : asked(WALKER_KEY + (batch.walkers[i] as Walker).id, false);
          const w = ask.w;
          const was = batch.wshielded[i] as number;
          if (w === 0 && was === 0) continue;
          put(batch.shown.length + q, w, (ask.clip ?? arm ?? ear ?? pinch) as NonNullable<typeof arm>, batch.wdiving[i] === STILL ? stands : batch.wdiving[i] === 0 ? walkClip2 : undefined);
          batch.wshielded[i] = w;
          reclipped = true;
        }
      }
      batch.wplaces = places;
      if (changed || restood || reclipped || wnext.length > 0) {
        // A head goes where its body went, and is where in the clip its body is.
        const drawn = batch.shown.length + wnext.length;
        // So is what a body holds, through everything the body does (a clip played once, the run, an arm raised against a light, a step back): the
        // cup or the phone has its holder's matrix and its holder's place in its clips, so it stays in the hand.
        for (const thing of batch.things) {
          let holders = 0;
          for (let k = 0; k < batch.shown.length; k++) {
            const mine = thing.slot[k] as number;
            if (mine < 0) continue;
            holders++;
            thing.bodies.matrices.set(model.matrices.subarray(k * 16, k * 16 + 16), mine * 16);
            if (reclipped) thing.bodies.clipParams.set(model.clipParams.subarray(k * CLIP_FLOATS, (k + 1) * CLIP_FLOATS), mine * CLIP_FLOATS);
          }
          if (changed || holders > 0) thing.bodies.show(holders, true, reclipped);
        }
        for (const head of batch.heads) {
          if (head === null) continue;
          for (let k = 0; k < drawn; k++) {
            const mine = head.slot[k] as number;
            if (mine < 0) continue;
            head.bodies.matrices.set(model.matrices.subarray(k * 16, k * 16 + 16), mine * 16);
            if (reclipped) head.bodies.clipParams.set(model.clipParams.subarray(k * CLIP_FLOATS, (k + 1) * CLIP_FLOATS), mine * CLIP_FLOATS);
          }
          head.bodies.show(head.count, true, reclipped);
        }
        model.show(drawn, true, reclipped);
      }
    }
    // The walkers' dark moves with them every frame, under one key for all, and goes the frame the last of them is not shown.
    if (walkShade.length > 0 || walkShadeDrawn) host.shade?.write("walkers", walkShade);
    walkShadeDrawn = walkShade.length > 0;
    for (const batch of batches.values()) if (batch.shown.length > 0 || batch.walking.length > 0) any = true;
    // The shared clock is sent on a frame that shows a body.
    if (any) host.clock.send(host.uploads);
  }

  return {
    begin,
    hold() {
      if (!began || disposed) return;
      began = false;
      pending = joining.size;
      loads.abort();
      loads = new AbortController();
    },
    waiting: () => pending,
    busy: () => out > 0,
    step,
    each(visit) {
      for (const batch of batches.values()) {
        if (batch.model === null) continue;
        for (const i of batch.shown) {
          const p = batch.people[i] as PlacedPerson;
          visit({ key: keyOf.get(p) as number, x: p.at.x, y: p.at.y, z: p.at.z, yaw: p.at.yaw, scale: p.person.scale, walking: false, seated: p.person.seat !== null, sheltered: !p.outdoor, fixed: p.room !== undefined, partner: p.partner ?? -1, venue: p.venue ?? "street", staff: p.person.role === "staff", place: p.person.building === undefined ? -1 : p.person.building * 64 + (p.person.unit ?? 0) });
        }
        for (const [q, i] of batch.walking.entries()) {
          const at = batch.wplaces[q];
          const w = batch.walkers[i];
          if (at === null || at === undefined || w === undefined) continue;
          visit({ key: WALKER_KEY + w.id, x: at.x, y: at.y, z: at.z, yaw: at.yaw, scale: w.scale, walking: true, seated: false, sheltered: false, partner: w.partner < 0 ? -1 : WALKER_KEY + w.partner, venue: WALK_VENUE[w.reason] });
        }
      }
    },
    setNudge(next) {
      nudge = next;
    },
    setShield(next) {
      shield = next;
    },
    setCover(next) {
      cover = next;
    },
    setNose(next) {
      nose = next;
    },
    setHour(next) {
      if (next === hour) return;
      hourRun = runNow();
      hour = next;
      since = PEOPLE_STEP;
    },
    hourNow,
    setInside(room) {
      if (room === inside) return;
      inside = room;
      since = PEOPLE_STEP;
    },
    setLamps(list, glow) {
      writePeopleLamps(lamps, list, glow);
      for (const m of dressed) markMaterialUboDirty(m);
    },
    stats() {
      let shown = 0;
      for (const b of batches.values()) shown += b.shown.length;
      return { models: landed, shown };
    },
    settled,
    dispose() {
      disposed = true;
      loads.abort();
      host.shade?.dispose();
      for (const b of batches.values()) {
        b.model?.dispose();
        b.model = null;
        b.shown = [];
      }
    },
  };
}
