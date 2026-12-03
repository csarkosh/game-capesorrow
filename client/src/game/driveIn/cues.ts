/**
 * The cue player: a clock of its own over the lines' table. Each line is spoken once at its `at`, its caption shown from `at` until
 * the next line's `at` (the last one's until its end). It knows nothing of the scene: it calls `out`.
 *
 * The voice cannot be paused, only cut. A pause during a sentence cuts it; on resume the clock steps back to that sentence's start and
 * it is spoken again, if the seconds stepped back, added to those already spent, stay within `REPLAY_BUDGET_S`. Otherwise nothing is
 * stepped back or spoken and its caption stays until its own end. A pause between sentences cuts and replays nothing.
 */
import { REPLAY_BUDGET_S, type Line } from "./lines.js";

export type CueOut = { speak(i: number): void; cut(): void; caption(words: string | null): void };

export type Cues = {
  step(dt: number): void;
  pause(): void;
  resume(): void;
  end(): void;
  /** The clock in seconds: what the scene reads. It steps back at a replay. */
  time(): number;
  done(): boolean;
};

export function createCues(lines: readonly Line[], out: CueOut): Cues {
  let t = 0;
  let next = 0; // the first line not yet spoken
  let shown: string | null = null;
  let paused = false;
  let ended = false;
  let cutLine = -1; // the sentence a pause cut, or -1
  let spent = 0;
  const lastEnd = lines.length === 0 ? 0 : lines[lines.length - 1]!.at + lines[lines.length - 1]!.seconds;

  const caption = (words: string | null): void => {
    if (words === shown) return;
    shown = words;
    out.caption(words);
  };

  /** The caption the clock calls for. */
  const captionAt = (): string | null => {
    if (t >= lastEnd) return null;
    let i = -1;
    for (let k = 0; k < lines.length && lines[k]!.at <= t; k++) i = k;
    return i < 0 ? null : lines[i]!.words;
  };

  return {
    step(dt) {
      if (paused || ended) return;
      t += dt;
      while (next < lines.length && lines[next]!.at <= t) out.speak(next++);
      caption(captionAt());
    },
    pause() {
      if (paused || ended) return;
      paused = true;
      cutLine = -1;
      for (let i = 0; i < next; i++) {
        const l = lines[i]!;
        if (t >= l.at && t < l.at + l.seconds) cutLine = i;
      }
      if (cutLine >= 0) out.cut();
    },
    resume() {
      if (!paused || ended) return;
      paused = false;
      const i = cutLine;
      cutLine = -1;
      if (i < 0) return;
      const back = t - lines[i]!.at;
      if (spent + back > REPLAY_BUDGET_S) return;
      spent += back;
      t = lines[i]!.at;
      out.speak(i);
      caption(captionAt());
    },
    end() {
      if (ended) return;
      ended = true;
      out.cut();
      shown = null;
      out.caption(null);
    },
    time: () => t,
    done: () => ended || t >= lastEnd,
  };
}
