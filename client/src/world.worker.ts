/**
 * The empty game's world worker: the game's entry over the world's work
 * (`worldWork.ts`), a module worker which Vite bundles from the
 * `new Worker(new URL(...), { type: "module" })` in `worldWorkers.ts`. The terrain
 * registers on every thread that runs the simulation, so that import comes
 * first. The start is the town's (`townStart`), and the cells ahead are the ones its first spawn reads;
 * where the worker's name carries a start of the session's own (`worldStart.ts`), both are that one's. Both are served through `withStops` (`worldStops.ts`): the stops' table is held in
 * the worker before the game's own code reads the ground, and the far windows round the start with it; the far windows of the rest of the highway are `serveFar`'s.
 */
import "./terrain.js";
import { serveWorldWork } from "@csarkosh/engine/game/worldWork";
import { townSpawnCells } from "./sim/town/spawnCells.js";
import { townStart } from "./sim/town/start.js";
import { startOfWorkerName } from "./worldStart.js";
import { serveFar } from "./farWorker.js";
import { withStops } from "./worldStops.js";

const start = startOfWorkerName(self.name);
if (start === null) {
  serveWorldWork(withStops({ startOf: townStart, spawnCells: townSpawnCells }));
} else {
  serveWorldWork(withStops({ startOf: () => start, spawnCells: (seed, half) => townSpawnCells(seed, half, start) }));
}
// The far windows of the highway (`farWorker.ts`): held before each request that reads them, and asked for, adopted and let go over a channel of their own. A request with no place of its own is centred on the start.
serveFar((seed) => (start === null ? townStart(seed) : start).z);
