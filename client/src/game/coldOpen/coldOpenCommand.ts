/**
 * The console's `coldopen`: plays the cold open again, from its arrival, on the same town, for looking at it (on a rig, by the owner). It plays
 * in a development build, or on a page whose address has `?cmd=debug`, and never in a party. The page answers it (`coldOpen.ts`): a session's
 * half hands the word on here, and this module names no page.
 *
 * `coldstate` and `coldnext`, under the same rule, are the cold open's own while it plays (`coldSide.ts`): `coldstate` shows the director's
 * state in a line and writes the whole of it to the browser's console; `coldnext` brings the next beat (the omen, the next appearance as
 * soon as the creature is out of sight, the lull, the catch). In any other session they say that no opening is playing.
 */
import type { CommandSpec } from "@csarkosh/engine/game/commands";
import { parseScript } from "@csarkosh/engine/game/script";
import { COLD_OPEN_DEV_ONLY, COLD_OPEN_NO_PAGE } from "../words.js";

export const COLD_OPEN_COMMAND = "coldopen";
export const COLD_STATE_COMMAND = "coldstate";
export const COLD_NEXT_COMMAND = "coldnext";
export const COLD_SKIP_COMMAND = "coldskip";

/** No argument; its value is its default, so the address never carries it (a page loaded from that address would play it again). */
export const COLD_OPEN_COMMANDS: readonly CommandSpec[] = [COLD_OPEN_COMMAND, COLD_STATE_COMMAND, COLD_NEXT_COMMAND, COLD_SKIP_COMMAND].map((name) => ({
  name,
  kind: "view" as const,
  validate: (args: readonly string[]) => (args.length === 0 ? null : `${name} takes no argument`),
  scriptValue: () => true,
  defaultValue: true,
}));

/**
 * `coldskip`, for scripted test pages and measuring tools: read from the **title page's** address when Play is pressed (Play drops `cmd=`
 * from the session's address, so the session cannot read it), it makes that Play the detective's, never the scene. It writes nothing
 * (no seen flag): without it in the address the next first Play plays the scene. The rule is the debug words' one: honoured in a
 * development build (`dev`), or where the script also has `debug` (`?cmd=debug;coldskip`); otherwise ignored, so a first-timer cannot
 * skip the scene by an address. `search` is `location.search`.
 */
export function coldSkipAsked(search: string, dev: boolean): boolean {
  const { entries } = parseScript(new URLSearchParams(search).get("cmd") ?? "");
  if (!entries.some((e) => e.name === COLD_SKIP_COMMAND)) return false;
  return dev || entries.some((e) => e.name === "debug");
}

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
