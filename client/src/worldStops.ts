/**
 * The stops' table in a world worker, before the worker's first terrain sample asks. The engine's prep worker makes it by the place's `prepare` and the page installs the clone; but a request that the page
 * sends a worker with `skip.prepared` (the page held the world's table already) does not run `prepare`, and a worker that serves such a request must hold the table all the same, or its ground (the terrain's rings, the
 * rock faces) would have no pull-off's pad where the page's has. Both of the game's calls into the world's work carry the seed and come before any sample of it: the first scene's start and the spawn's cells.
 * So the game's work is served through this, which makes the table (once, outside any sample: `sim/roadside/prepare.ts`) where the worker does not hold it.
 */
import type { WorldWorkGame } from "@csarkosh/engine/game/worldWork";
import { holdAnchor } from "./farKeep.js";
import { SPAN_RINGS, ensureFarFor } from "./sim/roadside/farHold.js";
import { ensureStops } from "./sim/roadside/prepare.js";

/**
 * `game` with the world's stops made in the thread first, where it does not hold them, and the far windows of the highway round the start the first scene is centred on (a session that starts far from the town,
 * `holdStops`: the first scene's rings are read there). The world's own request and the first spawn's cells are read at the start too: `farWorker.ts` holds its windows before the worker serves either, through `startOf`.
 */
export function withStops(game: WorldWorkGame): WorldWorkGame {
  return {
    startOf(seed) {
      ensureStops(seed);
      const start = game.startOf(seed);
      if (start !== null) ensureStops(seed, start.z);
      return start;
    },
    spawnCells(seed, half) {
      ensureStops(seed);
      return game.spawnCells(seed, half);
    },
  };
}

/**
 * The page thread's own table, where the prep worker did not deliver it (the engine installs nothing on "no-worker", "failed" or "timeout"): made here, outside any sample, at the head of each page-side entry that
 * receives the forest (`game.ts`: the renderer's function, `host` and `join`), before the world or the renderer reads the ground. Answers whether it had to make it: nothing where the table is held, which is the
 * normal flow, and then it costs one check.
 */
export function holdStops(forest: { readonly seed: number } | null, at: readonly number[] = NO_Z): boolean {
  if (forest === null) return false;
  const made = ensureStops(forest.seed);
  // A session that starts or resumes far from the town (a saved game out on the highway) holds the far windows round each place it stands, during loading and before the first sample (`sim/roadside/farHold.ts`).
  for (const z of at) {
    ensureFarFor(forest.seed, z - SPAN_RINGS, z + SPAN_RINGS);
    holdAnchor(forest.seed, z);
  }
  return made;
}

const NO_Z: readonly number[] = [];
