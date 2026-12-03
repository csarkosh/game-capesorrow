/**
 * The two concrete tied arches of the highway's bridge (the Siuslaw River Bridge at Florence is the model: a double-leaf bascule flanked by a reinforced-concrete through arch each side), as the rule that says where they stand and
 * the numbers of their form. Pure functions of a bridge; `bridgeArches.ts` draws them and `bridgeStructure.ts` moves the lamp standards that a rib would swallow.
 *
 * - **Which spans.** Beside the bascule, on each side, the concrete run's bay next to the bascule's pier (the plain spans between the run's supports are of equal length, 36 m or less). Where that bay is under `MIN_SPAN` (30 m) the
 *   arch spans two bays, over the pier between them; where the run has no second bay it spans the one. An arch begins and ends on a support (an abutment or a pier). A bridge with no bascule has no arch.
 * - **The form.** Two ribs of one section, one each side of the deck, their inner faces `RIB_GAP` outside the parapet's inner face (so on the parapet's line, outside the sidewalk): a parabola (a bowstring's) from the springing, which stands on
 *   the parapet's end pilaster, to a crown `rise` over the paving, where `rise` is a fifth of the span held between 9 and 12 m; deeper at the springing than at the crown (`DEPTH_SPRING`, `DEPTH_CROWN`: the cube of the distance from the crown
 *   between). Three struts tie the ribs across overhead (five for a span over 40 m), the end two a shallow Art Deco portal each, set where the rib stands high enough that nothing of them is lower than `CLEAR` (5.5 m) over the roadway.
 *
 * Authored, not researched; every number here is metres.
 */
import { BRIDGE_PARAPET, bascule, bridgePiers, type Bridge } from "../../sim/town/bridgeDeck.js";

export const ARCH = {
  /** A bay at least this long is spanned alone; a shorter one with the next. */
  MIN_SPAN: 30,
  RISE_RATIO: 0.2,
  RISE_MIN: 9,
  RISE_MAX: 12,
  /** The ribs' inner face stands this far outside the parapet's inner face, and each rib is this wide across. */
  RIB_GAP: 0.03,
  RIB_WIDTH: 0.74,
  /** The rib's depth (vertical, intrados to extrados) at the crown and at the springing. */
  DEPTH_CROWN: 0.85,
  DEPTH_SPRING: 2.0,
  /** The rib's intrados at the springing over the paving: just over the end pilaster's cap (1.65 m). */
  SPRING_Y: 1.67,
  /** The rib runs this far past the support's line at each end. */
  OVER: 0.3,
  /** The hangers: their offsets from the centre line (inside the coping's top) and their length along. */
  HANGER_IN: 0.1,
  HANGER_OUT: 0.4,
  HANGER_ALONG: 0.3,
  HANGER_LEAST: 0.4,
  /** The struts. */
  CLEAR: 5.5,
  STRUT_DEPTH: 0.7,
  STRUT_ALONG: 0.7,
  PORTAL_DEPTH: 0.9,
  PORTAL_KNEE: 0.45,
  /** The portal's haunch at each corner: its steps and how far in from the rib's inner face the top step reaches. */
  HAUNCH_STEPS: 3,
  HAUNCH_REACH: 1.5,
  PORTAL_ALONG: 0.8,
  STRUT_MORE: 40,
} as const;

/** The rib's inner face's offset from the centre line, and its outer. */
export const RIB_IN = BRIDGE_PARAPET + ARCH.RIB_GAP;
export const RIB_OUT = RIB_IN + ARCH.RIB_WIDTH;

export type Arch = {
  readonly side: "south" | "north";
  /** The supports it begins and ends on (`z0` < `z1`), its span and its crown's height over the paving. */
  readonly z0: number;
  readonly z1: number;
  readonly span: number;
  readonly rise: number;
  readonly bays: 1 | 2;
  /** The struts' stations along z, the portals first and last. */
  readonly struts: readonly number[];
};

const CACHE = new WeakMap<Bridge, readonly Arch[]>();

function supportsOf(b: Bridge): readonly number[] {
  return [b.zA, ...bridgePiers(b).map((p) => p.z), b.zB].sort((p, q) => p - q);
}

/** The y of the rib's axis over the paving at the fraction `t` of the span: the parabola from the springing's axis to the crown's. */
function axisY(rise: number, t: number): number {
  const y0 = ARCH.SPRING_Y + ARCH.DEPTH_SPRING / 2;
  const top = rise - ARCH.DEPTH_CROWN / 2;
  return y0 + 4 * (top - y0) * t * (1 - t);
}

/** The fraction of the span where the axis first stands high enough for a portal: the lintel and its knees' underside at `CLEAR`. */
function portalAt(rise: number): number {
  const y0 = ARCH.SPRING_Y + ARCH.DEPTH_SPRING / 2;
  const top = rise - ARCH.DEPTH_CROWN / 2;
  const need = ARCH.CLEAR + ARCH.PORTAL_DEPTH / 2 + ARCH.PORTAL_KNEE + 0.05;
  const q = (need - y0) / (4 * (top - y0));
  return (1 - Math.sqrt(Math.max(0, 1 - 4 * q))) / 2;
}

function arch(side: "south" | "north", z0: number, z1: number, bays: 1 | 2): Arch {
  const span = z1 - z0;
  const rise = Math.min(ARCH.RISE_MAX, Math.max(ARCH.RISE_MIN, ARCH.RISE_RATIO * span));
  const tp = portalAt(rise);
  const n = span > ARCH.STRUT_MORE ? 5 : 3;
  const struts: number[] = [];
  for (let k = 0; k < n; k++) struts.push(z0 + span * (tp + (1 - 2 * tp) * (k / (n - 1))));
  return { side, z0, z1, span, rise, bays, struts };
}

/** The arches of a bridge: one each side of the bascule, or none where there is no bascule. */
export function archesOf(b: Bridge): readonly Arch[] {
  let made = CACHE.get(b);
  if (made !== undefined) return made;
  const bs = bascule(b);
  const out: Arch[] = [];
  if (bs !== null) {
    const sup = supportsOf(b);
    const south = sup.filter((z) => z <= bs.lo + 1e-6);
    const north = sup.filter((z) => z >= bs.hi - 1e-6);
    const n = south.length - 1;
    const near = (south[n] as number) - (south[n - 1] as number);
    out.push(near >= ARCH.MIN_SPAN || n < 2 ? arch("south", south[n - 1] as number, south[n] as number, 1) : arch("south", south[n - 2] as number, south[n] as number, 2));
    const m = north.length - 1;
    const far = (north[1] as number) - (north[0] as number);
    out.push(far >= ARCH.MIN_SPAN || m < 2 ? arch("north", north[0] as number, north[1] as number, 1) : arch("north", north[0] as number, north[2] as number, 2));
  }
  made = out;
  CACHE.set(b, made);
  return made;
}

/** The rib's depth at `z` (vertical): the crown's, deepening by the cube of the distance from the middle to the springing's. */
export function ribDepth(a: Arch, z: number): number {
  const t = (z - a.z0) / a.span;
  const s = Math.min(1, Math.abs(2 * t - 1));
  return ARCH.DEPTH_CROWN + (ARCH.DEPTH_SPRING - ARCH.DEPTH_CROWN) * s * s * s;
}

/** The rib's intrados and extrados over the paving at `z` (the span's z, held to the span's ends). */
export function ribBounds(a: Arch, z: number): { readonly lo: number; readonly hi: number; readonly axis: number } {
  const t = Math.min(1, Math.max(0, (z - a.z0) / a.span));
  const axis = axisY(a.rise, t);
  const d = ribDepth(a, a.z0 + t * a.span);
  return { lo: axis - d / 2, hi: axis + d / 2, axis };
}

/** The arch whose ribs' z-range holds `z` (they run `ARCH.OVER` past the supports), within `margin`. */
export function archAt(b: Bridge, z: number, margin = 0): Arch | null {
  for (const a of archesOf(b)) if (z >= a.z0 - ARCH.OVER - margin && z <= a.z1 + ARCH.OVER + margin) return a;
  return null;
}
