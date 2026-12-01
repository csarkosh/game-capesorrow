/**
 * The console's `coldopen`: plays the cold open again, from its arrival, on the same town, for looking at it (on a rig, by the owner). It plays
 * in a development build, or on a page whose address has `?cmd=debug`, and never in a party. The page answers it (`coldOpen.ts`): a session's
 * half hands the word on here, and this module names no page.
 *
 * `coldstate` and `coldnext`, under the same rule, are the cold open's own while it plays (`coldSide.ts`): `coldstate` shows the director's
 * state in a line and writes the whole of it to the browser's console; `coldnext` brings the next beat (the omen, the next appearance as
 * soon as the creature is out of sight, the lull, the catch). In any other session they say that no opening is playing.
 *
 * `coldpace slow` and `coldpace play`, under the same rule, give the scene its pace (`COLD_PACES` in `director.ts`, applied by `coldSide.ts`).
 * It may stand in the address (`?cmd=debug;coldpace slow`), so a run starts in it; at play's it is left out of the address.
 */
import type { CommandSpec } from "@csarkosh/engine/game/commands";
import { COLD_OPEN_DEV_ONLY, COLD_OPEN_NO_PAGE } from "../words.js";

export const COLD_OPEN_COMMAND = "coldopen";
export const COLD_STATE_COMMAND = "coldstate";
export const COLD_NEXT_COMMAND = "coldnext";

/** No argument; its value is its default, so the address never carries it (a page loaded from that address would play it again). */
export const COLD_OPEN_COMMANDS: readonly CommandSpec[] = [COLD_OPEN_COMMAND, COLD_STATE_COMMAND, COLD_NEXT_COMMAND].map((name) => ({
  name,
  kind: "view" as const,
  validate: (args: readonly string[]) => (args.length === 0 ? null : `${name} takes no argument`),
  scriptValue: () => true,
  defaultValue: true,
}));

export const COLD_PACE_COMMAND = "coldpace";
/** The paces' names, as the director's `COLD_PACES` has them (this module reaches nothing of the cold open's scene, so it names them itself). */
export const COLD_PACE_NAMES = ["play", "slow"] as const;

/** One argument, a pace's name; play's is its default, so the address carries only another. */
export const COLD_PACE_SPEC: CommandSpec = {
  name: COLD_PACE_COMMAND,
  kind: "view",
  validate: (args) => (args.length === 1 && (COLD_PACE_NAMES as readonly string[]).includes(args[0] as string) ? null : `${COLD_PACE_COMMAND} takes one argument: ${COLD_PACE_NAMES.join(" or ")}`),
  scriptValue: (args) => args[0] ?? COLD_PACE_NAMES[0],
  defaultValue: COLD_PACE_NAMES[0],
};

/** The page's answer: null where it plays the scene, else the line that says why not. */
let answer: (() => string | null) | null = null;

/** The page that answers `coldopen` (null: none). */
export function answerColdOpen(fn: (() => string | null) | null): void {
  answer = fn;
}

/** `coldopen` asked: `allowed` where this is a development build or the address has `?cmd=debug`. Null where it plays, else a line to show. */
export function sayColdOpen(allowed: boolean): string | null {
  if (!allowed) return COLD_OPEN_DEV_ONLY;
  if (answer === null) return COLD_OPEN_NO_PAGE;
  return answer();
}
