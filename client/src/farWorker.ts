/**
 * The far windows in a world worker (`world.worker.ts`). The engine's `serveWorldWork` sets the worker's `self.onmessage` for its own requests; this wraps it:
 *
 * - **Before every request** the worker serves (the first scene, the terrain's rings, the clutter's cells, the rock faces' cells) the far windows that meet the span of z the request reads, with the reach its ground has, are held
 *   (`ensureFarFor`: walked here, 0.1 to 0.2 s, where the page's relay has not brought them yet), so that no sample of the job falls in a window this worker does not hold. The span is remembered as what the job needs.
 * - **The far channel** (`farWire.ts`): the page's first message is the hello with the worker's end of a `MessageChannel`. Over it the page asks this worker to walk a window and send the table (`make`), relays a table another thread
 *   made (`adopt`: held without walking) and tells it to let one go (`drop`). A message that arrives before the worker has served its first request (the terrain's variant is not set until then) waits for it.
 * - **A drop** is held back while any request the worker is serving (the latest rings, patches and scene, and the last few clutter strips) reads the window: the page lets a window go only far from every player, but a request in flight is
 *   for a place a moment ago.
 *
 * `requestSpan` is the pure part: the span of z a request reads.
 */
import { clutterCell } from "@csarkosh/engine/sim/clutter";
import { setActiveTerrainVariant } from "@csarkosh/engine/sim/terrain";
import { SPAN_RINGS, ensureFarFor, adoptFar, dropFar } from "./sim/roadside/farHold.js";
import { FAR_LENGTH } from "./sim/roadside/farLattice.js";
import { holdFarWindow } from "./sim/roadside/farWalk.js";
import { isFarHello, type FarFromWorker, type FarToWorker } from "./farWire.js";

/** The rock faces' cells are 16 m square and read the ground a few metres past their edge. */
const PATCH_CELL = 16;
const PATCH_MARGIN = 64;
/** A clutter cell's lookup reads the ground within its jitter of the cell: a cell's own size and a margin. */
const CLUTTER_MARGIN = 64;

/** The span of z, `[lo, hi]`, that a request to the world's worker reads, or null for a message that reads none (a stop, a request of no seed). `startZ` is the z where the world's first scene is centred. */
export function requestSpan(data: unknown, startZ: (seed: number) => number | null): { lo: number; hi: number } | null {
  if (typeof data !== "object" || data === null) return null;
  const d = data as { kind?: unknown; seed?: unknown; camZ?: unknown; stop?: unknown; strips?: unknown; cells?: unknown };
  if (typeof d.seed !== "number") return null;
  if (d.kind === "rings") {
    if (d.stop === true || typeof d.camZ !== "number") return null;
    return { lo: d.camZ - SPAN_RINGS, hi: d.camZ + SPAN_RINGS };
  }
  if (d.kind === "clutter") {
    const strips = d.strips;
    if (!(strips instanceof Int32Array)) return null;
    let lo = Infinity;
    let hi = -Infinity;
    for (let s = 0; s + 5 <= strips.length; s += 5) {
      const cell = clutterCell(strips[s] as number);
      lo = Math.min(lo, (strips[s + 3] as number) * cell - cell - CLUTTER_MARGIN);
      hi = Math.max(hi, ((strips[s + 4] as number) + 1) * cell + cell + CLUTTER_MARGIN);
    }
    return lo <= hi ? { lo, hi } : null;
  }
  if (d.kind === "patches") {
    if (!Array.isArray(d.cells)) return null;
    let lo = Infinity;
    let hi = -Infinity;
    for (const c of d.cells as { cj: number }[]) {
      lo = Math.min(lo, c.cj * PATCH_CELL - PATCH_MARGIN);
      hi = Math.max(hi, (c.cj + 1) * PATCH_CELL + PATCH_MARGIN);
    }
    return lo <= hi ? { lo, hi } : null;
  }
  // The first scene (`kind: "scene"`) and the world's own prepare (no kind) are centred on the start.
  const z = startZ(d.seed);
  return z === null ? null : { lo: z - SPAN_RINGS, hi: z + SPAN_RINGS };
}

/** What a request keeps a window for: the latest span of each sort of request (rings, patches, scene), and the last `CLUTTER_KEEP` spans of clutter (the engine queues them). */
const KINDS = ["rings", "patches", "scene", "clutter"] as const;
const CLUTTER_KEEP = 8;

type Need = { lo: number; hi: number };

/** Whether window `w` meets a need. */
export function needsWindow(needs: readonly (Need | null)[], w: number): boolean {
  const lo = w * FAR_LENGTH;
  for (const n of needs) if (n !== null && n.hi >= lo && n.lo <= lo + FAR_LENGTH) return true;
  return false;
}

/** The bookkeeping of what the requests in hand need and of the drops held back: apart from the worker's globals, so a test drives it. */
export function createFarHolder(hold: (seed: number, lo: number, hi: number) => void, drop: (seed: number, w: number) => void) {
  const latest: (Need | null)[] = [null, null, null];
  const clutter: (Need | null)[] = new Array<Need | null>(CLUTTER_KEEP).fill(null);
  let next = 0;
  const pending: { seed: number; w: number }[] = [];
  const needs = (): (Need | null)[] => [...latest, ...clutter];
  const flush = (): void => {
    const now = needs();
    for (let i = pending.length - 1; i >= 0; i--) {
      const p = pending[i] as { seed: number; w: number };
      if (needsWindow(now, p.w)) continue;
      drop(p.seed, p.w);
      pending.splice(i, 1);
    }
  };
  return {
    /** A request is about to be served: hold what it reads, keep it as a need, let go what no longer has one. */
    request(kind: string, seed: number, span: Need): void {
      hold(seed, span.lo, span.hi);
      if (kind === "clutter") {
        clutter[next] = span;
        next = (next + 1) % CLUTTER_KEEP;
      } else {
        const i = KINDS.indexOf(kind as (typeof KINDS)[number]);
        latest[i < 0 || i > 2 ? 2 : i] = span;
      }
      flush();
    },
    /** The page says to let a window go: now, unless a request in hand reads it, and then when none does. */
    drop(seed: number, w: number): void {
      if (!pending.some((p) => p.seed === seed && p.w === w)) pending.push({ seed, w });
      flush();
    },
    /** The window is wanted again (the page made it or relayed it anew): a drop that waited for it is off. */
    keep(seed: number, w: number): void {
      for (let i = pending.length - 1; i >= 0; i--) if ((pending[i] as { seed: number; w: number }).seed === seed && (pending[i] as { w: number }).w === w) pending.splice(i, 1);
    },
    held(): number {
      return pending.length;
    },
  };
}

/** Wraps the worker's `self.onmessage` (set by `serveWorldWork`) for the far windows. Only inside a worker. `startZ` is where the world's first scene is centred (null: nowhere). */
export function serveFar(startZ: (seed: number) => number | null): void {
  if (typeof (globalThis as { WorkerGlobalScope?: unknown }).WorkerGlobalScope !== "function") return;
  const prev = self.onmessage;
  let port: MessagePort | null = null;
  // The terrain's variant is set by the first request the worker serves; the channel's messages wait for it.
  let ready = false;
  const waiting: FarToWorker[] = [];
  const holder = createFarHolder(
    (seed, lo, hi) => {
      ensureFarFor(seed, lo, hi);
    },
    (seed, w) => {
      dropFar(seed, w);
    },
  );
  const serve = (m: FarToWorker): void => {
    if (m.op !== "drop") holder.keep(m.seed, m.w);
    if (m.op === "make") {
      const t0 = performance.now();
      const win = holdFarWindow(m.seed, m.w);
      const reply: FarFromWorker = win === null ? { op: "none", seed: m.seed, w: m.w } : { op: "made", seed: m.seed, w: m.w, table: win.table, lattice: win.lattice as Uint8Array, ms: performance.now() - t0 };
      port?.postMessage(reply);
    } else if (m.op === "adopt") {
      adoptFar(m.seed, m.w, m.table, m.lattice);
    } else {
      holder.drop(m.seed, m.w);
    }
  };
  self.onmessage = (event: MessageEvent): void => {
    const data: unknown = event.data;
    if (isFarHello(data)) {
      port = event.ports[0] ?? null;
      if (port !== null) {
        port.onmessage = (e: MessageEvent<FarToWorker>): void => {
          if (ready) serve(e.data);
          else waiting.push(e.data);
        };
      }
      return;
    }
    // The start is read through the terrain the request names (the engine sets it as it serves the request, after this).
    if (typeof data === "object" && data !== null && typeof (data as { variant?: unknown }).variant === "string") setActiveTerrainVariant((data as { variant: string }).variant);
    const span = requestSpan(data, startZ);
    const kind = typeof data === "object" && data !== null && typeof (data as { kind?: unknown }).kind === "string" ? ((data as { kind: string }).kind) : "scene";
    if (span !== null) holder.request(kind, (data as { seed: number }).seed, span);
    prev?.call(self, event);
    if (!ready && typeof data === "object" && data !== null && typeof (data as { variant?: unknown }).variant === "string") {
      ready = true;
      for (const m of waiting.splice(0)) serve(m);
    }
  };
}
