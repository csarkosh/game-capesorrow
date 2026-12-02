/**
 * The scare's clock: seconds that run only while the scene is played and stand still while it is paused (`run`, told each frame), read
 * at any moment between frames as well (a beat in a timer's callback reads the time then).
 */
export type PlayClock = {
  /** Whether the scene is played now. */
  run(on: boolean): void;
  /** Seconds played. */
  seconds(): number;
  /** Whether it runs now. */
  readonly running: boolean;
};

export function createPlayClock(now: () => number = () => performance.now()): PlayClock {
  let banked = 0;
  let since = 0;
  let running = false;
  return {
    run(on) {
      if (on === running) return;
      const t = now();
      if (on) since = t;
      else banked += t - since;
      running = on;
    },
    seconds: () => (banked + (running ? now() - since : 0)) / 1000,
    get running() {
      return running;
    },
  };
}
