/**
 * The page's end of the far channels (`farWire.ts`): one `MessageChannel` for each world worker the game makes for the engine (`worldWorkers.ts`: the prep worker, the rings' worker, the second one), whatever the engine then does with
 * the worker (hands it over to the rock faces, ends it). The page's keeper (`farKeep.ts`) asks through it, adopts what comes back and relays it. A worker is held weakly: one the engine has let go of is dropped from the list at the next
 * attach, and a post to one that has been ended is a post to no one (an ask it never answers is asked again of another worker after `ASK_TIMEOUT_MS`).
 *
 * Where there is no `Worker` (a test, a browser without them) there is no channel, `ask` says so and the page's synchronous ensure (`farHold.ts`) is the whole of it.
 */
import { AT, createFarKeeper, type FarKeeper, type FarTransport } from "./farKeep.js";
import type { FarFromWorker, FarHello, FarToWorker } from "./farWire.js";
import { farOfKey } from "./sim/roadside/farLattice.js";
import { HOME_KEY, windowsOf, type StopWindow } from "./sim/roadside/windows.js";

type Channel = { readonly worker: WeakRef<Worker>; readonly port: MessagePort };

const CHANNELS: Channel[] = [];
let turn = 0;
/** The world the page is in, so that a worker attached late is given the windows held already. */
let seedNow: number | null = null;

/** The seed of the world the page is in (what `attachFar` brings a late worker up to date with). */
export function farWorldIs(seed: number | null): void {
  seedNow = seed;
}

function post(c: Channel, m: FarToWorker): void {
  try {
    c.port.postMessage(m);
  } catch {
    // A table that cannot be cloned is not sent: the worker walks the window itself if it needs it.
  }
}

const TRANSPORT: FarTransport = {
  ask(seed, w) {
    for (let k = 0; k < CHANNELS.length; k++) {
      const c = CHANNELS[(turn + k) % CHANNELS.length] as Channel;
      if (c.worker.deref() === undefined) continue;
      turn = (turn + k + 1) % CHANNELS.length;
      post(c, { op: "make", seed, w });
      return true;
    }
    return false;
  },
  relay(seed, w, table, lattice, from) {
    for (let i = 0; i < CHANNELS.length; i++) if (i !== from) post(CHANNELS[i] as Channel, { op: "adopt", seed, w, table: table as never, lattice: lattice as Uint8Array });
  },
  drop(seed, w) {
    for (const c of CHANNELS) post(c, { op: "drop", seed, w });
  },
};

export { AT };

/** The page's keeper, over the channels there are. */
export const FAR_KEEPER: FarKeeper = createFarKeeper(TRANSPORT, () => performance.now());

/** Gives a worker the game has just made its far channel, and brings it up to date with the windows the page holds. Called for every worker `worldWorkers.ts` makes; nothing where there is no `MessageChannel`. */
export function attachFar(worker: Worker): Worker {
  if (typeof MessageChannel === "undefined" || typeof WeakRef === "undefined" || typeof (worker as Partial<Worker>).postMessage !== "function") return worker;
  for (let i = CHANNELS.length - 1; i >= 0; i--) {
    if ((CHANNELS[i] as Channel).worker.deref() !== undefined) continue;
    (CHANNELS[i] as Channel).port.close();
    CHANNELS.splice(i, 1);
  }
  const { port1, port2 } = new MessageChannel();
  const hello: FarHello = { farHello: 1 };
  try {
    worker.postMessage(hello, [port2]);
  } catch {
    port1.close();
    return worker;
  }
  port1.onmessage = (event: MessageEvent<FarFromWorker>): void => {
    const m = event.data;
    if (m.op === "made") FAR_KEEPER.received(m.seed, m.w, m.table, m.lattice, CHANNELS.findIndex((c) => c.port === port1));
  };
  const channel: Channel = { worker: new WeakRef(worker), port: port1 };
  CHANNELS.push(channel);
  if (seedNow !== null) {
    for (const win of windowsOf(seedNow) as readonly StopWindow[]) {
      if (win.key === HOME_KEY) continue;
      post(channel, { op: "adopt", seed: seedNow, w: farOfKey(win.key), table: win.table, lattice: win.lattice as Uint8Array });
    }
  }
  return worker;
}

/** How many channels the page holds (a test, the debug hook). */
export function farChannels(): number {
  return CHANNELS.length;
}
