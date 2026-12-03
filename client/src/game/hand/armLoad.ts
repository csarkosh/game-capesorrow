/**
 * When an arm is loaded: the moment it is wanted (F, G), or ahead of that, in play, once the world has stood still for a while (`AHEAD_AFTER`), so that the first use finds it ready.
 * Never on the title page: nothing here runs before the town stands. The torch's arm goes first and the watch's after it, never both together.
 */

/** Seconds of play with the town standing and nothing of it waited for, before the first arm is loaded unasked. */
export const AHEAD_AFTER = 20;

export type ArmLoad<T extends { dispose(): void }> = {
  /** The arm, once it can be shown. */
  made(): T | null;
  /** Begins the load where none is under way. A load that failed unasked is tried again when the arm is wanted; one that failed wanted is not. */
  ask(wanted: boolean): void;
  /** Whether the arm is being loaded now. */
  loading(): boolean;
  /** Whether a load has been begun (or is done). */
  begun(): boolean;
  dispose(): void;
};

export function createArmLoad<T extends { dispose(): void }>(load: () => Promise<T>, failed: (error: unknown) => void): ArmLoad<T> {
  let made: T | null = null;
  let state: "none" | "loading" | "failedAhead" | "over" = "none";
  let wantedNow = false;
  let disposed = false;
  return {
    made: () => made,
    loading: () => state === "loading",
    begun: () => state !== "none",
    ask(wanted) {
      if (wanted) wantedNow = true;
      if (disposed || !(state === "none" || (state === "failedAhead" && wanted))) return;
      state = "loading";
      load().then(
        (arm) => {
          state = "over";
          if (disposed) arm.dispose();
          else made = arm;
        },
        (error: unknown) => {
          state = wantedNow ? "over" : "failedAhead";
          if (!disposed && wantedNow) failed(error);
        },
      );
    },
    dispose() {
      disposed = true;
      made?.dispose();
      made = null;
    },
  };
}

/** Counts the play in which everything stands, and says when an arm may be loaded unasked. */
export function createAhead(): { step(dt: number, standing: boolean, arms: readonly Pick<ArmLoad<{ dispose(): void }>, "ask" | "loading" | "begun">[]): void } {
  let stood = 0;
  return {
    step(dt, standing, arms) {
      stood = standing ? stood + dt : 0;
      if (stood < AHEAD_AFTER || arms.some((a) => a.loading())) return;
      arms.find((a) => !a.begun())?.ask(false);
    },
  };
}

/** How long after the cars and the people have landed an arm may join (ms), and how long it waits for them at the most. */
export const JOIN_QUIET_MS = 1500, JOIN_WAIT_MS = 30_000;

/**
 * Resolves once the bodies that join the scene late have (`settled`: each one's own promise, or undefined where there is none), and a quiet moment after, or at the latest after
 * `JOIN_WAIT_MS`. A thin-instanced mesh that joins a scene already built has Lite build all its PBR pipelines again; an arm that joined in that moment, with the scene's passes let
 * wait (`armJoin.ts`), would have the town itself wait for its pipelines, undrawn.
 */
export async function whenJoined(settled: readonly (Promise<void> | undefined)[], after: (ms: number) => Promise<void>): Promise<void> {
  await Promise.race([Promise.all(settled), after(JOIN_WAIT_MS)]);
  await after(JOIN_QUIET_MS);
}
