/**
 * The driver's gauges painted: a canvas at the foot of the screen that `gauges.ts` places and whose needles it points.
 * The faces (the panel, the dials, their numbers) are painted once for each size and unit and kept; a frame lays the
 * kept face down and draws the two needles, the gear and the lit letter of the selector over it. Out of sight the
 * canvas is not displayed and a frame does nothing.
 *
 * Its look is the driven car's own dashboard, softened: the panel is the hood over the instruments (`HOOD` and `WELL`, `gauges.ts`), dark padding with a
 * soft light along its lip, a well in its shade, and the scales lit from behind in a warm white with no rims round them. Nothing in it is a hard line or a
 * full colour, and it lets a little of the road through.
 *
 * On a touch screen it is one round gauge instead (`paintRound`): the speedometer, with the engine's revolutions as an arc that fills inside
 * its scale (red past `RED_RPM`) and the gear in its hub, on a round plate of the same smoked glass as the stick's base (`dockLayout`,
 * `gauges.ts`), in the stick's colours (a near-black, thin white edges, its pale grey-green glow) in place of the warm white and the amber.
 */
import { tr } from "../../i18n/tr.js";
import {
  type DockLayout, dockLayout, DOCK_GLASS, needleAngle, ROUND, ROUND_C, DIAL_R, DIAL_Y, HOOD, PANEL_H, PANEL_W, RED_SHARE, SELECTOR, SPEED_X, TACH_MOST, TACH_X, WELL, dialPoint, eased, gaugeLayout, gearShown, outlineCorners, rpmShare, speedMarks,
  speedShare, type GaugeFeed, type Outline,
} from "./gauges.js";
import type { SpeedUnit } from "../units.js";
import { GAUGE_KMH, GAUGE_MPH, GAUGE_REVS } from "../words.js";

/** The padding from its lip to its foot, and the well under it, which the lip keeps in shade. */
const PAD_TOP = "rgba(58, 55, 51, 0.9)", PAD = "rgba(33, 31, 29, 0.88)", PAD_FOOT = "rgba(24, 23, 22, 0.86)", LIP = "rgba(226, 214, 196, 0.26)";
const WELL_TOP = "rgba(9, 9, 9, 0.9)", WELL_FOOT = "rgba(27, 26, 25, 0.84)";

/** What a look paints the dials in: the light behind each, the scales and their lettering lit from behind, the needles, the red zone and the hub. */
type Ink = { glow: string; glowOut: string; scale: string; tick: string; number: string; dim: string; off: string; needle: string; red: string; hub: string; hubEdge: string | null };
/** A touch driver's gauge is round, in the stick's colours (`soft`); a keyboard's dashboard is the car's own (`car`). */
export type GaugeLook = "car" | "soft";
const INK: Record<GaugeLook, Ink> = {
  car: {
    glow: "rgba(236, 206, 160, 0.1)", glowOut: "rgba(236, 206, 160, 0)",
    scale: "rgba(232, 222, 204, 0.42)", tick: "rgba(232, 222, 204, 0.55)", number: "rgba(240, 231, 214, 0.86)", dim: "rgba(232, 222, 204, 0.5)", off: "rgba(232, 222, 204, 0.32)",
    needle: "#e8a25c", red: "rgba(201, 96, 80, 0.72)", hub: "#2b2926", hubEdge: null,
  },
  // The stick's own: its glow's rgb(198, 222, 222), and its thumb's near-black ringed in a thin white.
  soft: {
    glow: "rgba(198, 222, 222, 0.07)", glowOut: "rgba(198, 222, 222, 0)",
    scale: "rgba(214, 228, 228, 0.3)", tick: "rgba(214, 228, 228, 0.42)", number: "rgba(232, 240, 240, 0.8)", dim: "rgba(214, 228, 228, 0.46)", off: "rgba(214, 228, 228, 0.28)",
    needle: "rgb(198, 222, 222)", red: "rgba(214, 150, 140, 0.45)", hub: "rgba(16, 16, 20, 0.9)", hubEdge: "rgba(255, 255, 255, 0.3)",
  },
};
/** The plate under a touch driver's round gauge, of the glass the stick's base is drawn on while driving (`hud.ts`). */
const PLATE_CSS = "position:absolute;display:none;pointer-events:none;opacity:0;box-sizing:border-box;"
  + `background:${DOCK_GLASS};border:1px solid rgba(255, 255, 255, 0.16);-webkit-backdrop-filter:blur(4px);backdrop-filter:blur(4px);`
  + "box-shadow:0 3px 12px rgba(0, 0, 0, 0.22)";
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
   * away while driving (the cinematic view). The screen's size and whether the dash unit is up place it, and `touch` docks it with the stick.
   */
  frame(feed: GaugeFeed | null, dt: number, viewW: number, viewH: number, dashShown: boolean, hidden: boolean, /** A touch driver's: the soft look, on the plate with the stick. */ touch: boolean): void;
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
function dial(ctx: CanvasRenderingContext2D, ink: Ink, cx: number, numbers: readonly (readonly [string, number])[], ticks: readonly number[], name: string): void {
  const light = ctx.createRadialGradient(cx, DIAL_Y, 8, cx, DIAL_Y, DIAL_R);
  light.addColorStop(0, ink.glow);
  light.addColorStop(1, ink.glowOut);
  ctx.fillStyle = light;
  ctx.beginPath();
  ctx.arc(cx, DIAL_Y, DIAL_R, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.arc(cx, DIAL_Y, ARC, sweep(0), sweep(1));
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = ink.scale;
  ctx.stroke();
  ctx.lineWidth = 1.2;
  ctx.strokeStyle = ink.tick;
  for (const share of ticks) line(ctx, cx, share, TICK_IN, TICK_OUT);
  ctx.lineWidth = 2;
  ctx.fillStyle = ink.number;
  ctx.font = `500 13px ${FONT}`;
  for (const [text, share] of numbers) {
    line(ctx, cx, share, LONG_IN, TICK_OUT);
    const at = dialPoint(cx, share, NUMBERS);
    ctx.fillText(text, at.x, at.y);
  }
  ctx.fillStyle = ink.dim;
  ctx.font = `10.5px ${FONT}`;
  ctx.fillText(name, cx, 151);
}

/** The whole face, in the panel's frame. */
function paintFace(ctx: CanvasRenderingContext2D, unit: SpeedUnit): void {
  const ink = INK.car;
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
  dial(ctx, ink, TACH_X, revs, halves, tr(GAUGE_REVS));
  ctx.beginPath();
  ctx.arc(TACH_X, DIAL_Y, ARC, sweep(RED_SHARE), sweep(1));
  ctx.lineWidth = 4.5;
  ctx.strokeStyle = ink.red;
  ctx.stroke();

  const marks = speedMarks(unit);
  dial(ctx, ink, SPEED_X, marks.numbers.map((v) => [String(v), v / marks.most] as const), marks.ticks.map((v) => v / marks.most), tr(unit === "mph" ? GAUGE_MPH : GAUGE_KMH));
  if (marks.mark !== null) {
    ctx.lineWidth = 3;
    ctx.strokeStyle = ink.needle;
    line(ctx, SPEED_X, marks.mark / marks.most, LONG_IN, TICK_OUT + 3);
  }

  ctx.fillStyle = ink.off;
  ctx.font = `500 13px ${FONT}`;
  for (const [letter, x] of LETTERS) ctx.fillText(letter, x, LETTER_Y);
}

function needle(ctx: CanvasRenderingContext2D, ink: Ink, cx: number, share: number): void {
  ctx.lineCap = "round";
  // A wide faint stroke under the needle is its light on the face.
  ctx.strokeStyle = ink.needle;
  ctx.globalAlpha = 0.16;
  ctx.lineWidth = 8;
  line(ctx, cx, share, 6, NEEDLE_TO - 2);
  ctx.globalAlpha = 1;
  ctx.lineWidth = 2.5;
  line(ctx, cx, share, 0, NEEDLE_TO);
  ctx.beginPath();
  ctx.arc(cx, DIAL_Y, 7, 0, Math.PI * 2);
  ctx.fillStyle = ink.hub;
  ctx.fill();
  if (ink.hubEdge !== null) {
    ctx.lineWidth = 1;
    ctx.strokeStyle = ink.hubEdge;
    ctx.stroke();
  }
}

/**
 * The round gauge, in its frame (`ROUND` units across, centred on `ROUND_C`): the speed's scale, ticks and numbers (every other number of
 * the car's dial, so they can be read at its size), and inside them the track of the revolutions' arc with its red zone; the arc itself,
 * the needle and the gear are drawn each frame (`roundLive`).
 */
const R_SCALE = 86, R_TICK_IN = 80, R_LONG_IN = 76, R_NUMBERS = 62, R_REVS = 44, R_REVS_W = 5, R_NEEDLE = 78, R_GEAR_Y = 140, R_UNIT_Y = 168;

function roundPoint(share: number, radius: number): { x: number; y: number } {
  const a = needleAngle(share);
  return { x: ROUND_C + Math.cos(a) * radius, y: ROUND_C - Math.sin(a) * radius };
}

function roundLine(ctx: CanvasRenderingContext2D, share: number, from: number, to: number): void {
  const a = roundPoint(share, from);
  const b = roundPoint(share, to);
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.stroke();
}

function roundArc(ctx: CanvasRenderingContext2D, radius: number, from: number, to: number): void {
  ctx.beginPath();
  ctx.arc(ROUND_C, ROUND_C, radius, sweep(from), sweep(to));
  ctx.stroke();
}

function paintRound(ctx: CanvasRenderingContext2D, unit: SpeedUnit): void {
  const ink = INK.soft;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.clearRect(0, 0, ROUND, ROUND);
  const light = ctx.createRadialGradient(ROUND_C, ROUND_C, 10, ROUND_C, ROUND_C, R_SCALE + 6);
  light.addColorStop(0, ink.glow);
  light.addColorStop(1, ink.glowOut);
  ctx.fillStyle = light;
  ctx.beginPath();
  ctx.arc(ROUND_C, ROUND_C, R_SCALE + 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineCap = "round";
  // The speed's scale.
  const marks = speedMarks(unit);
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = ink.scale;
  roundArc(ctx, R_SCALE, 0, 1);
  ctx.lineWidth = 1.2;
  ctx.strokeStyle = ink.tick;
  for (const v of marks.ticks) roundLine(ctx, v / marks.most, R_TICK_IN, R_SCALE);
  ctx.lineWidth = 2;
  ctx.fillStyle = ink.number;
  ctx.font = `500 20px ${FONT}`;
  const every = unit === "mph" ? 20 : 40;
  for (const v of marks.numbers) {
    if (v % every !== 0) continue;
    roundLine(ctx, v / marks.most, R_LONG_IN, R_SCALE);
    const at = roundPoint(v / marks.most, R_NUMBERS);
    ctx.fillText(String(v), at.x, at.y);
  }
  if (marks.mark !== null) {
    ctx.lineWidth = 3;
    ctx.strokeStyle = ink.needle;
    roundLine(ctx, marks.mark / marks.most, R_LONG_IN, R_SCALE + 3);
  }
  // The revolutions' track, and its red zone.
  ctx.lineCap = "butt";
  ctx.lineWidth = R_REVS_W;
  ctx.strokeStyle = "rgba(214, 228, 228, 0.12)";
  roundArc(ctx, R_REVS, 0, RED_SHARE);
  ctx.strokeStyle = ink.red;
  roundArc(ctx, R_REVS, RED_SHARE, 1);
  ctx.fillStyle = ink.dim;
  ctx.font = `16px ${FONT}`;
  ctx.fillText(tr(unit === "mph" ? GAUGE_MPH : GAUGE_KMH), ROUND_C, R_UNIT_Y);
}

/** What the round gauge shows this frame: the revolutions' arc filled to `rpm`, the needle at `speed`, and the gear. */
function roundLive(ctx: CanvasRenderingContext2D, rpm: number, speed: number, feed: GaugeFeed | null): void {
  const ink = INK.soft;
  ctx.lineCap = "butt";
  ctx.lineWidth = R_REVS_W;
  if (rpm > 0.002) {
    ctx.strokeStyle = "rgba(198, 222, 222, 0.75)";
    roundArc(ctx, R_REVS, 0, Math.min(rpm, RED_SHARE));
  }
  if (rpm > RED_SHARE) {
    ctx.strokeStyle = "rgba(232, 146, 132, 0.95)";
    roundArc(ctx, R_REVS, RED_SHARE, rpm);
  }
  ctx.lineCap = "round";
  ctx.strokeStyle = ink.needle;
  ctx.globalAlpha = 0.16;
  ctx.lineWidth = 9;
  roundLine(ctx, speed, 8, R_NEEDLE - 2);
  ctx.globalAlpha = 1;
  ctx.lineWidth = 3;
  roundLine(ctx, speed, 0, R_NEEDLE);
  ctx.beginPath();
  ctx.arc(ROUND_C, ROUND_C, 8, 0, Math.PI * 2);
  ctx.fillStyle = ink.hub;
  ctx.fill();
  if (ink.hubEdge !== null) {
    ctx.lineWidth = 1;
    ctx.strokeStyle = ink.hubEdge;
    ctx.stroke();
  }
  if (feed !== null) {
    // The gear in the hub's foot: R in reverse, D and the gear going forward, S and the gear in Sport.
    const gear = gearShown(feed.gear, feed.boost);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = gear.letter === "S" ? ink.needle : ink.number;
    ctx.font = `600 25px ${FONT}`;
    ctx.fillText(`${gear.letter}${gear.number}`, ROUND_C, R_GEAR_Y);
  }
}

/** The gauges' canvas, added to `container` and not displayed until a frame is given a feed; a touch driver's plate under it and the stick. */
export function createGauges(container: HTMLElement, unit: SpeedUnit): Gauges {
  const plate = document.createElement("div");
  plate.className = "gauge-plate";
  plate.setAttribute("aria-hidden", "true");
  plate.style.cssText = PLATE_CSS;
  const el = document.createElement("canvas");
  el.className = "gauges";
  el.setAttribute("aria-hidden", "true");
  el.style.cssText = "position:absolute;display:none;pointer-events:none;opacity:0";
  container.append(plate, el);
  const face = document.createElement("canvas");
  let faceKey = "";
  let px = 0;
  let placed = "";
  let shown = 0;
  let displayed = false;
  let plated = false;
  let rpm = 0;
  let speed = 0;

  return {
    el,
    frame(feed, dt, viewW, viewH, dashShown, hidden, touch) {
      const want = feed !== null && !hidden ? 1 : 0;
      // Held where it is once there: at 1 it is not stepped down and back each frame.
      shown = want > shown ? Math.min(shown + dt / FADE, 1) : want < shown ? Math.max(shown - dt / FADE, 0) : shown;
      if (shown === 0) {
        if (displayed) {
          el.style.display = "none";
          plate.style.display = "none";
          displayed = false;
          plated = false;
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
      if (plated !== touch) {
        plated = touch;
        plate.style.display = touch ? "block" : "none";
      }
      if (touch) plate.style.opacity = String(shown);

      const look: GaugeLook = touch ? "soft" : "car";
      const dock: DockLayout | null = touch ? dockLayout(viewW, viewH, dashShown) : null;
      const at = dock === null ? gaugeLayout(viewW, viewH, dashShown) : dock.gauges;
      const where = `${at.w}|${at.left}|${at.bottom}|${dock === null ? "" : `${dock.plate.w}|${dock.plate.h}`}`;
      if (where !== placed) {
        placed = where;
        el.style.width = `${at.w}px`;
        el.style.height = `${at.h}px`;
        el.style.left = `calc(${at.left}px + env(safe-area-inset-left, 0px))`;
        el.style.bottom = `calc(${at.bottom}px + env(safe-area-inset-bottom, 0px))`;
        if (dock !== null) {
          const p = dock.plate;
          plate.style.width = `${p.w}px`;
          plate.style.height = `${p.h}px`;
          plate.style.left = `calc(${p.left}px + env(safe-area-inset-left, 0px))`;
          plate.style.bottom = `calc(${p.bottom}px + env(safe-area-inset-bottom, 0px))`;
          plate.style.borderRadius = `${p.round}px`;
        }
      }
      // The frame each look is drawn in: the round gauge's square, or the car's panel.
      const frameW = touch ? ROUND : PANEL_W, frameH = touch ? ROUND : PANEL_H;
      const wantPx = Math.round(at.w * Math.min(window.devicePixelRatio || 1, DENSEST));
      if (wantPx !== px || el.height !== Math.round(wantPx * frameH / frameW)) {
        px = wantPx;
        el.width = px;
        el.height = Math.round(px * frameH / frameW);
      }
      const ctx = el.getContext("2d");
      if (ctx === null) return;
      const key = `${px}|${look}`;
      if (faceKey !== key) {
        faceKey = key;
        face.width = el.width;
        face.height = el.height;
        const fctx = face.getContext("2d");
        if (fctx !== null) {
          fctx.setTransform(px / frameW, 0, 0, px / frameW, 0, 0);
          if (touch) paintRound(fctx, unit);
          else paintFace(fctx, unit);
        }
      }
      if (feed !== null) {
        rpm = eased(rpm, rpmShare(feed.rpm), dt, NEEDLE_TAU);
        speed = eased(speed, speedShare(feed.speed, unit), dt, NEEDLE_TAU);
      }
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, el.width, el.height);
      ctx.drawImage(face, 0, 0);
      ctx.setTransform(px / frameW, 0, 0, px / frameW, 0, 0);
      if (touch) {
        roundLive(ctx, rpm, speed, feed);
        return;
      }
      const ink = INK.car;
      needle(ctx, ink, TACH_X, rpm);
      needle(ctx, ink, SPEED_X, speed);
      if (feed !== null) {
        const gear = gearShown(feed.gear, feed.boost);
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = ink.number;
        ctx.font = `300 34px ${FONT}`;
        ctx.fillText(gear.number, GEAR_X, GEAR_Y);
        ctx.fillStyle = gear.letter === "S" ? ink.needle : ink.number;
        ctx.font = `600 13px ${FONT}`;
        for (const [letter, x] of LETTERS) if (letter === gear.letter) ctx.fillText(letter, x, LETTER_Y);
      }
    },
    release() {
      plate.remove();
      el.remove();
    },
  };
}
