/**
 * The title card after the cold open: black over the whole page, the game's title in the title page's type ("There’s something haunting
 * Port Ashford", its two parts as the title page sets them), and, while the mouse must be taken again, "Click to begin" under it. It stands
 * in the document's body, over the canvas, the HUD and the pause menu, from the scene's end: up at once at full (its music rises in over
 * 200 ms), the title cut from it `CARD_MS` later (the black and the click line stay), and the whole of it cut away when the detective's
 * game is cut to (`handOff.ts`): no fade either way. Where the black has to last longer than its own time it has one small line in its middle.
 */
import { TITLE_CREAM, TITLE_RED } from "../titleColours.js";
import { CLICK_TO_BEGIN, STILL_LOADING, TITLE_LEAD, TITLE_NAME } from "../words.js";
import { tr } from "../../i18n/tr.js";

/** How long the title stands on the card from its first frame (ms); then it is cut to black. */
export const CARD_MS = 6300;
/** How long the screen is held black and silent after the title's cut before the detective's game is cut to, at the least (ms). */
export const CARD_BLACK_MS = 750;

/**
 * The card's style: the title page's heading (`landing.ts`), on black. No font is fetched: the faces are the machine's own. On a phone the
 * name is the title page's size and the card's sides are the title page's home panel's: the name's width is about 8.4 of its size, so
 * 11.25vw holds it on one line from 320 px wide up, as on the title page.
 */
export const CARD_STYLE = `
  .cold-card {
    position: fixed; inset: 0; z-index: 45; background: #000; opacity: 0;
    display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2.5rem;
    padding: 0 16px; box-sizing: border-box; overflow: hidden; user-select: none;
  }
  .cold-card.asking { cursor: pointer; }
  .cold-card h1 {
    margin: 0; display: flex; flex-direction: column; align-items: center;
    font-family: "Arial Black", "Helvetica Neue", Arial, sans-serif;
    font-weight: 900; font-style: italic; line-height: 0.88; color: ${TITLE_RED};
    text-align: center; text-transform: uppercase;
  }
  .cold-card h1 .cold-card-lead { font-size: clamp(1.1rem, 3vw, 2rem); letter-spacing: -0.03em; white-space: nowrap; }
  .cold-card h1 .cold-card-name {
    display: block; margin: 0.44em 0; font-size: clamp(2.6rem, 9vw, 6rem);
    letter-spacing: -0.05em; overflow-wrap: anywhere; transform: scaleY(2); transform-origin: center;
  }
  .cold-card .cold-card-click {
    margin: 0; min-height: 1.5em; font-family: "Courier New", Courier, "Nimbus Mono PS", ui-monospace, monospace;
    font-size: 0.95rem; letter-spacing: 0.04em; color: ${TITLE_CREAM};
  }
  .cold-card .cold-card-wait {
    position: absolute; inset: 0; margin: 0; display: grid; place-items: center; pointer-events: none;
    font-family: "Courier New", Courier, "Nimbus Mono PS", ui-monospace, monospace;
    font-size: 0.85rem; letter-spacing: 0.04em; color: ${TITLE_CREAM};
  }
  @media (max-width: 480px) {
    .cold-card { padding-left: 0.5rem; padding-right: 0.5rem; }
    .cold-card h1 .cold-card-lead { font-size: clamp(0.9rem, 5.3vw, 1.5rem); }
    .cold-card h1 .cold-card-name { font-size: clamp(2rem, 11.25vw, 3.6rem); }
  }
`;

export type TitleCard = {
  readonly root: HTMLElement;
  /** Up at once, at full, black, over everything, the title on it. */
  show(): void;
  /** "Click to begin" under the title (or on the black after it), or not. */
  askClick(on: boolean): void;
  /** The quiet line in the middle of the black (`STILL_LOADING`), or not. */
  wait(on: boolean): void;
  /** The title cut from it at once: black, the click line as it was. */
  cut(): void;
  /** Out of the page. */
  remove(): void;
  /** Calls `fn` on a click on the card; returns what stops it. */
  onClick(fn: () => void): () => void;
};

export function createTitleCard(container: HTMLElement, doc: Document = document): TitleCard {
  const root = doc.createElement("div");
  root.className = "cold-card";
  const style = doc.createElement("style");
  style.textContent = CARD_STYLE;
  const title = doc.createElement("h1");
  const lead = doc.createElement("span");
  lead.className = "cold-card-lead";
  lead.textContent = TITLE_LEAD;
  const name = doc.createElement("span");
  name.className = "cold-card-name";
  name.textContent = TITLE_NAME;
  title.append(lead, " ", name);
  const click = doc.createElement("p");
  click.className = "cold-card-click";
  // Hidden by its opacity as well as empty while the card does not ask, so what reads the page reads what it shows.
  click.style.opacity = "0";
  const wait = doc.createElement("p");
  wait.className = "cold-card-wait";
  wait.style.opacity = "0";
  root.append(style, title, click, wait);
  return {
    root,
    show() {
      root.style.transition = "none";
      root.style.opacity = "1";
      title.style.visibility = "visible";
      root.style.pointerEvents = "auto";
      if (!root.isConnected) container.append(root);
    },
    askClick(on) {
      click.textContent = on ? tr(CLICK_TO_BEGIN) : "";
      click.style.opacity = on ? "1" : "0";
      root.classList.toggle("asking", on);
    },
    wait(on) {
      wait.textContent = on ? tr(STILL_LOADING) : "";
      wait.style.opacity = on ? "1" : "0";
    },
    cut() {
      title.style.visibility = "hidden";
    },
    remove() {
      root.remove();
    },
    onClick(fn) {
      root.addEventListener("click", fn);
      return () => root.removeEventListener("click", fn);
    },
  };
}
