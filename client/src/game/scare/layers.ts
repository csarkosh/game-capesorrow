/**
 * A scare's layers: what the player (`player.ts`) has drawn over the game's canvas, a look at a time. Seven elements fixed over the whole
 * page, each its own blend with what is under it, so no blend reads the game's picture back (only the torn picture reads it, on a torn
 * or split frame). The picture's own three (the torn picture, the static over it and the edges) are put right after the game's canvas
 * where it is given (`under`), with no stacking of their own, so they lie over the game and under the HUD and its captions; the rest
 * are in the document's body (as the title card is, so the shell's emptying of its container never takes them) at `SCARE_Z` (over the
 * canvas, the HUD and the touch layer, under the pause panel and the title card):
 *
 *     game's canvas ─ torn picture ─ static over it (screen) ─ edges ─ HUD ─ touch layer ─ tint (hue) ─ light (color-dodge) ─ black
 *       ─ clip canvas (screen) ─ pause panel, title card
 *
 * - **The torn picture** (2D, the game's picture's size, laid as the game's canvas is: the whole page) is shown on a torn frame only: on it
 *   a few bands of the game's picture (`feed.ts`: the frame of its canvas's own stream, a frame or so late), each drawn back shifted
 *   sideways over a black sliver where it was. It lies under the tint, so the torn bands are tinted with the rest. Nothing is read of the
 *   game's picture on any other frame. Where it cannot be read (none given, or no frame of it yet), the scare tears its own layers
 *   instead: the tint's edge cut in the bands (`clip-path`), as the clip's bands are. **Split** (a frame with `split`), it is the whole
 *   picture copied once (one full-size pass), and the compositor splits it by an SVG filter on the element (its red moved back by the
 *   split, its blue on, its green where it was, in shares of the element's width); a torn split frame then copies each band over itself
 *   shifted and blacks the sliver it leaves. Where the picture cannot be read, or the layers are told not to split (`split`: the low
 *   tier), nothing is split.
 * - **The tint** is a colour laid over with `mix-blend-mode: hue`: the picture turned to the colour's hue, keeping its own saturation and
 *   light, on the compositor.
 * - **The light** raises the picture's own light where a state with no clip is brighter: a grey dodged over it (`color-dodge`: the picture
 *   divided by one less the grey, so a grey of 1 - 1/b is the picture times b).
 * - **The black** is black: for `black`, and under a `solid` or `static` state (the game not seen).
 * - **The clip's canvas** (2D, the clip frames' size, laid over the page as `object-fit: cover`) is screened over all of it, so its black
 *   is nothing: a glimpse at its opacity in the build; over the black, the clip itself. On it: the clip's frame scaled, shifted and
 *   mirrored about the middle, its light times `bright` (drawn again with `lighter` for each whole step past one), and torn (each band
 *   cut out and drawn again shifted); or the static, a field of white television static from `STATIC_TILES` patterns made once and
 *   picked and shifted by the frame's own number, never made on the beat, with the clip screened over it or drawn dark on it (the
 *   static multiplied by the clip's inverse, which is made on a second canvas off the page, `scratch`); or the patterned static
 *   (`pattern.ts`), painted into the pixels of a third canvas off the page, half the frame's size, and drawn from it scaled up to the
 *   canvas without smoothing (the grain is coarse): the canvas, its pixels and the painter are made once, with the static's patterns,
 *   and a frame of it paints into them, allocating nothing.
 * - **The static over the picture** (`snow`): the same static, at its strength, on a canvas of its own the clip canvas's size, screened
 *   over the game that is still seen.
 * - **The edges** (`edge`): a radial gradient laid over everything, clear in the middle to dark at the edges, as dark as the look says.
 *
 * None of them takes a pointer or focus (`pointer-events: none`, `inert`, no `tabindex`) or is read by assistive technology
 * (`aria-hidden`). Hidden ones are `visibility: hidden`, so showing one is no new layer; `warm` shows every layer (the torn picture, the
 * tint, the light, the black and the canvas) once under the scene's opening cover, and draws the finish's costliest frames once on the
 * canvas (static with the clip dark on it, and screened, mirrored and brightened over it, so every blend is first used then), so no
 * first use falls on the sting. `composite` draws what is shown onto another canvas with the same
 * blends (a recording of the picture, `picture.ts`). `dispose` takes them off the page and frees the canvases. Where there is no 2D canvas
 * nothing is put on the page and making them throws.
 */
import type { GameImage } from "./feed.js";
import { PATTERN_H, PATTERN_W, createPatternPainter } from "./pattern.js";
import type { ScareLayers } from "./player.js";
import type { ScareLook } from "./score.js";

/** Over the touch layer (15), under the pause panel (18) and the title card (45). */
export const SCARE_Z = 17;

/** The clip canvas's size until the clip's own is known: made under the scene's opening cover, so static is never made on the beat. */
export const SCARE_SIZE: { readonly width: number; readonly height: number } = { width: 640, height: 360 };

/** How many static patterns are made, and their side (px of the clip's canvas). */
export const STATIC_TILES = 4;
export const STATIC_SIDE = 128;
/** The static's grey: from this to white, so a full field is a bright grainy grey-white. */
const STATIC_FLOOR = 0.45;
/** The edges' darkness: clear to this share of the ellipse through the edges' middles, as dark as the look says at this share. */
export const EDGE_CLEAR = 0.55;
export const EDGE_DARK = 1.15;

/** The looks the layers are warmed with: static with the clip dark on it, and static with it screened, mirrored and brightened over. */
const WARM_BASE: ScareLook = {
  tint: null, clip: 0, opacity: 1, bright: 1, scale: 1.3, dx: 0.02, dy: 0, mirror: false, bands: null, tintPath: null, light: null,
  black: false, solid: false, static: 0.85, dark: true, pattern: -1, turn: 0, grain: 1, sound: null, level: 0, sounds: [], duck: -1, gain: null, gainLevel: 0, split: 0, snow: 0, edge: 0,
};
const WARM_LOOKS: readonly ScareLook[] = [
  WARM_BASE,
  { ...WARM_BASE, static: 0.4, dark: false, mirror: true, opacity: 0.7, bright: 2, grain: 2 },
  // The patterned static, so its picture is first drawn and scaled up here.
  { ...WARM_BASE, clip: -1, static: 0, dark: false, pattern: 0.5, turn: 3, grain: 3 },
];


export type ScareSurface = ScareLayers & {
  /** The clip canvas's size (the clip frames' size); the static's patterns are made with it, once. */
  size(width: number, height: number): void;
  /** The torn picture sized to the game's picture where that is known and has changed: told each frame while the picture is read. */
  fit(): void;
  /** Shown (under the scene's opening cover) or hidden, so the blends are made before their first use. */
  warm(on: boolean): void;
  /** What is shown, drawn onto `ctx` over `w` by `h` with the screen's own blends. */
  composite(ctx: CanvasRenderingContext2D, w: number, h: number): void;
  dispose(): void;
};

/** A small hash of a number: the static's pattern and place for a frame. */
function mix(n: number): number {
  let t = (n + 0x6d2b79f5) >>> 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return (t ^ (t >>> 14)) >>> 0;
}

/** How the layers stand on the page: `under`, the game's canvas, after which the picture's own layers are put (so they lie under the HUD); `split`, whether the picture is split at all (not on the low tier). */
export type ScareLayersOptions = { readonly under?: Element | null; readonly split?: boolean };

let filters = 0;

export function createScareLayers(doc: Document, z = SCARE_Z, game: GameImage | null = null, opts: ScareLayersOptions = {}): ScareSurface {
  const splits = opts.split !== false;
  const under = opts.under !== null && opts.under !== undefined && typeof (opts.under as Partial<Element>).after === "function" ? opts.under : null;
  const cover = (el: HTMLElement, name: string, own = false): void => {
    el.setAttribute("aria-hidden", "true");
    el.setAttribute("inert", "");
    el.setAttribute("data-scare", name);
    Object.assign(el.style, {
      position: "fixed",
      top: "0",
      left: "0",
      width: "100%",
      height: "100%",
      // The picture's own layers, by the game's canvas, stack with it in the page's order: under the HUD that comes after it.
      zIndex: own && under !== null ? "" : String(z),
      pointerEvents: "none",
      userSelect: "none",
      visibility: "hidden",
    });
  };
  const torn = doc.createElement("canvas");
  cover(torn, "torn", true);
  Object.assign(torn.style, { mixBlendMode: "normal", objectFit: "fill" });
  torn.width = Math.max(2, game?.width ?? 0);
  torn.height = Math.max(2, game?.height ?? 0);
  const tint = doc.createElement("div");
  cover(tint, "tint");
  Object.assign(tint.style, { mixBlendMode: "hue", clipPath: "none" });
  const light = doc.createElement("div");
  cover(light, "light");
  light.style.mixBlendMode = "color-dodge";
  const black = doc.createElement("div");
  cover(black, "black");
  black.style.background = "#000";
  const canvas = doc.createElement("canvas");
  cover(canvas, "clip");
  Object.assign(canvas.style, { mixBlendMode: "screen", objectFit: "cover", objectPosition: "center" });
  canvas.width = 2;
  canvas.height = 2;
  const scratch = doc.createElement("canvas");
  scratch.width = 2;
  scratch.height = 2;
  // Nothing is put on the page where there is no 2D canvas to draw on: the scene then has no scare.
  const ctx = canvas.getContext("2d");
  const sctx = scratch.getContext("2d");
  const tctx = torn.getContext("2d");
  if (ctx === null || sctx === null || tctx === null) throw new Error("the scare's layers need a 2D canvas");
  /** The static over the game's picture: its own canvas, screened, under the HUD. */
  const snow = doc.createElement("canvas");
  cover(snow, "snow", true);
  Object.assign(snow.style, { mixBlendMode: "screen", objectFit: "cover", objectPosition: "center" });
  snow.width = 2;
  snow.height = 2;
  const nctx = snow.getContext("2d");
  if (nctx === null) throw new Error("the scare's layers need a 2D canvas");
  const edge = doc.createElement("div");
  cover(edge, "edge", true);
  edge.style.mixBlendMode = "normal";
  // The split: a filter the compositor runs over the torn picture (its red moved back, its blue on, in shares of its width).
  const SVG = "http://www.w3.org/2000/svg";
  const filterId = `scare-split-${++filters}`;
  const svg = doc.createElementNS(SVG, "svg") as SVGSVGElement;
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("width", "0");
  svg.setAttribute("height", "0");
  svg.setAttribute("style", "position: absolute; width: 0; height: 0; overflow: hidden");
  const filter = doc.createElementNS(SVG, "filter");
  for (const [k, v] of [["id", filterId], ["primitiveUnits", "objectBoundingBox"], ["color-interpolation-filters", "sRGB"], ["x", "-0.05"], ["width", "1.1"]] as const) filter.setAttribute(k, v);
  const prim = (tag: string, attrs: Record<string, string>): Element => {
    const e = doc.createElementNS(SVG, tag);
    for (const k of Object.keys(attrs)) e.setAttribute(k, attrs[k] as string);
    filter.append(e);
    return e;
  };
  const ONLY = (r: number, g: number, b: number): string => `${r} 0 0 0 0  0 ${g} 0 0 0  0 0 ${b} 0 0  0 0 0 1 0`;
  prim("feColorMatrix", { in: "SourceGraphic", type: "matrix", values: ONLY(1, 0, 0), result: "red" });
  const redOff = prim("feOffset", { in: "red", dx: "0", dy: "0", result: "redOff" });
  prim("feColorMatrix", { in: "SourceGraphic", type: "matrix", values: ONLY(0, 1, 0), result: "green" });
  prim("feColorMatrix", { in: "SourceGraphic", type: "matrix", values: ONLY(0, 0, 1), result: "blue" });
  const blueOff = prim("feOffset", { in: "blue", dx: "0", dy: "0", result: "blueOff" });
  prim("feComposite", { in: "redOff", in2: "green", operator: "arithmetic", k2: "1", k3: "1", result: "redGreen" });
  prim("feComposite", { in: "redGreen", in2: "blueOff", operator: "arithmetic", k2: "1", k3: "1" });
  svg.append(filter);
  doc.body.append(svg);
  // The picture's own three by the game's canvas where it is given (under the HUD), else first in the body; the rest over the page.
  if (under !== null) (under as Element & { after(...e: Node[]): void }).after(torn, snow, edge);
  else doc.body.append(torn, snow, edge);
  doc.body.append(tint, light, black, canvas);
  let patterns: CanvasPattern[] = [];
  let snowPatterns: CanvasPattern[] = [];
  /** The patterned static's own canvas off the page, its pixels and its painter: made once, with the static's patterns. */
  let patternPic: { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D; image: ImageData; painter: ReturnType<typeof createPatternPainter> } | null = null;

  // What is shown, as written to the page.
  let tornOn = false, tintOn = false, lightOn = false, blackOn = false, canvasOn = false, edgeOn = false, snowOn = false;
  let tintColour = "", tintPath = "none", lightGrey = "", edgeDark = -1, splitBy = -1, filterOn = "";
  let tintBands: Float64Array | null = null;
  let gone = false;

  const vis = (el: HTMLElement, on: boolean, was: boolean): boolean => {
    if (on !== was) el.style.visibility = on ? "visible" : "hidden";
    return on;
  };
  const setTint = (colour: string, path: string): void => {
    if (colour !== tintColour) tint.style.background = tintColour = colour;
    if (path !== tintPath) tint.style.clipPath = tintPath = path;
  };
  const setLight = (grey: string): void => {
    if (grey !== lightGrey) light.style.background = lightGrey = grey;
  };
  const setEdge = (dark: number): void => {
    if (dark === edgeDark) return;
    edgeDark = dark;
    edge.style.background = `radial-gradient(ellipse closest-side at 50% 50%, rgba(0, 0, 0, 0) ${Math.round(EDGE_CLEAR * 100)}%, rgba(0, 0, 0, ${dark}) ${Math.round(EDGE_DARK * 100)}%)`;
  };
  /** The split's filter on the torn picture by `by` of its width (none at 0), its offsets written only as they change. */
  const setSplit = (by: number): void => {
    const want = by > 0 ? `url(#${filterId})` : "none";
    if (want !== filterOn) torn.style.filter = filterOn = want;
    if (by > 0 && by !== splitBy) {
      splitBy = by;
      redOff.setAttribute("dx", String(-by));
      blueOff.setAttribute("dx", String(by));
    }
  };
  /** The game's canvas's size on the torn picture, where it has changed (and under the cover as it is warmed). */
  const fitTorn = (): void => {
    if (game === null || !(game.width > 0 && game.height > 0)) return;
    const w = game.width, h = game.height;
    if (torn.width !== w || torn.height !== h) {
      torn.width = w;
      torn.height = h;
    }
  };
  /**
   * The game's picture torn or split as the look has it, read now. Split: the whole picture copied once (the compositor's filter splits
   * it), its bands, where torn, copied over themselves shifted, each sliver left black: one full-size pass and the bands. Else its bands,
   * drawn back shifted over a black sliver where each was. False where it cannot be read.
   */
  const tear = (bands: Float64Array | null, split: boolean): boolean => {
    const image = game?.image() ?? null;
    if (image === null) return false;
    fitTorn();
    const W = torn.width, H = torn.height;
    tctx.setTransform(1, 0, 0, 1, 0, 0);
    tctx.globalAlpha = 1;
    tctx.globalCompositeOperation = "source-over";
    tctx.clearRect(0, 0, W, H);
    if (split) {
      tctx.drawImage(image, 0, 0, W, H);
      if (bands === null) return true;
      tctx.fillStyle = "#000";
      for (let i = 0; i < bands.length; i += 3) {
        const y0 = (bands[i] as number) * H, h = ((bands[i + 1] as number) - (bands[i] as number)) * H, s = (bands[i + 2] as number) * W;
        tctx.drawImage(torn, 0, y0, W, h, s, y0, W, h);
        if (s > 0) tctx.fillRect(0, y0, s, h);
        else tctx.fillRect(W + s, y0, -s, h);
      }
      return true;
    }
    if (bands === null) return false;
    tctx.fillStyle = "#000";
    for (let i = 0; i < bands.length; i += 3) {
      const y0 = (bands[i] as number) * H, h = ((bands[i + 1] as number) - (bands[i] as number)) * H;
      tctx.fillRect(0, y0, W, h);
      tctx.drawImage(image, 0, y0, W, h, (bands[i + 2] as number) * W, y0, W, h);
    }
    return true;
  };

  /** The static's patterns: grey noise from `STATIC_FLOOR` to white, made once. */
  const makePatterns = (): void => {
    if (patternPic === null) {
      const pc = doc.createElement("canvas");
      pc.width = PATTERN_W;
      pc.height = PATTERN_H;
      const pctx = pc.getContext("2d");
      if (pctx !== null) patternPic = { canvas: pc, ctx: pctx, image: pctx.createImageData(PATTERN_W, PATTERN_H), painter: createPatternPainter() };
    }
    if (patterns.length > 0) return;
    let seed = 0x5ca7;
    for (let i = 0; i < STATIC_TILES; i++) {
      const tile = doc.createElement("canvas");
      tile.width = STATIC_SIDE;
      tile.height = STATIC_SIDE;
      const t = tile.getContext("2d") as CanvasRenderingContext2D;
      const img = t.createImageData(STATIC_SIDE, STATIC_SIDE);
      for (let p = 0; p < img.data.length; p += 4) {
        seed = mix(seed);
        const v = Math.round(255 * (STATIC_FLOOR + (1 - STATIC_FLOOR) * (seed / 4294967296)));
        img.data[p] = v;
        img.data[p + 1] = v;
        img.data[p + 2] = v;
        img.data[p + 3] = 255;
      }
      t.putImageData(img, 0, 0);
      const pattern = ctx.createPattern(tile, "repeat");
      if (pattern !== null) patterns.push(pattern);
      const own = nctx.createPattern(tile, "repeat");
      if (own !== null) snowPatterns.push(own);
    }
  };

  /** The clip's light drawn once on `c`, scaled, shifted (by `shift` more of the width) and mirrored about the middle, brightened. */
  const passes = (c: CanvasRenderingContext2D, look: ScareLook, img: CanvasImageSource, W: number, H: number, shift: number): void => {
    const s = look.scale;
    c.setTransform(look.mirror ? -s : s, 0, 0, s, W / 2 + (look.dx + shift) * W, H / 2 + look.dy * H);
    c.globalCompositeOperation = "source-over";
    c.globalAlpha = look.opacity * Math.min(1, look.bright);
    c.drawImage(img, -W / 2, -H / 2, W, H);
    for (let more = look.bright - 1; more > 1e-9; more -= 1) {
      c.globalCompositeOperation = "lighter";
      c.globalAlpha = look.opacity * Math.min(1, more);
      c.drawImage(img, -W / 2, -H / 2, W, H);
    }
  };

  /** The clip's light on `c` (cleared to black first), torn in its bands where the look is. */
  const paintClip = (c: CanvasRenderingContext2D, look: ScareLook, img: CanvasImageSource, W: number, H: number): void => {
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalCompositeOperation = "source-over";
    c.globalAlpha = 1;
    c.fillStyle = "#000";
    c.fillRect(0, 0, W, H);
    passes(c, look, img, W, H, 0);
    const bands = look.bands;
    if (bands === null) return;
    for (let i = 0; i < bands.length; i += 3) {
      const y0 = (bands[i] as number) * H, y1 = (bands[i + 1] as number) * H;
      c.save();
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.beginPath();
      c.rect(0, y0, W, y1 - y0);
      c.clip();
      c.globalCompositeOperation = "source-over";
      c.globalAlpha = 1;
      c.fillStyle = "#000";
      c.fillRect(0, y0, W, y1 - y0);
      passes(c, look, img, W, H, bands[i + 2] as number);
      c.restore();
    }
  };

  /** The static at `alpha` on `c` (with its own patterns), a pattern and its place by the frame's own number. */
  const grain = (c: CanvasRenderingContext2D, own: readonly CanvasPattern[], look: ScareLook, alpha: number, W: number, H: number): void => {
    makePatterns();
    const pattern = own[look.grain % STATIC_TILES];
    if (pattern === undefined) return;
    const h = mix(look.grain);
    const ox = h % STATIC_SIDE, oy = (h >>> 8) % STATIC_SIDE;
    c.setTransform(1, 0, 0, 1, ox, oy);
    c.globalCompositeOperation = "source-over";
    c.globalAlpha = alpha;
    c.fillStyle = pattern;
    c.fillRect(-ox, -oy, W, H);
  };
  /** The static over the game's picture, on its own canvas: black (which its screen makes nothing), and the static at its strength. */
  const drawSnow = (look: ScareLook): void => {
    const W = snow.width, H = snow.height;
    nctx.setTransform(1, 0, 0, 1, 0, 0);
    nctx.globalCompositeOperation = "source-over";
    nctx.globalAlpha = 1;
    nctx.fillStyle = "#000";
    nctx.fillRect(0, 0, W, H);
    grain(nctx, snowPatterns, look, look.snow, W, H);
  };

  const draw = (look: ScareLook, img: CanvasImageSource | null): void => {
    const W = canvas.width, H = canvas.height;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = 1;
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, W, H);
    if (look.pattern >= 0) {
      // The patterned static: painted into its own pixels, put on its canvas, scaled up to this one without smoothing.
      makePatterns();
      const p = patternPic;
      if (p === null) return;
      p.painter.paint(p.image.data, look.pattern, look.turn, look.grain);
      p.ctx.putImageData(p.image, 0, 0);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(p.canvas, 0, 0, W, H);
      ctx.imageSmoothingEnabled = true;
      return;
    }
    if (look.static <= 0) {
      if (img !== null) paintClip(ctx, look, img, W, H);
      return;
    }
    grain(ctx, patterns, look, look.static, W, H);
    if (img === null) return;
    paintClip(sctx, look, img, W, H);
    if (look.dark) {
      // The clip's inverse: its light taken from white.
      sctx.setTransform(1, 0, 0, 1, 0, 0);
      sctx.globalAlpha = 1;
      sctx.globalCompositeOperation = "difference";
      sctx.fillStyle = "#fff";
      sctx.fillRect(0, 0, W, H);
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = look.dark ? "multiply" : "screen";
    ctx.drawImage(scratch, 0, 0);
  };

  /** A tint's torn edge as a path over `w` by `h`: down its left side and up its right, each band's edges shifted. */
  const tornPath = (c: CanvasRenderingContext2D, bands: Float64Array, w: number, h: number): void => {
    c.beginPath();
    c.moveTo(0, 0);
    for (let i = 0; i < bands.length; i += 3) {
      const y0 = (bands[i] as number) * h, y1 = (bands[i + 1] as number) * h, l = Math.max(0, bands[i + 2] as number) * w;
      c.lineTo(0, y0);
      c.lineTo(l, y0);
      c.lineTo(l, y1);
      c.lineTo(0, y1);
    }
    c.lineTo(0, h);
    c.lineTo(w, h);
    for (let i = bands.length - 3; i >= 0; i -= 3) {
      const y0 = (bands[i] as number) * h, y1 = (bands[i + 1] as number) * h, r = Math.min(1, 1 + (bands[i + 2] as number)) * w;
      c.lineTo(w, y1);
      c.lineTo(r, y1);
      c.lineTo(r, y0);
      c.lineTo(w, y0);
    }
    c.lineTo(w, 0);
    c.closePath();
  };

  return {
    show(look, img) {
      if (gone) return;
      // The game's picture torn or split, under the tint: only where the frame is and the picture is seen (split only where it may be).
      const split = splits && look.split > 0;
      const tornNow = (look.bands !== null || split) && !look.black && !look.solid && look.static <= 0 && look.pattern < 0 && tear(look.bands, split);
      setSplit(tornNow && split ? look.split : 0);
      tornOn = vis(torn, tornNow, tornOn);
      if (look.snow > 0) drawSnow(look);
      snowOn = vis(snow, look.snow > 0, snowOn);
      const on = look.tint !== null;
      // Where the picture could not be torn, the tint's own edge is.
      const own = !tornNow && look.tintPath !== null;
      if (on) setTint(look.tint as string, own ? (look.tintPath as string) : "none");
      tintBands = on && own ? look.bands : null;
      tintOn = vis(tint, on, tintOn);
      if (look.light !== null) setLight(look.light);
      lightOn = vis(light, look.light !== null, lightOn);
      blackOn = vis(black, look.black || look.solid || look.static > 0 || look.pattern >= 0, blackOn);
      const drawn = !look.black && (look.static > 0 || look.pattern >= 0 || img !== null);
      if (drawn) draw(look, img);
      canvasOn = vis(canvas, drawn, canvasOn);
      if (look.edge > 0) setEdge(look.edge);
      edgeOn = vis(edge, look.edge > 0, edgeOn);
    },
    clear() {
      if (gone) return;
      tornOn = vis(torn, false, tornOn);
      tintOn = vis(tint, false, tintOn);
      lightOn = vis(light, false, lightOn);
      blackOn = vis(black, false, blackOn);
      canvasOn = vis(canvas, false, canvasOn);
      edgeOn = vis(edge, false, edgeOn);
      snowOn = vis(snow, false, snowOn);
    },
    fit() {
      if (!gone) fitTorn();
    },
    size(width, height) {
      if (gone) return;
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
        scratch.width = width;
        scratch.height = height;
        snow.width = width;
        snow.height = height;
      }
      makePatterns();
    },
    warm(on) {
      if (gone) return;
      if (on) {
        // The clip canvas at its default size and the static's patterns made, before the clip's size is known.
        if (canvas.width <= 2 && canvas.height <= 2) {
          canvas.width = scratch.width = snow.width = SCARE_SIZE.width;
          canvas.height = scratch.height = snow.height = SCARE_SIZE.height;
        }
        makePatterns();
        fitTorn();
        tctx.clearRect(0, 0, torn.width, torn.height);
        setTint("#f00", "none");
        tintBands = null;
        setLight("rgb(85, 85, 85)");
        setEdge(0.5);
        // The split's filter on the torn picture and the static over the picture, so neither is first made as the creature is first seen.
        if (splits) setSplit(0.01);
        drawSnow(WARM_BASE);
        // The finish's costliest frames drawn once now (the static with the clip dark on it, then screened bright over it), the
        // clip's canvas standing in for the clip: every blend it uses is first used here, not on the sting. Then left black.
        for (const look of WARM_LOOKS) draw(look, canvas);
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.globalCompositeOperation = "source-over";
        ctx.globalAlpha = 1;
        ctx.fillStyle = "#000";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }
      tornOn = vis(torn, on && game !== null, tornOn);
      tintOn = vis(tint, on, tintOn);
      lightOn = vis(light, on, lightOn);
      blackOn = vis(black, on, blackOn);
      canvasOn = vis(canvas, on, canvasOn);
      edgeOn = vis(edge, on, edgeOn);
      snowOn = vis(snow, on, snowOn);
      if (!on) setSplit(0);
    },
    composite(c, w, h) {
      if (gone || !(tornOn || tintOn || lightOn || blackOn || canvasOn || edgeOn || snowOn)) return;
      c.save();
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.globalAlpha = 1;
      // The picture's own first, as they lie under the rest.
      if (tornOn) {
        c.globalCompositeOperation = "source-over";
        if (filterOn !== "none" && filterOn !== "") c.filter = filterOn;
        c.drawImage(torn, 0, 0, w, h);
        c.filter = "none";
      }
      if (snowOn) {
        const k = Math.max(w / snow.width, h / snow.height);
        const dw = snow.width * k, dh = snow.height * k;
        c.globalCompositeOperation = "screen";
        c.drawImage(snow, (w - dw) / 2, (h - dh) / 2, dw, dh);
      }
      if (edgeOn && edgeDark > 0) {
        // As the page's gradient: an ellipse through the edges' middles, clear to `EDGE_CLEAR` of it, as dark as the look at `EDGE_DARK`.
        c.save();
        c.globalCompositeOperation = "source-over";
        c.translate(w / 2, h / 2);
        c.scale(w / 2, h / 2);
        const g = c.createRadialGradient(0, 0, 0, 0, 0, EDGE_DARK);
        g.addColorStop(EDGE_CLEAR / EDGE_DARK, "rgba(0, 0, 0, 0)");
        g.addColorStop(1, `rgba(0, 0, 0, ${edgeDark})`);
        c.fillStyle = g;
        c.fillRect(-2, -2, 4, 4);
        c.restore();
      }
      if (tintOn) {
        c.save();
        c.globalCompositeOperation = "hue";
        c.fillStyle = tintColour;
        if (tintBands !== null) {
          tornPath(c, tintBands, w, h);
          c.clip();
        }
        c.fillRect(0, 0, w, h);
        c.restore();
      }
      if (lightOn) {
        c.globalCompositeOperation = "color-dodge";
        c.fillStyle = lightGrey;
        c.fillRect(0, 0, w, h);
      }
      if (blackOn) {
        c.globalCompositeOperation = "source-over";
        c.fillStyle = "#000";
        c.fillRect(0, 0, w, h);
      }
      if (canvasOn) {
        // As `object-fit: cover`: the canvas scaled to cover, its middle in the middle.
        const k = Math.max(w / canvas.width, h / canvas.height);
        const dw = canvas.width * k, dh = canvas.height * k;
        c.globalCompositeOperation = "screen";
        c.drawImage(canvas, (w - dw) / 2, (h - dh) / 2, dw, dh);
      }
      c.restore();
    },
    dispose() {
      if (gone) return;
      gone = true;
      torn.remove();
      torn.width = 0;
      torn.height = 0;
      tint.remove();
      light.remove();
      black.remove();
      canvas.remove();
      edge.remove();
      snow.remove();
      snow.width = 0;
      snow.height = 0;
      svg.remove();
      snowPatterns = [];
      canvas.width = 0;
      canvas.height = 0;
      scratch.width = 0;
      scratch.height = 0;
      patterns = [];
      if (patternPic !== null) {
        patternPic.canvas.width = 0;
        patternPic.canvas.height = 0;
        patternPic = null;
      }
    },
  };
}
