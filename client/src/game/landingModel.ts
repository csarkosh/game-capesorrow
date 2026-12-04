import { settingsModel, type SettingsInput, type SettingsView } from "@csarkosh/engine/game/settings";
import { tr } from "../i18n/tr.js";
import { WALK_MODES } from "../game.js";
import { CREDITS, FLASHING_CALM, FLASHING_DEVICE, FLASHING_HEAD, FLASHING_LINE, LOADING, NEW_GAME, NEW_GAME_ASK, NEW_GAME_NO, NEW_GAME_YES, REPLAY_OPENING, REPLAY_OPENING_QUEUED, RESUME, SAVE_STALE, SETTINGS, WAITING_FOR_HOST } from "./words.js";
import type { SaveVerdict } from "./save/saveData.js";

export type LandingInput = {
  /** In a lobby someone else hosts. Followers do not start games; the host's navigation carries them. */
  follower?: boolean;
  /** New Game was pressed and the world is about to build: the button says so and takes no second press. */
  launching?: boolean;
  /** The game the browser keeps (`save/saveData.ts`): none, one to resume, or one from another build of the town. None when absent. */
  save?: SaveVerdict;
  /** Resume was pressed and its world is about to build. */
  resuming?: boolean;
  /** New Game was pressed over a game that can be resumed: the page asks before it is replaced. */
  confirming?: boolean;
  /** Playing without the flashing (`flashing.ts`): the player's choice, and whether the device asks for reduced motion. */
  calmFlashing?: { chosen: boolean; device: boolean };
  /** The graphics setting for the Settings panel: the player's choice, Auto's pick once the GPU's signals are in, `?tier=`, and
   * whether the browser keeps the choice. Auto, with nothing known, when absent. */
  /** The cold open's row in Settings: "seen" where it has been seen and may be played again, "queued" once pressed (the next Play plays it), absent where
   * there is nothing to replay (a first-timer cannot skip it) and in a party (which never plays it: the page leaves it out for a host as well). */
  opening?: "seen" | "queued";
  quality?: Omit<SettingsInput, "context" | "running" | "selectionTier" | "applying" | "error">;
};

/** Which panel is showing. The route decides; see the engine's shell. */
export type LandingPanel = "home" | "settings" | "credits";

const LANDING_PANELS: readonly LandingPanel[] = ["home", "settings", "credits"];

/**
 * What moving between panels does to the keyboard, as data. Every panel but the one showing is
 * inert: the panels are only slid and faded out of sight, and without this Tab and a screen reader
 * still reached them, where Settings' choices would change the setting unseen. Focus goes into a
 * panel as it opens and back to its entry on the home panel as it closes; a page load (`previous`
 * null) moves nothing.
 */
export function landingPanelFocus(
  previous: LandingPanel | null,
  next: LandingPanel,
): { inert: LandingPanel[]; focus: { into: LandingPanel } | { entry: LandingPanel } | null } {
  const inert = LANDING_PANELS.filter((panel) => panel !== next);
  if (previous === null || previous === next) return { inert, focus: null };
  if (next !== "home") return { inert, focus: { into: next } };
  return { inert, focus: { entry: previous } };
}

export type LandingView = {
  /** Resume, first, where the browser keeps a game that can be resumed and the player is not a follower. `busy` while its world loads. */
  resume?: { label: string; busy?: boolean };
  /** New Game, where the player is not a follower: the primary action where there is nothing to resume, the second where there is
   * (`second`). `busy` while the world it started is loading: disabled, with a label that says so, because the build that follows blocks
   * the page for a second or more and a button that changed nothing reads as a missed tap. Absent while Resume loads. */
  play?: { label: string; busy?: boolean; second?: boolean };
  /** The one line that says why a kept game cannot be resumed. */
  stale?: string;
  /** The question New Game asks over a game that can be resumed, in the buttons' place. */
  confirm?: { question: string; yes: string; no: string };
  /** A follower's line, in Play's place. */
  waiting?: string;
  /** Always present, for a follower too: the setting is the player's own. */
  settings: { label: string };
  /** Always present: the credit the licences ask for has to be reachable from every build. */
  credits: { label: string };
  /** The Settings panel's row that plays the opening on the next Play, with the line under it once it is set; absent where it is not offered. */
  replay?: { label: string; line?: string };
  /** The Settings panel's content. */
  settingsPage: SettingsView;
  /** The warning of flashing images, above Play on every visit: with the choice of the calm version, or the line that says the device already has it. */
  flashing: { head: string; line: string; choice?: { label: string; on: boolean }; device?: string };
};

/**
 * What the title page shows, as data. The client has no DOM tests, so every decision (what stands
 * in Play's place for a follower, what each line says) is made here where vitest can reach it, and `renderLanding` only
 * paints the result.
 */
export function landingModel(input: LandingInput): LandingView {
  const quality = input.quality ?? { choice: "auto", auto: null, override: null, stored: true, modes: WALK_MODES };
  const view: LandingView = {
    settings: { label: tr(SETTINGS) },
    credits: { label: tr(CREDITS) },
    settingsPage: settingsModel({ context: "title", ...quality }),
    flashing: {
      head: tr(FLASHING_HEAD),
      line: tr(FLASHING_LINE),
      ...(input.calmFlashing?.device === true ? { device: tr(FLASHING_DEVICE) } : { choice: { label: tr(FLASHING_CALM), on: input.calmFlashing?.chosen === true } }),
    },
  };
  if (input.opening !== undefined && !input.follower) {
    view.replay = input.opening === "queued" ? { label: tr(REPLAY_OPENING), line: tr(REPLAY_OPENING_QUEUED) } : { label: tr(REPLAY_OPENING) };
  }
  if (input.follower) {
    view.waiting = tr(WAITING_FOR_HOST);
    return view;
  }
  const save = input.save ?? "none";
  if (save === "stale") view.stale = tr(SAVE_STALE);
  if (input.resuming) {
    view.resume = { label: tr(LOADING), busy: true };
    return view;
  }
  if (input.launching) {
    view.play = { label: tr(LOADING), busy: true };
    return view;
  }
  if (save === "resume" && input.confirming) {
    view.confirm = { question: tr(NEW_GAME_ASK), yes: tr(NEW_GAME_YES), no: tr(NEW_GAME_NO) };
    return view;
  }
  if (save === "resume") {
    view.resume = { label: tr(RESUME) };
    view.play = { label: tr(NEW_GAME), second: true };
  } else view.play = { label: tr(NEW_GAME) };
  return view;
}
