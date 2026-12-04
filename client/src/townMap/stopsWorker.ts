/**
 * A worker that makes a world's stops' table and sends it back: the development page's proof that one prepare round trip to a worker gives the table the page's own thread makes
 * (`?stops=SEED&prepare=1`). It is no part of the game: nothing in the running game starts it.
 */
import "../terrain.js";
import { prepareStops } from "../sim/roadside/prepare.js";

self.onmessage = (e: MessageEvent<{ seed: number }>): void => {
  const t0 = performance.now();
  const table = prepareStops(e.data.seed);
  (self as unknown as Worker).postMessage({ seed: e.data.seed, table, ms: performance.now() - t0 });
};
