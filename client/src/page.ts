/**
 * Port Ashton as the page's shell is handed it (`pageGame.ts`): its definition on a page, and its
 * own of the page: a title page with Play, Settings and Credits, and the opening Play starts
 * (`game/opening/opening.ts`), which carries the title film into the game under a readout of the load.
 */
import { tr } from "./i18n/tr.js";
import { registerGameWorker } from "@csarkosh/engine/game/gameWorkerLink";
import { loadManifestUrl, readLoadManifest } from "@csarkosh/engine/game/loadManifest";
import { modelUrl } from "@csarkosh/engine/game/assetUrls";
import { afterNextPaint } from "@csarkosh/engine/game/paint";
import { isMode, createModeKeeper } from "@csarkosh/engine/game/modeList";
import { readMuted } from "@csarkosh/engine/game/muteButton";
import type { LandingShell, PageGame, PageHost, PageSide } from "@csarkosh/engine/game/pageGame";
import { navigateToGame, parseRoute, type Route } from "@csarkosh/engine/game/router";
import { worldInputs } from "@csarkosh/engine/game/worldInputs";
import { pageStorage, parseTierOverride } from "@csarkosh/engine/game/tierChoice";
import { createTitleLoop, titleLoopEnv, type TitleLoop } from "@csarkosh/engine/game/titleLoop";
import { slowConnection } from "@csarkosh/engine/game/titleLoopModel";
import type { AmbientAudio } from "@csarkosh/engine/game/ambientAudio";
import type { GameSoundApi } from "./game/sound.js";
import { EMPTY_GAME, WALK_MODES, type WalkClient, type WalkHost, type WalkRenderer } from "./game.js";
import { creditsEntries } from "./game/credits.js";
import { createColdChrome } from "./game/coldOpen/coldChrome.js";
import { createColdOpen, type ColdOpen } from "./game/coldOpen/coldOpen.js";
import { createColdPageAudio } from "./game/coldOpen/coldPageAudio.js";
import { makeColdScare } from "./game/coldOpen/coldScare.js";
import { prefersReducedMotion } from "./game/coldOpen/coldCatch.js";
import { COLD_LOOKS, coldOpenGame } from "./game/coldOpen/coldGame.js";
import { answerColdOpen, coldSkipAsked } from "./game/coldOpen/coldOpenCommand.js";
import { createHandOff } from "./game/coldOpen/handOff.js";
import { createSeenFlag } from "./game/coldOpen/seenFlag.js";
import { createTitleCard } from "./game/coldOpen/titleCard.js";
import { driveInFor, driveInGame } from "./game/driveIn/driveInGame.js";
import { driveBed } from "./game/driveIn/driveMusic.js";
import { filmTurn } from "./game/filmTurn.js";
import { flashChoice } from "./game/flashing.js";
import { renderLanding, type LandingHandle, type LandingPanel } from "./game/landing.js";
import { titleStillUrl, titleVideoUrl } from "./game/titleAssets.js";
import { landingModel, type LandingInput } from "./game/landingModel.js";
import { createFootage, openingFootageUrls, type Footage } from "./game/opening/footage.js";
import { createOpening, domPointer, pageResources, startLoadCheck, type LoadCheck, type PortAshtonOpening, type ResourceFeed } from "./game/opening/opening.js";
import { OPENING_WORDS } from "./game/opening/openingWords.js";
import { playSound } from "./game/playSound.js";
import { AWAY, CARD } from "./game/town/away.js";
import { modelsAhead } from "./game/town/modelsAhead.js";
import { PERSON_MODELS } from "./game/town/people.js";
import { CAR_MODEL } from "./game/car/carParts.js";
import { createStatusLine, type WalkHud } from "./hud.js";
import { PORTASHTON_IDENTITY } from "./identity.js";
import { WALK_PROTOCOL } from "./net.js";
import type { WorldStart } from "./worldStart.js";
import { WORLD_WORKERS } from "./worldWorkers.js";
import { createWalkWorld, type WalkState, type WalkWorld, type Walker } from "./sim.js";
import { PORTASHTON_LOOK } from "./look.js";
import { clearSave, readSave, saveVerdict, type SaveVerdict } from "./game/save/saveData.js";
import { currentStamp, SAVE_PREFIX, saveStore } from "./game/save/saveSide.js";

/** The cold open as the page holds it (`game/coldOpen/coldOpen.ts`): which game the shell's next launch is of. Made with the page's own side. */
let coldOpen: ColdOpen<typeof EMPTY_GAME> | null = null;

/** The drive in's game (`game/driveIn/driveInGame.ts`), whose session starts away from the town. Made with the page's own side. */
let driveGame: typeof EMPTY_GAME | null = null;

/** The seed of the world the page's address names, by the engine's own rule, or null where it is no session's. */
function worldSeedHere(): number | null {
  const route = parseRoute(location.pathname);
  return route.kind === "game" ? worldInputs(route.token, location.search).seed : null;
}

/** Where the session being launched starts, for the world's worker (`worldStart.ts`): null for every one that starts in the town. */
function startAway(): WorldStart | null {
  const game = PORTASHTON_PAGE.game;
  if (game !== driveGame) return null;
  const seed = worldSeedHere();
  return seed === null ? null : game.startOf(seed);
}

/** The game's address rendered again, as the router renders a route (the shell listens for `popstate`): the session goes and the next is launched. */
function renderAgain(): void {
  window.dispatchEvent(new PopStateEvent("popstate"));
}

/** Port Ashton's own of the page: made once by the shell, called at the page's own points. */
export function createPortAshtonPage(h: PageHost): PageSide {
  let landing: LandingHandle | null = null;
  /** The film behind the title page, made with the page and handed to the opening at Play. */
  let titleLoop: TitleLoop | null = null;
  /** The load list and the game's service worker, and the page's record of what it fetched: started once, as the first page loads. */
  let loadCheck: LoadCheck | null = null;
  let resources: ResourceFeed | null = null;
  /** The opening's footage, made with the title page so it is fetched before Play; and the opening Play started. */
  let footage: Footage | null = null;
  let opening: PortAshtonOpening | null = null;
  /** Whether the opening has been handed to its session (`openingFor`): then it carries no page change, and a new session gets a new one. */
  let handed = false;
  /** New Game's question is up (over a game that can be resumed); Resume was pressed and its world is about to build. */
  let confirming = false;
  let resuming = false;
  /** The build's base, which the worker is scoped to and the load list's names are under. */
  const base = import.meta.env.BASE_URL;
  // The mode (`WALK_MODES`), kept the same way as the graphics choice.
  const modeChoice = createModeKeeper(WALK_MODES, pageStorage);
  const currentMode = (): string => modeChoice.mode();
  const saveMode = (mode: string): void => {
    modeChoice.save(mode);
    h.telemetry.event("settings", { mode });
  };

  /** What the title page shows of the shell as it stands now: a follower waits for the host, and Play says so while it loads. */
  // The cold open's audio that outlives its session: the title card's music, and a recording's stream (`coldPageAudio.ts`). It reads the
  // page's mute where the shell keeps it, while the music plays.
  const coldAudio = createColdPageAudio({ muted: () => readMuted(pageStorage()) });
  // The session after the cold open's card: the same town, from the highway, with a scene that begins on the card's cut. Each session's scene gives
  // its own `begin` as it is made, and the latest is the one the cut is for: one whose session has gone does nothing.
  const noDrive = (): void => undefined;
  let beginDrive = noDrive;
  const drive = driveInGame({
    onCut: (begin) => {
      beginDrive = begin;
    },
    reducedMotion: prefersReducedMotion,
    party: () => h.lobby !== null,
  });
  driveGame = drive;
  /**
   * The cold open has its own files: the car's and the people's are fetched for the session after it, with any of the vehicles' the cold open's
   * own town could not load (it has the rest). Not where that session will not be the drive in, nor on a connection not to spend on it.
   */
  const fetchDriveModels = (): void => {
    const connection = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
    if (slowConnection({ saveData: connection?.saveData === true, effectiveType: connection?.effectiveType ?? null })) return;
    if (h.lobby !== null || driveInFor(worldSeedHere(), drive, EMPTY_GAME) !== drive) return;
    modelsAhead.queue([CAR_MODEL, ...PERSON_MODELS].map((id) => modelUrl(`models/${id}.glb`)).concat(modelsAhead.missed()));
  };
  /** A slice of the drive in's music, in a spare frame of the cold open, where the session to come is the drive in: whether there is more. */
  const makeDriveMusic = (): boolean => h.lobby === null && driveInFor(worldSeedHere(), drive, EMPTY_GAME) === drive && driveBed.step();
  // The cold open: on a device's first Play, alone, the session is the cold open's; its end hands the page to the detective's.
  const cold = createColdOpen({
    flag: createSeenFlag(pageStorage()),
    // The scare is made, and its clip fetched, only as a cold open's session starts: the same under every look.
    // And from then on the page's presses make the context of the session after it, whose sound comes on at the card's cut with no press.
    cold: (hooks, look) =>
      coldOpenGame(
        {
          ...hooks,
          started: () => {
            hooks.started();
            playSound.ahead();
            // Whether the session after this one has a run is worked out here, under the opening, as this session is being made: it takes a long
            // frame the first time, and is kept. `fetchDriveModels` asks it in the scene, and the launch under the card again.
            driveInFor(worldSeedHere(), drive, EMPTY_GAME);
          },
          // The file being fetched ahead and the music made so far are the drive in's, where that is the session to come, and no one's otherwise.
          stopped: () => {
            hooks.stopped();
            if (PORTASHTON_PAGE.game === drive) return modelsAhead.rest();
            modelsAhead.stop();
            driveBed.drop();
          },
        },
        coldAudio, look === undefined ? undefined : COLD_LOOKS[look], makeColdScare, fetchDriveModels, makeDriveMusic,
      ),
    detective: EMPTY_GAME,
    // Read at that launch, when the address names the world: the one place a world with no road for the scene gets the detective's game, whole.
    get driveIn() {
      return driveInFor(worldSeedHere(), drive, EMPTY_GAME);
    },
    party: () => h.lobby !== null,
    // The title page's address as Play is pressed, under the debug words' rule (a development build, or `debug` in the script).
    skip: () => coldSkipAsked(location.search, import.meta.env.DEV),
    chrome: createColdChrome(),
    // The session there was has gone, and its scene's `begin` with it.
    over: () => {
      beginDrive = noDrive;
    },
    handOff: (ended) => {
      const handOff = createHandOff({
        card: createTitleCard(document.body),
        pointer: domPointer(document),
        ended,
        // The card's music: on its first frame, scaled to silence from its cut on its own clock, and gone with it by every way out.
        music: { play: () => coldAudio.playCard(), stop: () => coldAudio.stopCard() },
        sound: playSound,
        cut: () => {
          const begin = beginDrive;
          beginDrive = noDrive;
          begin();
        },
        // What the town of a session on the highway says of itself, and the same session as the detective's where it could not be made.
        away: () => (PORTASHTON_PAGE.game === driveGame ? AWAY : null),
        timeUp: () => {
          CARD.up = true;
        },
        townFailed: () => cold.ordinary(),
      });
      const failed = handOff.failed;
      handOff.failed = () => {
        beginDrive = noDrive;
        driveBed.drop();
        failed();
      };
      return handOff;
    },
    bare: () => playSound.onAtFirstFrame(),
    restart: renderAgain,
    later: afterNextPaint,
  });
  // The title page, or a visitor turned away: the music made so far was for a session that is not to come.
  const left = cold.left;
  cold.left = () => {
    left();
    driveBed.drop();
  };
  coldOpen = cold;
  answerColdOpen((look) => cold.replay(look));

  function landingInput(): LandingInput {
    return {
      follower: h.lobby !== null && h.lobby.state.role === "client",
      launching: h.launching,
      save: keptGame(),
      confirming,
      resuming,
      // The Settings row that plays the opening again: where it has been seen, and never in a party (`coldOpen.ts`).
      ...(cold.offer() === null ? {} : { opening: cold.offer()! }),
      calmFlashing: { chosen: flashChoice.chosen(), device: flashChoice.device() },
      quality: {
        choice: h.currentChoice(),
        auto: h.autoSummary(),
        override: parseTierOverride(location.search),
        stored: h.choiceStored(),
        notice: h.choiceNotice ?? undefined,
        mode: currentMode(),
        modes: WALK_MODES,
      },
    };
  }

  /** What the title page offers for the game the browser keeps (`game/save/`): read each time the page is painted, since a session writes it as it ends. */
  function keptGame(): SaveVerdict {
    return saveVerdict(readSave(saveStore(), SAVE_PREFIX), currentStamp());
  }

  /** New Game, for real: the kept game goes (the new one is written from its first seconds) and the shell starts a fresh world. */
  function startNew(shell: LandingShell): void {
    confirming = false;
    clearSave(saveStore(), SAVE_PREFIX);
    shell.play();
  }

  /** Play's own start, inside its press: the sound (only a press may start it) and the opening the title film hands its frame to. */
  function startOpening(sound: boolean): void {
    // The cold open's session has its own bus and would take none of this one, which would play on under the scene: none is made for
    // it, and one an earlier press left goes.
    if (sound) playSound.pressed(readMuted(pageStorage()), PORTASHTON_LOOK.weather!);
    else playSound.drop();
    const from = titleLoop?.handOver() ?? null;
    opening?.end();
    opening = makeOpening();
    handed = false;
    opening.play(from);
  }

  /** Resume: the kept game's world, at its own address, where the session puts the player back (`game/save/saveSide.ts`). As the shell's Play
   * does, the button says Loading… first and the build starts once that has painted. */
  function resume(): void {
    if (resuming || h.launching) return;
    const save = readSave(saveStore(), SAVE_PREFIX);
    if (save === null || saveVerdict(save, currentStamp()) !== "resume") {
      repaintLanding();
      return;
    }
    resuming = true;
    h.telemetry.event("play", { party: h.lobby === null ? 1 : h.lobby.state.members.length, resume: 1 });
    // Resume never plays the cold open: the shell's next launch is the detective's, since nothing here asked for the scene.
    startOpening(true);
    repaintLanding();
    requestAnimationFrame(() =>
      setTimeout(() => {
        navigateToGame(save.token);
      }, 0),
    );
  }

  /** Reads the load list, then registers the worker unless the list retires it (`startLoadCheck`). */
  function check(): LoadCheck {
    resources ??= pageResources();
    loadCheck ??= startLoadCheck({
      manifestUrl: () => loadManifestUrl(document),
      read: (url) => readLoadManifest(url),
      register: () => registerGameWorker(base),
    });
    return loadCheck;
  }

  /** Whether this visitor gets the still in place of moving footage, as the title film decides it (`titleLoopEnv`). */
  function stillOnly(): boolean {
    try {
      const env = titleLoopEnv();
      return env.reducedMotion || slowConnection(env);
    } catch {
      return false;
    }
  }

  /** The opening, mounted over the page: in the document's body, so the shell's emptying of its container never takes it (or its playing film) out of the page. */
  function makeOpening(): PortAshtonOpening {
    // The footage the title page fetched for Play; a session no Play on this page started (a game's own address, a
    // follower's invite, a second session) never had a title page up, so it fetches its own now, or the opening would
    // stand on black with nothing to play.
    const still = stillOnly();
    footage ??= createFootage(openingFootageUrls(), still);
    // The load's footage turns slowly, from level (`filmTurn.ts`); the title page's film does not.
    filmTurn.begin();
    const made = createOpening(document.body, {
      words: { ...OPENING_WORDS, downloadLabel: tr(OPENING_WORDS.downloadLabel), waiting: tr(OPENING_WORDS.waiting) },
      check: check(),
      footage,
      stillOnly: still,
      base,
      page: location.href,
      storage: pageStorage(),
      resources: resources ?? pageResources(),
      pointer: domPointer(document),
      now: () => performance.now(),
      // Ended by any road: the page lets go of it, and of the media it held.
      ended: () => {
        if (opening !== made) return;
        opening = null;
        filmTurn.end();
      },
    });
    // The footage is the opening's now: the next title page makes its own.
    footage = null;
    // A start that fails leaves no session to take Play's sound.
    const failed = made.failed;
    made.failed = () => {
      playSound.drop();
      failed();
    };
    return made;
  }

  function repaintLanding(): void {
    landing?.setView(landingModel(landingInput()));
  }

  /** The panel an address shows: Settings and Credits have their own, and every other address is the home panel (there is no Downloads panel). */
  function panelFor(route: Route): LandingPanel {
    if (route.kind === "credits") return "credits";
    if (route.kind === "settings") return "settings";
    return "home";
  }

  return {
    showLanding(container: HTMLDivElement, route, shell: LandingShell) {
      // Back on the title page during a load: the opening it started goes with the session.
      opening?.end();
      opening = null;
      cold.left();
      // Play's sound, where no session took it.
      playSound.drop();
      // A title page shown again asks nothing and loads nothing yet.
      confirming = false;
      resuming = false;
      // The still goes in first so the page paints above it; the film behind it fetches nothing
      // until the page has loaded, and never on save-data, a slow connection or reduced motion.
      titleLoop = createTitleLoop(container, titleStillUrl(), titleVideoUrl(), titleLoopEnv());
      // What the opening needs before Play: the load list and the worker, and its footage, fetched once the page has loaded.
      check();
      footage?.stop();
      footage = createFootage(openingFootageUrls(), stillOnly());
      const handle = renderLanding(
        container,
        landingModel(landingInput()),
        {
          // New Game asks once where it would replace a game that can be resumed.
          onCreate: () => {
            if (keptGame() === "resume" && !confirming) {
              confirming = true;
              repaintLanding();
            } else startNew(shell);
          },
          onResume: resume,
          onConfirmNew: () => startNew(shell),
          onCancelNew: () => {
            confirming = false;
            repaintLanding();
          },
          onReplay: () => {
            cold.again();
            repaintLanding();
          },
          onCalmFlashing: (on) => {
            flashChoice.choose(on);
            repaintLanding();
          },
          onSettings: () => shell.toPanel("settings"),
          onChooseTier: (choice) => {
            shell.chooseTier(choice);
            repaintLanding();
          },
          onChooseMode: (mode) => {
            // A value that is not one of the game's modes is ignored.
            if (!isMode(WALK_MODES, mode)) return;
            saveMode(mode);
            repaintLanding();
          },
          onCredits: () => shell.toPanel("credits"),
          onBack: shell.back,
        },
        panelFor(route),
      );
      landing = handle;
      return {
        dispose: () => {
          titleLoop?.dispose();
          titleLoop = null;
          handle.dispose();
        },
      };
    },
    landingUp: () => landing !== null,
    // A panel's address, with the title page already up: the panel slides in or out, and the browser's Back closes it.
    showPanel(route) {
      landing?.setPanel(panelFor(route));
    },
    repaint: repaintLanding,
    left() {
      landing = null;
    },
    // Play was pressed, inside its click: the title film hands its frame to the opening, which takes the mouse and
    // carries the page into the game.
    played() {
      // Only inside the press may a browser let sound start; a press that starts the cold open makes none.
      startOpening(!cold.played());
    },
    // From Play to the session it starts, and no further: a change of page after that (Back to the title) goes behind the veil.
    carriesToGame: () => opening !== null && opening.live() && !handed,
    // The opening is in the document's body, out of the container the shell empties.
    keepOpening: () => undefined,
    // The opening Play started, handed to its session once. Any other session (a follower, a game's own address, a
    // second start while one opening still plays) gets one of its own, with its own plan and counts, which asks for the
    // mouse at its first click.
    openingFor() {
      const handOff = cold.opening();
      if (handOff !== null) opening?.end();
      if (handOff !== null) return handOff;
      if (opening !== null && opening.live() && !handed) {
        handed = true;
        return opening;
      }
      opening?.end();
      const fresh = makeOpening();
      opening = fresh;
      handed = true;
      fresh.play(null, false);
      return fresh;
    },
    muteChanged: () => playSound.muted(readMuted(pageStorage())),
    // A visitor turned away is shown the engine's page; the landing page held goes first.
    turnedAway() {
      cold.left();
      landing = null;
      playSound.drop();
      titleLoop?.stop();
      opening?.end();
      opening = null;
      footage?.stop();
      footage = null;
      resuming = false;
    },
    mode: currentMode,
    saveMode(next) {
      if (isMode(WALK_MODES, next)) saveMode(next);
    },
  };
}

export const PORTASHTON_PAGE: PageGame<WalkWorld, WalkState, Walker, WalkRenderer, AmbientAudio & GameSoundApi, WalkHud, WalkHost, WalkClient> = {
  /** Read by the shell at each launch: the cold open's game at a device's first Play, the drive in's at the launch under its card, else the detective's (`game/coldOpen/coldOpen.ts`). */
  get game() {
    return coldOpen?.game() ?? EMPTY_GAME;
  },
  side: createPortAshtonPage,
  identity: PORTASHTON_IDENTITY,
  /** The page for those turned away stands on no still (the title page has none), and credits the same works the Credits screen does. */
  away: { still: () => null, credits: creditsEntries },
  protocol: WALK_PROTOCOL,
  statusLine: createStatusLine,
  /** The world workers (`worldWorkers.ts`): shared with the title film, which has no page. */
  ...WORLD_WORKERS,
  /** Told where the session starts, where that is not the town. */
  worldWorker: () => WORLD_WORKERS.worldWorker(startAway()),
  /** No scene is staged yet: a scene's address draws nothing. */
  scene: () => ({ dispose: () => undefined }),
  /** What the tier check draws as it measures the renderer: the yard with nobody in it. */
  probeState: (_level, _seed, forest) => createWalkWorld(forest, false).state,
};
