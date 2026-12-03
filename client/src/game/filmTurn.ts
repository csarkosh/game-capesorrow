/**
 * The slow turn of the load's footage: the opening's layers, from Play to the game. The title page's film does not turn.
 *
 * - **One turn**, from level to `TURN_DEGREES` counter-clockwise as seen on the screen over `TURN_MS`, eased at both ends. It begins
 *   level as the load does (`begin`), the title's frame handed over at Play among the layers, so nothing jumps; every layer takes it
 *   (`add`) from the same start, so a hand-over between them never moves the picture. It is not a film's loop's: the loop comes round
 *   under it. At the end it holds; it never goes back. A load shorter than the turn goes on into the game part way.
 * - **No empty corner:** the picture is scaled as it turns, by what the window's shape needs at that angle (`coverScale`), and drawn
 *   again when the shape changes.
 * - **The compositor's:** a transform animation and nothing else, so it costs the page's thread nothing and goes on while the load
 *   holds it. The readout over it is not in it.
 * - **Reduced motion:** no turn.
 */
export const TURN_DEGREES = 20;
/** How long the whole turn takes (ms): about 1.6 degrees a second at its fastest, and over about as long as a load is. */
export const TURN_MS = 20_000;
/** Keyframes over the turn: under a degree apart, so a straight line between two keeps within `SPARE` of the curve. */
const STEPS = 60;
/** Added to every turned keyframe's scale, for the straight lines between them and the last pixel's rounding. */
const SPARE = 1.001;

/** The turn `t` (0 to 1) of the way through its time, in degrees: half a cosine, still at both ends. */
export function turnAt(t: number): number {
  return (TURN_DEGREES * (1 - Math.cos(Math.PI * Math.min(Math.max(t, 0), 1)))) / 2;
}

/** The least scale at which a `width` by `height` picture turned `degrees` (0 to 90) about its centre still covers its own box. */
export function coverScale(width: number, height: number, degrees: number): number {
  const a = (degrees * Math.PI) / 180;
  const long = width > 0 && height > 0 ? Math.max(width / height, height / width) : 1;
  return Math.cos(a) + long * Math.sin(a);
}

export type TurnFrame = { offset: number; transform: string };

/** The turn's keyframes in a window of this shape. CSS turns clockwise for a positive angle, so these are negative. */
export function turnFrames(width: number, height: number): TurnFrame[] {
  return Array.from({ length: STEPS + 1 }, (_, i) => {
    const degrees = turnAt(i / STEPS);
    const scale = i === 0 ? 1 : coverScale(width, height, degrees) * SPARE;
    return { offset: i / STEPS, transform: `rotate(${(0 - degrees).toFixed(4)}deg) scale(${scale.toFixed(5)})` };
  });
}

type Run = { startTime: unknown; cancel(): void };
/** An element that can be animated (`Element.animate`). */
export type Turnable = { animate(frames: TurnFrame[], options: object): Run };

export type TurnEnv = {
  reducedMotion(): boolean;
  /** The window's size: the footage covers it. */
  size(): { width: number; height: number };
  /** The document's timeline now (ms). */
  now(): number;
  onResize(fn: () => void): () => void;
};

export type FilmTurn = {
  /** A load begins: so does the turn, level. */
  begin(): void;
  /** `el` turns with it from now; returns what lets it go. Nothing where no turn has begun. */
  add(el: Turnable): () => void;
  /** No footage is left. */
  end(): void;
};

function pageEnv(): TurnEnv {
  return {
    reducedMotion: () => matchMedia("(prefers-reduced-motion: reduce)").matches,
    size: () => ({ width: window.innerWidth, height: window.innerHeight }),
    now: () => Number(document.timeline.currentTime ?? 0),
    onResize: (fn) => {
      window.addEventListener("resize", fn);
      return () => window.removeEventListener("resize", fn);
    },
  };
}

export function createFilmTurn(env: TurnEnv = pageEnv()): FilmTurn {
  /** The turn's start on the document's timeline, or null where nothing turns. */
  let start: number | null = null;
  const turning = new Map<Turnable, Run | null>();
  let unwatch: (() => void) | null = null;

  /** A page without animations draws level footage, as before. */
  function run(el: Turnable): Run | null {
    if (start === null || typeof el.animate !== "function") return null;
    const { width, height } = env.size();
    const made = el.animate(turnFrames(width, height), { duration: TURN_MS, fill: "both", easing: "linear" });
    made.startTime = start;
    return made;
  }

  function redraw(): void {
    for (const [el, old] of turning) {
      old?.cancel();
      turning.set(el, run(el));
    }
  }

  const end = (): void => {
    for (const old of turning.values()) old?.cancel();
    turning.clear();
    unwatch?.();
    unwatch = null;
    start = null;
  };

  return {
    begin() {
      end();
      let still = true;
      try {
        still = env.reducedMotion();
        if (!still) start = env.now();
      } catch {
        // No window to ask: nothing turns.
        start = null;
      }
      if (start !== null) unwatch = env.onResize(redraw);
    },
    add(el) {
      if (start === null) return () => undefined;
      turning.get(el)?.cancel();
      turning.set(el, run(el));
      return () => {
        turning.get(el)?.cancel();
        turning.delete(el);
      };
    },
    end,
  };
}

/** The page's one: begun with each load, and taken by the opening's layers. */
export const filmTurn = createFilmTurn();
