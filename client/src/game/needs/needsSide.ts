/**
 * The needs' half of a session, on the screen: the detective's own thoughts (a caption, said once as a need goes due and once as it goes strong), what the drinks do to the view (the sway
 * the town's `shot` adds, `drunkLook.ts`, and a blur over the page), tired blinks through the doors' own dark, the body's two small sounds, and "Waiting for players" while the local player
 * sleeps and others do not. It is the car's half (`car/side.ts`, handed in) with these added after each frame's sync. The served item and the sway of another player's body are the
 * renderer's (`served.ts`, `townParts.ts`); this half only decides what the screen of the local player shows.
 *
 * Thoughts are captions only: nobody records the lines yet. `sayThought(id, text, drunk)` is the one function that shows a thought; a recorded voice replaces it (it plays line `id` and still
 * sets the caption), and the line ids are `peopleWords.ts`'s `THOUGHT_IDS`.
 */
import type { SessionHost, SessionSide } from "@csarkosh/engine/game/sessionGame";
import type { AmbientAudio } from "@csarkosh/engine/game/ambientAudio";
import type { WalkClient, WalkHost, WalkRenderer } from "../../game.js";
import type { WalkHud } from "../../hud.js";
import type { WalkState, WalkWorld, Walker } from "../../sim.js";
import { FOOT } from "../../sim/car/types.js";
import { ASLEEP, WASHING } from "../../sim/inside/rooms.js";
import { drinksNow, levelOf } from "../../sim/needs/needs.js";
import { THOUGHTS, THOUGHT_IDS } from "../peopleWords.js";
import { promptShown } from "../car/side.js";
import type { GameSoundApi } from "../sound.js";
import { WAITING_FOR } from "../words.js";
import { blinking, newBlinks } from "./blinks.js";
import { needsDark } from "./fades.js";
import { wetStep } from "./showerScreen.js";
import { newCues, stepCues } from "./cues.js";
import { DRUNK_VIEW, blurOf, swayOf } from "./drunkLook.js";
import { newThoughts, stepThoughts } from "./thoughts.js";

type CapeSide = SessionSide<WalkWorld, WalkState, Walker, WalkRenderer, WalkHost, WalkClient>;
type CapeHost = SessionHost<WalkWorld, WalkRenderer, AmbientAudio & GameSoundApi, WalkHud>;

/** Shows one of the detective's thoughts: its line id, its English text and whether it is said drunk (4 drinks or more: slurred at display). */
export type SayThought = (id: string, text: string, drunk: boolean) => void;

/** How long a thought's caption stays, seconds. */
export const THOUGHT_SECONDS = 4.5;

/** How many in the game are not asleep, as `WAITING_FOR` counts them (the local player is asleep, so they are not one). */
export function awakeCount(players: Iterable<{ inside: { phase: number } }>): number {
  let n = 0;
  for (const p of players) if (p.inside.phase !== ASLEEP) n++;
  return n;
}

/** The `WAITING_FOR` line for `n` players still awake. */
export function waitingLine(n: number): string {
  return WAITING_FOR.replace("{n}", String(n));
}

/** Reduce Motion as the page has it: the query is made once and followed by its change event, so no frame asks. */
function watchReducedMotion(): { now(): boolean } {
  if (typeof matchMedia === "undefined") return { now: () => false };
  const q = matchMedia("(prefers-reduced-motion: reduce)");
  let on = q.matches;
  q.addEventListener?.("change", (e) => {
    on = e.matches;
  });
  return { now: () => on };
}

/** The car's half with the needs' added. `clock` is the frame's seconds; `reduced` answers whether Reduce Motion is on; `say` replaces the caption with a voiced thought. */
export function createNeedsSide(
  host: CapeHost,
  base: CapeSide,
  opts: { clock?: () => number; reduced?: () => boolean; say?: SayThought } = {},
): CapeSide {
  const clock = opts.clock ?? (() => performance.now() / 1000);
  const reduced = opts.reduced ?? watchReducedMotion().now;
  const thoughts = newThoughts();
  const blinks = newBlinks();
  const cues = newCues();
  // The caption standing now (until a time) and whether it was said drunk.
  const caption = { text: "", drunk: false, until: -1 };
  const sayThought: SayThought =
    opts.say ??
    ((_id, text, drunk) => {
      // Kept plain: the HUD translates it and then slurs it (`setHeard`).
      caption.text = text;
      caption.drunk = drunk;
      caption.until = clock() + THOUGHT_SECONDS;
    });
  // Whether the waiting line stands over the door's line.
  let waiting = false;
  // Whether the state stands at its start (no local player seen since a reset), so a frame with none does no work.
  let clean = true;
  const levels = { thirst: 0 as 0 | 1 | 2, hunger: 0 as 0 | 1 | 2, sleep: 0 as 0 | 1 | 2, smell: 0 as 0 | 1 | 2 };
  let blur = -1;
  // How wet the screen is with the shower's water, and the clock it was last stepped at.
  let wet = 0;
  let wetAt = -1;
  const setBlur = (px: number): void => {
    if (px === blur) return;
    blur = px;
    host.hud.setBlur(px);
  };
  const reset = (): void => {
    if (clean) return;
    clean = true;
    Object.assign(thoughts, newThoughts());
    Object.assign(blinks, newBlinks());
    Object.assign(cues, newCues());
    caption.until = -1;
    DRUNK_VIEW.roll = 0;
    DRUNK_VIEW.yaw = 0;
    setBlur(0);
    if (wet > 0) host.hud.setWet(0);
    wet = 0;
    wetAt = -1;
    host.ambient.shower(false);
    waiting = false;
  };
  const press = { down: () => host.touchModel.interactDown(), up: () => host.touchModel.interactUp() };
  return {
    ...base,
    worldIn(...args) {
      base.worldIn(...args);
      reset();
    },
    atRest(...args) {
      base.atRest(...args);
      reset();
    },
    dispose() {
      base.dispose();
      reset();
    },
    afterSync(world, state, localId, self, cmd) {
      base.afterSync(world, state, localId, self, cmd);
      const now = clock();
      if (self === undefined) {
        reset();
        return;
      }
      clean = false;
      const tick = state.tick;
      levels.thirst = levelOf(self.needs, "thirst", tick);
      levels.hunger = levelOf(self.needs, "hunger", tick);
      levels.sleep = levelOf(self.needs, "sleep", tick);
      levels.smell = levelOf(self.needs, "smell", tick);
      const drinks = drinksNow(self.needs, tick);
      const drunk = drinks >= 4;
      const asleep = self.inside.phase === ASLEEP;
      const onFoot = self.ride.phase === FOOT;

      // A thought, said once as a need goes due or strong; not while asleep.
      if (!asleep) {
        const t = stepThoughts(thoughts, levels, THOUGHTS.thirst.due.length);
        if (t !== null) {
          const key = t.level === 1 ? "due" : "strong";
          const table = THOUGHTS[t.need][key];
          const i = t.n % table.length;
          sayThought((THOUGHT_IDS[t.need][key][i]) as string, table[i] as string, drunk);
        }
      }
      // The caption stands over what the room's murmur set, until it is time for it to go.
      if (now < caption.until) host.hud.setHeard(caption.text, caption.drunk);

      // The bed fades the screen out, and in again as the player is up (the doors' own dark).
      if (self.ride.phase === FOOT && needsDark(self.inside.phase)) host.hud.setDark(true);

      // The shower: water over the screen, eased in and out, and its hiss and the hum (`showerScreen.ts`, `showerSound.ts`).
      const washing = onFoot && self.inside.phase === WASHING;
      const wetNext = wetStep(wet, washing, wetAt < 0 ? 0 : now - wetAt);
      wetAt = now;
      if (wetNext !== wet || (washing && wet === 0)) host.hud.setWet(wetNext);
      wet = wetNext;
      host.ambient.shower(washing);

      // The drinks: the view's sway for the town's `shot` and the page's blur.
      swayOf(drinks, now, reduced(), DRUNK_VIEW);
      setBlur(blurOf(drinks));

      // Tired blinks through the doors' dark: on foot and awake, never in a car, and none under Reduce Motion.
      if (!asleep && onFoot && !reduced() && blinking(blinks, levels.sleep, now)) host.hud.setDark(true);

      // The body's sounds: awake, not in a room's sleep.
      if (!asleep) {
        const cue = stepCues(cues, levels.hunger, levels.thirst, now);
        if (cue === "growl") host.ambient.growl();
        else if (cue === "swallow") host.ambient.swallow();
      }

      // While the local player sleeps and others do not, the prompt says how many are awake.
      // The client's view drops the players of other rooms, so it carries the whole game's count; the host's own state has every player.
      const others = asleep ? (state.awakeOthers ?? awakeCount(state.players.values())) : 0;
      if (others > 0) {
        host.hud.setPrompt(waitingLine(others));
        waiting = true;
      } else if (waiting) {
        // The car's half caches the line it set, so it is put back as it was (and a touch player's press with it).
        host.hud.setPrompt(promptShown(), host.touchStart ? press : undefined);
        waiting = false;
      }
    },
  };
}
