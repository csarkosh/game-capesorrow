/**
 * The world's workers, as the page and the title film both hand them to the engine: a session's world is made
 * by a worker named by a path, so the entry is the game's. Each worker is given its far channel as it is made (`farPage.ts`), so that the page can ask it for far windows
 * of the highway and relay them to the rest.
 */
import { attachFar } from "./farPage.js";
import { worldWorkerName, type WorldStart } from "./worldStart.js";

export const WORLD_WORKERS = {
  /** The worker that makes a session's world: centred on the town's start, or on `start` for a session that starts elsewhere (`worldStart.ts`). */
  worldWorker: (start: WorldStart | null = null): Worker => attachFar(new Worker(new URL("./world.worker.ts", import.meta.url), { type: "module", name: worldWorkerName(start) })),
  /** Two world workers, both made from `worldWorker`: the second looks up the ground clutter's cells, the first builds the terrain's rings and the rock faces. */
  worldWorkers: 2 as const,
};
