/**
 * The page's keeper of the far windows (`sim/roadside/farWalk.ts`): which it holds, which it asks a world worker for ahead of the bodies, which it lets go. It decides and counts; it does not know what a worker is (`farTransport` is
 * what it is handed: `worldFar.ts` makes one over the workers' own channels, a test makes its own).
 *
 * **The rule** (`sim/roadside/farHold.ts`): a far window is held before the first sample inside it, on every thread. On the page that is kept in two ways. A window is *asked for* ahead of every body (a player, a car) the page
 * simulates: once a body is within `PREFETCH_REACH` (13,312 m) of a window not held, one world worker is asked to walk it (the walk is 0.1 to 0.2 s, off this thread); the table comes back as typed arrays, the page *adopts* it (builds
 * the lots, the ways and the furniture's spans from it: about a millisecond, measured in a node script) and relays it to the other workers, which adopt it without walking. And where a window is wanted before it has come (a body
 * within `ENSURE_REACH` of it, 8,448 m, the farthest a ring of the terrain's reaches from the camera at the low tier), the page walks it itself, synchronously, before the tick steps the body or the frame draws: the **late fallback**,
 * counted (`stats().late`). The two reaches leave 4.9 km, 160 s at 30 m/s, for the asking.
 *
 * **Letting go.** A far window that is further than `DROP_REACH` (16,384 m) from every body is let go: out of the page's registry (the drawing's keepsakes of it with it: `game/town/padParts.ts`) and the workers told to let it go. The
 * 3,072 m between the reaches that make a window and let it go keeps a body near the boundary from making and dropping it again. The home window is never let go. With no body (before the first player is in the world) nothing is.
 *
 * **Allocation.** Nothing here makes an object while every window a body needs is held and nothing is to be asked or let go: a body's z reaches the keeper through `AT` (a register), the bodies through `BODIES`.
 */
import { FAR_LENGTH, farOfKey, farWindowEmpty } from "./sim/roadside/farLattice.js";
import { FAR_ASK, SPAN_RINGS, ensureFarAsk, adoptFar, dropFar, farWalked } from "./sim/roadside/farHold.js";
import { farHeld } from "./sim/roadside/farWalk.js";
import { HOME_KEY, windowsOf, type StopWindow } from "./sim/roadside/windows.js";

/** A window is asked for when a body is within this of it, let go when none is within `DROP_REACH`, and made on the page itself when a body is within `ENSURE_REACH` (metres, along z). */
export const PREFETCH_REACH = 13312;
export const DROP_REACH = 16384;
export const ENSURE_REACH = SPAN_RINGS;
/** The reach a body's own step is made sure of before every tick (the car's wheels, a walker's feet, what a stop's ground reaches): much less than a frame's, but not nothing. */
export const STEP_REACH = 1024;
/** At most this many windows are out with the workers at once, and an ask not answered in this long (ms) is asked again, of another worker. */
export const ASKS_MOST = 3;
export const ASK_TIMEOUT_MS = 12000;

/** What the keeper asks of the workers. */
export type FarTransport = {
  /** Asks one world worker to walk far window `w` of `seed` and send the table back; false where there is none to ask. */
  ask(seed: number, w: number): boolean;
  /** Sends the table to every worker but the one it came from (`from`, an index the transport gave `received`, or -1). */
  relay(seed: number, w: number, table: unknown, lattice: unknown, from: number): void;
  /** Tells every worker to let the window go. */
  drop(seed: number, w: number): void;
};

export type FarStats = {
  /** Windows the page walked itself because a body or the frame wanted them before they had come: the late fallback. */
  late: number;
  asked: number;
  adopted: number;
  dropped: number;
  /** The windows held now, and the most the page has held at once. */
  held: number;
  heldMost: number;
  /** The time the last adoption took on the page (ms) and the longest. */
  adoptMs: number;
  adoptMsMost: number;
};

/** The z of the body being given: a register, so that no fraction is handed to a call. */
export const AT = new Float64Array(1);

export type FarKeeper = {
  /** A new world: forgets what was asked (and lets go of every far window the page holds for `seed`: a session's end). */
  release(seed: number): void;
  /** Before one body's tick: makes sure the windows within `STEP_REACH` of `AT[0]` are held. Answers whether it had to walk any (late). */
  ensureOne(seed: number): boolean;
  /** Starts a frame's list of bodies. */
  begin(): void;
  /** Adds the body at `AT[0]` to the frame's list. */
  add(): void;
  /** The frame's step over the bodies given: makes sure of what the frame draws, asks for windows ahead, lets go. */
  step(seed: number): void;
  /** A table a worker sent: adopted if it is still wanted, and relayed. */
  received(seed: number, w: number, table: unknown, lattice: unknown, from: number): void;
  stats(): FarStats;
};

/** A keeper over a transport, a clock (ms, for the timeout and the adopt cost) and the world's windows. */
export function createFarKeeper(transport: FarTransport | (() => FarTransport | null), now: () => number): FarKeeper {
  const send = (): FarTransport | null => (typeof transport === "function" ? transport() : transport);
  let bodies = new Float64Array(16);
  let count = 0;
  // The windows asked for and not yet back: seed, w and the time asked, three arrays that hold `ASKS_MOST`.
  const askSeed = new Float64Array(ASKS_MOST);
  const askW = new Float64Array(ASKS_MOST);
  const askAt = new Float64Array(ASKS_MOST);
  let out = 0;
  const s: FarStats = { late: 0, asked: 0, adopted: 0, dropped: 0, held: 0, heldMost: 0, adoptMs: 0, adoptMsMost: 0 };

  const pendingIndex = (seed: number, w: number): number => {
    for (let i = 0; i < out; i++) if (askSeed[i] === seed && askW[i] === w) return i;
    return -1;
  };
  const settle = (i: number): void => {
    out--;
    askSeed[i] = askSeed[out] as number;
    askW[i] = askW[out] as number;
    askAt[i] = askAt[out] as number;
  };
  const noteHeld = (seed: number): void => {
    const list = windowsOf(seed);
    let n = 0;
    for (let i = 0; i < list.length; i++) if ((list[i] as StopWindow).key !== HOME_KEY) n++;
    s.held = n;
    if (n > s.heldMost) s.heldMost = n;
  };

  // A body's z is read from a register or from `bodies`, and what is asked of it is an integer or a truth: a fraction handed to a call that is not folded into its caller is a new number on the heap.

  /** Whether the body at `AT[0]` is within `reach` of window `w` (along z). */
  const atNear = (w: number, reach: number): boolean => {
    const z = AT[0] as number;
    const lo = w * FAR_LENGTH;
    return z >= lo - reach && z <= lo + FAR_LENGTH + reach;
  };

  /** Whether some body of the frame is within `reach` of window `w`. */
  const anyNear = (w: number, reach: number): boolean => {
    const lo = w * FAR_LENGTH;
    for (let i = 0; i < count; i++) {
      const z = bodies[i] as number;
      if (z >= lo - reach && z <= lo + FAR_LENGTH + reach) return true;
    }
    return false;
  };

  /** Makes sure of the windows within `reach` of the body at `AT[0]`: whether it walked any. */
  const ensureAt = (seed: number, reach: number): boolean => {
    FAR_ASK[0] = (AT[0] as number) - reach;
    FAR_ASK[1] = (AT[0] as number) + reach;
    return ensureFarAsk(seed);
  };

  /** Asks for the windows within `PREFETCH_REACH` of the body at `AT[0]` that are not held, nearest first, while fewer than `ASKS_MOST` are out. */
  const askAhead = (seed: number): void => {
    const own = Math.floor((AT[0] as number) / FAR_LENGTH);
    const span = Math.floor(PREFETCH_REACH / FAR_LENGTH) + 1;
    for (let k = 0; k <= 2 * span; k++) {
      if (out >= ASKS_MOST) return;
      const w = own + (k % 2 === 1 ? -((k + 1) / 2) : k / 2);
      if (!atNear(w, PREFETCH_REACH) || farWindowEmpty(w) || farHeld(seed, w) || pendingIndex(seed, w) >= 0) continue;
      const to = send();
      if (to === null || !to.ask(seed, w)) return;
      askSeed[out] = seed;
      askW[out] = w;
      askAt[out] = now();
      out++;
      s.asked++;
    }
  };

  return {
    release(seed) {
      const list = windowsOf(seed);
      for (let i = list.length - 1; i >= 0; i--) {
        const win = list[i] as StopWindow;
        if (win.key === HOME_KEY) continue;
        const w = farOfKey(win.key);
        dropFar(seed, w);
        send()?.drop(seed, w);
      }
      out = 0;
      count = 0;
      noteHeld(seed);
    },
    ensureOne(seed) {
      const before = farWalked();
      if (!ensureAt(seed, STEP_REACH)) return false;
      s.late += farWalked() - before;
      noteHeld(seed);
      return true;
    },
    begin() {
      count = 0;
    },
    add() {
      if (count === bodies.length) {
        const more = new Float64Array(count * 2);
        more.set(bodies);
        bodies = more;
      }
      bodies[count++] = AT[0] as number;
    },
    step(seed) {
      if (count === 0) return;
      // What the frame draws, and what the terrain's rings sample where the page makes them, is held before the frame: the late fallback.
      const before = farWalked();
      for (let i = 0; i < count; i++) {
        AT[0] = bodies[i] as number;
        ensureAt(seed, ENSURE_REACH);
      }
      s.late += farWalked() - before;
      let changed = farWalked() !== before;
      // Windows asked for and not back in time are asked again; those that came by another road are forgotten.
      if (out > 0) {
        const t = now();
        for (let i = out - 1; i >= 0; i--) if (t - (askAt[i] as number) > ASK_TIMEOUT_MS || farHeld(askSeed[i] as number, askW[i] as number)) settle(i);
      }
      for (let i = 0; i < count; i++) {
        AT[0] = bodies[i] as number;
        askAhead(seed);
      }
      // Windows no body is near are let go, the high end of the registry's list first (a drop takes the window out of it).
      const list = windowsOf(seed);
      for (let i = list.length - 1; i >= 0; i--) {
        const win = list[i] as StopWindow;
        if (win.key === HOME_KEY) continue;
        const w = farOfKey(win.key);
        if (anyNear(w, DROP_REACH)) continue;
        if (dropFar(seed, w)) {
          s.dropped++;
          changed = true;
          send()?.drop(seed, w);
        }
      }
      if (changed) noteHeld(seed);
    },
    received(seed, w, table, lattice, from) {
      const i = pendingIndex(seed, w);
      if (i >= 0) settle(i);
      // A window no body is near any more (the bodies moved while it was made) is not taken.
      if (count > 0 && !anyNear(w, DROP_REACH)) return;
      const t0 = now();
      if (!adoptFar(seed, w, table, lattice)) return;
      const ms = now() - t0;
      s.adopted++;
      s.adoptMs = ms;
      if (ms > s.adoptMsMost) s.adoptMsMost = ms;
      send()?.relay(seed, w, table, lattice, from);
      noteHeld(seed);
    },
    stats() {
      return { ...s };
    },
  };
}
