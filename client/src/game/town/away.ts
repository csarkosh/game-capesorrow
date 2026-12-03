/**
 * What a session that starts on the highway (`townPartsWith`'s `from`) has of its town's making, between the three that share it: the town's
 * part of whichever renderer stands, the scene (`../driveIn/driveInSide.ts`) and the title card's hand-off (`../coldOpen/handOff.ts`). One
 * record for the page, as the one session there can be; the scene's side sets it up as it is made and gives it back as it goes.
 *
 * `models` is the people's and the parked vehicles': `load`, read from the session's start and not drawn; `held`, from the cut (or the
 * wait's bound) until a little after the hand-over: none is fetched, read or drawn; `free`, as in play.
 */
export type Away = {
  models: "load" | "held" | "free";
  /** The wait for the world is up: the road and the car are enough. */
  bound: boolean;
  /** The renderer that stands has all that is waited for. */
  stands: boolean;
  /** The town's making threw. */
  failed: boolean;
  /** The renderers the session has had whose town began. */
  renderers: number;
};

export const AWAY: Away = { models: "free", bound: false, stands: false, failed: false, renderers: 0 };

/** The record as a session starts (`load`), or with none (`free`). */
export function resetAway(models: "load" | "free"): void {
  AWAY.models = models;
  AWAY.bound = AWAY.stands = AWAY.failed = false;
  AWAY.renderers = 0;
}
