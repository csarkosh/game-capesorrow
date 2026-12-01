/**
 * The cold open's half of a session: the day's clock's half held at the title's hour (`walkSide(host, true)`), with none of the detective's:
 * no line at a door, no map and no watch, no hand or torch, none of their keys, no lamp, no captions, and no press let through. It runs the
 * scene: the director (`director.ts`) stepped once a frame, after the sync, with the eye as the camera has it, writing the stage the
 * renderer's part draws (`creatureParts.ts`); the beats it brings handed to the scene's listeners (`coldCues.ts`: the motif's cues, and
 * the rest of the scene's sound as it is added); and the catch when the director calls it (`coldCatch.ts`).
 *
 * - **Time** is the director's own: it counts only frames played (the controls engaged and the player standing), each at most
 *   `FRAME_MAX` (a stall, a shader's compile or a render, is not a second played).
 * - **The motif's variants** are rendered while the scene loads, one a frame from the first frame (most of it under the opening's cover),
 *   so that playing one costs nothing; a bus not yet unlocked renders nothing, and the next round asks again.
 * - **A party** is never played in: on the first frame played once a lobby is there (an Invite from the pause screen; the host is shown the
 *   link while paused, so the end waits for play to resume) the scene ends with no catch, so the flag is not written.
 * - **The console's `coldstate` and `coldnext`** (a development build, or `?cmd=debug`) show the director's state and bring the next beat.
 *   Under the same rule a measuring tool has the cold open's hook while the session runs (`coldDebug.ts`).
 */
import type { AmbientAudio } from "@csarkosh/engine/game/ambientAudio";
import type { SessionHost, SessionSide } from "@csarkosh/engine/game/sessionGame";
import type { WalkClient, WalkHost, WalkRenderer } from "../../game.js";
import type { WalkHud } from "../../hud.js";
import { INTERACT_BIT, LAMP_BIT } from "../../sim/car/tuning.js";
import type { WalkState, WalkWorld, Walker } from "../../sim.js";
import { COLD_DEBUG_DEV_ONLY } from "../words.js";
import { resetHand } from "../hand/handSwitch.js";
import { resetWatch } from "../hand/watchSeen.js";
import type { GameSoundApi } from "../sound.js";
import { createCatch, prefersReducedMotion } from "./coldCatch.js";
import { coldDebug, installColdDebug } from "./coldDebug.js";
import { MOTIF_PLAYED, type ColdBeat, type ColdBeatListener } from "./coldCues.js";
import { homeLight, type HomeLightKnob } from "./creatureParts.js";
import type { HomeLightValues } from "./glow.js";
import { COLD_NEXT_COMMAND, COLD_STATE_COMMAND } from "./coldOpenCommand.js";
import type { ColdOpenHooks } from "./coldOpen.js";
import { stateLine, type Director, type DirectorView } from "./director.js";
import { homeFor } from "./home.js";

type ColdSide = SessionSide<WalkWorld, WalkState, Walker, WalkRenderer, WalkHost, WalkClient>;
type ColdHost = SessionHost<WalkWorld, WalkRenderer, AmbientAudio & GameSoundApi, WalkHud>;

/** The interact and lamp bits, which nothing in the cold open answers. */
const PRESSES = INTERACT_BIT | LAMP_BIT;

/** How loud the placeholder's sound on the cut is, 0 to 1 (the car's thud, at full). */
const STING = 1;

/** How long a console line stands, ms. */
const FLASH_MS = 4000;

/** How long after a party is first seen the scene waits for the host to play again, before it ends for the party without the card (ms). */
export const PARTY_WAIT_MS = 20_000;

/** The most time one frame hands the director, seconds. */
export const FRAME_MAX = 0.1;

/** What the scene is made with: its director (made at the first frame with a player), and who hears its beats. */
export type ColdScene = {
  director(): Director;
  listeners: readonly ColdBeatListener[];
  /** Home's light's knob, shared with the renderer part (`creatureParts.ts`), for the measuring hook's `light`. */
  light?: HomeLightKnob;
};

/** The way home on foot the scene plans for world `seed` (`homeFor`), as the route's flat list of x and z, or null where there is no home: what the measuring hook reads. */
export function routeOf(seed: number): readonly number[] | null {
  return homeFor(seed)?.route.pts ?? null;
}

/**
 * The eye as the camera has it after this frame's sync: its place, and whether a point is on the canvas (`margin`: that share of the
 * canvas's width and height more on each side). Nothing is in the frame of a canvas with no size.
 */
export function cameraView(renderer: Pick<WalkRenderer, "project" | "cameraPosition">, canvas: Pick<HTMLCanvasElement, "clientWidth" | "clientHeight">): DirectorView {
  const p = { x: 0, y: 0, z: 0 };
  return {
    eye: renderer.cameraPosition(),
    inFrame(x, y, z, margin) {
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (!(w > 0 && h > 0)) return false;
      p.x = x;
      p.y = y;
      p.z = z;
      const at = renderer.project(p);
      if (at === null) return false;
      return at.x >= -margin * w && at.x <= (1 + margin) * w && at.y >= -margin * h && at.y <= (1 + margin) * h;
    },
  };
}

export function createColdOpenSide(
  host: ColdHost,
  base: ColdSide,
  hooks: ColdOpenHooks,
  scene: ColdScene,
  later: (ms: number, fn: () => void) => () => void = (ms, fn) => {
    const timer = setTimeout(fn, ms);
    return () => clearTimeout(timer);
  },
): ColdSide {
  /** The scene ended for a party, with no catch. */
  let left = false;
  /** What cancels the wait for the host to play again, once a party has been seen. */
  let partyWait: (() => void) | null = null;
  /** The scene ends for a party: with the title card where the host has played again, and straight to the detective's session otherwise. */
  const endFor = (card: boolean): void => {
    if (left || caught.begun) return;
    left = true;
    partyWait?.();
    partyWait = null;
    if (card) hooks.end();
    else hooks.endBare();
  };
  /** Whether the session has had a frame: the console's words are answered only then (an address that carries them is not acted on). */
  let framed = false;
  let director: Director | null = null;
  /** This frame's seconds, as the frame's first point was handed them. */
  let frameDt = 0;
  let prepared = 0;
  /** The player and the eye as the last frame stepped the director with them, for a measuring tool. */
  let player: { x: number; y: number; z: number; yaw: number } | null = null;
  let eye = { x: 0, y: 0, z: 0 };
  const hear = (beat: ColdBeat): void => {
    for (const listen of scene.listeners) listen(beat);
  };
  const caught = createCatch({
    markSeen: () => hooks.catchBegun(),
    reducedMotion: prefersReducedMotion,
    hold: () => host.input.setSuppressed(true),
    dark: () => host.hud.setDark(true),
    sting: () => {
      host.ambient.thud(STING);
      hear({ kind: "sting" });
    },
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
  const debugOn = (): boolean => import.meta.env.DEV || host.debugOn;
  const unhook = debugOn()
    ? installColdDebug(
        coldDebug({
          director: () => director,
          player: () => player,
          eye: () => eye,
          home: () => homeFor(host.seed)?.porch ?? null,
          route: () => routeOf(host.seed),
          ...(scene.light === undefined ? {} : { light: (values?: Partial<HomeLightValues>) => homeLight(scene.light!, values) }),
        }),
      )
    : () => undefined;
  resetHand();
  resetWatch();
  hooks.started();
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
      framed = true;
      frameDt = Math.min(dt, FRAME_MAX);
      // The motif's variants rendered while the scene loads, one a frame; a variant already rendered costs a look-up.
      host.ambient.prepareMotif(MOTIF_PLAYED[prepared++ % MOTIF_PLAYED.length]!);
      if (left || caught.begun) return;
      if (!hooks.party()) return;
      // A lobby is made from the pause screen (Invite), where the link is shown. The scene ends, with no catch and no flag, on the first of:
      // the host plays again (the card goes up over a screen the host has left); a peer in the session, which is the session's own record of
      // the players (not the lobby alone); or `PARTY_WAIT_MS` after the party was first seen. The last two end it with no card and no black,
      // under the pause screen the host is looking at: the detective's session's own opening covers its load.
      if (host.input.engaged) return endFor(true);
      if (state.players.size > 1) return endFor(false);
      partyWait ??= later(PARTY_WAIT_MS, () => endFor(false));
    },
    lampOn: () => false,
    afterSync(world, state, localId, self, cmd) {
      base.afterSync(world, state, localId, self, cmd);
      if (!left && !caught.begun && self !== undefined) {
        director ??= scene.director();
        // Time counts only while the player plays: not under the opening's cover, not paused.
        const view = cameraView(host.renderer, host.canvas);
        player = { x: self.pos.x, y: self.pos.y, z: self.pos.z, yaw: self.yaw };
        eye = view.eye;
        const beats = director.step({ dt: frameDt, playing: host.input.engaged, x: self.pos.x, z: self.pos.z, yaw: self.yaw, view });
        for (const beat of beats) {
          hear(beat);
          if (beat.kind === "catch") caught.begin();
        }
      }
      frameDt = 0;
      host.hud.setDark(caught.dark);
    },
    // From the catch on, the frame is the scene's: no renderer is swapped under it.
    holdsFrame: () => caught.begun || base.holdsFrame(),
    applyOwnView(name, args) {
      if (name !== COLD_STATE_COMMAND && name !== COLD_NEXT_COMMAND) return base.applyOwnView(name, args);
      if (!framed) return true;
      if (!debugOn()) {
        host.hud.flash(COLD_DEBUG_DEV_ONLY, FLASH_MS);
        return true;
      }
      if (name === COLD_NEXT_COMMAND) {
        host.hud.flash(director === null ? stateLine(null) : director.force(), FLASH_MS);
        return true;
      }
      const state = director?.state() ?? null;
      console.info("coldstate", JSON.stringify(state));
      host.hud.flash(stateLine(state), FLASH_MS);
      return true;
    },
    dispose() {
      unhook();
      partyWait?.();
      partyWait = null;
      hooks.stopped();
      caught.dispose();
      base.dispose();
      resetHand();
      resetWatch();
    },
  };
}
