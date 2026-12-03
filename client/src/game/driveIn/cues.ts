/**
 * The cue player: a clock of its own over the lines' table. Each line is spoken once at its `at` (the file's start), its caption shown
 * from its first word (`at + lead`) until the next line's first word (the last one's until its last word ends). It knows nothing of the
 * scene: it calls `out`. A step that crosses two starts speaks both in order, so `speak` is expected to cut a voice still playing.
 * `done()` is true when the last file ends; the hand-over is later (`HANDOVER_S`), so the scene reads `time()` against that.
 *
 * The voice cannot be paused, only cut. A pause during a sentence cuts it; on resume the clock steps back to that sentence's start and
 * it is spoken again, if the seconds stepped back, added to those already spent, stay within `REPLAY_BUDGET_S`. Otherwise nothing is
 * stepped back or spoken and its caption stays until its own end. A pause between sentences cuts and replays nothing.
 *
 * A line can also be cut on its own word (`cutLine`: the cold open's hit takes the frame from her): the voice under way stops at once and
 * is never spoken again, its caption kept as the clock has it; the clock goes on.
 */
import { REPLAY_BUDGET_S, type Line } from "./lines.js";

export type CueOut = { speak(i: number): void; cut(): void; caption(words: string | null): void };

export type Cues = {
  step(dt: number): void;
  pause(): void;
  resume(): void;
  /** The line under way, cut now and never spoken again (nothing where none is, or while paused or ended). */
  cutLine(): void;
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
  let held = -1; // a replayed sentence whose caption stays until its first word comes round again
  const started: number[] = []; // the clock when each line's voice really began: the step that crossed its `at`, overshoot and all
  const silenced: boolean[] = []; // a line cut on its own word: its voice is over
  let spent = 0;
  const lastLine = lines[lines.length - 1];
  const lastEnd = lastLine ? lastLine.at + lastLine.seconds : 0;
  /** When the last line's last word ends: from where its voice really began, a step that crossed its `at` by a stall's length being late by that. */
  const lastWordEnd = (): number => (lastLine ? (started[lines.length - 1] ?? lastLine.at) + lastLine.seconds - lastLine.tail : 0);

  /** The line whose voice is under way (live from the step that began it, until it ends or is cut), or -1. */
  const live = (): number => {
    let i = -1;
    for (let k = 0; k < next; k++) if (silenced[k] !== true && t < started[k]! + lines[k]!.seconds) i = k;
    return i;
  };

  const caption = (words: string | null): void => {
    if (words === shown) return;
    shown = words;
    out.caption(words);
  };

  /** The caption the clock calls for. */
  const captionAt = (): string | null => {
    if (t >= lastWordEnd()) return null;
    let i = -1;
    for (let k = 0; k < lines.length && lines[k]!.at + lines[k]!.lead <= t; k++) i = k;
    if (held >= 0) {
      if (t < lines[held]!.at + lines[held]!.lead) return lines[held]!.words;
      held = -1;
    }
    return i < 0 ? null : lines[i]!.words;
  };

  return {
    step(dt) {
      if (paused || ended) return;
      t += dt;
      while (next < lines.length && lines[next]!.at <= t) {
        started[next] = t;
        out.speak(next++);
      }
      caption(captionAt());
    },
    pause() {
      if (paused || ended) return;
      paused = true;
      cutLine = -1;
      cutLine = live();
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
      started[i] = t;
      held = i;
      out.speak(i);
      caption(captionAt());
    },
    cutLine() {
      if (paused || ended) return;
      const i = live();
      if (i < 0) return;
      silenced[i] = true;
      out.cut();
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
