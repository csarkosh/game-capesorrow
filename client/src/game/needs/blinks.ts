/**
 * Tired blinks (pure): while sleep is due the screen darkens briefly now and then, more often and a little longer while it is strong. The times are the frames' seconds, never the sim's.
 * Nothing at level 0.
 */

/** Seconds between blinks and how long each lasts, for due (level 1) and strong (level 2). */
export const BLINK_EVERY: readonly number[] = [0, 40, 14], BLINK_FOR: readonly number[] = [0, 0.3, 0.55];

export type BlinkState = { next: number; until: number; count: number };

export function newBlinks(): BlinkState {
  return { next: -1, until: -1, count: 0 };
}

/** Whether the screen is dark for a blink at `now` (seconds), with sleep at `level`. The gap varies a little (from the count) so that blinks do not tick like a clock. */
export function blinking(s: BlinkState, level: 0 | 1 | 2, now: number): boolean {
  if (level === 0) {
    s.next = -1;
    s.until = -1;
    return false;
  }
  const every = BLINK_EVERY[level] as number;
  if (s.next < 0) s.next = now + every;
  if (now >= s.next) {
    s.until = now + (BLINK_FOR[level] as number);
    s.count++;
    s.next = now + every * (0.7 + 0.6 * ((s.count * 37) % 11) / 10);
  }
  return now < s.until;
}
