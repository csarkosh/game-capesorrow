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
  // The town's drawn ground as a field the simulation's decks and spans are laid over (they read its height alone; a deck's top is level).
  const land: GroundField = {
    heightAt: (x, z) => g.heightAt(x, z),
    normalAt(_x, _z, out) {
      out.x = 0;
      out.y = 1;
      out.z = 0;
    },
  };
  const spans = withSpans(land, g.seed);
  return (x, z) => Math.max(groundAt(g, x, z), spans.heightAt(x, z) + GROUND_LIFT);
}
