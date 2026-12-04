/**
 * Whether the ground is being read for the stops' walk, as the survey reads it: the land as it is with no stop laid on it. Today nothing of a stop is in the ground, so the walk
 * reads it the same either way; the stage that first grades a pad into the ground asks `readingWithoutStops()` in its hook and leaves the ground alone while it is true, and the walk
 * already sets it. (It is a flag of its own, not the town's `readingSite()`, which also moves the cliff bands off a rectangle: the walk must see the ground the player stands on.)
 * Set and cleared in one synchronous call: nothing else runs while it is set.
 */
let depth = 0;

/** Is the ground being read for the walk right now? */
export function readingWithoutStops(): boolean {
  return depth > 0;
}

/** Runs `read` with the ground read without stops. */
export function whileReadingWithoutStops<T>(read: () => T): T {
  depth++;
  try {
    return read();
  } finally {
    depth--;
  }
}
