/**
 * The jetties, streamed by the camera's place (`streamedPart.ts`): each jetty (the plan's, in the world: `worldJetties`) is built as a job when the camera comes within `BUILD_REACH` of it and let go past
 * `RELEASE_REACH`; the near level (the mound's rows of 3 m with its boulders, the light's lattice and gallery) within `NEAR_REACH`, the far one beyond it. Both are the standing layer, the railroad's material.
 */
import type { RenderHost } from "@csarkosh/engine/game/lite/renderGame";
import { elevationSampleAt } from "@csarkosh/engine/sim/terrain";
import { worldJetties, type JettyBox } from "../../sim/town/jettyDeck.js";
import { jettySlices, jettyWorld, type JettyWorld } from "./jettyGeometry.js";
import type { RailDraw } from "./railParts.js";
import { createStreamedPart, type PartReach, type StreamedPart } from "./streamedPart.js";

/** The reaches, metres: a jetty is a few hundred metres long and seen across the water as far as the bridge is. */
export const FULL_REACH: PartReach = { build: 800, release: 920, near: 260 };
export const LOW_REACH: PartReach = { build: 420, release: 540, near: 130 };

/** The distance from (x, z) to the nearest point of a jetty's cap (a segment along x). */
export function distanceToJetty(b: JettyBox, x: number, z: number): number {
  const xc = Math.max(b.x0, Math.min(b.x1, x));
  const dx = x - xc;
  const dz = z - b.z;
  return Math.sqrt(dx * dx + dz * dz);
}

export type JettyStream = StreamedPart;

export function createJettyStream(host: RenderHost, draw: RailDraw, seed: number, low: boolean): JettyStream {
  const worlds = new Map<JettyBox, JettyWorld>();
  const part = createStreamedPart<JettyBox>(host, draw, {
    name: "jetty",
    items: worldJetties(seed),
    distance: distanceToJetty,
    *build(b, lod) {
      let w = worlds.get(b);
      if (w === undefined) {
        w = jettyWorld(seed, b, (x, z) => elevationSampleAt(seed, x, z).h);
        worlds.set(b, w);
      }
      return { solid: yield* jettySlices(w, lod) };
    },
    full: FULL_REACH,
    low: LOW_REACH,
  }, low);
  // What stands of the jetties, for the page's console and a look at the counts in development.
  (globalThis as { __portAshtonJetty?: JettyStream }).__portAshtonJetty = part;
  return part;
}
