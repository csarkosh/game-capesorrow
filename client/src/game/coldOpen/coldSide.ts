/**
 * The cold open's half of a session: the day's clock's half held at the title's hour (`walkSide(host, true)`), with none of the detective's:
 * no line at a door, no map and no watch, no hand or torch, none of their keys, no lamp, no captions, and no press let through. It runs the
 * scene: the director (`director.ts`) stepped once a frame, after the sync, with the eye as the camera has it, writing the stage the
 * renderer's part draws (`creatureParts.ts`); the beats it brings handed to the scene's listeners (`coldCues.ts`: the motif's cues, and
 * the rest of the scene's sound as it is added); and the catch when the director calls it (`coldCatch.ts`).
 *
 * - **Time** is the director's own: it counts only frames played (the controls engaged and not held by anything but the catch, and the player standing), each at most
 *   `FRAME_MAX` (a stall, a shader's compile or a render, is not a second played).
 * - **The scene's sound** (`coldSound.ts`, worn by the cold open's bus, `coldBus.ts`) is started at the first frame, and the bus unlocked then by the
 *   side itself: the Play click that took the mouse came before the session's bus was made, and the engine unlocks it only at a click in
 *   the session, which a player who walks with the keys may never make. The gutter is placed by the bar (`gutterPlace`), the page's own
 *   audio opened (`coldPageAudio.ts`, the title card's music), and each frame the sound is fed the player's place, facing, footing and
 *   whether the scene is played.
 * - **Every buffer the scene plays** is rendered while the scene loads, from the one render queue (`coldQueue.ts`: the scene's sounds,
 *   the motif's variants and the card's music, what is heard first first), so that playing one costs nothing; nothing runs before the bus
 *   is unlocked. The arithmetic runs in the scene's render worker (`coldRenderWorker.ts`, made at the unlock and ended with the scene),
 *   and the page makes and fills the buffers a slice a frame (`renderSlices.ts`: never more than a few milliseconds of a frame); with no
 *   worker the page renders them too, a slice a frame. Once the queue is done its frames are the session's after this one (`scene.spare`: the drive
 *   in's music, a slice a frame), until the catch begins.
 * - **The scare** (`coldScare.ts`, where the clip ships: `scene.scare`, called as the side is made, so its frames are decoded while the
 *   scene is young) is handed the scene's sounds (the tear and the crackle), its held gain (the roar's level), its duck and the game's
 *   canvas; it is told the lull as it begins (the build, and the swell under it where it plays its full variant), and each frame
 *   whether the scene is played (its clock stands still in pause, the layers keep their frame); the catch tells it the sting ahead and
 *   as it comes (the finish), and times its end from the finish's; it is let go as the session goes by any road, and at once where the
 *   scene ends for a party; the sting's beat says whether the finish plays (and whether calm) and when its section ends (the blast's fade
 *   is timed from it), and its end is heard as the `black` beat.
 * - **A party** is never played in: on the first frame played once a lobby is there (an Invite from the pause screen; the host is shown the
 *   link while paused, so the end waits for play to resume) the scene ends with no catch, so the flag is not written.
 * - **The console's `coldstate` and `coldnext`** (a development build, or `?cmd=debug`) show the director's state and bring the next beat.
 *   Under the same rule a measuring tool has the cold open's hook while the session runs (`coldDebug.ts`), with the scene's mix (`mix`),
 *   the page's sound as a stream (`audio`), the scare's readout and score, and the picture as the player sees it (`picture`).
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
import { flashChoice } from "../flashing.js";
import { createCatch } from "./coldCatch.js";
import { coldDebug, installColdDebug, type ColdSeenLook, type ColdSoundEntry } from "./coldDebug.js";
import type { ColdBeat, ColdBeatListener } from "./coldCues.js";
import type { ColdPageAudio } from "./coldPageAudio.js";
import { createRenderQueue, sceneRunner } from "./coldQueue.js";
import { FINISH, catchFinish, type ColdScareMaker } from "./coldScare.js";
import { coldSoundOf, type ColdFeed } from "./coldSound.js";
import { homeLight, type HomeLightKnob } from "./creatureParts.js";
import type { HomeLightValues } from "./glow.js";
import type { ColdMix } from "./coldMix.js";
import { COLD_NEXT_COMMAND, COLD_STATE_COMMAND } from "./coldOpenCommand.js";
import { modelsAhead } from "../town/modelsAhead.js";
import type { ColdOpenHooks } from "./coldOpen.js";
import { stateLine, type Director, type DirectorView } from "./director.js";
import { homeFor, measuringRoute } from "./home.js";

type ColdSide = SessionSide<WalkWorld, WalkState, Walker, WalkRenderer, WalkHost, WalkClient>;
type ColdHost = SessionHost<WalkWorld, WalkRenderer, AmbientAudio & GameSoundApi, WalkHud>;

/** The interact and lamp bits, which nothing in the cold open answers. */
const PRESSES = INTERACT_BIT | LAMP_BIT;

/** How long a console line stands, ms. */
const FLASH_MS = 4000;

/** How long after a party is first seen the scene waits for the host to play again, before it ends for the party without the card (ms). */
export const PARTY_WAIT_MS = 20_000;

/** How many screen frames the measuring hook's log of the scare's sound keeps. */
const SOUND_LOG = 300;

/** The most time one frame hands the director, seconds. */
export const FRAME_MAX = 0.1;

/** What the scene is made with: its director (made at the first frame with a player), and who hears its beats. */
export type ColdScene = {
  director(): Director;
  listeners: readonly ColdBeatListener[];
  /** Home's light's knob, shared with the renderer part (`creatureParts.ts`), for the measuring hook's `light`. */
  light?: HomeLightKnob;
  /** Which look the scene was made with, for the measuring hook (absent: the built one). */
  look?: ColdSeenLook;
  /** The page's own audio, which outlives the session: the title card's music, and the measuring hook's stream. */
  page?: ColdPageAudio | null;
  /** Where the gutter runs (the bar's downpipe), or null where the town has no bar. */
  gutter?: () => { x: number; z: number } | null;
  /** Makes the session's scare as the side is made; none, or null made: the black alone. */
  scare?: ColdScareMaker | null;
  /** The scene has all its own files and its scare's clip: the page may fetch what the session after it will read. Told once. */
  filesIn?: () => void;
  /** A slice of work for the session after it, in each frame once the scene's own render queue is done, until the catch: whether there is more. */
  spare?: () => boolean;
};

/** How many frames apart the scene looks whether its files are in. */
export const FILES_LOOK_FRAMES = 30;

/**
 * The way home on foot the scene plans for world `seed` (`homeFor`), as the route's flat list of x and z, or null where there is no home:
 * what the measuring hook reads. Its start goes round what stands on the first leg (`measuringRoute`), so a walker steered along it from
 * its first point is not stopped by a car parked before the bar's door.
 */
export function routeOf(seed: number): readonly number[] | null {
  return measuringRoute(seed);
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
    // Never played now: its frames are freed and its layers taken off.
    scare?.dispose();
    if (card) hooks.end();
    else hooks.endBare();
  };
  /** Whether the session has had a frame: the console's words are answered only then (an address that carries them is not acted on). */
  let framed = false;
  let filesTold = false;
  let spare = scene.spare !== undefined;
  let filesLook = 0;
  let director: Director | null = null;
  /** This frame's seconds, as the frame's first point was handed them. */
  let frameDt = 0;
  /** The scene's sound, where the session's bus wears it, and what it is fed each frame (one record, written in place). */
  const sound = coldSoundOf(host.ambient);
  const page = scene.page ?? null;
  const feed: ColdFeed = { dt: 0, playing: false, x: 0, z: 0, yaw: 0, grounded: false };
  let soundOn = false;
  /** The session's scare, where the clip ships. */
  const scare =
    scene.scare?.({
      sounds: { tear: (level) => sound?.coldTear(level), crackle: (level) => sound?.coldCrackle(level) },
      gains: { roar: (level, cut) => sound?.coldRoar(level, cut) },
      gainPlans: { roar: (steps) => sound?.coldRoarPlan(steps) },
      duck: (share, holdFor) => sound?.coldDuck(share, holdFor),
      game: host.canvas,
    }) ?? null;
  // The render worker is made at the queue's first job (the bus unlocked) and ended with the scene.
  const runner = sceneRunner({ sound, motif: host.ambient, page });
  const queue = createRenderQueue(runner);
  /** The player and the eye as the last frame stepped the director with them, for a measuring tool. */
  let player: { x: number; y: number; z: number; yaw: number } | null = null;
  let eye = { x: 0, y: 0, z: 0 };
  const hear = (beat: ColdBeat): void => {
    for (const listen of scene.listeners) listen(beat);
  };
  const caught = createCatch({
    markSeen: () => hooks.catchBegun(),
    reducedMotion: flashChoice.calm,
    hold: () => host.input.setSuppressed(true),
    dark: () => host.hud.setDark(true),
    finish: scare === null ? null : catchFinish(scare),
    // The finish's end with it (how long after the sting its section ends, as the scare's score has it): the blast's fade is timed from it.
    sting: (finish) => {
      const end = scare?.endsIn(FINISH) ?? null;
      hear(finish ? { kind: "sting", finish: true, ...(scare?.calm === true ? { calm: true } : {}), ...(end === null ? {} : { end }) } : { kind: "sting" });
    },
    black: () => hear({ kind: "black" }),
    later,
    // The scene's end is the title card's beat: whatever of the finish's sound is left (the blast's last of its fade, where the page's
    // time and the audio's differ by a frame) is cut there at once, so nothing of it sounds under the card.
    end: () => {
      sound?.coldRoar(0, true);
      hooks.end();
    },
  });
  /**
   * Whether the scene is played now: the player has the controls, and nothing holds them. A touch player is engaged from the session's first
   * frame, so under the loading cover only the hold (`suppressed`) says it is not play yet. From the catch on the hold is the scene's own.
   */
  const played = (): boolean => host.input.engaged && (caught.begun || !host.input.suppressed);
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
  /** The scare's sound log, while a measuring tool asks for it: the last `SOUND_LOG` screen frames, oldest first once full. */
  let soundLog: ColdSoundEntry[] | null = null;
  let soundAt = 0;
  const logged = (): ColdSoundEntry[] => (soundLog === null ? [] : [...soundLog.slice(soundAt), ...soundLog.slice(0, soundAt)].map((e) => ({ ...e, sounds: e.sounds.map((x) => ({ ...x })) })));
  const sounds = (on?: boolean): ColdSoundEntry[] => {
    if (on === true && soundLog === null && scare !== null) {
      soundLog = [];
      soundAt = 0;
      scare.trace((f) => {
        if (soundLog === null) return;
        const levels = sound?.coldLevels?.() ?? { audio: 0, swell: 0, roar: 0 };
        const entry: ColdSoundEntry = { t: f.t, audio: levels.audio, section: f.section, frame: f.frame, passed: f.passed, sounds: f.sounds.map((x) => ({ name: x.name, level: x.level })), duck: f.duck, swell: levels.swell, roar: levels.roar };
        if (soundLog.length < SOUND_LOG) soundLog.push(entry);
        else {
          soundLog[soundAt] = entry;
          soundAt = (soundAt + 1) % SOUND_LOG;
        }
      });
      return [];
    }
    const kept = logged();
    if (on === false) {
      scare?.trace(null);
      soundLog = null;
    }
    return kept;
  };
  const unhook = debugOn()
    ? installColdDebug(
        coldDebug({
          director: () => director,
          player: () => player,
          eye: () => eye,
          home: () => homeFor(host.seed)?.porch ?? null,
          route: () => routeOf(host.seed),
          look: () => scene.look ?? "built",
          ...(scene.light === undefined ? {} : { light: (values?: Partial<HomeLightValues>) => homeLight(scene.light!, values) }),
          ...(sound === null ? {} : { mix: (values?: Partial<ColdMix>) => sound.coldMix(values), audio: () => page?.stream(sound.coldMaster()) ?? null }),
          ...(scare === null ? {} : { scare: () => scare.readout(), picture: (on: boolean) => scare.picture(on), sounds }),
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
      if (!soundOn && sound !== null) {
        soundOn = true;
        sound.coldStart();
        host.ambient.unlock();
        if (sound.coldUnlocked()) page?.open();
        const at = scene.gutter?.() ?? null;
        if (at !== null) sound.coldGutterAt(at.x, at.z);
      }
      if (!filesTold && scene.filesIn !== undefined && ++filesLook % FILES_LOOK_FRAMES === 0 && host.renderer.waitingItems() === 0 && modelsAhead.loading() === 0 && (scare === null || scare.readout().ready)) {
        filesTold = true;
        scene.filesIn();
      }
      // Every buffer the scene plays rendered while the scene loads, a slice a frame.
      if (queue.step() === null && spare && queue.done() && !caught.begun) spare = scene.spare!();
      if (left || caught.begun) return;
      if (!hooks.party()) return;
      // A lobby is made from the pause screen (Invite), where the link is shown. The scene ends, with no catch and no flag, on the first of:
      // the host plays again (the card goes up over a screen the host has left); a peer in the session, which is the session's own record of
      // the players (not the lobby alone); or `PARTY_WAIT_MS` after the party was first seen. The last two end it with no card and no black,
      // under the pause screen the host is looking at: the detective's session's own opening covers its load.
      if (played()) return endFor(true);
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
        const beats = director.step({ dt: frameDt, playing: played(), x: self.pos.x, z: self.pos.z, yaw: self.yaw, view });
        for (const beat of beats) {
          if (beat.kind === "lull") {
            scare?.anchor("lull");
            // The swell under the build, where the scare plays its full variant (read as the build starts).
            if (scare?.calm === false) sound?.coldSwell();
          }
          hear(beat);
          if (beat.kind === "catch") {
            caught.begin();
            // The bright swell from the catch to the silence, where the scare plays its full variant (read as its first section starts:
            // the lull, or the catch's expectation of the sting just now).
            if (scare?.calm === false) sound?.coldZip();
          }
        }
      }
      if (sound !== null) {
        feed.dt = frameDt;
        feed.playing = played() && self !== undefined && !left;
        if (self !== undefined) {
          feed.x = self.pos.x;
          feed.z = self.pos.z;
          feed.yaw = self.yaw;
          feed.grounded = self.grounded;
        }
        sound.coldFrame(feed);
      }
      frameDt = 0;
      host.hud.setDark(caught.dark);
      // The scare's frame: its clock stands still while the scene is paused.
      scare?.step(played());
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
      // The catch first, so the scare's last word ends no scene; the scare before the scene's sound ends, so a duck it
      // holds is given back.
      caught.dispose();
      scare?.dispose();
      sound?.coldEnd();
      runner.end();
      page?.release();
      partyWait?.();
      partyWait = null;
      hooks.stopped();
      base.dispose();
      resetHand();
      resetWatch();
    },
  };
}
