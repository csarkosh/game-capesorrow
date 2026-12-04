/**
 * The detective's own thoughts about a need, as the screen decides when to show them (pure; the lines are `THOUGHTS` in `peopleWords.ts`). A need's thought is said once when
 * it goes due and once when it goes strong, and not again until the need is met (its level back at 0) and has come due again. A level that jumps (a long wait seen late) says
 * the stronger line once. At most one thought is said at a time: the need that comes first in `NEED_ORDER` is said first and the others on the frames after.
 */
import type { NeedName } from "../../sim/needs/needs.js";

/** The order needs are considered in, and so the order a frame's thoughts are said in. */
export const NEED_ORDER: readonly NeedName[] = ["thirst", "hunger", "sleep", "smell"];

/** What has been said for each need: the highest level said since the need was last met (0 none, 1 due, 2 strong), and how many lines of each need have been said (they alternate through the table). */
export type ThoughtState = { said: Record<NeedName, 0 | 1 | 2>; count: Record<NeedName, number> };

export function newThoughts(): ThoughtState {
  return { said: { thirst: 0, hunger: 0, sleep: 0, smell: 0 }, count: { thirst: 0, hunger: 0, sleep: 0, smell: 0 } };
}

/** A thought to say: the need, the level (1 due, 2 strong), and which line of that need's table (from 0). */
export type Thought = { need: NeedName; level: 1 | 2; n: number };

/**
 * One frame: `levels` are the local player's levels now (`levelOf`). Answers the thought to say, or null. A need met (level 0) forgets what was said of it; a need whose level
 * only fell (strong to due) keeps the due line said and says nothing. `lines` is how many lines each table holds.
 */
export function stepThoughts(s: ThoughtState, levels: Readonly<Record<NeedName, 0 | 1 | 2>>, lines: number): Thought | null {
  let out: Thought | null = null;
  for (const need of NEED_ORDER) {
    const level = levels[need];
    if (level === 0) {
      s.said[need] = 0;
      continue;
    }
    if (level < s.said[need]) s.said[need] = level;
    if (level > s.said[need] && out === null) {
      s.said[need] = level;
      out = { need, level, n: s.count[need]++ % Math.max(1, lines) };
    }
  }
  return out;
}
