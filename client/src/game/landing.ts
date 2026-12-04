/** The title page, in Day Hike's visual language: the same dark ground, type and button slabs. */
import { TITLE_CREAM, TITLE_RED } from "./titleColours.js";

export { TITLE_CREAM, TITLE_RED };

/** The warning's amber: a caution sign's, which the title page uses for nothing else. */
export const WARNING_AMBER = "#e2ac45";
/** The amber of the warning's edge line, let through to the film. */
export const WARNING_LINE = "rgba(226, 172, 69, 0.55)";

/** The page's stylesheet, exported so a test can read it without a DOM. */
export const LANDING_STYLE = `
  .landing {
    /* The positioning context for the panels below; they carry the layout and the scrolling,
       because each panel is the box that holds the content a short viewport has to scroll. */
    position: relative; height: 100%;
    /* A soft vignette over the still and the film behind it (and over the flat #101014 where there
       is none), darkening towards the edges so the buttons keep their contrast over a bright frame. */
    z-index: 1;
    background: radial-gradient(
      ellipse at center,
      rgba(16, 16, 20, 0.35) 0%,
      rgba(16, 16, 20, 0.78) 100%
    );
    font-family: ui-monospace, monospace; color: #fff;

    /* The title's cream, which every control on this screen is drawn in. */
    --btn-sheen: linear-gradient(rgba(245, 238, 221, 0.16), rgba(237, 228, 204, 0));
    --btn-fill: rgba(237, 228, 204, 0.10);
    --btn-fill-lit: rgba(241, 233, 212, 0.20);
    --btn-fill-hit: rgba(246, 240, 225, 0.32);
    --btn-edge: rgba(237, 228, 204, 0.30);
    --btn-edge-lit: rgba(241, 233, 212, 0.58);
    --btn-rim: inset 0 1px 0 rgba(245, 238, 221, 0.30);
    --btn-bloom: rgba(237, 228, 204, 0.24);
    /* The filled slab every button is: the title's cream itself, lighter under the pointer and the press. */
    --btn-solid: rgb(237, 228, 204);
    --btn-solid-lit: rgb(246, 239, 221);
    --btn-solid-hit: rgb(251, 247, 236);
    /* The dark slab the secondary buttons are: Play's label colour, lifted a step under the pointer and the press. */
    --btn-dark: rgb(12, 15, 17);
    --btn-dark-lit: rgb(30, 31, 32);
    --btn-dark-hit: rgb(44, 44, 42);
  }
  /* The film and its still cover the page behind the title, centred and cropped, never stretched.
     The still fades out (class gone) once the film can play through. */
  .landing-loop, .landing-bg {
    position: fixed; inset: 0; width: 100%; height: 100%; z-index: 0;
    object-fit: cover; object-position: center; pointer-events: none;
  }
  .landing-bg { transition: opacity 0.6s ease; }
  .landing-bg.gone { opacity: 0; }
  /* Three panels in the same box: home slides out to the left as a panel slides in from the
     right, and back reverses it. All are absolutely positioned so the swap never shifts layout. */
  /* Each panel scrolls itself. index.html hides the document's overflow, so a viewport too short
     for a panel's content (a phone held sideways) would clip it with nothing to scroll. A panel is
     exactly one viewport tall (inset: 0 on a full-height parent) and takes the overflow, and the
     safe keyword keeps the centred layout wherever there is room while falling back to flex-start
     when there is not, so the top stays reachable rather than scrolled off. */
  .landing .panel {
    position: absolute; inset: 0;
    display: flex; flex-direction: column; align-items: center;
    justify-content: safe center; gap: 0.75rem;
    overflow-y: auto; box-sizing: border-box; padding: 1rem 0;
    transition: opacity 240ms ease-out, transform 240ms ease-out;
  }
  /* The home panel holds two groups, the title and the controls under it at the panel's gap. The title stands a quarter of the free
     height down (where space-around between the two groups put it) and the rest of the free height is below the controls: the two
     spacers share it one to three. Where the panel is too short for them, the spacers shrink to nothing and the panel scrolls. */
  .landing .panel.home { justify-content: flex-start; }
  .landing .panel.home::before { content: ""; flex: 1 1 0; }
  .landing .panel.home::after { content: ""; flex: 3 1 0; }
  /* The controls stand 4rem under the title: 2rem of their own, the panel's 0.75rem gap and Play's 1.25rem. */
  /* The warning, small in the bottom left corner of the title panel, off the film's skyline and streets: the sign in the margin beside
     its words, an amber line down the left edge. It stands before Play in the page, for the keyboard and a screen reader. The panel is a
     faint shade that thins to nothing at its right, so it sits in the film, and the letters carry a shadow so they read over any frame. */
  .landing .flashing {
    position: absolute; left: 0.75rem; bottom: 0.75rem;
    box-sizing: border-box; width: fit-content; max-width: min(17rem, calc(100% - 1.5rem));
    padding: 0.35rem 1.1rem 0.3rem 0.5rem; display: flex; gap: 0.45rem; align-items: flex-start;
    background: linear-gradient(90deg, rgba(12, 15, 17, 0.38), rgba(12, 15, 17, 0.26) 65%, rgba(12, 15, 17, 0)); border-left: 2px solid ${WARNING_LINE};
    color: rgba(237, 228, 204, 0.82); font-size: 0.68rem; line-height: 1.3; text-align: left;
    text-shadow: 0 1px 2px rgba(0, 0, 0, 0.9), 0 0 8px rgba(0, 0, 0, 0.6);
  }
  .landing .flashing .sign { flex: none; opacity: 0.85; color: ${WARNING_AMBER}; font-size: 0.95rem; line-height: 1; }
  .landing .flashing h2 { margin: 0; font-size: 0.68rem; letter-spacing: 0.12em; text-transform: uppercase; color: ${WARNING_AMBER}; }
  .landing .flashing p { margin: 0; max-width: none; text-align: left; color: inherit; text-wrap: pretty; }
  .landing .flashing label { display: flex; gap: 0.4rem; align-items: center; min-height: 1.5rem; cursor: pointer; }
  .landing .flashing input { flex: none; width: 0.8rem; height: 0.8rem; margin: 0; color-scheme: dark; accent-color: ${WARNING_AMBER}; opacity: 0.75; cursor: pointer; }
  .landing .flashing input:focus-visible { outline: 2px solid #fff; outline-offset: 3px; opacity: 1; }
  /* A short, wide window (a phone held sideways): the corner is only what is left beside the buttons. */
  @media (max-height: 560px) and (min-width: 560px) { .landing .flashing { max-width: min(17rem, calc(50% - 5.5rem)); } }
  /* The party box (the engine's roster, on the page's body, where the build has a server) over the title page: small, and soft as the
     warning is, in the opposite corner: no frame, a faint shade that thins to nothing leftwards, a cream line down its right edge. These
     rules are the title page's stylesheet, so the game's own looks of it (map/partyLook.ts) are not touched. */
  body .roster {
    right: 0.75rem; left: auto; bottom: 0.75rem; min-width: 11rem; max-width: 15rem; padding: 0.35rem 0.5rem 0.35rem 1.1rem;
    font-size: 0.68rem; line-height: 1.3; color: rgba(237, 228, 204, 0.82);
    background: linear-gradient(270deg, rgba(12, 15, 17, 0.38), rgba(12, 15, 17, 0.26) 65%, rgba(12, 15, 17, 0));
    border: none; border-right: 2px solid rgba(237, 228, 204, 0.35); border-radius: 0; box-shadow: none; backdrop-filter: none;
    text-shadow: 0 1px 2px rgba(0, 0, 0, 0.9), 0 0 8px rgba(0, 0, 0, 0.6);
  }
  body .roster .head { margin-bottom: 0.15rem; font-size: 0.62rem; color: rgba(237, 228, 204, 0.75); }
  body .roster button {
    font-size: 0.62rem; padding: 0.1rem 0.45rem; min-height: 1.5rem; text-shadow: none; box-shadow: none; color: rgb(237, 228, 204);
    background-image: none; background-color: rgba(237, 228, 204, 0.12); border-color: rgba(237, 228, 204, 0.3);
  }
  body .roster button:hover:not([disabled]), body .roster button:active:not([disabled]) { background-color: rgba(237, 228, 204, 0.24); border-color: rgba(237, 228, 204, 0.58); box-shadow: none; }
  /* Invite is words alone, underlined so it still reads as something to press; its box stays, unseen, for a finger. */
  body .roster button.create, body .roster button.create:hover:not([disabled]), body .roster button.create:active:not([disabled]) {
    background: none; border-color: transparent; padding-left: 0.2rem; padding-right: 0.2rem; color: rgba(237, 228, 204, 0.82);
    text-decoration: underline; text-decoration-color: rgba(237, 228, 204, 0.35); text-underline-offset: 0.25em; text-shadow: inherit;
  }
  body .roster button.create:hover:not([disabled]), body .roster button.create:active:not([disabled]) { color: rgb(246, 239, 221); text-decoration-color: currentColor; }
  body .roster li { padding: 0.05rem 0.2rem; gap: 0.35rem; }
  body .roster li.self { background: rgba(237, 228, 204, 0.07); }
  body .roster .invite { margin-bottom: 0.2rem; gap: 0.25rem; }
  body .roster .invite input { font-size: 0.62rem; }
  body .roster .bar, body .roster .stalled { margin-bottom: 0.2rem; }
  /* A narrow window: the two stand in one column at the left, the warning above the party box, their lines one under the other. */
  @media (max-width: 599px) {
    .landing .flashing { bottom: calc(var(--roster-height, 0px) + 1rem); }
    body .roster {
      left: 0.75rem; right: auto; padding: 0.35rem 1.1rem 0.35rem 0.5rem; border-right: none; border-left: 2px solid rgba(237, 228, 204, 0.35);
      background: linear-gradient(90deg, rgba(12, 15, 17, 0.38), rgba(12, 15, 17, 0.26) 65%, rgba(12, 15, 17, 0));
    }
    body .roster li { padding-left: 0; }
  }
  .landing .home .controls { display: flex; flex-direction: column; align-items: center; gap: 0.75rem; margin-top: 2rem; }
  .landing .panel.home { opacity: 1; transform: translateX(0); }
  .landing.show-credits .panel.home, .landing.show-settings .panel.home {
    opacity: 0; transform: translateX(-24px); pointer-events: none;
  }
  .landing .panel.credits, .landing .panel.settings {
    opacity: 0; transform: translateX(24px); pointer-events: none;
  }
  .landing.show-credits .panel.credits, .landing.show-settings .panel.settings {
    opacity: 1; transform: translateX(0); pointer-events: auto;
  }
  .landing .panel.credits h2, .landing .panel.settings h2 {
    margin: 0; font-size: 1.4rem; letter-spacing: 0.1em; text-transform: uppercase;
  }
  /* The credits list scrolls, and shows part of itself at a time. The soft fade at the bottom edge
     reads as "this continues"; the trailing padding is what it eats when the list is scrolled to
     its end, so the last credit is never the thing being faded out. */
  .landing ul.credits {
    list-style: none; margin: 0; padding: 0 1rem 1.5rem; max-width: 40rem; max-height: 60vh;
    overflow-y: auto; font-size: 0.85rem; line-height: 1.6; color: rgba(255, 255, 255, 0.75);
    scrollbar-width: thin; scrollbar-gutter: stable;
    scrollbar-color: rgba(255, 255, 255, 0.35) transparent;
    -webkit-mask-image: linear-gradient(to bottom, #000 calc(100% - 1.5rem), transparent 100%);
    mask-image: linear-gradient(to bottom, #000 calc(100% - 1.5rem), transparent 100%);
  }
  .landing ul.credits a { color: rgba(255, 255, 255, 0.9); text-decoration: underline; text-underline-offset: 0.2em; }
  /* The list is a tab stop (the engine's credits screen sets tabIndex) so it can be scrolled from
     the keyboard; that stop has to be visible when it is reached. */
  .landing ul.credits:focus-visible { outline: 1px solid rgba(255, 255, 255, 0.5); outline-offset: 4px; }
  /* Secondary: a dark slab with a cream label and a faint cream edge, so Play is the only light
     shape on the screen; it lightens under the pointer and the press. */
  .landing button.secondary {
    margin-top: 0.25rem; padding: 0.4rem 1.25rem; font-size: 0.85rem; color: ${TITLE_CREAM};
    background-image: none; background-color: var(--btn-dark);
    border-color: var(--btn-edge);
    box-shadow: var(--btn-rim), 0 0 0 rgba(237, 228, 204, 0);
  }
  .landing button.secondary:hover:not(:disabled) {
    background-color: var(--btn-dark-lit); border-color: var(--btn-edge-lit);
    box-shadow: var(--btn-rim), 0 0 14px var(--btn-bloom);
  }
  .landing button.secondary:active:not(:disabled) {
    background-color: var(--btn-dark-hit); border-color: var(--btn-edge-lit);
    box-shadow: var(--btn-rim), 0 0 6px var(--btn-bloom);
  }
  /* The title in two parts, set as a horror poster's headline is: the heaviest wide sans there is
     on the machine (Arial Black on macOS and Windows; elsewhere the heaviest sans), italic, in
     capitals, letter-spaced tight and leaded tighter, in one saturated red. The lead is smaller and
     on one line above the name. No font is fetched for it: nothing is loaded before Play but the
     title's still and film. */
  .landing h1 {
    margin: 0 0 0.25rem; display: flex; flex-direction: column; align-items: center;
    font-family: "Arial Black", "Helvetica Neue", Arial, sans-serif;
    font-weight: 900; font-style: italic; line-height: 0.88; color: ${TITLE_RED};
    text-align: center; text-transform: uppercase;
  }
  .landing h1 .title-lead {
    font-size: clamp(1.1rem, 3vw, 2rem); letter-spacing: -0.03em; white-space: nowrap;
  }
  /* The name is drawn tall: stretched 2 times by a transform, which leaves its layout box as it
     was, so its margins give the stretch its room, (2 - 1) / 2 of its 0.88em line above and below. */
  .landing h1 .title-name {
    display: block; margin: 0.44em 0; font-size: clamp(2.6rem, 9vw, 6rem);
    letter-spacing: -0.05em; overflow-wrap: anywhere;
    transform: scaleY(2); transform-origin: center;
  }
  .landing p {
    margin: 0; max-width: 32rem; text-align: center;
    /* Alpha lives in the colour rather than in the opacity property, so a parent opacity does not cap what is inside it. */
    color: rgba(255, 255, 255, 0.62);
    /* Display copy: balance the rag rather than filling line one greedily. */
    text-wrap: balance;
  }
  /* The primary button: filled with the subtitle's colour, held below its alpha, so the slab does
     not outshout the title. The label takes the page's ground colour to stay legible on it, and
     the border matches the fill so the shape reads as a slab rather than an outline with
     something inside. The rim-light along its top edge is what stops a flat slab reading as a
     sticker. */
  .landing button {
    margin-top: 1.25rem; padding: 0.6rem 2rem; font: inherit; font-size: 1rem;
    cursor: pointer; color: #0c0f11;
    /* The title's vocabulary, carried down onto the controls. */
    letter-spacing: 0.12em; text-transform: uppercase;
    /* A fixed gradient over an animated flat colour: only background-color moves between states,
       which interpolates cleanly and costs nothing, while the sheen keeps the slab from reading as
       a flat wash. */
    background-image: linear-gradient(rgba(255, 255, 255, 0.20), rgba(237, 228, 204, 0));
    background-color: var(--btn-solid);
    border: 1px solid var(--btn-solid); border-radius: 4px;
    box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.45), 0 0 0 rgba(237, 228, 204, 0);
    transition:
      background-color 160ms ease-out, border-color 160ms ease-out,
      box-shadow 160ms ease-out, transform 160ms ease-out;
  }
  .landing button:hover:not(:disabled) {
    background-color: var(--btn-solid-lit); border-color: var(--btn-solid-lit);
    /* Mist-light caught on the slab: a pale bloom. */
    box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.5), 0 0 22px var(--btn-bloom);
    transform: translateY(-1px);
  }
  /* A finger gets no hover: the press itself has to show, and so does the wait that follows it.
     Faster than the rise, so the press reads as mechanical rather than soft. */
  .landing button:active:not(:disabled) {
    background-color: var(--btn-solid-hit); border-color: var(--btn-solid-hit);
    box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.5), 0 0 8px var(--btn-bloom);
    transform: translateY(1px);
    transition-duration: 70ms;
  }
  /* Every control here is keyboard-reachable and shows focus. */
  .landing button:focus-visible { outline: 2px solid var(--btn-edge-lit); outline-offset: 3px; }
  .landing button:disabled {
    cursor: default; color: rgba(12, 15, 17, 0.7);
    background-color: rgba(237, 228, 204, 0.45); border-color: rgba(237, 228, 204, 0.45);
    box-shadow: none; transform: none;
  }
  /* Sits below the button rules on purpose: a media query carries no extra specificity, so these
     overrides win on source order alone. */
  @media (prefers-reduced-motion: reduce) {
    .landing .panel { transition: none; }
    /* Colour still moves under the pointer; the slab no longer does. */
    .landing button:hover:not(:disabled), .landing button:active:not(:disabled) { transform: none; }
  }
  /* New Game beside Resume, and Cancel beside the question's yes: a full-size slab, dark with a cream label and edge, so the light
     slab above it stays the one action the eye goes to. Close under the slab above it. */
  .landing button.second {
    margin-top: 0; color: ${TITLE_CREAM};
    background-image: none; background-color: var(--btn-dark); border-color: var(--btn-edge-lit);
    box-shadow: var(--btn-rim), 0 0 0 rgba(237, 228, 204, 0);
  }
  .landing button.second:hover:not(:disabled) {
    background-color: var(--btn-dark-lit); border-color: var(--btn-edge-lit);
    box-shadow: var(--btn-rim), 0 0 14px var(--btn-bloom);
  }
  .landing button.second:active:not(:disabled) {
    background-color: var(--btn-dark-hit); border-color: var(--btn-edge-lit);
    box-shadow: var(--btn-rim), 0 0 6px var(--btn-bloom);
  }
  /* The kept game's line (why it cannot be resumed), and New Game's question over a kept game. */
  .landing p.stale { margin-top: 1rem; max-width: 26rem; font-size: 0.85rem; color: rgba(237, 228, 204, 0.72); }
  .landing p.ask { margin-top: 1.25rem; max-width: 26rem; color: ${TITLE_CREAM}; }
  .landing p.ask + button { margin-top: 0.5rem; }
  /* A follower's wait, in Play's place. Settings follows Play (or the wait) as Credits follows Settings. */
  .landing .waiting { margin-top: 1.25rem; }
  /* Phone widths: the title, copy and buttons scale to a 400 px screen with 16 px gutters and
     nothing wider than the viewport. */
  @media (max-width: 480px) {
    /* The roster is a fixed full-width panel at the bottom here (the engine's roster), and
       publishes its height; leaving that much room keeps every panel's last control (Back, the
       last credit) above it however big the party. */
    .landing .panel { padding: 1rem 1rem calc(var(--roster-height, 0px) + 1.5rem + 1.0625rem + 0.5rem); gap: 0.6rem; }
    /* The title keeps its size on a narrow screen: the home panel's sides are half the other panels', and the name runs nearly
       from edge to edge (its width is about 8.4 of its size: 11.25vw leaves about 5 % of the width spare). */
    .landing .panel.home { padding-left: 0.5rem; padding-right: 0.5rem; }
    .landing h1 .title-lead { font-size: clamp(0.9rem, 5.3vw, 1.5rem); }
    .landing h1 .title-name { font-size: clamp(2rem, 11.25vw, 3.6rem); }
    .landing p { font-size: 0.85rem; max-width: 100%; }
    .landing button { width: 100%; max-width: 20rem; margin-top: 0.75rem; }
    .landing button.secondary { width: auto; }
  }
`;

/**
 * The opening's stylesheet (`opening/opening.ts`): the footage over the page, and the readout as style A, film
 * captions: typewritten lines at the bottom left in the title's cream, the current step marked by a small light in
 * the title's red, one 2 px bar under them for the whole load. The opening carries it in its own overlay, which
 * outlives the title page's stylesheet. Opacity is all the opening animates (its fades are transitions set inline),
 * and the bar moves by a scale, never by its width, so neither costs a layout while the world is built.
 */
export const OPENING_STYLE = `
  .opening {
    position: fixed; inset: 0; z-index: 40; overflow: hidden; background: #000;
  }
  .opening .opening-layer { position: absolute; inset: 0; opacity: 0; }
  .opening .opening-layer > video, .opening .opening-layer > img {
    position: absolute; inset: 0; width: 100%; height: 100%; z-index: 0;
    object-fit: cover; object-position: center; pointer-events: none;
  }
  .opening-readout {
    position: absolute; left: clamp(16px, 4vw, 3rem); bottom: clamp(16px, 7vh, 4.5rem);
    max-width: calc(100% - 32px); opacity: 0;
    font-family: "Courier New", Courier, "Nimbus Mono PS", ui-monospace, monospace;
    font-size: 0.95rem; letter-spacing: 0.04em; color: ${TITLE_CREAM};
    text-shadow: 0 1px 3px rgba(0, 0, 0, 0.75);
  }
  .opening-line {
    display: grid; grid-template-columns: 1.1rem minmax(0, 15rem) auto; align-items: center;
    column-gap: 0.75rem; line-height: 1.75; white-space: nowrap;
  }
  .opening-line .light { width: 6px; height: 6px; border-radius: 50%; background: transparent; }
  .opening-line.now .light { background: ${TITLE_RED}; box-shadow: 0 0 6px rgba(188, 7, 8, 0.85); }
  .opening-line.done { opacity: 0.7; }
  .opening-line.waiting { opacity: 0.5; }
  .opening-line .label, .opening-line .detail { overflow: hidden; text-overflow: ellipsis; }
  .opening-line .detail { font-variant-numeric: tabular-nums; }
  .opening-bar { margin-top: 0.7rem; height: 2px; background: rgba(237, 228, 204, 0.2); }
  .opening-fill {
    height: 100%; background: ${TITLE_CREAM};
    transform-origin: left center; transform: scaleX(0); transition: transform 0.3s linear;
  }
  @media (max-width: 480px) {
    .opening-readout { font-size: 0.8rem; right: 16px; }
    .opening-line { grid-template-columns: 1rem minmax(0, 1fr) auto; column-gap: 0.5rem; }
  }
`;

import { renderCredits } from "@csarkosh/engine/game/credits";
import { openerOf, renderSettings, type Opener } from "@csarkosh/engine/game/settings";
import type { TierChoice } from "@csarkosh/engine/game/tierChoice";
import { creditsEntries } from "./credits.js";
import { landingPanelFocus, type LandingPanel, type LandingView } from "./landingModel.js";
import { TITLE_LEAD, TITLE_NAME } from "./words.js";

export type { LandingPanel } from "./landingModel.js";

export type LandingHandle = {
  setView(view: LandingView): void;
  /** Swaps panels in place. The shell calls this (through the page) instead of rebuilding the page,
   * because a rebuild would replace the nodes mid-transition and kill it. */
  setPanel(panel: LandingPanel): void;
  dispose(): void;
};

/**
 * Built with DOM APIs rather than innerHTML on purpose: textContent makes injection structurally
 * impossible instead of depending on every future caller remembering to escape.
 *
 * Paints a `LandingView` and repaints on `setView`: the page changes while it is showing (Play
 * becomes Loading…, a lobby makes a follower). Everything below the title is rebuilt each time; the
 * title is not, so they never flicker.
 */
export function renderLanding(
  container: HTMLElement,
  view: LandingView,
  handlers: {
    /** New Game: the page starts a game, or asks first where it would replace one that can be resumed. */
    onCreate(): void;
    /** Resume: the kept game, where it was left. */
    onResume(): void;
    /** The answers to New Game's question. */
    onConfirmNew(): void;
    onCancelNew(): void;
    /** "Play the opening again" in Settings: the cold open is due at the next Play. */
    onReplay(): void;
    onSettings(): void;
    /** A choice picked on the Settings panel: kept at once, for the world Play starts. */
    onChooseTier(choice: TierChoice): void;
    onChooseMode(mode: string): void;
    onCredits(): void;
    onBack(): void;
    /** The calm version of what flashes was chosen, or not. */
    onCalmFlashing(on: boolean): void;
  },
  panel: LandingPanel = "home",
): LandingHandle {
  // Appends rather than clearing: the shell owns the container.
  const style = document.createElement("style");
  style.textContent = LANDING_STYLE;

  const root = document.createElement("div");
  root.className = "landing";

  const title = document.createElement("h1");
  const lead = document.createElement("span");
  lead.className = "title-lead";
  lead.textContent = TITLE_LEAD;
  const name = document.createElement("span");
  name.className = "title-name";
  name.textContent = TITLE_NAME;
  // The space between keeps the heading's text the whole title for a screen reader and a copy.
  title.append(lead, " ", name);

  // The controls as one group, so the home panel spaces the title and them as two (`.landing .home`), each control as it was within it.
  const dynamic = document.createElement("div");
  dynamic.className = "controls";

  // The warning of flashing images, built once: it comes before Play whatever the controls become.
  const warning = document.createElement("section");
  warning.className = "flashing";
  warning.setAttribute("aria-labelledby", "flashing-head");
  // A shape beside the words: it is not colour alone that says this is a warning.
  const sign = document.createElement("span");
  sign.className = "sign";
  sign.setAttribute("aria-hidden", "true");
  sign.textContent = "\u26a0\ufe0e";
  const head = document.createElement("h2");
  head.id = "flashing-head";
  const line = document.createElement("p");
  line.id = "flashing-line";
  const offer = document.createElement("label");
  const box = document.createElement("input");
  box.type = "checkbox";
  box.setAttribute("aria-describedby", "flashing-line");
  box.addEventListener("change", () => handlers.onCalmFlashing(box.checked));
  const offerText = document.createElement("span");
  offer.append(box, offerText);
  const already = document.createElement("p");
  const said = document.createElement("div");
  said.append(head, line, offer, already);
  warning.append(sign, said);

  const home = document.createElement("div");
  home.className = "panel home";
  home.append(title, warning, dynamic);

  // Built once, up front: the entries come from a build-time import, so there is nothing to wait
  // for, and having the panel already in the DOM is what lets the class toggle animate rather
  // than pop.
  const credits = document.createElement("div");
  credits.className = "panel credits";
  renderCredits(credits, creditsEntries(), handlers.onBack);

  // The Settings panel, painted by the engine's Settings screen and repainted with the view: Auto's
  // pick lands once the GPU's signals are in.
  const settings = document.createElement("div");
  settings.className = "panel settings";
  const settingsUi = renderSettings(settings, view.settingsPage, {
    onChoose: handlers.onChooseTier,
    onChooseMode: handlers.onChooseMode,
    onBack: handlers.onBack,
  });

  // The cold open's row, made once and kept as the buttons are: it stands after the mode's select and before Apply and Back, in the panel's keyboard order.
  // Its wrapper is `display: contents` (as the engine's lines are) so the button and its line are the panel's own rows; shown by that style, hidden by `none`.
  const replayRow = document.createElement("div");
  const replayButton = document.createElement("button");
  replayButton.type = "button";
  replayButton.className = "secondary replay";
  replayButton.addEventListener("click", () => handlers.onReplay());
  const replayLine = document.createElement("p");
  replayLine.className = "line replay-line";
  // A live region from the start, as the engine's caution is, so the line is announced when it fills.
  replayLine.setAttribute("aria-live", "polite");
  replayRow.append(replayButton, replayLine);
  replayRow.hidden = true;
  replayRow.style.display = "none";
  const inSettings = Array.from(settings.children as ArrayLike<Element>);
  const beforeApply = inSettings.findIndex((el) => el.classList.contains("apply"));
  if (beforeApply >= 0) settings.replaceChildren(...(inSettings.slice(0, beforeApply) as Element[]), replayRow, ...(inSettings.slice(beforeApply) as Element[]));
  else settings.append(replayRow);

  root.append(home, settings, credits);
  // How the Settings button was last pressed, taken once by the panel's opening: the panel is
  // reached otherwise too (the browser's Forward), and with no press to go by it opens as for a
  // pointer.
  let settingsOpener: Opener = "pointer";
  const takeSettingsOpener = (): Opener => {
    const how = settingsOpener;
    settingsOpener = "pointer";
    return how;
  };
  const panels: Record<LandingPanel, HTMLElement> = { home, settings, credits };
  /** Where focus lands inside each panel as it opens. */
  const into: Record<LandingPanel, () => HTMLElement | null> = {
    home: () => null,
    settings: () => settingsUi.entry(takeSettingsOpener()),
    credits: () => credits.querySelector<HTMLElement>("ul.credits"),
  };
  let showing: LandingPanel | null = null;
  function showPanel(next: LandingPanel): void {
    root.classList.toggle("show-settings", next === "settings");
    root.classList.toggle("show-credits", next === "credits");
    const moved = landingPanelFocus(showing, next);
    showing = next;
    for (const name of Object.keys(panels) as LandingPanel[]) panels[name].inert = moved.inert.includes(name);
    if (moved.focus === null) return;
    if ("into" in moved.focus) into[moved.focus.into]()?.focus();
    else home.querySelector<HTMLElement>(`button.secondary.${moved.focus.entry}`)?.focus();
  }
  showPanel(panel);

  // The buttons are made once and kept: the shell repaints the page while it stands (the GPU's signals coming in, about 2 s into a first
  // visit), and a press begun on a button a repaint takes out of the page is never a click, so a Play pressed then did nothing.
  const playButton = document.createElement("button");
  playButton.id = "create";
  playButton.type = "button";
  playButton.addEventListener("click", () => handlers.onCreate());
  // Resume, New Game's question and its answers, and the line of a kept game that cannot be resumed: kept the same way.
  const keptButton = (id: string, onClick: () => void, className = ""): HTMLButtonElement => {
    const b = document.createElement("button");
    b.id = id;
    b.type = "button";
    b.className = className;
    b.addEventListener("click", () => onClick());
    return b;
  };
  const resumeButton = keptButton("resume", () => handlers.onResume());
  const ask = document.createElement("p");
  ask.className = "ask";
  ask.id = "new-game-ask";
  const confirmYes = keptButton("confirm-new", () => handlers.onConfirmNew());
  const confirmNo = keptButton("cancel-new", () => handlers.onCancelNew(), "second");
  const stale = document.createElement("p");
  stale.className = "stale";
  const waiting = document.createElement("p");
  waiting.className = "waiting";
  // Beneath the primary action, set apart from it: Settings, then Credits.
  const settingsButton = document.createElement("button");
  settingsButton.type = "button";
  settingsButton.className = "secondary settings";
  settingsButton.addEventListener("click", (e) => {
    settingsOpener = openerOf(e);
    handlers.onSettings();
  });
  const creditsButton = document.createElement("button");
  creditsButton.type = "button";
  creditsButton.className = "secondary credits";
  creditsButton.addEventListener("click", () => handlers.onCredits());

  function paint(v: LandingView): void {
    // The warning's nodes stay, as the buttons do, and its words are written only when they change.
    const say = (el: HTMLElement, text: string): void => {
      if (el.textContent !== text) el.textContent = text;
    };
    say(head, v.flashing.head);
    say(line, v.flashing.line);
    const choice = v.flashing.choice;
    offer.hidden = choice === undefined;
    offer.style.display = choice === undefined ? "none" : "";
    say(offerText, choice?.label ?? "");
    const on = choice?.on === true;
    if (box.checked !== on) box.checked = on;
    already.hidden = v.flashing.device === undefined;
    say(already, v.flashing.device ?? "");
    const parts: Node[] = [];

    let focusNext: HTMLElement | null = null;
    if (v.confirm !== undefined) {
      say(ask, v.confirm.question);
      say(confirmYes, v.confirm.yes);
      say(confirmNo, v.confirm.no);
      parts.push(ask, confirmYes, confirmNo);
      // The question takes the keyboard where it opens, on the answer that keeps the saved game; Escape is that answer too.
      if (!asking) focusNext = confirmNo;
    }
    if (v.resume !== undefined) {
      say(resumeButton, v.resume.label);
      resumeButton.disabled = v.resume.busy === true;
      parts.push(resumeButton);
    }
    if (v.play !== undefined) {
      if (playButton.textContent !== v.play.label) playButton.textContent = v.play.label;
      playButton.disabled = v.play.busy === true;
      playButton.className = v.play.second === true ? "second" : "";
      parts.push(playButton);
      // Back from the question: the keyboard on New Game again.
      if (asking && v.confirm === undefined) focusNext = playButton;
    }
    if (v.stale !== undefined) {
      say(stale, v.stale);
      parts.push(stale);
    }
    asking = v.confirm !== undefined;
    if (v.waiting !== undefined) {
      if (waiting.textContent !== v.waiting) waiting.textContent = v.waiting;
      parts.push(waiting);
    }
    if (settingsButton.textContent !== v.settings.label) settingsButton.textContent = v.settings.label;
    parts.push(settingsButton);
    if (creditsButton.textContent !== v.credits.label) creditsButton.textContent = v.credits.label;
    parts.push(creditsButton);

    // The page's nodes are moved only when what it shows changes: a node taken out and put back mid-press loses the press too.
    const now = Array.from(dynamic.children as ArrayLike<Node>);
    if (now.length !== parts.length || parts.some((node, i) => now[i] !== node)) dynamic.replaceChildren(...parts);
    settingsUi.setView(v.settingsPage);
    const offered = v.replay !== undefined;
    replayRow.hidden = !offered;
    replayRow.style.display = offered ? "contents" : "none";
    if (v.replay !== undefined && replayButton.textContent !== v.replay.label) replayButton.textContent = v.replay.label;
    say(replayLine, v.replay?.line ?? "");
    focusNext?.focus();
  }
  // Whether New Game's question is up, as last painted.
  let asking = false;
  // Escape answers the question as Cancel does.
  const onKey = (e: KeyboardEvent): void => {
    if (asking && e.key === "Escape") handlers.onCancelNew();
  };
  document.addEventListener("keydown", onKey);

  paint(view);
  container.append(style, root);

  return {
    setView: paint,
    setPanel(next) {
      showPanel(next);
    },
    dispose() {
      document.removeEventListener("keydown", onKey);
      root.remove();
      style.remove();
    },
  };
}
