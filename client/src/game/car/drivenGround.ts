/**
 * The ground a car is drawn on, and its camera kept over.
 *
 * A car's place is the simulation's, but its height on the screen is read from the drawn ground under its wheels (`carPose.ts`), which
 * is the town's ground as the town's own geometry stands on it: the terrain with the streets' trough filled. The simulation drives the
 * car over more than that: the harbour's decks, the railroad's trestles, the river mouth's jetties, the highway's bridge and the town
 * bridge are ground to it (`sim/car/start.ts`, `walkGround`). A car on one of those must be drawn on it and not on the bank or the
 * river's bed below, so the same list of decks and spans that the simulation lays over its ground (`withSpans`) is laid over the drawn
 * ground here: one list, and a span added to the simulation's ground is under the drawn car with nothing done here.
 */
import type { GroundField } from "@csarkosh/engine/sim/ground";
import { withSpans } from "../../sim/car/start.js";
import { GROUND_LIFT, groundAt } from "../town/props/kit.js";
import type { TownGround } from "../town/townTypes.js";

/** The drawn ground under a car at a world place: the town's ground, or the deck or span the simulation has over it, with the same small lift. */
export function drivenGround(g: TownGround): (x: number, z: number) => number {
  const spans = spansOver(g);
  return (x, z) => Math.max(groundAt(g, x, z), spans.heightAt(x, z) + GROUND_LIFT);
}

/** How far a span's top must stand over the drawn land for a place to be on the span and not on its approach, metres. */
const OVER = 0.05;

/**
 * Whether a deck or a span of the simulation's list stands over the drawn land at a world place: a car there is on the highway's bridge, the town
 * bridge, a jetty's cap or a trestle, and the wheels' marks and the grass its body pushes (the land's) are not under it. The harbour's decks, which
 * the drawn ground already knows, are not counted: no grass grows under them and the marks stamped there are the engine's to keep.
 */
export function spanOver(g: TownGround): (x: number, z: number) => boolean {
  const spans = spansOver(g);
  return (x, z) => spans.heightAt(x, z) > groundAt(g, x, z) - GROUND_LIFT + OVER;
}

/** The town's drawn ground as a field, with the simulation's decks and spans laid over it (they read its height alone; a deck's top is level). */
function spansOver(g: TownGround): GroundField {
  const land: GroundField = {
    heightAt: (x, z) => g.heightAt(x, z),
    normalAt(_x, _z, out) {
      out.x = 0;
      out.y = 1;
      out.z = 0;
    },
  };
  return withSpans(land, g.seed);
}
