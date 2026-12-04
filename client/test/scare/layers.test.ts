import { describe, expect, it } from "vitest";
import { SCARE_SIZE, SCARE_Z, STATIC_TILES, createScareLayers } from "../../src/game/scare/layers.js";
import { makeScore, type ScareLook, type ScareState } from "../../src/game/scare/score.js";
import { createPatternPainter, PATTERN_H, PATTERN_W } from "../../src/game/scare/pattern.js";
import { FakeCtx, FakeEl, fakeDoc } from "./fakeDom.js";

/** The layers over the game's canvas: the torn picture, the tint, the light, the black and the clip's canvas, told what to show by the player. */

/** One state resolved as the score resolves it. */
function look(state: ScareState): ScareLook {
  return makeScore({ sections: [{ name: "s", anchor: "a", cues: [{ at: 0, states: [state] }] }], calm: [] }).full[0]!.looks[0]!;
}
const IMG = { width: 640, height: 360, name: "frame" };

function setUp(withGame = true, opts: { under?: boolean; split?: boolean } = {}) {
  const { doc, body, made } = fakeDoc();
  /** The game's canvas, as the torn picture reads it: its drawing buffer's size. */
  const game = new FakeEl("canvas");
  game.width = 1280;
  game.height = 720;
  /** The page's own: the game's canvas, then the HUD, in one container. */
  const container = new FakeEl("div");
  const hud = new FakeEl("div");
  if (opts.under === true) {
    body.append(container);
    container.append(game, hud);
  }
  /** The game's picture as the layers are handed it (the feed's): its frame, or none yet. */
  const picture = { live: true, image: () => (picture.live ? game : null), width: 1280, height: 720 };
  const layers = createScareLayers(doc as never, SCARE_Z, withGame ? (picture as never) : null, { ...(opts.under === true ? { under: game as never } : {}), ...(opts.split === undefined ? {} : { split: opts.split }) });
  const el = (name: string): FakeEl => made.find((e) => e.getAttribute("data-scare") === name)!;
  const [torn, tint, light, black, canvas, snow, edge] = ["torn", "tint", "light", "black", "clip", "snow", "edge"].map(el) as [FakeEl, FakeEl, FakeEl, FakeEl, FakeEl, FakeEl, FakeEl];
  layers.size(640, 360);
  const ctx = canvas.getContext("2d")!;
  const tornCtx = torn.getContext("2d")!;
  /** The torn picture's reads of the game's canvas. */
  const reads = (): unknown[][] => tornCtx.named("drawImage").filter((c) => c[1] === game);
  const named: [FakeEl, string][] = [[torn, "torn"], [snow, "snow"], [edge, "edge"], [tint, "tint"], [light, "light"], [black, "black"], [canvas, "canvas"]];
  const shown = (): string[] => named.filter(([e]) => e.style.visibility === "visible").map(([, n]) => n);
  /** The canvas the clip is drawn on off the page, for its darkness and its screen over the static. */
  const scratch = (): FakeEl => made.filter((e) => e.tag === "canvas" && e !== canvas && e !== snow && e.parent === null && e.width === canvas.width)[0]!;
  return { doc, body, made, game, hud, container, picture, layers, torn, tornCtx, reads, tint, light, black, canvas, snow, edge, ctx, shown, scratch };
}

describe("the scare's layers", () => {
  it("are seven elements over the game's canvas, under the pause panel, that never hold a pointer or focus and are hidden from assistive technology", () => {
    const s = setUp();
    // With no game's canvas to stand by: in the body, the picture's own three first, under the rest.
    expect(s.body.children.filter((e) => e.tag !== "svg").map((e) => e.getAttribute("data-scare"))).toEqual(["torn", "snow", "edge", "tint", "light", "black", "clip"]);
    expect(SCARE_Z).toBe(17);
    for (const el of [s.torn, s.tint, s.light, s.black, s.canvas, s.snow, s.edge]) {
      expect(el.style.position).toBe("fixed");
      expect(el.style.zIndex).toBe(String(SCARE_Z));
      expect(el.style.pointerEvents).toBe("none");
      expect(el.getAttribute("aria-hidden")).toBe("true");
      expect(el.hasAttribute("inert")).toBe(true);
      expect(el.hasAttribute("tabindex")).toBe(false);
      expect(el.style.visibility).toBe("hidden");
    }
    // The tint takes the game's picture's light with its own hue; the clip is screened over what is under it, so its black is nothing.
    expect(s.tint.style.mixBlendMode).toBe("hue");
    // The torn picture lies over the game's as it is, under the tint, laid as the game's canvas is: the whole page.
    expect(s.torn.style.mixBlendMode).toBe("normal");
    expect(s.torn.style.objectFit).toBe("fill");
    expect([s.torn.width, s.torn.height]).toEqual([1280, 720]);
    // The picture's own light raised by a grey dodged over it: a picture times 1 / (1 - grey).
    expect(s.light.style.mixBlendMode).toBe("color-dodge");
    expect(s.canvas.style.mixBlendMode).toBe("screen");
    expect(s.canvas.style.objectFit).toBe("cover");
    expect(s.black.style.background).toBe("#000");
    expect([s.canvas.width, s.canvas.height]).toEqual([640, 360]);
  });

  it("turns the picture to the tint's colour for a frame, and nothing else", () => {
    const s = setUp();
    s.layers.show(look({ tint: "#ff0000" }), null);
    expect(s.shown()).toEqual(["tint"]);
    expect(s.tint.style.background).toBe("#ff0000");
    expect(s.tint.style.clipPath).toBe("none");
    expect(s.ctx.named("drawImage")).toEqual([]);
  });

  it("brightens the game's picture under the tint where a state with no clip is brighter: a grey dodged over it", () => {
    const s = setUp();
    s.layers.show(look({ tint: "#ff0000", bright: 1.5 }), null);
    expect(s.shown()).toEqual(["tint", "light"]);
    // 1 / (1 - 85/255) = 1.5.
    expect(s.light.style.background).toBe("rgb(85, 85, 85)");
    s.layers.show(look({ tint: "#ff0000" }), null);
    expect(s.shown()).toEqual(["tint"]);
  });

  it("lays a glimpse of the clip over the tinted picture at its opacity, on black that the screen makes nothing", () => {
    const s = setUp();
    s.layers.show(look({ tint: "#ff0000", clip: 0.1, opacity: 0.25 }), IMG as never);
    expect(s.shown()).toEqual(["tint", "canvas"]);
    const fills = s.ctx.named("fillRect");
    expect(fills[0]).toEqual(["fillRect", 0, 0, 640, 360]);
    const draws = s.ctx.named("drawImage");
    expect(draws).toEqual([["drawImage", IMG, -320, -180, 640, 360]]);
    // Drawn at the state's opacity, over the black, in the frame's middle.
    const i = s.ctx.calls.findIndex((c) => c[0] === "drawImage");
    const before = s.ctx.calls.slice(0, i);
    expect(before.filter((c) => c[0] === "globalAlpha=").at(-1)).toEqual(["globalAlpha=", 0.25]);
    expect(before.filter((c) => c[0] === "globalCompositeOperation=").at(-1)).toEqual(["globalCompositeOperation=", "source-over"]);
    expect(before.filter((c) => c[0] === "setTransform").at(-1)).toEqual(["setTransform", 1, 0, 0, 1, 320, 180]);
  });

  it("brightens a clip past its own light by adding it again, and scales, shifts and mirrors it about the frame's middle", () => {
    const s = setUp();
    s.layers.show(look({ solid: true, clip: 0.5, bright: 2.1, scale: 1.3, dx: 0.05, dy: -0.1, mirror: true }), IMG as never);
    expect(s.shown()).toEqual(["black", "canvas"]);
    const draws = s.ctx.calls.filter((c) => c[0] === "drawImage" || c[0] === "globalAlpha=" || c[0] === "globalCompositeOperation=");
    // Once at full, once added at full, once added at a tenth: 2.1 times its light.
    const passes: [unknown, unknown][] = [];
    let alpha: unknown = null, op: unknown = null;
    for (const c of draws) {
      if (c[0] === "globalAlpha=") alpha = c[1];
      else if (c[0] === "globalCompositeOperation=") op = c[1];
      else passes.push([op, alpha]);
    }
    expect(passes.length).toBe(3);
    expect(passes[0]).toEqual(["source-over", 1]);
    expect(passes[1]).toEqual(["lighter", 1]);
    expect(passes[2]![0]).toBe("lighter");
    expect(passes[2]![1] as number).toBeCloseTo(0.1, 9);
    const t = s.ctx.named("setTransform").at(-1)!;
    expect(t[1]).toBeCloseTo(-1.3, 9);
    expect(t[4]).toBeCloseTo(1.3, 9);
    expect(t[5]).toBeCloseTo(320 + 0.05 * 640, 9);
    expect(t[6]).toBeCloseTo(180 - 0.1 * 360, 9);
  });

  it("dims a clip under its own light by its opacity and brightness together", () => {
    const s = setUp();
    s.layers.show(look({ solid: true, clip: 0.78, opacity: 0.7, bright: 0.9, mirror: true }), IMG as never);
    const alphas = s.ctx.named("globalAlpha=").map((c) => c[1] as number);
    expect(alphas.at(-1)).toBeCloseTo(0.63, 9);
    expect(s.ctx.named("drawImage").length).toBe(1);
  });

  it("fills the frame with white static at the state's brightness, from patterns made once, a new one each frame, the game not seen", () => {
    const s = setUp();
    // The patterns are made once, as the layers are sized.
    const patterns = s.ctx.named("createPattern").map((c) => c[3]);
    expect(patterns.length).toBe(STATIC_TILES);
    const onPage = s.body.children.length;
    const made = s.made.length;
    const seen = new Set<string>();
    for (let f = 0; f < 8; f++) {
      const l = makeScore({ sections: [{ name: "s", anchor: "a", cues: [{ at: f, states: [{ static: 0.85 }] }] }], calm: [] }).full[0]!.looks[0]!;
      s.ctx.calls.length = 0;
      s.layers.show(l, null);
      expect(s.shown()).toEqual(["black", "canvas"]);
      const fill = s.ctx.named("fillStyle=").find((c) => typeof c[1] === "object")!;
      const tile = patterns.indexOf(fill[1]);
      expect(tile).toBeGreaterThan(-1);
      expect(s.ctx.named("globalAlpha=").map((c) => c[1])).toContain(0.85);
      const t = s.ctx.named("setTransform").at(-1)!;
      seen.add(`${tile} ${t[5]} ${t[6]}`);
    }
    // A new pattern every frame: another tile, or the same shifted; nothing new made, and nothing added to the page.
    expect(seen.size).toBe(8);
    expect(s.ctx.named("createPattern").length).toBe(0);
    expect(s.made.length).toBe(made);
    expect(s.body.children.length).toBe(onPage);
  });

  it("draws the clip as darkness on the static: the static multiplied by the clip's inverse", () => {
    const s = setUp();
    s.layers.show(look({ static: 0.9, clip: 0.5, dark: true, scale: 1.3 }), IMG as never);
    expect(s.shown()).toEqual(["black", "canvas"]);
    const main = s.ctx.calls.filter((c) => c[0] === "globalCompositeOperation=" || c[0] === "drawImage").map((c) => (c[0] === "drawImage" ? `draw ${c[1] === IMG ? "img" : "scratch"}` : String(c[1])));
    // On the canvas: the static, then the clip's inverse (made on the scratch canvas) multiplied in.
    expect(main.slice(-2)).toEqual(["multiply", "draw scratch"]);
    const scratch = s.scratch().getContext("2d")!;
    const seq = scratch.calls.filter((c) => ["globalCompositeOperation=", "drawImage", "fillStyle="].includes(c[0])).map((c) => (c[0] === "drawImage" ? "draw img" : String(c[1])));
    // The clip's light on black, then taken from white: its inverse.
    const drawn = seq.indexOf("draw img");
    expect(drawn).toBeGreaterThan(-1);
    expect(seq.slice(drawn)).toEqual(["draw img", "difference", "#fff"]);
  });

  it("screens the clip over the static where it is not dark", () => {
    const s = setUp();
    s.layers.show(look({ static: 0.4, clip: 0.78, opacity: 0.7, mirror: true }), IMG as never);
    const main = s.ctx.calls.filter((c) => c[0] === "globalCompositeOperation=" || c[0] === "drawImage").map((c) => (c[0] === "drawImage" ? "draw" : String(c[1])));
    expect(main.slice(-2)).toEqual(["screen", "draw"]);
    const scratch = s.scratch().getContext("2d")!;
    expect(scratch.named("globalCompositeOperation=").map((c) => c[1])).not.toContain("difference");
    expect(scratch.named("globalAlpha=").map((c) => c[1] as number).some((a) => Math.abs(a - 0.7) < 1e-9)).toBe(true);
  });

  it("tears the game's picture on a torn frame: its bands drawn shifted, over a black sliver, under the tint, which stays whole", () => {
    const s = setUp();
    const l = look({ tint: "#ff0000", tear: true });
    const bands = l.bands!;
    const n = bands.length / 3;
    s.layers.show(l, null);
    expect(s.shown()).toEqual(["torn", "tint"]);
    expect(s.tint.style.clipPath ?? "none").toBe("none");
    // Cleared, then for each band: black where it was, and the game's band drawn back shifted by its share of the width.
    expect(s.tornCtx.named("clearRect")).toEqual([["clearRect", 0, 0, 1280, 720]]);
    const reads = s.reads();
    expect(reads.length).toBe(n);
    for (let i = 0; i < n; i++) {
      const y0 = bands[3 * i]! * 720, h = (bands[3 * i + 1]! - bands[3 * i]!) * 720, shift = bands[3 * i + 2]! * 1280;
      const r = reads[i]!;
      expect(r.slice(2)).toEqual([0, y0, 1280, h, shift, y0, 1280, h]);
    }
    expect(s.tornCtx.named("fillRect").length).toBe(n);
    // The next frame, untorn: the torn picture hidden, and nothing more read from the game's canvas.
    s.layers.show(look({ tint: "#ff0000" }), null);
    s.layers.show(look({ tint: "#ff0000", clip: 0.2 }), IMG as never);
    s.layers.show(look({ black: true }), null);
    s.layers.show(look({}), null);
    expect(s.shown()).toEqual([]);
    expect(s.reads().length).toBe(n);
  });

  it("reads nothing of the game's canvas on any frame that is not torn", () => {
    const s = setUp();
    for (const st of [{ tint: "#ff0000" }, { tint: "#ff0000", clip: 0.3, opacity: 0.5 }, { black: true }, { solid: true, clip: 0.5 }, { static: 0.9, clip: 0.5, dark: true }, {}] as ScareState[]) s.layers.show(look(st), IMG as never);
    s.layers.clear();
    expect(s.reads()).toEqual([]);
    expect(s.torn.style.visibility).toBe("hidden");
  });

  it("tears the clip's own bands too where a torn frame shows the clip, as well as the picture under it", () => {
    const s = setUp();
    const l = look({ tint: "#ff0000", clip: 0.3, opacity: 0.6, tear: true });
    const bands = l.bands!;
    s.layers.show(l, IMG as never);
    expect(s.shown()).toEqual(["torn", "tint", "canvas"]);
    // The whole clip once, then each band cut out and drawn again shifted by its share of the width.
    const n = bands.length / 3;
    expect(s.ctx.named("clip").length).toBe(n);
    expect(s.ctx.named("drawImage").length).toBe(1 + n);
    const shifts = s.ctx.named("setTransform").filter((t) => t[1] !== 1 || t[5] !== 0).map((t) => (t[5] as number) - 320);
    for (let i = 0; i < n; i++) expect(shifts.some((x) => Math.abs(x - bands[3 * i + 2]! * 640) < 1e-6)).toBe(true);
    expect(s.reads().length).toBe(n);
  });

  it("tears only its own layers where it has no game picture: the tint's edge cut in the bands, as the clip's are", () => {
    for (const s of [setUp(false), (() => {
      const t = setUp();
      t.picture.live = false;
      return t;
    })()]) {
      const l = look({ tint: "#ff0000", tear: true });
      s.layers.show(l, null);
      expect(s.shown()).toEqual(["tint"]);
      expect(s.tornCtx.named("drawImage")).toEqual([]);
      expect(s.tint.style.clipPath).toBe(l.tintPath);
      expect(s.tint.style.clipPath).toMatch(/^polygon\(/);
      // Drawn so in a recording too.
      const out = new FakeEl("canvas");
      const ctx = out.getContext("2d")!;
      s.layers.composite(ctx as never, 1280, 720);
      expect(ctx.named("clip").length).toBe(1);
      // A frame that is not torn puts the tint whole again.
      s.layers.show(look({ tint: "#ff0000" }), null);
      expect(s.tint.style.clipPath).toBe("none");
    }
  });

  it("sizes the torn picture to the game's picture when it is known, before a torn frame", () => {
    const { doc, body } = fakeDoc();
    const picture = { width: 0, height: 0, image: () => null };
    const layers = createScareLayers(doc as never, SCARE_Z, picture as never);
    const torn = body.children.find((e) => e.getAttribute("data-scare") === "torn")!;
    expect([torn.width, torn.height]).toEqual([2, 2]);
    layers.fit();
    expect([torn.width, torn.height]).toEqual([2, 2]);
    Object.assign(picture, { width: 1920, height: 1080 });
    layers.fit();
    expect([torn.width, torn.height]).toEqual([1920, 1080]);
  });

  it("is black alone for black, and for a solid state whose clip has no frame ready", () => {
    const s = setUp();
    s.layers.show(look({ black: true }), null);
    expect(s.shown()).toEqual(["black"]);
    s.layers.show(look({ solid: true, clip: 0.16 }), null);
    expect(s.shown()).toEqual(["black"]);
    // A glimpse with no frame ready: the tint alone.
    s.layers.show(look({ tint: "#ff0000", clip: 0.2, opacity: 0.4 }), null);
    expect(s.shown()).toEqual(["tint"]);
  });

  it("shows the game's picture untouched for an empty state, and for nothing", () => {
    const s = setUp();
    s.layers.show(look({ tint: "#ff0000" }), null);
    s.layers.show(look({}), null);
    expect(s.shown()).toEqual([]);
    s.layers.show(look({ black: true }), null);
    s.layers.clear();
    expect(s.shown()).toEqual([]);
  });

  it("is warmed once, shown with its blends while the scene's opening covers it, then hidden", () => {
    const s = setUp();
    s.layers.warm(true);
    // Every layer the finish's first frame shows, the black too, and the edges the walk darkens: none is shown for the first time on the sting.
    expect(s.shown()).toEqual(["torn", "snow", "edge", "tint", "light", "black", "canvas"]);
    // Warming reads nothing of the game's canvas.
    expect(s.reads()).toEqual([]);
    expect(s.tint.style.background).toBe("#f00");
    s.layers.warm(false);
    expect(s.shown()).toEqual([]);
  });

  it("draws the finish's costliest frames once as it is warmed, under the opening's cover: the static with the clip dark on it and screened bright over it", () => {
    const s = setUp();
    const scratchCtx = s.scratch().getContext("2d")!;
    const before = s.ctx.calls.length, beforeScratch = scratchCtx.calls.length;
    s.layers.warm(true);
    const drawn = s.ctx.calls.slice(before), scratchDrawn = scratchCtx.calls.slice(beforeScratch);
    // Every way the finish blends, used once now so none is first used on the sting.
    for (const op of ["multiply", "screen"]) expect(drawn.some((c) => c[0] === "globalCompositeOperation=" && c[1] === op), op).toBe(true);
    for (const op of ["difference", "lighter"]) expect(scratchDrawn.some((c) => c[0] === "globalCompositeOperation=" && c[1] === op), op).toBe(true);
    // The static's pattern filled.
    expect(drawn.some((c) => c[0] === "fillStyle=" && typeof c[1] === "object" && c[1] !== null)).toBe(true);
    // And the canvas left black.
    const last = drawn.filter((c) => c[0] === "fillRect").at(-1)!;
    expect(last.slice(1)).toEqual([0, 0, s.canvas.width, s.canvas.height]);
    expect(drawn.filter((c) => c[0] === "fillStyle=").at(-1)![1]).toBe("#000");
    s.layers.warm(false);
    expect(s.shown()).toEqual([]);
  });

  it("makes its canvas the default size and the static's patterns as it is warmed, before the clip's size is known", () => {
    const { doc, body } = fakeDoc();
    const layers = createScareLayers(doc as never);
    const canvas = body.children.find((e) => e.getAttribute("data-scare") === "clip")!;
    const ctx = canvas.getContext("2d")!;
    expect([canvas.width, canvas.height]).toEqual([2, 2]);
    layers.warm(true);
    expect([canvas.width, canvas.height]).toEqual([SCARE_SIZE.width, SCARE_SIZE.height]);
    expect(ctx.named("createPattern").length).toBe(STATIC_TILES);
    layers.warm(false);
    // The clip's own size later: the canvas resized, the patterns not made again.
    layers.size(854, 480);
    expect([canvas.width, canvas.height]).toEqual([854, 480]);
    expect(ctx.named("createPattern").length).toBe(STATIC_TILES);
  });

  it("is taken off the page with its canvas's memory on dispose, and does nothing after", () => {
    const s = setUp();
    s.layers.show(look({ solid: true, clip: 0.2 }), IMG as never);
    s.layers.dispose();
    expect(s.body.children).toEqual([]);
    expect([s.canvas.width, s.canvas.height]).toEqual([0, 0]);
    expect([s.torn.width, s.torn.height]).toEqual([0, 0]);
    const calls = s.ctx.calls.length;
    s.layers.show(look({ solid: true, clip: 0.2 }), IMG as never);
    s.layers.warm(true);
    s.layers.size(10, 10);
    expect(s.ctx.calls.length).toBe(calls);
    expect(s.body.children).toEqual([]);
    expect([s.canvas.width, s.canvas.height]).toEqual([0, 0]);
  });

  it("draws what it shows onto another canvas with the screen's own blends, for a recording of the picture", () => {
    const s = setUp();
    const out = new FakeEl("canvas");
    const ctx = out.getContext("2d")!;
    // Nothing shown: nothing drawn.
    s.layers.composite(ctx as never, 1280, 720);
    expect(ctx.named("fillRect")).toEqual([]);
    const opsOf = (): string[] => ctx.calls.filter((c) => c[0] === "globalCompositeOperation=" || c[0] === "fillRect" || c[0] === "drawImage" || c[0] === "clip").map((c) => (c[0] === "globalCompositeOperation=" ? String(c[1]) : c[0]));
    s.layers.show(look({ tint: "#ff0000", bright: 1.5, tear: true }), null);
    s.layers.composite(ctx as never, 1280, 720);
    // The torn picture first, as it lies (over the game's, which the picture drew), then the tint over it, whole, and the light.
    expect(opsOf()).toEqual(["source-over", "drawImage", "hue", "fillRect", "color-dodge", "fillRect"]);
    expect(ctx.named("drawImage")[0]!.slice(1)).toEqual([s.torn, 0, 0, 1280, 720]);
    expect(ctx.named("fillStyle=").map((c) => c[1])).toEqual(["#ff0000", "rgb(85, 85, 85)"]);
    ctx.calls.length = 0;
    s.layers.show(look({ tint: "#ff0000", clip: 0.2, opacity: 0.5 }), IMG as never);
    s.layers.composite(ctx as never, 1280, 720);
    expect(opsOf()).toEqual(["hue", "fillRect", "screen", "drawImage"]);
    // The clip's canvas laid as the page lays it: covering the picture, its middle in the middle.
    const draw = ctx.named("drawImage")[0]!;
    expect(draw.slice(1)).toEqual([s.canvas, 0, 0, 1280, 720]);
    ctx.calls.length = 0;
    s.layers.show(look({ solid: true, clip: 0.2 }), IMG as never);
    s.layers.composite(ctx as never, 1000, 1000);
    const ops2 = ctx.calls.filter((c) => c[0] === "globalCompositeOperation=" || c[0] === "fillRect" || c[0] === "drawImage").map((c) => (c[0] === "globalCompositeOperation=" ? String(c[1]) : c[0]));
    expect(ops2).toEqual(["source-over", "fillRect", "screen", "drawImage"]);
    const d2 = ctx.named("drawImage")[0]!;
    // 640x360 covering 1000x1000: 1000 high, 1777.8 wide, centred.
    expect(d2[4]).toBeCloseTo((1000 * 640) / 360, 6);
    expect(d2[2]).toBeCloseTo((1000 - (1000 * 640) / 360) / 2, 6);
  });

  it("draws the patterned static over black on the clip's canvas: painted on a picture of its own off the page, scaled up to cover it without smoothing", () => {
    const s = setUp();
    s.layers.show(look({ pattern: 0.3, turn: 5 }), null);
    // The game not seen: the black under it, the canvas screened over the black.
    expect(s.shown()).toEqual(["black", "canvas"]);
    const own = s.made.filter((e) => e.tag === "canvas" && e.width === PATTERN_W && e.height === PATTERN_H && e.parent === null && e !== s.scratch());
    expect(own.length).toBe(1);
    const pctx = own[0]!.getContext("2d")!;
    const put = pctx.named("putImageData");
    expect(put.length).toBe(1);
    // The frame painted as the pattern's painter paints it, its static the frame's own.
    const image = put[0]![1] as { data: Uint8ClampedArray };
    const want = new Uint8ClampedArray(PATTERN_W * PATTERN_H * 4);
    createPatternPainter().paint(want, 0.3, 5, look({ pattern: 0.3, turn: 5 }).grain);
    expect(image.data).toEqual(want);
    const draw = s.ctx.named("drawImage").at(-1)!;
    expect(draw.slice(1)).toEqual([own[0], 0, 0, 640, 360]);
    const i = s.ctx.calls.lastIndexOf(draw);
    expect(s.ctx.calls.slice(0, i).filter((c) => c[0] === "imageSmoothingEnabled=").at(-1)).toEqual(["imageSmoothingEnabled=", false]);
    // Smoothing given back for the clip after it.
    expect(s.ctx.calls.slice(i).filter((c) => c[0] === "imageSmoothingEnabled=").at(-1)).toEqual(["imageSmoothingEnabled=", true]);
  });

  it("draws the patterned static the same in what it composites as on the screen", () => {
    const s = setUp();
    const ctx = new FakeCtx();
    s.layers.show(look({ pattern: 0.6, turn: 16 }), null);
    s.layers.composite(ctx as never, 1280, 720);
    const ops = ctx.calls.filter((c) => c[0] === "globalCompositeOperation=" || c[0] === "fillRect" || c[0] === "drawImage").map((c) => (c[0] === "globalCompositeOperation=" ? String(c[1]) : c[0]));
    expect(ops).toEqual(["source-over", "fillRect", "screen", "drawImage"]);
    expect(ctx.named("drawImage")[0]!.slice(1)).toEqual([s.canvas, 0, 0, 1280, 720]);
  });

  it("makes nothing as it draws the patterned static: its picture and its pixels made once, every frame after painted into them", () => {
    const s = setUp();
    s.layers.warm(true);
    s.layers.warm(false);
    const made = s.made.length;
    const own = s.made.find((e) => e.tag === "canvas" && e.width === PATTERN_W && e.height === PATTERN_H && e !== s.scratch() && e !== s.canvas && e !== s.snow)!;
    expect(own).toBeDefined();
    const pctx = own.getContext("2d")!;
    const images = pctx.named("createImageData").length;
    expect(images).toBe(1);
    const score = makeScore({ sections: [{ name: "s", anchor: "a", cues: [{ at: 0, states: Array.from({ length: 27 }, (_, k): ScareState => ({ pattern: k / 26, turn: k })) }] }], calm: [] });
    for (const l of score.full[0]!.looks) s.layers.show(l!, null);
    expect(s.made.length).toBe(made);
    expect(pctx.named("createImageData").length).toBe(images);
    const puts = pctx.named("putImageData");
    // Warmed once, then each frame, into the same pixels.
    expect(puts.length).toBe(28);
    for (const p of puts) expect(p[1]).toBe(puts[0]![1]);
  });

  it("puts nothing on the page where there is no 2D canvas to draw on, and says so", () => {
    const { doc, body } = fakeDoc();
    const make = doc.createElement.bind(doc);
    doc.createElement = (tag: string) => {
      const el = make(tag);
      if (tag === "canvas") el.getContext = () => null;
      return el;
    };
    expect(() => createScareLayers(doc as never)).toThrow();
    expect(body.children).toEqual([]);
  });
});

describe("the scare's layers: the picture distorted", () => {
  /** The full-size passes a frame makes on the torn picture: its draws and fills over the whole of it. */
  const fullPasses = (ctx: FakeCtx): number => ctx.calls.filter((c) => (c[0] === "drawImage" && c.length === 4) || ((c[0] === "drawImage" || c[0] === "fillRect") && c.at(-2) === 1280 && c.at(-1) === 720 && c.length <= 6)).length;

  it("puts the picture's own layers (the torn or split picture, the static over it and the edges) right after the game's canvas, under the HUD, with no stacking of their own; the rest over the page as before", () => {
    const s = setUp(true, { under: true });
    expect(s.container.children.map((e) => (e === s.game ? "game" : e === s.hud ? "hud" : e.getAttribute("data-scare")))).toEqual(["game", "torn", "snow", "edge", "hud"]);
    for (const e of [s.torn, s.snow, s.edge]) expect(e.style.zIndex ?? "").toBe("");
    for (const e of [s.tint, s.light, s.black, s.canvas]) {
      expect(e.parent).toBe(s.body);
      expect(e.style.zIndex).toBe(String(SCARE_Z));
    }
  });

  it("splits the game's picture red from blue by the compositor's filter, the picture copied once: at most three full-size passes, a torn split frame's bands copied over themselves", () => {
    const s = setUp(true, { under: true });
    s.layers.show(look({ split: 0.0125, tear: true }), null);
    expect(s.shown()).toEqual(["torn"]);
    expect(s.reads().length).toBe(1);
    expect(fullPasses(s.tornCtx)).toBeLessThanOrEqual(3);
    // The filter: the red moved back by the split, the blue on by it, in shares of the layer's width.
    const id = /^url\(#(.+)\)$/.exec(s.torn.style.filter ?? "")![1]!;
    const filter = s.made.find((e) => e.tag === "filter" && e.getAttribute("id") === id)!;
    expect(filter.getAttribute("primitiveUnits")).toBe("objectBoundingBox");
    const offsets = filter.children.filter((e) => e.tag === "feOffset").map((e) => Number(e.getAttribute("dx")));
    expect(offsets).toEqual([-0.0125, 0.0125]);
    // Its bands copied over themselves, each sliver black.
    const l = look({ split: 0.0125, tear: true });
    expect(s.tornCtx.named("drawImage").filter((c) => c[1] === s.torn).length).toBe(l.bands!.length / 3);
    // A frame that does not split: no filter on the picture.
    s.layers.show(look({ tint: "#ff0000", tear: true }), null);
    expect(s.torn.style.filter).toBe("none");
  });

  it("splits nothing where it is told not to (the low tier): the tear, the static and the edges only", () => {
    const s = setUp(true, { under: true, split: false });
    s.layers.show(look({ split: 0.0125, snow: 0.2, edge: 0.4 }), null);
    expect(s.shown()).toEqual(["snow", "edge"]);
    expect(s.reads()).toEqual([]);
    s.layers.show(look({ split: 0.0125, tear: true }), null);
    expect(s.shown()).toEqual(["torn"]);
    expect(s.torn.style.filter ?? "none").toBe("none");
  });

  it("splits nothing where the game's picture cannot be read", () => {
    const s = setUp();
    s.picture.live = false;
    s.layers.show(look({ split: 0.01 }), null);
    expect(s.shown()).toEqual([]);
  });

  it("screens white static over the game's picture on a canvas of its own under the HUD, the game still seen (no black), a new pattern each frame", () => {
    const s = setUp(true, { under: true });
    s.layers.show(look({ snow: 0.2 }), null);
    expect(s.shown()).toEqual(["snow"]);
    expect(s.snow.style.mixBlendMode).toBe("screen");
    const sctx = s.snow.getContext("2d")!;
    expect(sctx.named("globalAlpha=").map((c) => c[1])).toContain(0.2);
    // Over a glimpse of the clip: the clip on its own canvas over the page, the static under the HUD.
    s.layers.show(look({ tint: "#ff0000", clip: 0.2, opacity: 0.5, snow: 0.1 }), IMG as never);
    expect(s.shown()).toEqual(["snow", "tint", "canvas"]);
  });

  it("darkens the picture's edges by the edge's strength, and none at nothing", () => {
    const s = setUp();
    s.layers.show(look({ edge: 0.4 }), null);
    expect(s.shown()).toEqual(["edge"]);
    expect(s.edge.style.background).toBe("radial-gradient(ellipse closest-side at 50% 50%, rgba(0, 0, 0, 0) 55%, rgba(0, 0, 0, 0.4) 115%)");
    s.layers.show(look({ tint: "#ff0000" }), null);
    expect(s.shown()).toEqual(["tint"]);
  });

  it("warms the split's filter and the picture's own layers under the opening's cover, before the first visit", () => {
    const s = setUp(true, { under: true });
    s.layers.warm(true);
    expect(s.torn.style.filter).toMatch(/^url\(#/);
    expect(s.shown()).toEqual(["torn", "snow", "edge", "tint", "light", "black", "canvas"]);
    s.layers.warm(false);
    expect(s.shown()).toEqual([]);
  });

  it("draws the split, the static over the picture and the edges in what it composites, under the rest, as on the screen", () => {
    const s = setUp();
    const out = new FakeEl("canvas");
    const ctx = out.getContext("2d")!;
    s.layers.show(look({ split: 0.01, snow: 0.2, edge: 0.4 }), null);
    s.layers.composite(ctx as never, 1280, 720);
    const ops = ctx.calls.filter((c) => c[0] === "globalCompositeOperation=" || c[0] === "fillRect" || c[0] === "drawImage").map((c) => (c[0] === "globalCompositeOperation=" ? String(c[1]) : c[0] === "drawImage" ? `draw ${c[1] === s.torn ? "torn" : c[1] === s.snow ? "snow" : "?"}` : "fill"));
    expect(ops).toEqual(["source-over", "draw torn", "screen", "draw snow", "source-over", "fill"]);
    expect(ctx.named("filter=").map((c) => c[1])[0]).toMatch(/^url\(#/);
    const grad = ctx.named("createRadialGradient")[0]!;
    expect((grad.at(-1) as { stops: [number, string][] }).stops).toEqual([[0.55 / 1.15, "rgba(0, 0, 0, 0)"], [1, "rgba(0, 0, 0, 0.4)"]]);
  });
});
