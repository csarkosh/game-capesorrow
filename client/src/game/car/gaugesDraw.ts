/**
 * The driver's gauges painted: a canvas at the foot of the screen that `gauges.ts` places and whose needles it points.
 * The faces (the panel, the dials, their numbers) are painted once for each size and unit and kept; a frame lays the
 * kept face down and draws the two needles, the gear and the lit letter of the selector over it. Out of sight the
 * canvas is not displayed and a frame does nothing.
 *
 * Its look is the driven car's own dashboard, softened: the panel is the hood over the instruments (`HOOD` and `WELL`, `gauges.ts`), dark padding with a
 * soft light along its lip, a well in its shade, and the scales lit from behind in a warm white with no rims round them. Nothing in it is a hard line or a
 * full colour, and it lets a little of the road through.
 */
import { tr } from "../../i18n/tr.js";
import {
  DIAL_R, DIAL_Y, HOOD, PANEL_H, PANEL_W, RED_SHARE, SELECTOR, SPEED_X, TACH_MOST, TACH_X, WELL, dialPoint, eased, gaugeLayout, gearShown, outlineCorners, rpmShare, speedMarks,
  speedShare, type GaugeFeed, type Outline,
} from "./gauges.js";
import type { SpeedUnit } from "../units.js";
import { GAUGE_KMH, GAUGE_MPH, GAUGE_REVS } from "../words.js";

/** The padding from its lip to its foot, and the well under it, which the lip keeps in shade. */
const PAD_TOP = "rgba(58, 55, 51, 0.9)", PAD = "rgba(33, 31, 29, 0.88)", PAD_FOOT = "rgba(24, 23, 22, 0.86)", LIP = "rgba(226, 214, 196, 0.26)";
const WELL_TOP = "rgba(9, 9, 9, 0.9)", WELL_FOOT = "rgba(27, 26, 25, 0.84)", GLOW = "rgba(236, 206, 160, 0.1)", GLOW_OUT = "rgba(236, 206, 160, 0)";
/** The scales and their lettering, lit from behind. */
const SCALE = "rgba(232, 222, 204, 0.42)", TICK = "rgba(232, 222, 204, 0.55)", NUMBER = "rgba(240, 231, 214, 0.86)", DIM = "rgba(232, 222, 204, 0.5)", OFF = "rgba(232, 222, 204, 0.32)";
const NEEDLE = "#e8a25c", RED = "rgba(201, 96, 80, 0.72)", HUB = "#2b2926";
const FONT = "\"Helvetica Neue\", Helvetica, Arial, system-ui, sans-serif";
/** The scale's arc, and its ticks' and numbers' places from a dial's centre. */
const ARC = 61, TICK_IN = 57, TICK_OUT = 61, LONG_IN = 54, NUMBERS = 43, NEEDLE_TO = 50;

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

/** An outline's path, its corners rounded. */
function outline(ctx: CanvasRenderingContext2D, o: Outline): void {
  const c = outlineCorners(o);
  ctx.beginPath();
  ctx.moveTo(PANEL_W / 2, o.top);
  for (const i of [1, 2, 3, 0]) {
    const at = c[i] as readonly [number, number];
    const to = c[(i + 1) % 4] as readonly [number, number];
    ctx.arcTo(at[0], at[1], to[0], to[1], o.round);
  }
  ctx.closePath();
}

/** One dial's face: the light behind it, its scale, its ticks and numbers, and its name under the hub. */
function dial(ctx: CanvasRenderingContext2D, cx: number, numbers: readonly (readonly [string, number])[], ticks: readonly number[], name: string): void {
  const light = ctx.createRadialGradient(cx, DIAL_Y, 8, cx, DIAL_Y, DIAL_R);
  light.addColorStop(0, GLOW);
  light.addColorStop(1, GLOW_OUT);
  ctx.fillStyle = light;
  ctx.beginPath();
  ctx.arc(cx, DIAL_Y, DIAL_R, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.arc(cx, DIAL_Y, ARC, sweep(0), sweep(1));
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = SCALE;
  ctx.stroke();
  ctx.lineWidth = 1.2;
  ctx.strokeStyle = TICK;
  for (const share of ticks) line(ctx, cx, share, TICK_IN, TICK_OUT);
  ctx.lineWidth = 2;
  ctx.fillStyle = NUMBER;
  ctx.font = `500 13px ${FONT}`;
  for (const [text, share] of numbers) {
    line(ctx, cx, share, LONG_IN, TICK_OUT);
    const at = dialPoint(cx, share, NUMBERS);
    ctx.fillText(text, at.x, at.y);
  }
  ctx.fillStyle = DIM;
  ctx.font = `10.5px ${FONT}`;
  ctx.fillText(name, cx, 151);
}

/** The whole face, in the panel's frame. */
function paintFace(ctx: CanvasRenderingContext2D, unit: SpeedUnit): void {
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.clearRect(0, 0, PANEL_W, PANEL_H);
  // The hood: padding that rolls away from the light over it, and a soft line of that light along its lip.
  const pad = ctx.createLinearGradient(0, HOOD.top, 0, HOOD.foot);
  pad.addColorStop(0, PAD_TOP);
  pad.addColorStop(0.16, PAD);
  pad.addColorStop(1, PAD_FOOT);
  outline(ctx, HOOD);
  ctx.fillStyle = pad;
  ctx.fill();
  const lip = ctx.createLinearGradient(0, HOOD.top, 0, HOOD.top + 44);
  lip.addColorStop(0, LIP);
  lip.addColorStop(1, "rgba(226, 214, 196, 0)");
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = lip;
  ctx.stroke();
  // The well: darkest under the lip, whose padding hangs over it. Its own place in the padding is cut out first, so that what is let through is let through once.
  outline(ctx, WELL);
  ctx.globalCompositeOperation = "destination-out";
  ctx.fillStyle = "#000";
  ctx.fill();
  ctx.globalCompositeOperation = "source-over";
  const well = ctx.createLinearGradient(0, WELL.top, 0, WELL.foot);
  well.addColorStop(0, WELL_TOP);
  well.addColorStop(0.35, WELL_FOOT);
  well.addColorStop(1, WELL_FOOT);
  ctx.fillStyle = well;
  ctx.fill();

  const revs: (readonly [string, number])[] = [];
  const halves: number[] = [];
  for (let k = 0; k <= TACH_MOST / 1000; k++) revs.push([String(k), k * 1000 / TACH_MOST]);
  for (let k = 0; k <= TACH_MOST / 500; k++) halves.push(k * 500 / TACH_MOST);
  dial(ctx, TACH_X, revs, halves, tr(GAUGE_REVS));
  ctx.beginPath();
  ctx.arc(TACH_X, DIAL_Y, ARC, sweep(RED_SHARE), sweep(1));
  ctx.lineWidth = 4.5;
  ctx.strokeStyle = RED;
  ctx.stroke();

  const marks = speedMarks(unit);
  dial(ctx, SPEED_X, marks.numbers.map((v) => [String(v), v / marks.most] as const), marks.ticks.map((v) => v / marks.most), tr(unit === "mph" ? GAUGE_MPH : GAUGE_KMH));
  if (marks.mark !== null) {
    ctx.lineWidth = 3;
    ctx.strokeStyle = NEEDLE;
    line(ctx, SPEED_X, marks.mark / marks.most, LONG_IN, TICK_OUT + 3);
  }

  ctx.fillStyle = OFF;
  ctx.font = `500 13px ${FONT}`;
  for (const [letter, x] of LETTERS) ctx.fillText(letter, x, LETTER_Y);
}

function needle(ctx: CanvasRenderingContext2D, cx: number, share: number): void {
  ctx.lineCap = "round";
  // A wide faint stroke under the needle is its light on the face.
  ctx.strokeStyle = NEEDLE;
  ctx.globalAlpha = 0.16;
  ctx.lineWidth = 8;
  line(ctx, cx, share, 6, NEEDLE_TO - 2);
  ctx.globalAlpha = 1;
  ctx.lineWidth = 2.5;
  line(ctx, cx, share, 0, NEEDLE_TO);
  ctx.beginPath();
  ctx.arc(cx, DIAL_Y, 7, 0, Math.PI * 2);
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
        ctx.font = `300 34px ${FONT}`;
        ctx.fillText(gear.number, GEAR_X, GEAR_Y);
        ctx.fillStyle = gear.letter === "S" ? NEEDLE : NUMBER;
        ctx.font = `600 13px ${FONT}`;
        for (const [letter, x] of LETTERS) if (letter === gear.letter) ctx.fillText(letter, x, LETTER_Y);
      }
    },
    release() {
      el.remove();
    },
  };
}
