/**
 * The driver's gauges painted: a canvas at the foot of the screen that `gauges.ts` places and whose needles it points.
 * The faces (the panel, the dials, their numbers) are painted once for each size and unit and kept; a frame lays the
 * kept face down and draws the two needles, the gear and the lit letter of the selector over it. Out of sight the
 * canvas is not displayed and a frame does nothing.
 *
 * Its look is the dash unit's (`mapCss.ts`): a dark bezel, pale numbers, and the orange of a 1980 dash's needles.
 */
import {
  DIAL_R, DIAL_Y, PANEL_H, PANEL_W, RED_SHARE, SELECTOR, SPEED_X, TACH_MOST, TACH_X, dialPoint, eased, gaugeLayout, gearShown, rpmShare, speedMarks,
  speedShare, type GaugeFeed,
} from "./gauges.js";
import type { SpeedUnit } from "../units.js";
import { GAUGE_KMH, GAUGE_MPH, GAUGE_REVS } from "../words.js";

const PANEL = "#17181a", EDGE = "#3b3d42", FACE = "#0c0d0e", RIM = "#9a968a", PALE = "#d8d4c8", NUMBER = "#e8e4d8", DIM = "#8f8b80", OFF = "#6f6c64";
const NEEDLE = "#f08a24", RED = "#d2382c", HUB = "#2a2c30";
const FONT = "ui-monospace, Menlo, monospace";

/** Where the selector's letters stand in the panel's frame, and the gear's number over them. */
const LETTERS: readonly (readonly [string, number])[] = SELECTOR.map((letter, i) => [letter, 220 + (i - (SELECTOR.length - 1) / 2) * 16] as const);
const LETTER_Y = 124, GEAR_X = 220, GEAR_Y = 84;
/** Seconds the panel takes to come and go, and the needles' time constant. */
const FADE = 0.25, NEEDLE_TAU = 0.08;
/** The most device pixels drawn for each CSS pixel. */
const DENSEST = 2;

export type Gauges = {
  readonly el: HTMLCanvasElement;
  /**
   * One frame: `feed` is the driven car's revs, gear and speed, or null when the player is not driving; `hidden` keeps the panel
   * away while driving (the cinematic view). The screen's size and whether the dash unit is up place it.
   */
  frame(feed: GaugeFeed | null, dt: number, viewW: number, viewH: number, dashShown: boolean, hidden: boolean): void;
  release(): void;
};

/** The canvas angle (clockwise from the right, y down) of a share of a dial's sweep. */
function sweep(share: number): number {
  return (135 + 270 * share) * Math.PI / 180;
}

function line(ctx: CanvasRenderingContext2D, cx: number, share: number, from: number, to: number): void {
  const a = dialPoint(cx, share, from);
  const b = dialPoint(cx, share, to);
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.stroke();
}

/** One dial's face: its disc, its scale, its ticks and numbers, and its name under the hub. */
function dial(ctx: CanvasRenderingContext2D, cx: number, numbers: readonly (readonly [string, number])[], ticks: readonly number[], name: string): void {
  ctx.beginPath();
  ctx.arc(cx, DIAL_Y, DIAL_R, 0, Math.PI * 2);
  ctx.fillStyle = FACE;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = RIM;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, DIAL_Y, 65, sweep(0), sweep(1));
  ctx.strokeStyle = PALE;
  ctx.stroke();
  ctx.lineWidth = 1;
  for (const share of ticks) line(ctx, cx, share, 62, 66);
  ctx.lineWidth = 2;
  ctx.fillStyle = NUMBER;
  ctx.font = `13px ${FONT}`;
  for (const [text, share] of numbers) {
    line(ctx, cx, share, 62, 68);
    const at = dialPoint(cx, share, 50);
    ctx.fillText(text, at.x, at.y);
  }
  ctx.fillStyle = DIM;
  ctx.font = `11px ${FONT}`;
  ctx.fillText(name, cx, 150);
}

/** The whole face, in the panel's frame. */
function paintFace(ctx: CanvasRenderingContext2D, unit: SpeedUnit): void {
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineCap = "butt";
  ctx.beginPath();
  ctx.roundRect(1, 1, PANEL_W - 2, PANEL_H - 2, 16);
  ctx.fillStyle = PANEL;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = EDGE;
  ctx.stroke();

  const revs: (readonly [string, number])[] = [];
  const halves: number[] = [];
  for (let k = 0; k <= TACH_MOST / 1000; k++) revs.push([String(k), k * 1000 / TACH_MOST]);
  for (let k = 0; k <= TACH_MOST / 500; k++) halves.push(k * 500 / TACH_MOST);
  dial(ctx, TACH_X, revs, halves, GAUGE_REVS);
  ctx.beginPath();
  ctx.arc(TACH_X, DIAL_Y, 65, sweep(RED_SHARE), sweep(1));
  ctx.lineWidth = 6;
  ctx.strokeStyle = RED;
  ctx.stroke();

  const marks = speedMarks(unit);
  dial(ctx, SPEED_X, marks.numbers.map((v) => [String(v), v / marks.most] as const), marks.ticks.map((v) => v / marks.most), unit === "mph" ? GAUGE_MPH : GAUGE_KMH);
  if (marks.mark !== null) {
    ctx.lineWidth = 3;
    ctx.strokeStyle = NEEDLE;
    line(ctx, SPEED_X, marks.mark / marks.most, 58, 70);
  }

  ctx.fillStyle = OFF;
  ctx.font = `13px ${FONT}`;
  for (const [letter, x] of LETTERS) ctx.fillText(letter, x, LETTER_Y);
}

function needle(ctx: CanvasRenderingContext2D, cx: number, share: number): void {
  ctx.lineWidth = 3;
  ctx.lineCap = "round";
  ctx.strokeStyle = NEEDLE;
  line(ctx, cx, share, 0, 46);
  ctx.beginPath();
  ctx.arc(cx, DIAL_Y, 6, 0, Math.PI * 2);
  ctx.fillStyle = HUB;
  ctx.fill();
}

/** The gauges' canvas, added to `container` and not displayed until a frame is given a feed. */
export function createGauges(container: HTMLElement, unit: SpeedUnit): Gauges {
  const el = document.createElement("canvas");
  el.className = "gauges";
  el.setAttribute("aria-hidden", "true");
  el.style.cssText = "position:absolute;display:none;pointer-events:none;opacity:0";
  container.append(el);
  const face = document.createElement("canvas");
  let facePx = 0;
  let px = 0;
  let placed = "";
  let shown = 0;
  let displayed = false;
  let rpm = 0;
  let speed = 0;

  return {
    el,
    frame(feed, dt, viewW, viewH, dashShown, hidden) {
      const want = feed !== null && !hidden ? 1 : 0;
      shown = want > shown ? Math.min(shown + dt / FADE, 1) : Math.max(shown - dt / FADE, 0);
      if (shown === 0) {
        if (displayed) {
          el.style.display = "none";
          displayed = false;
        }
        // The needles start from rest when the panel next comes up.
        rpm = 0;
        speed = 0;
        return;
      }
      if (!displayed) {
        el.style.display = "block";
        displayed = true;
      }
      el.style.opacity = String(shown);

      const at = gaugeLayout(viewW, viewH, dashShown);
      const where = `${at.w}|${at.left}|${at.bottom}`;
      if (where !== placed) {
        placed = where;
        el.style.width = `${at.w}px`;
        el.style.height = `${at.h}px`;
        el.style.left = `calc(${at.left}px + env(safe-area-inset-left, 0px))`;
        el.style.bottom = `calc(${at.bottom}px + env(safe-area-inset-bottom, 0px))`;
      }
      const wantPx = Math.round(at.w * Math.min(window.devicePixelRatio || 1, DENSEST));
      if (wantPx !== px) {
        px = wantPx;
        el.width = px;
        el.height = Math.round(px * PANEL_H / PANEL_W);
      }
      const ctx = el.getContext("2d");
      if (ctx === null) return;
      if (facePx !== px) {
        facePx = px;
        face.width = el.width;
        face.height = el.height;
        const fctx = face.getContext("2d");
        if (fctx !== null) {
          fctx.setTransform(px / PANEL_W, 0, 0, px / PANEL_W, 0, 0);
          paintFace(fctx, unit);
        }
      }
      if (feed !== null) {
        rpm = eased(rpm, rpmShare(feed.rpm), dt, NEEDLE_TAU);
        speed = eased(speed, speedShare(feed.speed, unit), dt, NEEDLE_TAU);
      }
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, el.width, el.height);
      ctx.drawImage(face, 0, 0);
      ctx.setTransform(px / PANEL_W, 0, 0, px / PANEL_W, 0, 0);
      needle(ctx, TACH_X, rpm);
      needle(ctx, SPEED_X, speed);
      if (feed !== null) {
        const gear = gearShown(feed.gear, feed.boost);
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = NUMBER;
        ctx.font = `34px ${FONT}`;
        ctx.fillText(gear.number, GEAR_X, GEAR_Y);
        ctx.fillStyle = NEEDLE;
        ctx.font = `13px ${FONT}`;
        for (const [letter, x] of LETTERS) if (letter === gear.letter) ctx.fillText(letter, x, LETTER_Y);
      }
    },
    release() {
      el.remove();
    },
  };
}
