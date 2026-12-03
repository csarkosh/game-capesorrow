/**
 * When the body is heard (pure): a stomach growl while hunger is due or strong, a dry swallow while thirst is, each rare. The times are the frames' seconds. One cue at most per gap; the gap is
 * long while a need is due and shorter while it is strong, never under a minute, and varies a little so it does not tick.
 */
export type Cue = "growl" | "swallow";

/** Seconds between cues: while the strongest need heard is due, and while it is strong. */
export const CUE_GAP: readonly number[] = [0, 150, 75];

export type CueState = { next: number; count: number; last: Cue };

export function newCues(): CueState {
  return { next: -1, count: 0, last: "swallow" };
}

/** The cue to sound now, or null. `hunger` and `thirst` are the levels (0 to 2); when both are up they take turns. */
export function stepCues(s: CueState, hunger: 0 | 1 | 2, thirst: 0 | 1 | 2, now: number): Cue | null {
  const level = Math.max(hunger, thirst);
  if (level === 0) {
    s.next = -1;
    return null;
  }
  const gap = CUE_GAP[level] as number;
  if (s.next < 0) s.next = now + gap * 0.5;
  if (now < s.next) return null;
  s.count++;
  s.next = now + gap * (0.8 + 0.4 * ((s.count * 7) % 5) / 4);
  const cue: Cue = hunger > 0 && (thirst === 0 || s.last === "swallow") ? "growl" : "swallow";
  s.last = cue;
  return cue;
}
