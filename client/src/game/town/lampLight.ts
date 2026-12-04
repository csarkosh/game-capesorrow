/**
 * The light the town's lamps throw (street lamps, the harbour's lights, a home's porch light), as the town's material adds it: the lamps that reach the eye, in a fixed list the
 * material reads (`townMaterial.ts`, `LAMP_CODE`). Pure: no engine, no DOM.
 *
 * A lamp is where its lens is, its colour, its range (metres, where its light has gone), its strength (how bright, 1 for a street lamp), its kind (what hangs it) and its night code
 * (`hours.ts`: when it is on). A shop's window light is not a lamp of the list but a pool of light on its sidewalk (`poolLight.ts`), which takes no slot; `Lamp.hours` stays for a lamp that
 * is on only while a unit is open. Each frame `fillLamps` takes the `MAX_LAMPS` lit lamps that reach the eye most, and writes for each its position and range, its colour and its strength times
 * how lit its code is at the hour.
 *
 * **By reach, not by distance.** A lamp's reach at the eye is how much of its light stands near the eye: its strength times its range squared over its distance squared plus its range
 * squared (a lamp that throws 24 m and stands 60 m off lights what is near it; one that throws 6 m and stands 60 m off lights nothing in view), times `LOOP_BONUS` for the kinds the street is
 * lit by (`LOOP_KINDS`: a street, quay or pier lamp, a porch light), which the list keeps before it keeps a float's light or a boat's near by.
 *
 * `extra` is a short second list of lamps (the bridge's nearest four, `bridgeLamps.ts`) read as if it followed `lamps`.
 *
 * A lamp never pops in or out of the list. As the eye moves a lamp changes places with the one beyond it only when they reach the eye alike, so each lamp's strength rises from nothing at the
 * reach of the first lit lamp that did not make the list, to full at `CUT_RISE` times that reach, and falls to nothing as its distance nears `LAMP_REACH`.
 */
import { nightShare, openShare, type Hours } from "./hours.js";

/** The most lamps a frame lights the town by. */
export const MAX_LAMPS = 24;
/** The farthest lamp from the eye that is used, metres. */
export const LAMP_REACH = 130;
/** A lamp's strength starts to fall at this share of the reach, and is nothing at it. */
const FADE_FROM = 0.6;
/** A lamp reaching the eye as much as the first left out has no strength; at this many times as much, full. */
const CUT_RISE = 1.4;
/** The kinds the street is lit by, and how much more than another kind of lamp they reach (a lamp of a kind not named, or with none, reaches as it does). */
export const LOOP_KINDS: readonly LampSource[] = ["street", "quay", "pier", "porch"];
export const LOOP_BONUS = 4;

/** What hangs a lamp: a street lamp's pole, a quay's or pier's post, a porch, the harbour's tower, a float, a flood mast, a yard's post, a boat's cabin. */
export type LampSource = "street" | "quay" | "pier" | "porch" | "harbour" | "float" | "flood" | "yard" | "boat";

export type Lamp = {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly r: number;
  readonly g: number;
  readonly b: number;
  /** Where the light has gone, metres from the lens. */
  readonly range: number;
  /** How bright it is: 1 is a street lamp. */
  readonly strength: number;
  /** The lamp's night code (`nightCode`): when it is on. */
  readonly code: number;
  /** What hangs it; absent for a lamp that is none of these (a test's). */
  readonly kind?: LampSource;
  /** A lamp that is on only while a unit is open: its share is the unit's `openShare` times the night code's. Absent for every lamp the town has now (a shop's light is a pool). */
  readonly hours?: Hours;
};

/** How lit a lamp is at `hour`: its night code's share, times the unit's open share when it has hours. */
export function lampShare(l: Lamp, hour: number): number {
  const night = nightShare(l.code, hour);
  return l.hours === undefined || night <= 0 ? night : night * openShare(l.hours, hour);
}

/** How much of a lamp's light stands near an eye `d` metres off, before its share and its kind: 1 at the lens, half where it stands as far as it throws. */
export function reachAt(l: Lamp, d: number): number {
  return (l.strength * l.range * l.range) / (d * d + l.range * l.range) * (l.kind !== undefined && LOOP_KINDS.includes(l.kind) ? LOOP_BONUS : 1);
}

/** What the material is written from: `pos` is x, y, z and range of each lamp, `col` its colour and its strength now; the first `count` are used. */
export type LampList = { readonly pos: Float32Array; readonly col: Float32Array; count: number };

export function emptyLampList(): LampList {
  return { pos: new Float32Array(MAX_LAMPS * 4), col: new Float32Array(MAX_LAMPS * 4), count: 0 };
}

const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * Fills `out` with the lit lamps that reach the eye at (`ex`, `ey`, `ez`) most at `hour`, as the header says, strongest reach first. In the day no lamp is lit and the
 * count is 0, which the material takes as a reason to skip its loop. `max` (at most `MAX_LAMPS`) is the list's length, which the low tier cuts.
 */
export function fillLamps(lamps: readonly Lamp[], ex: number, ey: number, ez: number, hour: number, out: LampList, max = MAX_LAMPS, extra: readonly Lamp[] = []): void {
  // Only the lit lamps within reach are kept and sorted (tens of them at most), so a day frame allocates nothing.
  const view: { i: number; d: number; share: number; reach: number }[] = [];
  const reach2 = LAMP_REACH * LAMP_REACH;
  const n = lamps.length + extra.length;
  for (let i = 0; i < n; i++) {
    const l = (i < lamps.length ? lamps[i] : extra[i - lamps.length]) as Lamp;
    const dx = l.x - ex;
    const dz = l.z - ez;
    const d2 = dx * dx + dz * dz + (l.y - ey) * (l.y - ey);
    if (d2 >= reach2) continue;
    const share = lampShare(l, hour);
    if (share > 0) view.push({ i, d: Math.sqrt(d2), share, reach: reachAt(l, Math.sqrt(d2)) * share });
  }
  view.sort((a, b) => b.reach - a.reach || a.d - b.d);
  // The first lit lamp left out sets the reach under which a lamp has no strength.
  const cut = view.length > max ? (view[max] as { reach: number }).reach : 0;
  let count = 0;
  for (let k = 0; k < Math.min(view.length, max); k++) {
    const e = view[k] as { i: number; d: number; share: number; reach: number };
    const l = (e.i < lamps.length ? lamps[e.i] : extra[e.i - lamps.length]) as Lamp;
    const rise = cut > 0 ? smooth(cut, cut * CUT_RISE, e.reach) : 1;
    if (rise <= 0) continue;
    out.pos[count * 4] = l.x;
    out.pos[count * 4 + 1] = l.y;
    out.pos[count * 4 + 2] = l.z;
    out.pos[count * 4 + 3] = l.range;
    out.col[count * 4] = l.r;
    out.col[count * 4 + 1] = l.g;
    out.col[count * 4 + 2] = l.b;
    out.col[count * 4 + 3] = l.strength * e.share * rise * (1 - smooth(LAMP_REACH * FADE_FROM, LAMP_REACH, e.d));
    count++;
  }
  out.count = count;
}
