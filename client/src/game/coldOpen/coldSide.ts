/**
 * The cold open's half of a session: the day's clock's half held at the title's hour (`walkSide(host, true)`), with none of the detective's:
 * no line at a door, no map and no watch, no hand or torch, none of their keys, no lamp, and no press let through; the only captions her
 * lines'. It runs the scene: the visits (`visits.ts`, the scene's `director`) stepped once a frame, after the sync, with the eye as the
 * camera has it, writing the stage the renderer's part draws (`creatureParts.ts`); the beats they bring handed to the scene's listeners
 * (`coldCues.ts`: the motif's cues and the scene's own sounds); and the catch when the last visit's hold ends (`coldCatch.ts`).
 *
 * - **Time** is the scene's own: it counts only frames played (the controls engaged and not held by anything but the catch, and the player standing), each at most
 *   `FRAME_MAX` (a stall, a shader's compile or a render, is not a second played). A pause stands all of it still: the opening, a turn,
 *   the hold, her line (cut, and spoken again from its start on play, as the drive in's lines are).
 * - **The opening** (the scene's `opening`, `barExit.ts`): from her first frame, she is walked out of the bar's doorway by the commands the
 *   side hands the engine and her look is set each frame (`setLook`) as its script has it; the bar's door's leaf is drawn on the stage
 *   (`stage.door`) and swung shut behind her, the bar's murmur (`indoor`) going with it as it shuts, and its close heard (`door`); her
 *   line begins at `lineAt`. The mouse, the stick and the keys do nothing until `handOver`, her line's end: the look the script left is
 *   then the player's, so the controls come back without a snap, and the door's leaf is gone. Where it has a zoom on home (`zoom`), the
 *   lens it asks for is written to the stage (`stage.lens`) by the same clock as the looks, so a pause holds it and a part spoken again
 *   eases it back as it does the look; as the controls are handed over, it is widened back to the game's own over played time.
 * - **A visit** (`visit`): the view is turned to the creature's head over the visit's `turn` (`lookSteer.ts`: by the shorter way, starting
 *   and stopping softly), her feet stopped for it, and the look written each frame; the mouse and the stick do nothing while it turns, and
 *   what they did is dropped, not kept for after (the look is set again each frame). As the turn reaches the head (at once where the
 *   visit has no turn, as under the calm choice where it stands in the frame): whatever of the voices is under way is cut, then the creature's voice (`voice`): its
 *   line (`creatureLines.ts`), then her reaction from the moment its line ends (`herVoice.ts`), each levelled with room for what sounds
 *   with it (`voiceLevel`, `herLevel`, `reserveFor`). Then the controls are the player's again, still facing it.
 * - **The picture's distortion** (`coldScore.ts`'s `seen` sections): each of visits 1 to 6 anchors its own as its figure is stood
 *   (`visitN`; the last's comes with its hold, the `lull`), and the scare's `seen` gate is held open while the figure on the stage is in
 *   the frame (`stage.inView`), shut once it has been out of it for `SEEN_LINGER` of play (so a figure on the frame's edge never flickers
 *   it), and shut as the catch begins. The scare is told whether to split the picture (not on the low tier) and whether the scene is
 *   calm, which the side reads once, as it starts, for the scare and the catch alike.
 * - **The last** (`hold`): after its turn the view follows its head, and the player can neither look away nor move, through any pause,
 *   until the catch; where it had no turn (calm, in the frame) the look held is the one the player has. Her scream is cut by the catch.
 * - **The creature's shaking** (`twitch.ts`, seeded by the world's): stepped each frame by the frame's played time, at the visit whose
 *   voice has come (from that beat, when the view reaches its head, until the figure has left the stage, whatever visit comes meanwhile;
 *   none before it, so nothing shakes or is heard ahead of its voice), calm or not as the visits are (read once), its joints' angles written on the stage for the
 *   renderer's part to pose it by (`stage.joints`), with the head's shift, the parts shaking and the poses kept for the smear
 *   (`stage.shake`); each rattle of a burst the shake hears (at most 3 in any 33 ms of its clock, never two within 8 ms, each at `RATTLE_GAIN` of a snap's level) is played as a dry snap (`coldSnap`)
 *   at the stage's fade, at its own step of the shake's clock a short way ahead (`RATTLE_LEAD` less how long before the frame's end that
 *   step came), so it sounds alike at any frame rate, placed by its bearing from the eye as the player faces (its joint stood where the
 *   figure stands, `jointAt`). At the catch the shake settles: every part at rest and nothing kept for the smear, as the catch holds the
 *   picture. Under calm nothing shakes and nothing is heard. Nothing is heard with nothing on the stage. Her lines are levelled with
 *   room for the rattle at its loudest (`RATTLE_SUM` snaps at the visit's level) where it plays.
 * - **Its smoke** (`smoke.ts`): the stage's smoke is at the size of the visit on the stage (`stage.figure`; where the stage does not say,
 *   the latest come), and its clock runs by played time, at a fraction
 *   of its speed under calm (`stepSmoke`), so the renderer's part draws it drifting slowly and still in a pause (`stage.smoke`).
 * - **The scene's sound** (`coldSound.ts`, worn by the cold open's bus, `coldBus.ts`) is started at the first frame, and the bus unlocked then by the
 *   side itself: the Play click that took the mouse came before the session's bus was made, and the engine unlocks it only at a click in
 *   the session, which a player who walks with the keys may never make. The gutter is placed by the bar (`gutterPlace`), the page's own
 *   audio opened (`coldPageAudio.ts`, the title card's music), and each frame the sound is fed the player's place, facing, footing and
 *   whether the scene is played.
 * - **Every buffer the scene plays** is rendered while the scene loads, from the one render queue (`coldQueue.ts`: the scene's sounds,
 *   the motif's variants and the card's music, what is heard first first), so that playing one costs nothing; nothing runs before the bus
 *   is unlocked. The arithmetic runs in the scene's render worker (`coldRenderWorker.ts`, made as the side is made, asked at the unlock and
 *   ended with the scene, or with a start that fails),
 *   and the page makes and fills the buffers a slice a frame (`renderSlices.ts`: never more than a few milliseconds of a frame); with no
 *   worker the page renders them too, a slice a frame. Once the queue is done its frames are the session's after this one (`scene.spare`: the drive
 *   in's music, a slice a frame), until the catch begins.
 * - **The scare** (`coldScare.ts`, where the clip ships: `scene.scare`, called as the side is made, so its frames are decoded while the
 *   scene is young) is handed the scene's sounds (the tear and the crackle), its held gain (the roar's level), its duck and the game's
 *   canvas; it is told the lull as it begins, where a scene brings one (the build, and the swell under it where it plays its full variant;
 *   the visits bring none, so the scare's first section is the catch's), and each frame
 *   whether the scene is played (its clock stands still in pause, the layers keep their frame); the catch tells it the sting ahead and
 *   as it comes (the finish), and times its end from the finish's; it is let go as the session goes by any road, and at once where the
 *   scene ends for a party; the sting's beat says whether the finish plays (and whether calm) and when its section ends (the blast's fade
 *   is timed from it), and its end is heard as the `black` beat.
 * - **A party** is never played in: on the first frame played once a lobby is there (an Invite from the pause screen; the host is shown the
 *   link while paused, so the end waits for play to resume) the scene ends with no catch, so the flag is not written.
 * - **The console's `coldstate` and `coldnext`** (a development build, or `?cmd=debug`) show the visits' state and bring the next visit.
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
import { coldDebug, installColdDebug, nextLine, sceneLine, type ColdSeenLook, type ColdSoundEntry } from "./coldDebug.js";
import type { ColdBeat, ColdBeatListener, SceneBeat } from "./coldCues.js";
import { COLD_MIX, RATTLE_GAIN, RATTLE_SUM, SWELL_PEAK, bearingPan, dbGain, herLevel, overLevels, snapDb, swellLevel, voiceLevel, type VoiceReserve } from "./coldMix.js";
import { MoveButton } from "@csarkosh/engine/sim/core";
import { WALK_SPEED } from "@csarkosh/engine/sim/constants";
import { GAME_FOV } from "@csarkosh/engine/game/gameLens";
import { DOOR_OPEN, barExitAt, doorClear, doorLeaves, doorOpenAt, widenLensAt, zoomLensAt } from "./barExit.js";
import type { ColdOpening } from "./coldWorld.js";
import { createHerVoice, creatureTable, visitSeconds, type HerFiles } from "./herVoice.js";
import { SEEN_GATE } from "./coldScore.js";
import { VISITS } from "./visits.js";
import { aimAt, createLookSteer, type LookTarget } from "./lookSteer.js";
import type { VisitsInput, VisitsState } from "./visits.js";
import type { ColdPageAudio } from "./coldPageAudio.js";
import { createRenderQueue, sceneRunner } from "./coldQueue.js";
import { FINISH, catchFinish, splitsHere, type ColdScareMaker } from "./coldScare.js";
import { coldSoundOf, type ColdFeed } from "./coldSound.js";
import { jointAt } from "./creatureSkeleton.js";
import { createTwitch } from "./twitch.js";
import { stepSmoke } from "./smoke.js";
import { homeLight, type HomeLightKnob, type HomeLightValues } from "./coldLight.js";
import type { ColdMix } from "./coldMix.js";
import { COLD_NEXT_COMMAND, COLD_STATE_COMMAND } from "./coldOpenCommand.js";
import { modelsAhead } from "../town/modelsAhead.js";
import type { ColdOpenHooks } from "./coldOpen.js";
import type { DirectorView, Placed, Stage } from "./director.js";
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

/** The most time one frame hands the scene, seconds. */
export const FRAME_MAX = 0.1;

/** The doors' leaf as the opening draws it: its height (m), and how far out of the wall's line it is hung, clear of the front's own door. */
export const DOOR_LEAF_HEIGHT = 2.1;
const DOOR_LEAF_OUT = 0.04;
/** The bar's murmur through its open door, at its loudest (of the room's own level), and of how many voices. */
export const MURMUR_LEVEL = 0.8, MURMUR_VOICES = 5;
/** How far ahead on her script the commands walk her (s), and how quickly they close on it (per s). */
const WALK_LEAD = 0.25, WALK_GAIN = 4;
/** How long her look eases back onto the opening's script as play comes back, s. */
const RESUME_EASE = 1;
/** With no turn (calm, in the frame), how long after the visit comes its voice is: her breath held first, s. */
export const BREATH_CATCH = 0.12;
/** How far ahead of now a rattle is played at its own step of the shake's clock, s: longer than a frame at 30 a second. */
export const RATTLE_LEAD = 0.05;
/** No two rattles sound within this of each other, s. */
export const RATTLE_MIN_GAP = 0.008;
/** How long the distortion's gate stays open once the figure has left the frame, s of play: never more than a few opens a second. */
export const SEEN_LINGER = 0.4;

/** What steps the scene each frame (`visits.ts`, made at the first frame with a player): its beats, the stage it writes, its state, and the console's `coldnext`. */
export type SceneDirector = {
  step(input: VisitsInput): readonly SceneBeat[];
  readonly stage: Stage;
  state(): VisitsState;
  next(): void;
};

/** What the scene is made with: what steps it (made at the first frame with a player), and who hears its beats. */
export type ColdScene = {
  director(): SceneDirector;
  /** The opening (`openingFor`, read at the first frame with a player); none: the controls are the player's from the first frame. */
  opening?: () => ColdOpening | null;
  /** Her lines' files, fetched and decoded as the side is made, a null for one that did not arrive; none: she is not heard (her captions still come). */
  voice?: (signal: AbortSignal) => Promise<HerFiles>;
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
    // Her line and its caption go with the scene.
    voice.end();
    if (card) hooks.end();
    else hooks.endBare();
  };
  /** Whether the session has had a frame: the console's words are answered only then (an address that carries them is not acted on). */
  let framed = false;
  let filesTold = false;
  let spare = scene.spare !== undefined;
  let filesLook = 0;
  let director: SceneDirector | null = null;
  /** The opening, once read (undefined before the first frame with a player); how much of it has been played; whether it is over. */
  let opening: ColdOpening | null | undefined = undefined;
  let openT = 0;
  let opened = false;
  let lineSaid = false;
  /** Whether the bar's door has been heard to shut, and its murmur given its last word; how long it has been shutting (null: still open). */
  let shut = false;
  let shutting: number | null = null;
  /** The look the opening eases from as play comes back (her part spoken again from its start: its look may lie behind), and how far. */
  let backFrom: LookTarget | null = null;
  let backT = 0;
  /** The lens the opening eases from as play comes back (null: none of its own), and the lens it widens back from once the controls are hers, and for how long it has. */
  let backLens: number | null = null;
  let widenFrom: number | null = null;
  let widenT = 0;
  let wasPlaying = false;
  /** Seconds of play, the scene's: when the last's hold began (null before). */
  let playedT = 0;
  let holdAt: number | null = null;
  /** The view as steered (`lookSteer.ts`), and the look written this frame (null: the player's). */
  const steer = createLookSteer();
  let lookNow: LookTarget | null = null;
  /** Where the opening walks her to (null: nowhere). */
  let walkTo: { x: number; z: number } | null = null;
  /**
   * The visit whose voice is still to come, how long its turn has to run (s of play), and whether the view reached the head on the frame
   * before (the voice then, on the frame that look is drawn); and whether the last's hold has begun.
   */
  let due: { n: number; left: number; reached: boolean } | null = null;
  let holding = false;
  /** Her lines' files as they arrive, and her voice. */
  const loading = new AbortController();
  let lines: HerFiles = { lines: [], parts: [] };
  void scene.voice?.(loading.signal).then(
    (got) => {
      lines = got;
    },
    () => undefined,
  );
  const soundOf = coldSoundOf(host.ambient);
  const voice = createHerVoice(
    {
      speak: (buffer, level) => host.ambient.speak(buffer, level),
      cut: () => host.ambient.cutSpeech(),
      caption: (words) => host.hud.setHeard(words),
      // The creature's caption on its own line, over hers.
      captionThey: (words) => host.hud.setHeardThey?.(words),
      // The creature's on the scene's own bus, so hers can come in over it and each be cut.
      ...(soundOf === null ? {} : { creature: { play: (buffer: AudioBuffer, level: number) => soundOf.coldVoice(buffer, level), to: (level: number) => soundOf.coldVoiceTo(level), cut: () => soundOf.coldVoiceCut() } }),
    },
    () => lines,
  );
  /** This frame's seconds, as the frame's first point was handed them (at most `FRAME_MAX`), and whole (her voice's: it plays on through a stall). */
  let frameDt = 0;
  let wholeDt = 0;
  /** The scene's sound, where the session's bus wears it, and what it is fed each frame (one record, written in place). */
  const sound = coldSoundOf(host.ambient);
  const page = scene.page ?? null;
  const feed: ColdFeed = { dt: 0, playing: false, x: 0, z: 0, yaw: 0, grounded: false };
  let soundOn = false;
  /** Whether the scene is calm: read once, as the scene starts, for the scare and the catch alike. */
  const calmAtStart = flashChoice.calm();
  /** The session's scare, where the clip ships. */
  const scare =
    scene.scare?.({
      calm: () => calmAtStart,
      // No split on the low tier, nor where the browser is not Chromium-based: the tear, the static and the edges only.
      split: host.tier !== "low" && splitsHere(),
      sounds: { tear: (level) => sound?.coldTear(level), crackle: (level) => sound?.coldCrackle(level) },
      gains: { roar: (level, cut) => sound?.coldRoar(level, cut) },
      gainPlans: { roar: (steps) => sound?.coldRoarPlan(steps) },
      duck: (share, holdFor) => sound?.coldDuck(share, holdFor),
      game: host.canvas,
    }) ?? null;
  // The render worker is made here, with the scene, so that its module loads while the world does; asked at the queue's first job (the
  // bus unlocked) and ended with the scene.
  const runner = sceneRunner({ sound, motif: host.ambient, page });
  // A start that fails after this has no `dispose`: the engine undoes what was made, and the worker, where there is one, is ended with it.
  if (runner.holds()) host.made(() => runner.end());
  const queue = createRenderQueue(runner);
  /** The creature's shaking, by played time; the visit whose voice has come and is still on the stage (0: none); whether the scene is calm (read once). */
  const twitch = createTwitch(host.seed);
  let twitchOn = 0;
  let twitchCalm: boolean | null = null;
  /** The figure the shake was last stepped for: another (a visit cut and the next stood in one frame) starts it over. */
  let twitchFigure: Placed | null = null;
  /** When the last rattle was set to sound, in played time. */
  let rattleLast = -Infinity;
  /** The visit whose voice came last (0: none yet). */
  let voiced = 0;
  /** The visit the smoke is drawn at: the one on the stage. */
  let smokeVisit = 1;
  /** The distortion's gate as told the scare, and how much longer it stays open with the figure out of the frame (s of play). */
  let gateOpen = false;
  let gateLeft = 0;
  /** The visit whose distortion was last anchored (as its figure is stood). */
  let anchored = 0;
  /** The player and the eye as the last frame stepped the director with them, for a measuring tool. */
  let player: { x: number; y: number; z: number; yaw: number } | null = null;
  let eye = { x: 0, y: 0, z: 0 };
  const hear = (beat: ColdBeat): void => {
    for (const listen of scene.listeners) listen(beat);
  };
  const caught = createCatch({
    markSeen: () => hooks.catchBegun(),
    reducedMotion: () => calmAtStart,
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
    host.hud.setHeardThey?.(null);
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
          caught: () => caught.begun,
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
  /** Whether the scene has her feet: the opening, a turn under way, the last's hold. */
  const feetHeld = (): boolean => opening !== undefined && (!opened || due !== null || holding);
  /** The opening over: the controls the player's, from the look it left (written once more, so nothing moved meanwhile is kept); the door's leaf gone. */
  const endOpening = (stage: Stage): void => {
    if (opened) return;
    opened = true;
    walkTo = null;
    if (lookNow !== null) host.input.setLook(lookNow.yaw, lookNow.pitch);
    lookNow = null;
    stage.doors = null;
    // The zoom, where it stands, widened back from here over played time.
    widenFrom = stage.lens ?? null;
    widenT = 0;
    if (!shut) {
      shut = true;
      host.ambient.indoor(0, 0);
    }
  };
  /**
   * A frame of the opening: her line at its time; her place and look on its script at the scene's time, which is her line's own clock once
   * it is under way (so the looks keep to her words through a pause, when a part is spoken again, and through a stall), eased back to it
   * as play comes back; the door's leaves, shutting once she is clear of them, and the bar's murmur; and the controls the player's as her
   * line ends.
   */
  const stepOpening = (o: ColdOpening, dt: number, playing: boolean, stage: Stage, at: { x: number; z: number }): void => {
    if (playing) openT += dt;
    if (!lineSaid && openT >= o.lineAt) {
      lineSaid = true;
      voice.say("opening");
    }
    const line = voice.current();
    const lineOn = line !== null && line.id === "opening";
    // Her line over (or never in the build: the scene's own time).
    const lineDone = lineSaid && !lineOn && voice.has("opening");
    const sceneT = lineOn ? o.lineAt + line.time : lineDone ? Math.max(openT, o.handOver) : openT;
    const here = barExitAt(o.keys, sceneT);
    if (playing && !wasPlaying && lookNow !== null) {
      backFrom = lookNow;
      backLens = stage.lens ?? GAME_FOV;
      backT = 0;
    }
    wasPlaying = playing;
    let look = here.look;
    // The zoom on home, by the same clock as the looks.
    const zoom = o.zoom ?? null;
    let lens = zoom === null ? null : zoomLensAt(zoom, sceneT);
    if (backFrom !== null) {
      const u = Math.min(1, backT / RESUME_EASE);
      const e = u * u * (3 - 2 * u);
      look = { yaw: backFrom.yaw + Math.atan2(Math.sin(look.yaw - backFrom.yaw), Math.cos(look.yaw - backFrom.yaw)) * e, pitch: backFrom.pitch + (look.pitch - backFrom.pitch) * e };
      if (lens !== null && backLens !== null) lens = backLens + (lens - backLens) * e;
      if (playing) backT += dt;
      if (u >= 1) {
        backFrom = null;
        backLens = null;
      }
    }
    lookNow = look;
    if (zoom !== null) stage.lens = lens !== null && lens < GAME_FOV ? lens : null;
    walkTo = barExitAt(o.keys, sceneT + WALK_LEAD).pos;
    // The door: open until she stands clear of its sweep, then shut behind her.
    const d = o.door;
    if (shutting === null && doorClear(doorLeaves(d, DOOR_OPEN), at)) shutting = 0;
    else if (shutting !== null && playing) shutting += dt;
    const open = doorOpenAt(shutting);
    stage.doors = doorLeaves(d, open).map((l) => ({
      x: l.x + d.nx * DOOR_LEAF_OUT,
      y: d.y,
      z: l.z + d.nz * DOOR_LEAF_OUT,
      yaw: Math.atan2(-l.uz, l.ux),
      width: l.width,
      height: DOOR_LEAF_HEIGHT,
    }));
    // The bar's murmur through the open door, going as it shuts; and its shutting heard, once.
    if (!shut) {
      if (open > 0) host.ambient.indoor(playing ? (MURMUR_LEVEL * open) / DOOR_OPEN : 0, MURMUR_VOICES);
      else {
        shut = true;
        host.ambient.indoor(0, 0);
        host.ambient.door();
      }
    }
    if (sceneT >= o.handOver || lineDone) endOpening(stage);
  };
  /** A visit: the view turned to its head over its turn and her feet stopped for it, its voice to come as the turn reaches it. */
  const visitCame = (n: number, head: { x: number; y: number; z: number }, turn: number, current: LookTarget): void => {
    if (director !== null) endOpening(director.stage);
    const from = lookNow ?? current;
    // She holds her breath from now to her reaction's end, so the creature's voice and her reaction have their room.
    const turning = turn > 0 && Number.isFinite(turn);
    const wait = turning ? turn : BREATH_CATCH;
    sound?.coldHoldBreath(wait + FRAME_MAX + visitSeconds(n));
    if (turning) steer.turn(from, aimAt(eye, head), turn);
    // With no turn (calm, in the frame), the voice after she has caught her breath.
    due = { n, left: wait, reached: false };
  };
  /** The last's hold: after its turn, its head followed until the catch; with no turn under way, the look the player has, held. */
  const holdOn = (head: { x: number; y: number; z: number }, current: LookTarget): void => {
    holding = true;
    holdAt = playedT;
    if (steer.busy()) {
      steer.follow(() => aimAt(eye, head));
      return;
    }
    // No turn before it: held where it is (a follow with no look of its own would start on its target, a snap).
    const here = lookNow ?? current;
    const held = { yaw: here.yaw, pitch: here.pitch };
    steer.turn(held, held, 0);
    steer.follow(() => held);
  };
  /** The shake stepped by `dt` of play at the visit on the stage, its poses on the stage and its rattles heard where its joints are. */
  const twitchStep = (stage: Stage, dt: number, yaw: number): void => {
    // Calm or not as the scene was made, asked once (a scene that says nothing of its state is not).
    twitchCalm ??= (director?.state() ?? null)?.calm === true;
    const calm = twitchCalm;
    // Once the figure has left, or another stands in its place, nothing shakes until that one's voice (where its voice has come, from now).
    if (stage.creature !== twitchFigure) {
      twitchFigure = stage.creature;
      twitchOn = typeof stage.figure === "number" && stage.figure === voiced ? voiced : 0;
    }
    const tw = twitch.step(dt, twitchOn, calm);
    stage.joints = tw.angles;
    stage.shake = tw;
    const c = stage.creature;
    if (c === null || sound === null || !(stage.fade > 0)) return;
    const level = Math.min(1, stage.fade) * RATTLE_GAIN;
    for (let i = 0; i < tw.rattled.length; i++) {
      if (tw.rattleHeard[i] !== true) continue;
      const at = jointAt(tw.rattled[i]!, c);
      // At its own step of the shake's clock.
      const after = Math.max(0, RATTLE_LEAD - (tw.rattleAge[i] ?? 0));
      // Never two within `RATTLE_MIN_GAP`: on a long frame, those its clamp would bunch are dropped.
      if (playedT + after < rattleLast + RATTLE_MIN_GAP - 1e-9) continue;
      rattleLast = playedT + after;
      sound.coldSnap(level, bearingPan(at.x - eye.x, at.z - eye.z, yaw), after);
    }
  };
  /**
   * What sounds with visit `n`'s voices, at its loudest, until `until` seconds from now (the creature's line's end, or her reaction's): under
   * the last's hold the build's frames and the swell at its loudest by then (nothing of either voice sounds past the catch, which cuts
   * them); and the creature's rattle at its loudest, while it shakes (never under calm).
   */
  const reserveFor = (n: number, until: number): VoiceReserve => {
    const mix = sound?.coldMix() ?? COLD_MIX;
    const swell = holdAt === null ? 0 : SWELL_PEAK * swellLevel(Math.min(playedT - holdAt + until, (VISITS[VISITS.length - 1] as { seen: number }).seen), null, mix);
    // Under the last's hold the build plays: a frame's tear and crackle together, at most the burst's ceiling (from visit 6, whose voices
    // may still sound as the hold begins).
    const build = holdAt === null && n < VISITS.length - 1 ? 0 : dbGain(mix.burst);
    const rattle = twitchCalm === true ? 0 : RATTLE_SUM * dbGain(snapDb(n, mix));
    return { swell, build, rattle };
  };
  /** The distortion's gate: open while the figure on the stage is in the frame, shut `SEEN_LINGER` of play after it leaves it. */
  const gateStep = (stage: Stage, dt: number): void => {
    if (stage.creature !== null && stage.inView === true) gateLeft = SEEN_LINGER;
    else if (stage.creature === null) gateLeft = 0;
    else gateLeft = Math.max(0, gateLeft - dt);
    const open = gateLeft > 1e-9;
    if (open === gateOpen) return;
    gateOpen = open;
    scare?.gate(SEEN_GATE, open);
  };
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
    // No press is let through, and nobody pushes the player: the streets are empty. While the scene has her (the opening, a turn, the
    // last's hold), her look is the scene's and her feet are its: walked on the opening's script, or stopped.
    command: (sample, me) => {
      const out = { ...sample, buttons: sample.buttons & ~PRESSES };
      if (left) return out;
      if (lookNow !== null) {
        out.yaw = lookNow.yaw;
        out.pitch = lookNow.pitch;
      }
      if (!feetHeld()) return out;
      out.buttons &= ~(MoveButton.Jump | MoveButton.Sprint);
      out.moveX = 0;
      out.moveZ = 0;
      if (walkTo !== null && me !== undefined) {
        // Toward where the script has her a moment on, in the command's own frame (the engine's `wishDirection` turned back).
        const dx = walkTo.x - me.pos.x;
        const dz = walkTo.z - me.pos.z;
        const d = Math.hypot(dx, dz);
        if (d > 0.02) {
          const k = Math.min(1, (d * WALK_GAIN) / WALK_SPEED) / d;
          const c = Math.cos(out.yaw);
          const sn = Math.sin(out.yaw);
          out.moveX = (dx * c - dz * sn) * k;
          out.moveZ = (dx * sn + dz * c) * k;
        }
      }
      return out;
    },
    beforeSync(world, state, localId, dt) {
      base.beforeSync(world, state, localId, dt);
      framed = true;
      frameDt = Math.min(dt, FRAME_MAX);
      wholeDt = dt > 0 ? dt : 0;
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
        if (opening === undefined) {
          opening = scene.opening?.() ?? null;
          opened = opening === null;
        }
        const playing = played();
        const dt = frameDt;
        if (playing) playedT += dt;
        // Her voice on its own clock, by the frame's whole time: it plays on through a stall.
        voice.step(wholeDt, playing);
        // The voice, on the frame the look that reached the head is drawn: what is under way cut first, then the creature's line, then her
        // reaction as its line ends.
        if (due !== null && due.reached && playing) {
          const n = due.n;
          due = null;
          voice.cut();
          hear({ kind: "voice", n });
          voiced = n;
          // The visit shakes from its voice, when the view reaches its head (the figure on the stage, where the stage says, its own).
          const on = director.stage.figure;
          if (on === undefined || on === n) twitchOn = n;
          const theirs = (creatureTable()[n - 1] ?? { seconds: 0 }).seconds;
          voice.visit(n, {
            creature: (peak) => voiceLevel(n, peak, sound?.coldMix() ?? COLD_MIX, reserveFor(n, theirs)),
            // As its line ends; or over it (visits 5 to 7), the creature's line brought down for her where both would not fit.
            her: (peak, _lead, over) => {
              const mix = sound?.coldMix() ?? COLD_MIX;
              const reserve = reserveFor(n, visitSeconds(n));
              return over === null ? { level: herLevel(n, peak, mix, { ...reserve, voiceAfter: 0 }) } : overLevels(n, peak, over, mix, reserve);
            },
          });
        }
        // Time counts only while the player plays: not under the opening's cover, not paused.
        const view = cameraView(host.renderer, host.canvas);
        player = { x: self.pos.x, y: self.pos.y, z: self.pos.z, yaw: self.yaw };
        eye = view.eye;
        if (!opened) stepOpening(opening as ColdOpening, dt, playing, director.stage, self.pos);
        else if (widenFrom !== null) {
          // The zoom widened back to the game's lens as the controls are hers, over played time.
          if (playing) widenT += dt;
          const lens = widenLensAt(widenFrom, widenT);
          director.stage.lens = lens < GAME_FOV ? lens : null;
          if (lens >= GAME_FOV) widenFrom = null;
        }
        const beats = director.step({ dt, playing, x: self.pos.x, z: self.pos.z, yaw: self.yaw, view });
        for (const beat of beats) {
          if (beat.kind === "lull") {
            scare?.anchor("lull");
            // The swell under the build, where the scare plays its full variant (read as the build starts).
            if (scare?.calm === false) sound?.coldSwell();
          }
          hear(beat);
          if (beat.kind === "visit") {
            // The game's picture asked for from the visit's coming (its turn's start), so a fresh frame is in as its figure comes in view.
            scare?.prime?.();
            // A visit come: its distortion anchored (the last's comes with its hold); the figure on the stage keeps its shake and its smoke
            // until it goes (where the stage does not say which it is, the smoke at the visit come).
            // Where the stage does not say which figure stands, the distortion is anchored as the visit comes, and the smoke at it.
            if (director.stage.figure === undefined) {
              if (beat.n < VISITS.length && beat.n > anchored) {
                anchored = beat.n;
                scare?.anchor(`visit${beat.n}`);
              }
              smokeVisit = beat.n;
            }
            visitCame(beat.n, beat.head, beat.turn, { yaw: self.yaw, pitch: self.pitch });
          } else if (beat.kind === "hold") {
            holdOn(beat.head, { yaw: self.yaw, pitch: self.pitch });
            // The finale's build, as the old lull began it: the scare's first section and the swell under it, and the lull heard.
            scare?.anchor("lull");
            if (scare?.calm === false) sound?.coldSwell();
            hear({ kind: "lull" });
          }
          else if (beat.kind === "catch") {
            // Her scream is cut by the finale, and the distortion ends: from the catch on, the finale as it was. The gate is shut though
            // it never opened (the last out of the frame), so the picture's frames asked for from the visit's coming stop here too.
            voice.end();
            gateOpen = false;
            scare?.gate(SEEN_GATE, false);
            caught.begin();
            // The shake settles: stepped once more below with no visit, every part at rest and nothing kept for the smear.
            twitchOn = 0;
            // The bright swell from the catch to the silence, where the scare plays its full variant (read as its first section starts:
            // the lull, or the catch's expectation of the sting just now).
            if (scare?.calm === false) sound?.coldZip();
          }
        }
        // The smoke at the size of the figure on the stage, and its distortion anchored as it is stood (the last's comes with its hold);
        // the distortion's gate by whether it is in the frame.
        const stood = director.stage.figure;
        if (typeof stood === "number") {
          smokeVisit = stood;
          if (stood < VISITS.length && stood > anchored && !caught.begun) {
            anchored = stood;
            scare?.anchor(`visit${stood}`);
          }
        }
        if (!caught.begun) gateStep(director.stage, playing ? dt : 0);
        // The shake after the beats: a visit stood in this frame has put its predecessor's shake away first.
        twitchStep(director.stage, playing ? dt : 0, self.yaw);
        // The smoke by played time, calm as the shake is (read in it).
        director.stage.smoke ??= { visit: smokeVisit, clock: 0 };
        stepSmoke(director.stage.smoke, playing ? dt : 0, smokeVisit, twitchCalm === true);
        if (opened && !caught.begun) {
          const was = lookNow;
          lookNow = steer.step(dt, playing);
          // The view handed back: from the look the scene left, written once more, so nothing moved meanwhile is kept.
          if (lookNow === null && was !== null) host.input.setLook(was.yaw, was.pitch);
        }
        // The turn's time spent: the view is on the head in this frame's look, and the voice comes with the next frame.
        if (due !== null && playing && !caught.begun) {
          due.left -= dt;
          if (due.left <= 1e-9) due.reached = true;
        }
        if (lookNow !== null) host.input.setLook(lookNow.yaw, lookNow.pitch);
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
        const line = nextLine(director?.state() ?? null, caught.begun);
        director?.next();
        host.hud.flash(line, FLASH_MS);
        return true;
      }
      const state = director?.state() ?? null;
      console.info("coldstate", JSON.stringify(state));
      host.hud.flash(sceneLine(state, caught.begun), FLASH_MS);
      return true;
    },
    dispose() {
      unhook();
      loading.abort();
      voice.end();
      // Nothing of the opening left on the game's stage for a session after this one.
      if (director !== null) {
        director.stage.doors = null;
        director.stage.lens = null;
      }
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
