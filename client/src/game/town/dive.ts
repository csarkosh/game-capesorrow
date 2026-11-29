/**
 * The dive the people's models hold, as their manifest says it (`assets/models/people.json`): the `dive` clip's length and how far along its way
 * a body has gone at each thirtieth of a second of it. The clip stays over the model's origin; whoever plays it moves the body by these distances
 * (`peopleReact.ts`), so the manifest's numbers and the clip's feet are one thing made together. Null where the models hold no dive.
 */
import manifest from "../../../assets/models/people.json" with { type: "json" };
import { ACTS, type ActId, type ActSpecs, type DiveSpec } from "./peopleReact.js";

type DiveEntry = { readonly seconds: number; readonly stored?: number; readonly travel_m?: readonly number[]; readonly contact_s?: number };
type RunEntry = { readonly cycle_s: number; readonly stride_m: number; readonly stored?: number };
type Entry = { readonly id: string; readonly dive?: DiveEntry; readonly acts?: { readonly [name: string]: DiveEntry | undefined }; readonly run?: RunEntry };

const entries = manifest.people as readonly Entry[];

/** The one dive every model holds (the files are made with the same distances), or null. */
export const DIVE: DiveSpec | null = (() => {
  const e = entries.find((p) => p.dive !== undefined)?.dive;
  return e !== undefined && e.seconds > 0 && e.travel_m !== undefined && e.travel_m.length >= 2 ? { seconds: e.seconds, travel: e.travel_m } : null;
})();

/** Seconds of a model's `dive` clip, as its file stores it, to a second of the dive: 1 where the file holds it at its own speed. */
export function diveStored(id: string): number {
  return actStored(id, "dive");
}

/** The same for any clip played once (`ACTS`): the dive's is `dive.stored`, another's `acts.<name>.stored`. */
export function actStored(id: string, act: ActId): number {
  const entry = entries.find((p) => p.id === id);
  const stored = act === "dive" ? entry?.dive?.stored : entry?.acts?.[act]?.stored;
  return stored !== undefined && stored > 0 ? stored : 1;
}

/**
 * The other clips played once that the models hold (`acts` in the manifest, the same for every model): the four falls with how far each carries
 * the body, as the dive's, and the shove, which carries nobody (its distances are all 0).
 */
export const ACT_SPECS: ActSpecs = (() => {
  const acts = entries.find((p) => p.acts !== undefined)?.acts;
  const out: { [A in Exclude<ActId, "dive">]?: DiveSpec } = {};
  if (acts === undefined) return out;
  for (const act of ACTS) {
    if (act === "dive") continue;
    const e = acts[act];
    if (e === undefined || !(e.seconds > 0)) continue;
    // A clip with no distances of its own stays where it is: a zero for every thirtieth of a second.
    const still = Array.from({ length: Math.round(e.seconds * 30) + 1 }, () => 0);
    out[act] = { seconds: e.seconds, travel: e.travel_m !== undefined && e.travel_m.length >= 2 ? e.travel_m : still };
  }
  return out;
})();

/** When in the shove the hands land (s), or null where the models hold no shove. */
export const SHOVE_LANDS: number | null = entries.find((p) => p.acts?.shove !== undefined)?.acts?.shove?.contact_s ?? null;

/** The run the models hold: the seconds of a cycle and the metres of a stride at a body of scale 1, and the file's seconds to a second of it; null where they hold none. */
export const RUN: { readonly cycle: number; readonly stride: number; readonly stored: number } | null = (() => {
  const e = entries.find((p) => p.run !== undefined)?.run;
  return e !== undefined && e.cycle_s > 0 && e.stride_m > 0 ? { cycle: e.cycle_s, stride: e.stride_m, stored: e.stored !== undefined && e.stored > 0 ? e.stored : 1 } : null;
})();
