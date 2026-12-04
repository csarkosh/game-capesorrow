/**
 * The stops' table in a world worker, before the worker's first terrain sample asks. The engine's prep worker makes it by the place's `prepare` and the page installs the clone; but a request that the page
 * sends a worker with `skip.prepared` (the page held the world's table already) does not run `prepare`, and a worker that serves such a request must hold the table all the same, or its ground (the terrain's rings, the
 * rock faces) would have no pull-off's pad where the page's has. Both of the game's calls into the world's work carry the seed and come before any sample of it: the first scene's start and the spawn's cells.
 * So the game's work is served through this, which makes the table (once, outside any sample: `sim/roadside/prepare.ts`) where the worker does not hold it.
 */
import type { WorldWorkGame } from "@csarkosh/engine/game/worldWork";
import { ensureStops } from "./sim/roadside/prepare.js";

/** `game` with the world's stops made in the thread first, where it does not hold them. */
export function withStops(game: WorldWorkGame): WorldWorkGame {
  return {
    startOf(seed) {
      ensureStops(seed);
      return game.startOf(seed);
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
export function holdStops(forest: { readonly seed: number } | null): boolean {
  return forest === null ? false : ensureStops(forest.seed);
}
