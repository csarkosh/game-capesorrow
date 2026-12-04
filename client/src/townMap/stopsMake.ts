/**
 * What the stops' strip is drawn from, made for a world seed: the walk, its table at a cut, the town's reach and the bridges (the game's own code, development only). Kept for a world so that
 * another cut or both sides is a filter of what was walked, not another walk.
 */
import "../terrain.js";
import { COVE_Z, roadGradeAt } from "@csarkosh/engine/sim/olympic";
import { buildStops } from "../sim/roadside/stops.js";
import { SLOTS, walkWorld, type Drafts } from "../sim/roadside/walk.js";
import { SLOT, SLOT_FIRST } from "../sim/roadside/tunables.js";
import { spansWithin } from "../sim/town/bridgeDeck.js";
import { townReachOf } from "../sim/town/clearing.js";
import { planFor } from "../sim/town/planFor.js";
import type { StripInput } from "./stopsSvg.js";

const WALKS = new Map<number, { drafts: Drafts; heights: number[]; reach: [number, number]; spans: [number, number][] }>();

/** A world's strip input at `cut` metres of cut and, for `sides` 2, both sides. */
export function stripInput(seed: number, cut: number, sides: number): StripInput {
  let w = WALKS.get(seed);
  if (w === undefined) {
    const drafts = walkWorld(seed);
    const heights: number[] = [];
    for (let si = 0; si < SLOTS; si++) heights.push(roadGradeAt(seed, (SLOT_FIRST + si) * SLOT + SLOT / 2).h);
    const r = townReachOf(planFor(seed));
    const spans: [number, number][] = spansWithin(seed, -21000, 21000).map((b) => [b.zA, b.zB]);
    w = { drafts, heights, reach: [COVE_Z + r.z0, COVE_Z + r.z1], spans };
    WALKS.set(seed, w);
  }
  const { table, candidates } = buildStops(w.drafts, { maxCut: cut, seaStops: sides === 2 ? 1 : 0 });
  return { seed, drafts: w.drafts, table, candidates, heights: w.heights, reach: w.reach, spans: w.spans };
}
