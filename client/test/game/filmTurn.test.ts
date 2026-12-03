import { describe, expect, it } from "vitest";
import { coverScale, createFilmTurn, TURN_DEGREES, TURN_MS, turnAt, turnFrames, turnTitle, type TurnEnv, type Turnable } from "../../src/game/filmTurn.js";

/** Whether the `w` by `h` window lies inside itself turned by `degrees` about its centre and scaled by `scale`. */
function covers(w: number, h: number, degrees: number, scale: number): boolean {
  const a = (degrees * Math.PI) / 180;
  return [[1, 1], [1, -1], [-1, 1], [-1, -1]].every(([sx, sy]) => {
    const x = (sx! * w) / 2, y = (sy! * h) / 2;
    // The window's corner, taken back into the picture's own frame.
    const u = x * Math.cos(-a) - y * Math.sin(-a), v = x * Math.sin(-a) + y * Math.cos(-a);
    return Math.abs(u) <= (scale * w) / 2 + 1e-6 && Math.abs(v) <= (scale * h) / 2 + 1e-6;
  });
}

const SHAPES = [[1920, 1080], [2560, 1080], [800, 800], [390, 844], [844, 390], [320, 900]] as const;
const read = (transform: string) => {
  const m = /^rotate\((-?[\d.]+)deg\) scale\(([\d.]+)\)$/.exec(transform)!;
  return { degrees: Number(m[1]), scale: Number(m[2]) };
};

describe("the film's turn", () => {
  it("goes slowly from level to 30 degrees counter-clockwise on the screen, eased at both ends and never back", () => {
    expect(TURN_DEGREES).toBe(30);
    expect(TURN_MS).toBeGreaterThanOrEqual(30_000);
    expect(turnAt(0)).toBe(0);
    expect(turnAt(0.5)).toBeCloseTo(15, 6);
    expect(turnAt(1)).toBeCloseTo(30, 6);
    let last = 0;
    for (let i = 1; i <= 100; i++) {
      const now = turnAt(i / 100);
      expect(now).toBeGreaterThan(last);
      last = now;
    }
    // Eased: the first and last hundredth move far less than the middle one.
    expect(turnAt(0.01)).toBeLessThan((turnAt(0.51) - turnAt(0.5)) / 10);
    expect(30 - turnAt(0.99)).toBeLessThan((turnAt(0.51) - turnAt(0.5)) / 10);
  });

  it("scales the picture so no corner is empty, at any angle of any window, and not at all while it is level", () => {
    expect(coverScale(1920, 1080, 0)).toBe(1);
    for (const [w, h] of SHAPES) {
      for (let d = 0; d <= 30; d += 0.5) {
        expect(covers(w, h, -d, coverScale(w, h, d))).toBe(true);
        if (d > 0) expect(covers(w, h, -d, coverScale(w, h, d) * 0.99)).toBe(false);
      }
    }
  });

  it("is keyframes of rotate and scale alone, whose straight lines between them still cover", () => {
    for (const [w, h] of SHAPES) {
      const frames = turnFrames(w, h);
      expect(read(frames[0]!.transform)).toEqual({ degrees: 0, scale: 1 });
      expect(read(frames.at(-1)!.transform).degrees).toBeCloseTo(-30, 3);
      expect(frames[0]!.offset).toBe(0);
      expect(frames.at(-1)!.offset).toBe(1);
      for (let i = 1; i < frames.length; i++) {
        const a = read(frames[i - 1]!.transform), b = read(frames[i]!.transform);
        expect(frames[i]!.offset).toBeGreaterThan(frames[i - 1]!.offset);
        // Counter-clockwise on the screen is a negative angle in CSS.
        expect(b.degrees).toBeLessThanOrEqual(a.degrees);
        for (const t of [0.25, 0.5, 0.75]) {
          expect(covers(w, h, a.degrees + (b.degrees - a.degrees) * t, a.scale + (b.scale - a.scale) * t)).toBe(true);
        }
      }
    }
  });
});

function env(over: Partial<TurnEnv> = {}) {
  const resize = new Set<() => void>();
  const made = { w: 1600, h: 900, now: 1000 };
  const full: TurnEnv = {
    reducedMotion: () => false,
    size: () => ({ width: made.w, height: made.h }),
    now: () => made.now,
    onResize: (fn) => {
      resize.add(fn);
      return () => void resize.delete(fn);
    },
    ...over,
  };
  return { full, made, resize };
}

function element() {
  const runs: { frames: { transform: string }[]; options: Record<string, unknown>; startTime: number | null; cancelled: boolean }[] = [];
  const el: Turnable = {
    animate: (frames, options) => {
      const run = {
        frames: frames as { transform: string }[],
        options: options as Record<string, unknown>,
        startTime: null as number | null,
        cancelled: false,
        cancel() {
          run.cancelled = true;
        },
      };
      runs.push(run);
      return run;
    },
  };
  return { el, runs };
}

describe("the turn on the page", () => {
  it("is one turn: whatever takes it later stands at the same angle, from the same start", () => {
    const { full, made } = env();
    const turn = createFilmTurn(full);
    turn.begin();
    const film = element(), cover = element();
    turn.add(film.el);
    made.now = 9000;
    turn.add(cover.el);
    expect(film.runs[0]!.startTime).toBe(1000);
    expect(cover.runs[0]!.startTime).toBe(1000);
    expect(film.runs[0]!.options).toMatchObject({ duration: TURN_MS, fill: "both", easing: "linear" });
    // Compositor only: nothing but the transform is animated.
    expect(Object.keys(film.runs[0]!.frames[0]!).sort()).toEqual(["offset", "transform"]);
  });

  it("is drawn again for a new window shape, from the same start", () => {
    const { full, made, resize } = env();
    const turn = createFilmTurn(full);
    turn.begin();
    const film = element();
    turn.add(film.el);
    made.w = 400;
    for (const fn of resize) fn();
    expect(film.runs.length).toBe(2);
    expect(film.runs[0]!.cancelled).toBe(true);
    expect(film.runs[1]!.startTime).toBe(1000);
    expect(film.runs[1]!.frames.at(-1)!.transform).not.toBe(film.runs[0]!.frames.at(-1)!.transform);
  });

  it("lets an element go, and everything at the end", () => {
    const { full, resize } = env();
    const turn = createFilmTurn(full);
    turn.begin();
    const a = element(), b = element();
    const letGo = turn.add(a.el);
    turn.add(b.el);
    letGo();
    expect(a.runs[0]!.cancelled).toBe(true);
    expect(b.runs[0]!.cancelled).toBe(false);
    turn.end();
    expect(b.runs[0]!.cancelled).toBe(true);
    expect(resize.size).toBe(0);
  });

  it("starts level again only when it begins again", () => {
    const { full, made } = env();
    const turn = createFilmTurn(full);
    turn.begin();
    made.now = 20_000;
    turn.begin();
    const a = element();
    turn.add(a.el);
    expect(a.runs[0]!.startTime).toBe(20_000);
  });

  it("takes the title page's film and still as the engine's loop puts them there", () => {
    const turn = createFilmTurn(env().full);
    turn.begin();
    const film = element(), still = element();
    const asked: string[] = [];
    const letGo = turnTitle(turn, { querySelectorAll: (selector) => (asked.push(selector), selector.startsWith("video") ? [film.el] : [still.el]) });
    expect(asked).toEqual(["video.landing-loop", "img.landing-bg"]);
    expect([film.runs.length, still.runs.length]).toEqual([1, 1]);
    letGo();
    expect([film.runs[0]!.cancelled, still.runs[0]!.cancelled]).toEqual([true, true]);
  });

  it("does not turn under reduced motion, nor where it never began", () => {
    const { full } = env({ reducedMotion: () => true });
    const turn = createFilmTurn(full);
    const a = element();
    turn.add(a.el);
    turn.begin();
    turn.add(a.el);
    expect(a.runs.length).toBe(0);
    const other = createFilmTurn(env().full);
    other.add(a.el);
    expect(a.runs.length).toBe(0);
  });
});
