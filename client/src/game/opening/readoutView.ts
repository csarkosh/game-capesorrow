/**
 * The engine's readout (`loadReadout.ts`) painted as style A, film captions: typewritten lines at the bottom left in
 * the title's cream, one a step, the current one marked by a small red light, and one thin bar under them for the
 * whole load. The styles are `OPENING_STYLE` (`../landing.ts`). Built with DOM calls and `textContent`, as the title
 * page is.
 */
import type { Readout } from "@csarkosh/engine/game/loadReadout";

export type ReadoutView = {
  /** The readout's box, for the opening to place and fade. */
  readonly root: HTMLElement;
  /** Shows `readout`: its lines in order, and the bar's fill. */
  paint(readout: Readout): void;
};

/** `waiting` is the word a step yet to start shows where the engine gives it no count of its own. */
export function createReadoutView(words: { waiting: string }, doc: Document = document): ReadoutView {
  const root = doc.createElement("div");
  root.className = "opening-readout";
  const lines = doc.createElement("div");
  lines.className = "opening-lines";
  const bar = doc.createElement("div");
  bar.className = "opening-bar";
  const fill = doc.createElement("div");
  fill.className = "opening-fill";
  bar.append(fill);
  root.append(lines, bar);
  let shown = "";
  return {
    root,
    paint(readout) {
      // The bar on the compositor: a scale, never a width, so a paint costs no layout.
      fill.style.transform = `scaleX(${Math.min(1, Math.max(0, readout.bar)).toFixed(4)})`;
      // The lines are rebuilt only when what they say changed.
      const said = JSON.stringify(readout.lines);
      if (said === shown) return;
      shown = said;
      lines.replaceChildren(
        ...readout.lines.map((line) => {
          const row = doc.createElement("div");
          row.className = `opening-line ${line.step} ${line.state}`;
          const light = doc.createElement("span");
          light.className = "light";
          light.setAttribute("aria-hidden", "true");
          const label = doc.createElement("span");
          label.className = "label";
          label.textContent = line.label;
          const detail = doc.createElement("span");
          detail.className = "detail";
          detail.textContent = line.detail !== "" ? line.detail : line.state === "waiting" ? words.waiting : "";
          row.append(light, label, detail);
          return row;
        }),
      );
    },
  };
}
