/**
 * A touch driver's handbrake, by the right thumb: the keyboard's Space while it is held. A touch screen has no such key, and the
 * stick's double tap is a handbrake no longer than a tap.
 *
 * The button is this screen's own. What it holds is read when the command is made (`side.ts`), and goes to the simulation as the
 * bit the key would have set.
 */
import { tr } from "../../i18n/tr.js";
import { HANDBRAKE_LABEL } from "../words.js";

/** What is held now. */
export const DRIVE_HELD = { handbrake: false };

/** The button's size, CSS pixels, and how far it stands from the right and the foot of the screen with no dash unit under it. */
export const HAND_SIZE = 64, BUTTON_EDGE = 20;

export const DRIVE_BUTTONS_CSS = `
.walk-hud .drive { position: absolute; display: none; align-items: center; pointer-events: none; z-index: 16; right: calc(${BUTTON_EDGE}px + env(safe-area-inset-right, 0px)); }
.walk-hud .drive.shown { display: flex; }
.walk-hud .drive button {
  pointer-events: auto; display: flex; align-items: center; justify-content: center; box-sizing: border-box; padding: 0; border-radius: 50%;
  color: #fff; background: rgba(16, 16, 20, 0.72); border: 1px solid rgba(255, 255, 255, 0.18); font: 600 12px/1 system-ui, sans-serif; letter-spacing: 0.04em;
  opacity: 0.55; backdrop-filter: blur(4px); touch-action: none; -webkit-user-select: none; user-select: none; -webkit-tap-highlight-color: transparent;
  transition: opacity 120ms ease-out, transform 80ms ease-out, box-shadow 120ms ease-out;
}
.walk-hud .drive button.held { opacity: 1; transform: scale(0.94); box-shadow: 0 0 0 2px #f08a24; }
.walk-hud .drive .hand { width: ${HAND_SIZE}px; height: ${HAND_SIZE}px; }
.walk-hud .drive svg { width: 26px; height: 26px; display: block; }
`;

const SVG = "http://www.w3.org/2000/svg";

/** An icon of a few strokes. */
function icon(paths: readonly string[]): SVGSVGElement {
  const svg = document.createElementNS(SVG, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "2");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  for (const d of paths) {
    const path = document.createElementNS(SVG, "path");
    path.setAttribute("d", d);
    svg.append(path);
  }
  return svg;
}

/** A button that sets `DRIVE_HELD.handbrake` while a finger is on it, and keeps the press from the look drag under it. */
function holdButton(className: string, label: string, art: SVGSVGElement): HTMLButtonElement {
  const button = document.createElement("button");
  button.type = "button";
  button.className = className;
  button.setAttribute("aria-label", label);
  button.append(art);
  const set = (held: boolean): void => {
    DRIVE_HELD.handbrake = held;
    button.classList.toggle("held", held);
  };
  button.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    e.stopPropagation();
    button.setPointerCapture(e.pointerId);
    set(true);
  });
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) button.addEventListener(type, () => set(false));
  // A long press is no menu, and a press is no click through to the game.
  button.addEventListener("contextmenu", (e) => e.preventDefault());
  return button;
}

export type DriveButtons = {
  readonly el: HTMLDivElement;
  /** Shown while a touch player drives; `lift` is how far its foot is from the foot of the screen, CSS pixels (over the dash unit when that is up). */
  show(shown: boolean, lift: number): void;
};

/** The button, added to `root` (the HUD's) and not shown. */
export function createDriveButtons(root: HTMLElement): DriveButtons {
  const el = document.createElement("div");
  el.className = "drive";
  // A P in a ring between two brake shoes.
  const hand = holdButton("hand", tr(HANDBRAKE_LABEL), icon(["M12 7a5 5 0 1 0 0 10a5 5 0 0 0 0-10", "M11 14v-4h1.5a1.25 1.25 0 0 1 0 2.5H11", "M5.5 5.5a9 9 0 0 0 0 13", "M18.5 5.5a9 9 0 0 1 0 13"]));
  el.append(hand);
  root.append(el);
  let was = false;
  return {
    el,
    show(shown, lift) {
      if (shown) el.style.bottom = `calc(${lift}px + env(safe-area-inset-bottom, 0px))`;
      if (shown === was) return;
      was = shown;
      el.classList.toggle("shown", shown);
      if (!shown) {
        // Nothing stays held by a button that has gone.
        DRIVE_HELD.handbrake = false;
        hand.classList.remove("held");
      }
    },
  };
}
