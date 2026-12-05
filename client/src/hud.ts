/**
 * The game's HUD: what the page asks of any game's (`PageHud`), a line of status, a line that shows for a few seconds, the line at a car's
 * door, the people's captions, the black cover for a door, the map in the corner (`game/map/`), and, for a keyboard, the Pause button at the
 * top left under the page's mute button and the lamp's hint at the bottom left, drawn as Day Hike's are (the touch layer has its own
 * buttons, and the page hides these on a touch screen). Built with DOM APIs and `textContent`: a status line may carry words that came
 * over the wire.
 */
import { tr } from "./i18n/tr.js";
import { lineIcon } from "@csarkosh/engine/game/icons";
import type { PageHud } from "@csarkosh/engine/game/sessionGame";
import { displayLanguage, slur } from "./game/needs/slur.js";
import { HORN_LABEL, MAP_BUTTON_LABEL, MENU_HINT_AWAY, MENU_HINT_CHOOSE, MENU_HINT_ORDER, MENU_HINT_TAP, MENU_NOT_NOW, MENU_OPEN, PAUSE_LABEL, SPORT_LABEL } from "./game/words.js";
import { leftPage } from "./game/needs/menuNav.js";
import { HORN_HELD } from "./game/car/hornKey.js";
import { toggleSport } from "./game/car/sportMode.js";
import { WATCH_SEEN, toggleWatch } from "./game/hand/watchSeen.js";
import { DOCK_GLASS, STICK_SCALE, dockLayout, gaugeLayout, type GaugeFeed } from "./game/car/gauges.js";
import { createGauges } from "./game/car/gaugesDraw.js";
import { speedUnit } from "./game/units.js";
import type { MapFrame } from "./game/map/mapFeed.js";
import { createMinimap } from "./game/map/minimap.js";
import { mapAsk } from "./game/map/mapCommand.js";
import { createShowerScreen, type ShowerScreen } from "./game/needs/showerScreen.js";
import type { HudReveal } from "./game/driveIn/reveal.js";

/** The car's headlights as line paths (`headlightIcon`): the lamp's housing, a D, and three beams leaving it. */
const HEADLIGHT_PATHS: readonly string[] = ["M3.5 7.5h5.5a4.5 4.5 0 0 1 0 9H3.5z", "M15.5 8.5l5-2", "M16 12h5", "M15.5 15.5l5 2"];

/** Line paths as a CSS image, in the strokes of `lineIconOf`, for a mask over another layer's button. */
function maskOf(paths: readonly string[]): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#000" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round">${paths.map((d) => `<path d="${d}"/>`).join("")}</svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

const STYLE = `
.walk-hud { position: absolute; inset: 0; pointer-events: none; font: 14px/1.4 ui-monospace, Menlo, monospace; color: #e8e8ea; }
.walk-hud .dark { position: absolute; inset: 0; background: #000; opacity: 0; pointer-events: none; }
.walk-hud .blur { position: absolute; inset: 0; pointer-events: none; display: none; }
.walk-hud .line { position: absolute; left: 0; right: 0; text-align: center; text-shadow: 0 1px 2px #000; }
.walk-hud .status { top: 46%; }
.walk-hud .flash { bottom: 12%; }
/* On a narrow screen the map in the corner (148 px) stands where this line's text would run: the line goes over it. */
@media (max-width: 519px) { .walk-hud .flash { bottom: 176px; } }
/* While the local player drives, the gauges stand at the foot of the view (their top is --gauge-top from it): this line and the heard caption go over them. */
.walk-hud.driving .flash { bottom: max(12%, var(--gauge-top, 0px)); }
.walk-hud.driving .heards { bottom: max(13%, var(--gauge-top, 0px)); }
@media (max-width: 519px) { .walk-hud.driving .flash { bottom: max(176px, var(--gauge-top, 0px)); } }
.walk-hud .prompt { top: 56%; }
/* A touch driver's line at the door stays clear of the gauges (dockLayout in gauges.ts). */
html.cape-driving .walk-hud.driving .prompt { top: auto; bottom: max(40%, calc(var(--gauge-top, 0px) + 8px)); }
.walk-hud .prompt.pressable { pointer-events: auto; touch-action: none; user-select: none; -webkit-user-select: none; padding: 10px 0; }
/* The paper menu a seated player is handed, held up in front of the eye as an opened menu is: two pages either side of a fold, the whole tilted away a little and each page
   turned in toward the fold, over the upper part of the view with the table and the room below it; it is lifted into place as it opens. One paper per place (the bar's dark
   taproom card, the cafe's kraft paper, the restaurant's cream card). A row is marked by the arrow keys (or the pointer), and the keys are printed at its foot. The line at the
   seat and the captions go below it while it stands. On a narrow screen it is one page. */
.walk-hud.carding .prompt { top: auto; bottom: calc(4% + env(safe-area-inset-bottom, 0px)); }
.walk-hud.carding .heards { top: auto; bottom: calc(11% + env(safe-area-inset-bottom, 0px)); }
.walk-hud.carding .flash { top: auto; bottom: calc(17% + env(safe-area-inset-bottom, 0px)); }
.walk-hud .menu { position: absolute; left: 50%; top: calc(5vh + env(safe-area-inset-top, 0px)); width: min(calc(100vw - 24px), 860px); perspective: 1500px; perspective-origin: 50% 120%;
  transform: translate(-50%, 45vh); opacity: 0; visibility: hidden; pointer-events: none; transition: transform 420ms cubic-bezier(0.2, 0.8, 0.25, 1), opacity 260ms ease-out, visibility 0s linear 420ms; --mark: rgba(255, 210, 77, 0.2); --ink-soft: 0.72; }
.walk-hud .menu.shown { transform: translate(-50%, 0); opacity: 1; visibility: visible; pointer-events: auto; transition: transform 420ms cubic-bezier(0.2, 0.8, 0.25, 1), opacity 260ms ease-out, visibility 0s; }
.walk-hud .menu .book { display: grid; grid-template-columns: 1fr 1fr; transform-style: preserve-3d; transform: rotateX(34deg); transition: transform 520ms cubic-bezier(0.2, 0.8, 0.25, 1); filter: drop-shadow(0 22px 26px rgba(0, 0, 0, 0.55)); }
.walk-hud .menu.shown .book { transform: rotateX(11deg); }
.walk-hud .menu .page { position: relative; box-sizing: border-box; min-height: min(50vh, 440px); max-height: 70vh; overflow-y: auto; padding: 28px 30px 18px; display: flex; flex-direction: column; }
.walk-hud .menu .page.left { transform-origin: 100% 50%; transform: rotateY(9deg); border-radius: 5px 1px 1px 5px; }
.walk-hud .menu .page.right { transform-origin: 0% 50%; transform: rotateY(-9deg); border-radius: 1px 5px 5px 1px; }
/* The fold: each page darkens toward it, and the paper catches the light toward its outer edge. */
.walk-hud .menu .page::after { content: ""; position: absolute; inset: 0; pointer-events: none; border-radius: inherit; }
.walk-hud .menu .page.left::after { background: linear-gradient(90deg, rgba(255, 255, 255, 0.06) 0%, rgba(0, 0, 0, 0) 55%, rgba(0, 0, 0, 0.12) 88%, rgba(0, 0, 0, 0.32) 100%); }
.walk-hud .menu .page.right::after { background: linear-gradient(270deg, rgba(255, 255, 255, 0.06) 0%, rgba(0, 0, 0, 0) 55%, rgba(0, 0, 0, 0.12) 88%, rgba(0, 0, 0, 0.32) 100%); }
.walk-hud .menu h2 { margin: 0 0 14px; padding-bottom: 8px; text-align: center; font-size: 30px; line-height: 1.15; font-weight: 700; letter-spacing: 0.05em; }
.walk-hud .menu .rule { margin: 0 auto 12px; width: 40%; height: 0; border-top: 1px solid currentColor; opacity: 0.35; }
.walk-hud .menu ul { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 14px; }
.walk-hud .menu .row { position: relative; display: flex; align-items: baseline; gap: 10px; width: 100%; box-sizing: border-box; min-height: 48px; text-align: left; padding: 9px 10px 9px 26px; margin: 0; background: transparent; color: inherit; border: 0; border-radius: 3px; cursor: pointer; touch-action: manipulation; font: inherit; outline: none; }
.walk-hud .menu .row::before { content: "\\25B8"; position: absolute; left: 8px; top: 12px; opacity: 0; font-size: 18px; }
.walk-hud .menu .row.marked { background: var(--mark); }
.walk-hud .menu .row.marked::before { opacity: 0.9; }
.walk-hud .menu .key { flex: none; width: 1.3em; opacity: 0.45; font-size: 13px; font-weight: 700; }
.walk-hud .menu .text { min-width: 0; display: flex; flex-direction: column; gap: 3px; }
.walk-hud .menu .name { font-size: 23px; font-weight: 600; }
.walk-hud .menu .blurb { font-size: 16px; opacity: var(--ink-soft); font-style: italic; }
.walk-hud .menu .close { margin-top: auto; justify-content: center; padding-left: 26px; font-size: 18px; opacity: 0.85; letter-spacing: 0.04em; }
.walk-hud .menu .hint { margin: 12px 0 0; text-align: center; font: 500 13px/1.9 ui-sans-serif, system-ui, sans-serif; opacity: 0.8; }
.walk-hud .menu .hint .pair { white-space: nowrap; }
.walk-hud .menu .hint kbd { display: inline-block; min-width: 1.5em; padding: 0 5px; margin: 0 2px; border: 1px solid currentColor; border-bottom-width: 2px; border-radius: 4px; font: 600 11px/1.5 ui-sans-serif, system-ui, sans-serif; text-align: center; opacity: 0.9; }
.walk-hud .menu .hint .sep { margin: 0 8px; opacity: 0.5; }
.walk-hud .menu .hint.tap { display: none; }
@media (hover: none) and (pointer: coarse) { .walk-hud .menu .hint.keys { display: none; } .walk-hud .menu .hint.tap { display: block; } .walk-hud .menu .key { display: none; } }
.walk-hud .menu.look-bar .page { background: linear-gradient(160deg, #2a1d14, #1a120c); color: #f1dfc2; font-family: Georgia, "Times New Roman", serif; box-shadow: inset 0 0 0 2px #5b3d22, inset 0 0 0 5px #1a120c, inset 0 0 0 6px #8a6a3c; }
.walk-hud .menu.look-bar h2 { color: #e8b25c; text-transform: uppercase; }
.walk-hud .menu.look-bar { --mark: rgba(232, 178, 92, 0.18); }
.walk-hud .menu.look-cafe .page { background: linear-gradient(170deg, #d7b98e, #c4a173); color: #2c2016; font-family: "Segoe Print", "Bradley Hand", "Comic Sans MS", cursive, system-ui; }
.walk-hud .menu.look-cafe { --mark: rgba(70, 40, 20, 0.14); --ink-soft: 0.8; }
.walk-hud .menu.look-restaurant .page { background: linear-gradient(165deg, #faf4e4, #ede2c6); color: #2f2418; font-family: Georgia, "Times New Roman", serif; box-shadow: inset 0 0 0 10px transparent, inset 0 0 0 11px #b9a77f; }
.walk-hud .menu.look-restaurant h2 { font-style: italic; font-weight: 600; }
.walk-hud .menu.look-restaurant { --mark: rgba(120, 90, 40, 0.14); }
@media (max-width: 600px) {
  .walk-hud .menu { top: calc(3vh + env(safe-area-inset-top, 0px)); }
  .walk-hud .menu .book { grid-template-columns: 1fr; }
  .walk-hud .menu .page { min-height: 0; max-height: none; padding: 16px 16px 10px; }
  .walk-hud .menu .page.left, .walk-hud .menu .page.right { transform: none; border-radius: 0; }
  .walk-hud .menu .page.left { border-radius: 5px 5px 0 0; padding-bottom: 0; }
  .walk-hud .menu .page.right { border-radius: 0 0 5px 5px; padding-top: 6px; }
  .walk-hud .menu .page::after { display: none; }
  .walk-hud .menu h2 { font-size: 21px; margin-bottom: 8px; }
  .walk-hud .menu .name { font-size: 17px; }
  .walk-hud .menu .blurb { font-size: 13px; }
}
/* The button that brings the card back once it was put away. */
.walk-hud .menubtn { position: absolute; left: 50%; bottom: calc(5% + env(safe-area-inset-bottom, 0px)); transform: translateX(-50%); display: none; align-items: center; gap: 8px; min-height: 44px; padding: 0 16px; color: #fff; background: rgba(16, 16, 20, 0.72); border: 1px solid rgba(255, 255, 255, 0.28); border-radius: 22px; font: 500 14px/1 system-ui, sans-serif; cursor: pointer; touch-action: manipulation; pointer-events: auto; }
.walk-hud .menubtn.shown { display: flex; }
.walk-hud .menubtn:hover, .walk-hud .menubtn:focus-visible { border-color: #ffd24d; }
.walk-hud .menubtn .key { opacity: 0.6; }
.walk-hud .say { position: absolute; transform: translate(-50%, -100%); max-width: 22em; padding: 3px 8px; border-radius: 6px; background: #0b0d10b8; color: #f0efe9; font: 13px/1.3 ui-sans-serif, system-ui, sans-serif; text-align: center; white-space: normal; text-shadow: 0 1px 1px #000; will-change: transform, opacity; }
.walk-hud .say.mean { color: #ffd9c2; }
/* The captions of what is heard: one column at the foot of the view, a second voice's line over the first's, each as long as its words. */
.walk-hud .heards { position: absolute; left: 50%; bottom: 13%; transform: translateX(-50%); display: flex; flex-direction: column; align-items: center; gap: 6px; max-width: 28em; }
.walk-hud .heard { max-width: 28em; padding: 3px 10px; border-radius: 6px; background: #0b0d10b8; color: #e4e3dc; font: italic 13px/1.3 ui-sans-serif, system-ui, sans-serif; text-align: center; text-shadow: 0 1px 1px #000; transition: opacity 400ms ease; opacity: 0; }
.walk-hud .heard.they { color: #f0b6aa; font-style: normal; letter-spacing: 0.03em; background: #120808c4; }
/* In a language other than English (see i18n/), a caption's lines are balanced, so a wrapped line leaves no word or letter alone on the next; Chinese, Japanese and Korean are not slanted, which their letters do not take. English is set as it always was. */
html:not([lang="en"]) .walk-hud .say, html:not([lang="en"]) .walk-hud .heard { text-wrap: balance; }
html:lang(zh) .walk-hud .heard, html:lang(ja) .walk-hud .heard, html:lang(ko) .walk-hud .heard { font-style: normal; }
/* The lamp's hint and the Pause button are Day Hike's (game-dayhike client/src/game/hud.ts), to the pixel: the rules are repeated here, not shared. */
/* The lamp's hint, for a keyboard: the lamp's icon and its key, at the bottom left corner (the map and the roster sit at the right), as faint as the touch controls sit and lit with the lamp. Hidden by default: the touch layer has its own button. */
.walk-hud .lamp {
  position: absolute; left: calc(14px + env(safe-area-inset-left, 0px)); bottom: calc(60px + env(safe-area-inset-bottom, 0px));
  display: none; align-items: center; gap: 8px; padding: 6px 10px 6px 8px;
  color: #fff; background: rgba(16, 16, 20, 0.72); border: 1px solid rgba(255, 255, 255, 0.18); border-radius: 22px;
  font: 500 13px/1 system-ui, sans-serif; opacity: 0.35; transition: opacity 300ms ease-out, box-shadow 300ms ease-out;
}
.walk-hud .lamp.shown { display: flex; }
.walk-hud .lamp.lit { opacity: 1; box-shadow: 0 0 0 1px #ffd24d; }
.walk-hud .lamp svg { width: 22px; height: 22px; display: block; }
.walk-hud .lamp .key, .walk-hud .pause .key, .walk-hud .mapbtn .key, .walk-hud .horn .key, .walk-hud .sport .key {
  display: inline-block; min-width: 1.4em; padding: 3px 5px; text-align: center;
  border: 1px solid rgba(255, 255, 255, 0.45); border-bottom-width: 2px; border-radius: 4px;
  font-family: ui-monospace, monospace; font-size: 12px; letter-spacing: 0.04em;
}
/* The map button, under the lamp's hint at the same gap as the Pause button is under the mute (10 px): the watch's switch, lit with the same yellow ring while the watch is on. It is a button on every screen: on a touch screen (the class tap) it stands over the touch layer's own lamp button. */
.walk-hud .mapbtn {
  position: absolute; left: calc(14px + env(safe-area-inset-left, 0px)); bottom: calc(14px + env(safe-area-inset-bottom, 0px));
  display: none; align-items: center; gap: 8px; padding: 6px 10px 6px 8px; pointer-events: auto; cursor: pointer;
  color: #fff; background: rgba(16, 16, 20, 0.72); border: 1px solid rgba(255, 255, 255, 0.18); border-radius: 22px;
  font: 500 13px/1 system-ui, sans-serif; opacity: 0.35; transition: opacity 300ms ease-out, box-shadow 300ms ease-out;
}
.walk-hud .mapbtn.shown { display: flex; }
.walk-hud .mapbtn.lit { opacity: 1; box-shadow: 0 0 0 1px #ffd24d; }
.walk-hud .mapbtn:hover, .walk-hud .mapbtn:focus-visible { opacity: 1; }
.walk-hud .mapbtn:focus-visible { outline: 2px solid rgba(255, 255, 255, 0.7); outline-offset: 3px; }
.walk-hud .mapbtn svg { width: 22px; height: 22px; display: block; }
/* On a touch screen it is drawn as the touch layer's own buttons are (the engine's touchControls.ts: a 44 px round icon, no key) and stands over its lamp button (44 px tall at 154 px from the bottom) at the same 10 px gap. Never the class "touch": that is the touch layer's own full-screen root, and its rules would stretch the button over the screen. */
.walk-hud .mapbtn.tap {
  bottom: calc(208px + env(safe-area-inset-bottom, 0px));
  justify-content: center; width: 44px; height: 44px; box-sizing: border-box; padding: 0; border-radius: 50%;
  backdrop-filter: blur(4px); touch-action: manipulation; -webkit-user-select: none; user-select: none;
  transition: opacity 120ms ease-out, transform 80ms ease-out, background 80ms ease-out, box-shadow 300ms ease-out;
}
.walk-hud .mapbtn.tap .key { display: none; }
.walk-hud .mapbtn.tap:hover { opacity: 0.35; }
.walk-hud .mapbtn.tap.lit, .walk-hud .mapbtn.tap.lit:hover { opacity: 1; }
.walk-hud .mapbtn.tap:active { opacity: 1; transform: scale(0.92); background: rgba(255, 255, 255, 0.18); }
/* The horn, while the local player drives: for a keyboard a pill like the lamp's hint, standing over it (the lamp's is at 60 px and about 36 px tall: a 10 px gap), with the horn's icon and its key; it is a hint and a button, and holding it sounds the horn as the key does. Lit while the horn sounds. */
.walk-hud .horn {
  position: absolute; left: calc(14px + env(safe-area-inset-left, 0px)); bottom: calc(106px + env(safe-area-inset-bottom, 0px));
  display: none; align-items: center; gap: 8px; padding: 6px 10px 6px 8px; pointer-events: auto; cursor: pointer;
  color: #fff; background: rgba(16, 16, 20, 0.72); border: 1px solid rgba(255, 255, 255, 0.18); border-radius: 22px;
  font: 500 13px/1 system-ui, sans-serif; opacity: 0.35; transition: opacity 300ms ease-out, box-shadow 300ms ease-out;
  touch-action: none; -webkit-user-select: none; user-select: none; -webkit-tap-highlight-color: transparent;
}
.walk-hud .horn.shown { display: flex; }
.walk-hud .horn.lit, .walk-hud .horn.held { opacity: 1; box-shadow: 0 0 0 1px #ffd24d; }
.walk-hud .horn:hover, .walk-hud .horn:focus-visible { opacity: 1; }
.walk-hud .horn:focus-visible { outline: 2px solid rgba(255, 255, 255, 0.7); outline-offset: 3px; }
.walk-hud .horn svg { width: 22px; height: 22px; display: block; }
/* On a touch screen it is the touch layer's own button (the engine's touchControls.ts: 44 px round, no key) over its lamp button (at 208 px while the local player drives, with the Drive and Sport switch under it) at the same 10 px gap, and the map button stands over it. */
.walk-hud .horn.tap {
  bottom: calc(262px + env(safe-area-inset-bottom, 0px)); z-index: 16;
  justify-content: center; width: 44px; height: 44px; box-sizing: border-box; padding: 0; border-radius: 50%;
  backdrop-filter: blur(4px);
  transition: opacity 120ms ease-out, transform 80ms ease-out, background 80ms ease-out, box-shadow 300ms ease-out;
}
.walk-hud .horn.tap .key { display: none; }
.walk-hud .horn.tap:hover { opacity: 0.35; }
.walk-hud .horn.tap.lit, .walk-hud .horn.tap.held, .walk-hud .horn.tap.lit:hover, .walk-hud .horn.tap.held:hover { opacity: 1; box-shadow: none; }
.walk-hud .horn.tap.held { transform: scale(0.92); background: rgba(255, 255, 255, 0.18); }
/* Drive or Sport, while the local player drives: a switch between the selector's two letters, just under the headlights' control, where the map button stands on foot (that one goes over the horn's meanwhile). The letter in force is lit, Sport's in the needles' amber. */
.walk-hud .sport {
  position: absolute; left: calc(14px + env(safe-area-inset-left, 0px)); bottom: calc(14px + env(safe-area-inset-bottom, 0px));
  display: none; align-items: center; gap: 8px; height: 36px; box-sizing: border-box; padding: 0 10px 0 5px; pointer-events: auto; cursor: pointer;
  color: #fff; background: rgba(16, 16, 20, 0.72); border: 1px solid rgba(255, 255, 255, 0.18); border-radius: 22px;
  font: 500 13px/1 system-ui, sans-serif; opacity: 0.35; transition: opacity 300ms ease-out, box-shadow 300ms ease-out;
  touch-action: manipulation; -webkit-user-select: none; user-select: none; -webkit-tap-highlight-color: transparent;
}
.walk-hud .sport.shown { display: flex; }
.walk-hud .sport.lit { opacity: 1; box-shadow: 0 0 0 1px #e8a25c; }
.walk-hud .sport:hover, .walk-hud .sport:focus-visible { opacity: 1; }
.walk-hud .sport:focus-visible { outline: 2px solid rgba(255, 255, 255, 0.7); outline-offset: 3px; }
.walk-hud .sport .modes { display: flex; gap: 2px; }
.walk-hud .sport .mode { width: 22px; height: 24px; border-radius: 12px; display: flex; align-items: center; justify-content: center; font-weight: 600; color: rgba(255, 255, 255, 0.5); transition: background 160ms ease-out, color 160ms ease-out; }
.walk-hud .sport .mode.now { background: rgba(255, 255, 255, 0.2); color: #fff; }
.walk-hud .sport.lit .mode.now { background: #e8a25c; color: #17130e; }
.walk-hud.seated .mapbtn:not(.tap) { bottom: calc(152px + env(safe-area-inset-bottom, 0px)); }
/* On a touch screen it is round as the touch layer's buttons are, with the two letters in it, and stands at the touch layer's lamp button's place (154 px), over the stick: while the local player drives that button, the horn's and the map's each go up by one (54 px). */
.walk-hud .sport.tap {
  bottom: calc(154px + env(safe-area-inset-bottom, 0px)); z-index: 16;
  justify-content: center; width: 44px; height: 44px; padding: 0; border-radius: 50%; backdrop-filter: blur(4px);
  transition: opacity 120ms ease-out, transform 80ms ease-out, box-shadow 300ms ease-out;
}
.walk-hud .sport.tap .key { display: none; }
.walk-hud .sport.tap .modes { gap: 1px; }
.walk-hud .sport.tap .mode { width: 17px; height: 20px; border-radius: 9px; font-size: 12px; }
.walk-hud .sport.tap:hover { opacity: 0.35; }
.walk-hud .sport.tap.lit, .walk-hud .sport.tap.lit:hover { opacity: 1; }
.walk-hud .sport.tap:active { opacity: 1; transform: scale(0.92); }
/* A touch driver's stick is drawn smaller about its own centre (the finger finds it where it was), on the smoked glass the gauges and the map stand on (dockLayout in gauges.ts). */
html.cape-driving .touch .stick {
  transform: scale(${STICK_SCALE}); background: ${DOCK_GLASS}; border-color: rgba(255, 255, 255, 0.16); -webkit-backdrop-filter: blur(4px); backdrop-filter: blur(4px);
  transition: transform 200ms ease-out, opacity 180ms ease-out, border-color 180ms ease-out, box-shadow 180ms ease-out;
}
/* While a touch player drives, the touch layer's lamp button is the headlights': the car's headlights over it in place of the hand torch. */
html.cape-driving .touch .lamp svg { display: none; }
html.cape-driving .touch .lamp::after { content: ""; width: 22px; height: 22px; background: currentColor; -webkit-mask: ${maskOf(HEADLIGHT_PATHS)} center / contain no-repeat; mask: ${maskOf(HEADLIGHT_PATHS)} center / contain no-repeat; }
html.cape-driving .touch .lamp { bottom: calc(208px + env(safe-area-inset-bottom, 0px)); }
.walk-hud.horned .mapbtn.tap { bottom: calc(316px + env(safe-area-inset-bottom, 0px)); }
/* A phone on its side has no room for four over the stick under the touch layer's Pause: the horn stands beside the headlights' button and the map's under it. */
@media (max-height: 490px) {
  .walk-hud.horned .horn.tap { left: calc(68px + env(safe-area-inset-left, 0px)); bottom: calc(208px + env(safe-area-inset-bottom, 0px)); }
  .walk-hud.horned .mapbtn.tap { left: calc(68px + env(safe-area-inset-left, 0px)); bottom: calc(154px + env(safe-area-inset-bottom, 0px)); }
}
/* The Pause button, for a keyboard: the bars and the key that pauses, at the top left corner where the touch layer's own Pause sits; the page's mute sits over it. As faint as the lamp's hint, up under the pointer and on focus, and pressed it pauses as the key does. Hidden by default. */
.walk-hud .pause {
  /* Under the mute button, 44px tall at 14px from the corner. */
  position: absolute; left: calc(14px + env(safe-area-inset-left, 0px)); top: calc(68px + env(safe-area-inset-top, 0px));
  display: none; align-items: center; gap: 8px; height: 44px; box-sizing: border-box; padding: 0 12px 0 10px;
  pointer-events: auto; cursor: pointer;
  color: #fff; background: rgba(16, 16, 20, 0.72); border: 1px solid rgba(255, 255, 255, 0.18); border-radius: 22px;
  font: 500 13px/1 system-ui, sans-serif; opacity: 0.35; transition: opacity 120ms ease-out;
}
.walk-hud .pause.shown { display: flex; }
.walk-hud .pause:hover, .walk-hud .pause:focus-visible { opacity: 1; }
.walk-hud .pause:focus-visible { outline: 2px solid rgba(255, 255, 255, 0.7); outline-offset: 3px; }
.walk-hud .pause svg { width: 22px; height: 22px; display: block; }
/* The drive-in's hand-over brings the HUD in by a fade (game/driveIn/reveal.ts, setReveal): each part's level is a custom property on the page's root, laid as a filter only while the root has the class cape-reveal, since a filter makes an element a containing block and none may be one outside a fade. The map's own is in game/map/mapCss.ts; the map button and the Pause button stand through the drive and are no part of it. */
html.cape-reveal .walk-hud .gauges, html.cape-reveal .walk-hud .gauge-plate { filter: opacity(var(--cape-reveal-gauges, 1)); }
html.cape-reveal .walk-hud .horn, html.cape-reveal .walk-hud .sport, html.cape-reveal .walk-hud .lamp, html.cape-reveal .walk-hud .prompt, html.cape-reveal .touch .lamp { filter: opacity(var(--cape-reveal-buttons, 1)); }
html.cape-reveal .walk-hud .flash { filter: opacity(var(--cape-reveal-hint, 1)); }
`;

/** The parts of the HUD the drive-in's hand-over fades in, and the page's custom property each one's level is written to. */
const REVEAL_PARTS = ["map", "gauges", "buttons", "hint"] as const;
const REVEAL_VARS: Record<(typeof REVEAL_PARTS)[number], string> = { map: "--cape-reveal-map", gauges: "--cape-reveal-gauges", buttons: "--cape-reveal-buttons", hint: "--cape-reveal-hint" };

/** How long the screen takes to go black, and to clear, in milliseconds: a door's hold is longer than the first, so the screen is black before a player is moved. */
export const DARK_MS = 200, CLEAR_MS = 450;

/** What the HUD paints of a menu card (`game/needs/menuCard.ts` makes it). */
export type MenuView = { readonly look: string; readonly title: string; readonly open: boolean; readonly lines: readonly { readonly key: string; readonly name: string; readonly blurb: string }[]; readonly reopenKey: string };
export type MenuActions = { pick(index: number): void; close(): void; reopen(): void; hover(row: number): void };

/**
 * The page's HUD with a line at a door: the line, or none, and what a press of it does (a touch player's interact); and a black cover over the
 * scene (under the lines) that goes dark and clears by a fade, for walking through a door.
 */
export type WalkHud = PageHud & {
  setPrompt(line: string | null, press?: { down(): void; up(): void }): void;
  /** What the lamp's hint shows the icon of: the hand torch on foot, the car's headlights while the local player drives, or null where F switches no lamp (a passenger, a player getting in or out), which hides the hint. */
  setLampKind(kind: LampKind | null): void;
  /** The hint now: its kind, its key and whether it is lit, or null while none shows. */
  lamp(): { kind: LampKind; key: string; on: boolean } | null;
  /** The Pause button now: its key, or null while none shows. */
  pause(): { key: string } | null;
  setDark(dark: boolean): void;
  /** The drunk look's blur over the view, in CSS pixels (0 none); the view is softened by the page, and no line of the HUD is. */
  setBlur(px: number): void;
  /** How wet the screen is with the shower's water (0 dry, to 1: `game/needs/showerScreen.ts`); the layer is made the first time it is wet. */
  setWet(amount: number): void;
  /** The lines the town's people are saying, each over its speaker's head: across and down as shares of the view, the words, and how much of it shows. */
  /** The local player as the map is to show them, or null where there is none (the map is then hidden). */
  setMap(frame: MapFrame | null): void;
  setSpeech(lines: readonly { readonly x: number; readonly y: number; readonly text: string; readonly alpha: number; readonly depth: number; readonly mean: boolean; readonly drunk?: boolean }[]): void;
  /**
   * The paper menu a seated player is handed (null: none, and no Menu button either). `open` shows the card, else the Menu button that brings it back; a line's press calls `on.pick` with
   * its index, "Not now" `on.close` and the button `on.reopen`. The text is English and is translated here. Built once per call: the side calls it when the card changes, never per frame.
   */
  setMenu(menu: MenuView | null, on?: MenuActions): void;
  /** Marks row `row` of the open card (its items in order, then "Not now"), as the arrow keys or the pointer move. */
  setMenuRow(row: number): void;
  /** The closed caption of a sound with no speaker to hang it on (a room's murmur through its wall), at the foot of the view; null for none. */
  /** The caption heard; `drunk` slurs it after it is translated. */
  setHeard(line: string | null, drunk?: boolean): void;
  /** A second voice's caption, over the first's (the cold open's creature, over her), with a look of its own; null for none. */
  setHeardThey(line: string | null): void;
  /**
   * The driver's gauges (`game/car/gauges.ts`): the driven car's revs, gear and speed each frame, or null while the local player is not
   * driving. `away` puts them away while driving (the cinematic view), and `touch` lays them out with the touch layer's stick and the map (`dockLayout`).
   */
  setDrive(feed: GaugeFeed | null, away: boolean, touch: boolean): void;
  /**
   * The horn's control (`hornKey.ts` holds what it asks): shown while the local player drives, as a pill with the key for a keyboard and as a round button
   * on a touch screen (`touch`); lit while `sounding`. Pressing it holds `HORN_HELD.button`.
   */
  setHorn(shown: boolean, touch: boolean, sounding: boolean): void;
  /** The switch between Drive and Sport (`sportMode.ts`), just under the headlights' control: shown while the local player drives, round on a touch screen (`touch`), and lit in Sport. */
  setSport(shown: boolean, touch: boolean, sport: boolean): void;
  /**
   * The HUD's fade at the drive-in's hand-over (`game/driveIn/reveal.ts`): each part's level, written on the page's root as
   * `--cape-reveal-map|gauges|buttons|hint` with its class `cape-reveal`, under which the parts wear it; null clears all of it, and the HUD is whole.
   */
  setReveal(r: HudReveal | null): void;
  /** The fade's levels now, or null while there is none. */
  reveal(): HudReveal | null;
};

/** What the lamp's hint draws: the hand torch, or the car's headlights. */
export type LampKind = "lamp" | "headlights";

/**
 * The car's headlights as a line icon, in the strokes of the engine's (`lineIcon`: 24 units, 1.6 wide, round ends and joins): the lamp's
 * housing, a D, and three beams leaving it.
 */
function lineIconOf(paths: readonly string[]): SVGSVGElement {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1.6");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("stroke-linecap", "round");
  for (const d of paths) {
    const path = document.createElementNS(ns, "path");
    path.setAttribute("d", d);
    svg.append(path);
  }
  return svg;
}

export function headlightIcon(): SVGSVGElement {
  return lineIconOf(HEADLIGHT_PATHS);
}

/** A car's horn as a line icon, in the same strokes: the steering wheel whose hub is pressed (a speaker would be read as the page's mute). */
export function hornIcon(): SVGSVGElement {
  return lineIconOf(["M12 3.5a8.5 8.5 0 1 0 0 17a8.5 8.5 0 0 0 0-17z", "M12 9.5a2.5 2.5 0 1 0 0 5a2.5 2.5 0 0 0 0-5z", "M3.8 11.2l5.7 0.8", "M20.2 11.2l-5.7 0.8", "M12 14.5v6"]);
}

/** A folded map as a line icon, in the same strokes: three panels, and the two folds. */
export function mapIcon(): SVGSVGElement {
  return lineIconOf(["M3.5 6.5l5.5-2 6 2 5.5-2v13l-5.5 2-6-2-5.5 2z", "M9 4.5v13", "M15 6.5v13"]);
}

/** A line of status alone, for a start's waits and its failure. */
export function createStatusLine(container: HTMLElement): { setStatus(line: string | null): void; dispose(): void } {
  const hud = createWalkHud(container, null);
  return { setStatus: hud.setStatus, dispose: hud.dispose };
}

/** The horn's control: a button that holds `HORN_HELD.button` while a pointer is on it, and keeps the press from the look drag under it. */
function makeHorn(): HTMLButtonElement {
  const horn = document.createElement("button");
  horn.type = "button";
  horn.className = "horn";
  horn.setAttribute("aria-label", tr(HORN_LABEL));
  horn.setAttribute("aria-keyshortcuts", "H");
  const key = document.createElement("span");
  key.className = "key";
  key.textContent = "H";
  horn.append(hornIcon(), key);
  const set = (held: boolean): void => {
    HORN_HELD.button = held;
    horn.classList.toggle("held", held);
  };
  horn.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    e.stopPropagation();
    horn.setPointerCapture?.(e.pointerId);
    set(true);
  });
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) horn.addEventListener(type, () => set(false));
  // A long press is no menu.
  horn.addEventListener("contextmenu", (e) => e.preventDefault());
  return horn;
}

/** The switch between Drive and Sport: the selector's two letters and the key, a press of which changes the mode. */
function makeSport(): { el: HTMLButtonElement; drive: HTMLElement; sport: HTMLElement } {
  const el = document.createElement("button");
  el.type = "button";
  el.className = "sport";
  el.setAttribute("aria-label", tr(SPORT_LABEL));
  el.setAttribute("aria-keyshortcuts", "Shift");
  el.setAttribute("aria-pressed", "false");
  const modes = document.createElement("span");
  modes.className = "modes";
  const letter = (text: string): HTMLElement => {
    const span = document.createElement("span");
    span.className = "mode";
    span.textContent = text;
    return span;
  };
  const drive = letter("D");
  const sport = letter("S");
  modes.append(drive, sport);
  const key = document.createElement("span");
  key.className = "key";
  key.textContent = "Shift";
  el.append(modes, key);
  // The press is kept from the look drag under it; the click, a finger's or the keyboard's, is the change.
  el.addEventListener("pointerdown", (e) => e.stopPropagation());
  el.addEventListener("click", () => toggleSport());
  el.addEventListener("contextmenu", (e) => e.preventDefault());
  return { el, drive, sport };
}

/** The lamp's hint and the Pause button, as Day Hike's HUD makes them: the button's click is the hook's. */
function makeControls(hooks: { onPause(): void }): { lamp: HTMLElement; lampKey: HTMLElement; pause: HTMLElement; pauseKey: HTMLElement; mapBtn: HTMLElement } {
  const lamp = document.createElement("div");
  lamp.className = "lamp";
  lamp.setAttribute("aria-hidden", "true");
  const lampKey = document.createElement("span");
  lampKey.className = "key";
  const pause = document.createElement("button");
  pause.type = "button";
  pause.className = "pause";
  pause.setAttribute("aria-label", tr(PAUSE_LABEL));
  const pauseKey = document.createElement("span");
  pauseKey.className = "key";
  pause.append(lineIcon("pause"), pauseKey);
  pause.addEventListener("click", () => hooks.onPause());
  const mapBtn = document.createElement("button");
  mapBtn.type = "button";
  mapBtn.className = "mapbtn";
  mapBtn.setAttribute("aria-label", tr(MAP_BUTTON_LABEL));
  mapBtn.setAttribute("aria-keyshortcuts", "G");
  const mapKey = document.createElement("span");
  mapKey.className = "key";
  mapKey.textContent = "G";
  mapBtn.append(mapIcon(), mapKey);
  mapBtn.addEventListener("click", () => toggleWatch());
  return { lamp, lampKey, pause, pauseKey, mapBtn };
}

export function createWalkHud(container: HTMLElement, hooks: { onPause(): void } | null): WalkHud {
  const style = document.createElement("style");
  style.textContent = STYLE;
  const root = document.createElement("div");
  root.className = "walk-hud";
  // First in the root, so that every line is over it.
  const cover = document.createElement("div");
  cover.className = "dark";
  const blur = document.createElement("div");
  blur.className = "blur";
  // The shower's water over the view, made the first time a player showers (`setWet`).
  let wet: ShowerScreen | null = null;
  const status = document.createElement("div");
  status.className = "line status";
  const flash = document.createElement("div");
  flash.className = "line flash";
  const prompt = document.createElement("div");
  prompt.className = "line prompt";
  // A press of the line is the interact's: down on the pointer's going down, up on its going up or being taken.
  let press: { down(): void; up(): void } | null = null;
  let pressing = false;
  const release = (): void => {
    if (!pressing) return;
    pressing = false;
    press?.up();
  };
  prompt.addEventListener("pointerdown", (e) => {
    if (press === null || pressing) return;
    e.preventDefault();
    pressing = true;
    press.down();
  });
  for (const type of ["pointerup", "pointercancel", "pointerleave"]) prompt.addEventListener(type, release);
  // The people's lines: a few captions, made as they are needed and kept, under the status and the prompt.
  const says: HTMLDivElement[] = [];
  const menu = document.createElement("div");
  menu.className = "menu";
  // A press on the card is kept from the look drag under it.
  menu.addEventListener("pointerdown", (e) => e.stopPropagation());
  const menuBtn = document.createElement("button");
  menuBtn.type = "button";
  menuBtn.className = "menubtn";
  menuBtn.addEventListener("pointerdown", (e) => e.stopPropagation());
  let menuOn: MenuActions | undefined;
  // The card's rows in order (its items, then "Not now"), for the arrow keys' mark.
  const menuRows: HTMLButtonElement[] = [];
  menuBtn.addEventListener("click", () => menuOn?.reopen());
  const speech = document.createElement("div");
  speech.className = "speech";
  // The closed caption of a sound that has no head to stand over.
  const heard = document.createElement("div");
  // The caption last set and whether it was slurred, so a caption standing for seconds is translated and slurred once.
  let heardLine: string | null = null;
  let heardDrunk = false;
  heard.className = "heard";
  // A second voice's, over it, in one column with it.
  const they = document.createElement("div");
  they.className = "heard they";
  they.style.display = "none";
  const heards = document.createElement("div");
  heards.className = "heards";
  heards.append(they, heard);
  // The lamp's hint and the Pause button: the game's own HUD has them (a status line alone has none).
  const controls = hooks === null ? null : makeControls(hooks);
  const horn = controls === null ? null : makeHorn();
  const sportSwitch = controls === null ? null : makeSport();
  root.append(cover, blur, speech, heards, status, flash, prompt, menu, menuBtn, ...(controls === null || horn === null || sportSwitch === null ? [] : [controls.lamp, horn, sportSwitch.el, controls.mapBtn, controls.pause]));
  container.append(style, root);
  // The map in the corner: only the game's own HUD has one (a status line alone has none), and only where there is a page to put it on.
  const map = hooks === null || typeof window === "undefined" ? null : createMinimap(container, hooks);
  // The driver's gauges: the game's own HUD has them, where there is a page to draw them on.
  const drive = hooks === null || typeof window === "undefined" ? null : {
    gauges: createGauges(root, speedUnit(typeof navigator === "undefined" ? [] : (navigator.languages ?? [navigator.language]))),
    at: -1,
  };
  let flashTimer: ReturnType<typeof setTimeout> | null = null;
  // The shell says whether a lamp's hint is wanted, with its key and whether the lamp is on; the game says which lamp it is. The hint shows when both do.
  let wanted: { key: string; on: boolean } | null = null;
  let kind: LampKind | null = null;
  let drawn: LampKind | null = null;
  const icons: Record<LampKind, SVGSVGElement | null> = { lamp: null, headlights: null };
  // The fade at the drive-in's hand-over, while one is under way.
  let revealed: HudReveal | null = null;
  const setReveal = (r: HudReveal | null): void => {
    revealed = r;
    const html = typeof document === "undefined" ? undefined : document.documentElement;
    if (html === undefined || html === null) return;
    // The class goes on after the levels are written and comes off before they are cleared: no part wears it with no level, which reads as whole.
    if (r === null) html.classList?.remove("cape-reveal");
    for (let i = 0; i < REVEAL_PARTS.length; i++) {
      const part = REVEAL_PARTS[i] as (typeof REVEAL_PARTS)[number];
      if (r === null) html.style?.removeProperty(REVEAL_VARS[part]);
      else html.style?.setProperty(REVEAL_VARS[part], r[part].toFixed(3));
    }
    if (r !== null) html.classList?.add("cape-reveal");
  };
  const paintLamp = (): void => {
    if (controls === null) return;
    const { lamp, lampKey } = controls;
    const show = wanted !== null && kind !== null;
    lamp.classList.toggle("shown", show);
    lamp.classList.toggle("lit", show && wanted?.on === true);
    lampKey.textContent = show ? (wanted?.key ?? "") : "";
    const k = kind;
    if (show && k !== null && k !== drawn) {
      const icon = (icons[k] ??= k === "lamp" ? lineIcon("lamp") : headlightIcon());
      lamp.replaceChildren(icon, lampKey);
      drawn = k;
    }
  };
  return {
    setStatus(line) {
      status.textContent = line === null ? "" : tr(line);
    },
    flash(line, ms) {
      flash.textContent = tr(line);
      if (flashTimer !== null) clearTimeout(flashTimer);
      flashTimer = setTimeout(() => {
        flash.textContent = "";
        flashTimer = null;
      }, ms);
    },
    setPrompt(line, next) {
      // A line that goes while it is held lets go first.
      if (line === null || next === undefined) release();
      press = line === null ? null : (next ?? null);
      prompt.textContent = line === null ? "" : tr(line);
      prompt.classList.toggle("pressable", press !== null);
    },
    setMenuRow(i) {
      for (let k = 0; k < menuRows.length; k++) (menuRows[k] as HTMLButtonElement).classList.toggle("marked", k === i);
    },
    setMenu(card, on) {
      menuOn = on;
      // Put away: the card keeps what it says while it fades out, and is rebuilt at the next call.
      if (card === null) {
        menu.classList.remove("shown");
        menuBtn.classList.remove("shown");
        root.classList.remove("carding");
        return;
      }
      menu.replaceChildren();
      menuBtn.replaceChildren();
      const open = card.open;
      menu.classList.toggle("shown", open);
      menuBtn.classList.toggle("shown", !card.open);
      root.classList.toggle("carding", open);
      menu.className = `menu look-${card.look}${open ? " shown" : ""}`;
      const title = document.createElement("h2");
      title.textContent = tr(card.title);
      const rule = document.createElement("div");
      rule.className = "rule";
      const row = (i: number, el: HTMLButtonElement): HTMLButtonElement => {
        el.type = "button";
        el.classList.add("row");
        el.addEventListener("pointerenter", () => on?.hover(i));
        menuRows.push(el);
        return el;
      };
      menuRows.length = 0;
      const half = leftPage(card.lines.length);
      const lists = [document.createElement("ul"), document.createElement("ul")];
      card.lines.forEach((line, i) => {
        const item = document.createElement("li");
        const b = row(i, document.createElement("button"));
        const key = document.createElement("span");
        key.className = "key";
        key.textContent = line.key;
        const text = document.createElement("span");
        text.className = "text";
        const name = document.createElement("span");
        name.className = "name";
        name.textContent = tr(line.name);
        const blurb = document.createElement("span");
        blurb.className = "blurb";
        blurb.textContent = tr(line.blurb);
        text.append(name, blurb);
        b.append(key, text);
        b.addEventListener("click", () => on?.pick(i));
        item.append(b);
        (lists[i < half ? 0 : 1] as HTMLUListElement).append(item);
      });
      const close = row(card.lines.length, document.createElement("button"));
      close.classList.add("close");
      close.textContent = tr(MENU_NOT_NOW);
      close.addEventListener("click", () => on?.close());
      // What the keys do, printed at the foot of the menu: the arrows choose, Enter orders, E puts it away; on a touch screen, a tap orders.
      const keysHint = document.createElement("p");
      keysHint.className = "hint keys";
      const kbd = (label: string): HTMLElement => {
        const k = document.createElement("kbd");
        k.textContent = label;
        return k;
      };
      const sep = (): HTMLElement => {
        const d = document.createElement("span");
        d.className = "sep";
        d.textContent = "\u00B7";
        return d;
      };
      // Each key with what it does is kept on one line.
      const pair = (...parts: (Node | string)[]): HTMLElement => {
        const p = document.createElement("span");
        p.className = "pair";
        p.append(...parts);
        return p;
      };
      keysHint.append(
        pair(kbd("\u2191"), kbd("\u2193"), kbd("\u2190"), kbd("\u2192"), ` ${tr(MENU_HINT_CHOOSE)}`), sep(),
        pair(kbd("Enter"), ` ${tr(MENU_HINT_ORDER)}`), sep(),
        pair(kbd(card.reopenKey), ` ${tr(MENU_HINT_AWAY)}`),
      );
      const tapHint = document.createElement("p");
      tapHint.className = "hint tap";
      tapHint.textContent = tr(MENU_HINT_TAP);
      const left = document.createElement("div");
      left.className = "page left";
      left.append(title, rule, lists[0] as HTMLUListElement);
      const right = document.createElement("div");
      right.className = "page right";
      right.append(lists[1] as HTMLUListElement, close, keysHint, tapHint);
      const book = document.createElement("div");
      book.className = "book";
      book.append(left, right);
      menu.append(book);
      const reopenKey = document.createElement("span");
      reopenKey.className = "key";
      reopenKey.textContent = card.reopenKey;
      menuBtn.append(tr(MENU_OPEN), reopenKey);
    },
    setMap(frame) {
      map?.frame(frame);
      if (controls !== null) {
        // The map button is there while there is a player to wear the watch; lit while the watch is on; on a touch screen it stands over the touch layer's lamp button.
        controls.mapBtn.classList.toggle("shown", frame !== null);
        controls.mapBtn.classList.toggle("lit", WATCH_SEEN.on);
        controls.mapBtn.classList.toggle("tap", frame?.touch === true);
      }
    },
    setDark(dark) {
      cover.style.transition = `opacity ${dark ? DARK_MS : CLEAR_MS}ms ease`;
      cover.style.opacity = dark ? "1" : "0";
    },
    setWet(amount) {
      if (amount <= 0 && wet === null) return;
      wet ??= createShowerScreen(root, cover.nextSibling);
      wet.set(amount);
    },
    setBlur(px) {
      const on = px > 0;
      if (on) {
        blur.style.setProperty("backdrop-filter", `blur(${px.toFixed(1)}px)`);
        blur.style.setProperty("-webkit-backdrop-filter", `blur(${px.toFixed(1)}px)`);
      }
      blur.style.display = on ? "block" : "none";
    },
    setSpeech(lines) {
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i] as (typeof lines)[number];
        let el = says[i];
        if (el === undefined) {
          el = document.createElement("div");
          speech.append(el);
          says.push(el);
        }
        // `textContent`, as every line of the HUD is set.
        const text = tr(line.text);
        const said = line.drunk === true ? slur(text, displayLanguage()) : text;
        if (el.textContent !== said) el.textContent = said;
        el.className = line.mean ? "say mean" : "say";
        el.style.left = `${(line.x * 100).toFixed(2)}%`;
        el.style.top = `${(line.y * 100).toFixed(2)}%`;
        el.style.opacity = line.alpha.toFixed(2);
        // Smaller the further off, within what is still read.
        el.style.fontSize = `${Math.max(10.5, Math.min(14, 15 - line.depth * 0.22)).toFixed(1)}px`;
        el.hidden = false;
      }
      for (let i = lines.length; i < says.length; i++) (says[i] as HTMLDivElement).hidden = true;
    },
    setHeard(line, drunk = false) {
      // The words stay while the caption fades out, and change only for another caption.
      if (line !== null && (line !== heardLine || drunk !== heardDrunk)) {
        heardLine = line;
        heardDrunk = drunk;
        const text = tr(line);
        heard.textContent = drunk ? slur(text, displayLanguage()) : text;
      }
      heard.style.opacity = line === null ? "0" : "1";
    },
    setHeardThey(line) {
      // Empty, it takes no room in the column and keeps no old words (hers stands where it always does).
      if (line === null) {
        they.textContent = "";
        they.style.display = "none";
        they.style.opacity = "0";
        return;
      }
      if (they.textContent !== line) they.textContent = line;
      they.style.display = "";
      they.style.opacity = "1";
    },
    setDrive(feed, away, touch) {
      if (drive === null) return;
      const now = performance.now() / 1000;
      const dt = drive.at < 0 ? 0 : Math.min(now - drive.at, 0.1);
      drive.at = now;
      const viewW = root.clientWidth || window.innerWidth;
      const viewH = root.clientHeight || window.innerHeight;
      // In a car the map is up while the watch is on, or the console asked for it (`game/map/minimap.ts`, `mapCommand.ts`).
      const dashShown = WATCH_SEEN.on || mapAsk.watch || mapAsk.dash;
      drive.gauges.frame(feed, dt, viewW, viewH, dashShown, away, touch);
      const shown = feed !== null && !away;
      root.classList.toggle("driving", shown);
      // A touch driver's gauges stand on a plate of their own (`dockLayout`): what goes over them goes over it.
      const dock = touch ? dockLayout(viewW, viewH, dashShown) : null;
      const at = dock === null ? gaugeLayout(viewW, viewH, dashShown) : dock.plate;
      const top = at.bottom + at.h;
      if (shown) root.style.setProperty("--gauge-top", `calc(${Math.round(top + 8)}px + env(safe-area-inset-bottom, 0px))`);
    },
    setHorn(shown, touch, sounding) {
      if (horn === null) return;
      horn.classList.toggle("shown", shown);
      horn.classList.toggle("tap", shown && touch);
      horn.classList.toggle("lit", shown && sounding);
      // The map button's touch form stands over the horn's while it shows.
      root.classList.toggle("horned", shown && touch);
      // Nothing stays held by a control that has gone.
      if (!shown && (HORN_HELD.button || horn.classList.contains("held"))) {
        HORN_HELD.button = false;
        horn.classList.remove("held");
      }
    },
    setSport(shown, touch, sport) {
      if (sportSwitch === null) return;
      const { el, drive: d, sport: s } = sportSwitch;
      el.classList.toggle("shown", shown);
      el.classList.toggle("tap", shown && touch);
      el.classList.toggle("lit", shown && sport);
      el.setAttribute("aria-pressed", String(sport));
      d.classList.toggle("now", !sport);
      s.classList.toggle("now", sport);
      // What stands beside it moves for it: the map's button, and on a touch screen the touch layer's own lamp button, which is no child of this root.
      root.classList.toggle("seated", shown);
      if (typeof document !== "undefined") document.documentElement?.classList?.toggle("cape-driving", shown && touch);
    },
    setLamp(state) {
      wanted = state;
      paintLamp();
    },
    setLampKind(next) {
      kind = next;
      paintLamp();
    },
    lamp: () => (controls !== null && controls.lamp.classList.contains("shown") && drawn !== null ? { kind: drawn, key: controls.lampKey.textContent ?? "", on: controls.lamp.classList.contains("lit") } : null),
    setPause(state) {
      if (controls === null) return;
      controls.pause.classList.toggle("shown", state !== null);
      controls.pauseKey.textContent = state?.key ?? "";
    },
    pause: () => (controls !== null && controls.pause.classList.contains("shown") ? { key: controls.pauseKey.textContent ?? "" } : null),
    setReveal,
    reveal: () => revealed,
    dispose() {
      if (revealed !== null) setReveal(null);
      if (flashTimer !== null) clearTimeout(flashTimer);
      map?.dispose();
      wet?.dispose();
      wet = null;
      HORN_HELD.button = false;
      if (typeof document !== "undefined") document.documentElement?.classList?.remove("cape-driving");
      root.remove();
      style.remove();
    },
  };
}
