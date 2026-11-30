/**
 * The console's `coldopen`: plays the cold open again, from its arrival, on the same town, for looking at it (on a rig, by the owner). It plays
 * in a development build, or on a page whose address has `?cmd=debug`, and never in a party. The page answers it (`coldOpen.ts`): a session's
 * half hands the word on here, and this module names no page.
 */
import type { CommandSpec } from "@csarkosh/engine/game/commands";
import { COLD_OPEN_DEV_ONLY, COLD_OPEN_NO_PAGE } from "../words.js";

export const COLD_OPEN_COMMAND = "coldopen";

/** No argument; its value is its default, so the address never carries it (a page loaded from that address would play it again). */
export const COLD_OPEN_COMMANDS: readonly CommandSpec[] = [
  {
    name: COLD_OPEN_COMMAND,
    kind: "view",
    validate: (args) => (args.length === 0 ? null : "coldopen takes no argument"),
    scriptValue: () => true,
    defaultValue: true,
  },
];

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
