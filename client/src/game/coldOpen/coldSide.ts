/**
 * The cold open's half of a session: the day's clock's half held at the title's hour (`walkSide(host, true)`), with none of the detective's:
 * no line at a door, no map and no watch, no hand or torch, none of their keys, no lamp, no captions, and no press let through. It runs the
 * catch: for now the placeholder's, after a minute of play (`coldCatch.ts`), until the director decides it. A party is never played in: on
 * the first frame a lobby is there (an Invite from the pause screen) the scene ends with no catch, so the flag is not written.
 */
import type { AmbientAudio } from "@csarkosh/engine/game/ambientAudio";
import type { SessionHost, SessionSide } from "@csarkosh/engine/game/sessionGame";
import type { WalkClient, WalkHost, WalkRenderer } from "../../game.js";
import type { WalkHud } from "../../hud.js";
import { INTERACT_BIT, LAMP_BIT } from "../../sim/car/tuning.js";
import type { WalkState, WalkWorld, Walker } from "../../sim.js";
import { resetHand } from "../hand/handSwitch.js";
import { resetWatch } from "../hand/watchSeen.js";
import type { GameSoundApi } from "../sound.js";
import { createCatch, placeholderTrigger } from "./coldCatch.js";
import type { ColdOpenHooks } from "./coldOpen.js";

type ColdSide = SessionSide<WalkWorld, WalkState, Walker, WalkRenderer, WalkHost, WalkClient>;
type ColdHost = SessionHost<WalkWorld, WalkRenderer, AmbientAudio & GameSoundApi, WalkHud>;

/** The interact and lamp bits, which nothing in the cold open answers. */
const PRESSES = INTERACT_BIT | LAMP_BIT;

/** How loud the placeholder's sound on the cut is, 0 to 1 (the car's thud, at full). */
const STING = 1;

export function createColdOpenSide(
  host: ColdHost,
  base: ColdSide,
  hooks: ColdOpenHooks,
  later: (ms: number, fn: () => void) => () => void = (ms, fn) => {
    const timer = setTimeout(fn, ms);
    return () => clearTimeout(timer);
  },
): ColdSide {
  const trigger = placeholderTrigger();
  /** The scene ended for a party, with no catch. */
  let left = false;
  const caught = createCatch({
    markSeen: () => hooks.catchBegun(),
    hold: () => host.input.setSuppressed(true),
    dark: () => host.hud.setDark(true),
    sting: () => host.ambient.thud(STING),
    later,
    end: () => hooks.end(),
  });
  /** The detective's things put away: the hand and the watch down, and nothing of theirs on the HUD. */
  const bare = (): void => {
    resetHand();
    resetWatch();
    host.hud.setPrompt(null);
    host.hud.setMap(null);
    host.hud.setLampKind(null);
    host.hud.setSpeech([]);
    host.hud.setHeard(null);
  };
  resetHand();
  resetWatch();
  return {
    ...base,
    atRest() {
      base.atRest();
      bare();
    },
    worldIn(world) {
      base.worldIn(world);
      bare();
    },
    // No press is let through, and nobody pushes the player: the streets are empty.
    command: (sample) => ({ ...sample, buttons: sample.buttons & ~PRESSES }),
    beforeSync(world, state, localId, dt) {
      base.beforeSync(world, state, localId, dt);
      if (left || caught.begun) return;
      if (hooks.party()) {
        left = true;
        hooks.end();
        return;
      }
      // Time is counted only while the player plays: not under the opening's cover, not paused, and not before the player stands.
      if (trigger.step(dt, host.input.engaged && state.players.has(localId))) caught.begin();
    },
    lampOn: () => false,
    afterSync(world, state, localId, self, cmd) {
      base.afterSync(world, state, localId, self, cmd);
      host.hud.setDark(caught.begun);
    },
    // From the catch on, the frame is the scene's: no renderer is swapped under the black.
    holdsFrame: () => caught.begun || base.holdsFrame(),
    dispose() {
      caught.dispose();
      base.dispose();
      resetHand();
      resetWatch();
    },
  };
}
