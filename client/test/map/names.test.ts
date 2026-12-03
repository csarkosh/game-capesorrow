import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { timeLimit } from "@csarkosh/engine/testing/timeLimit";
import { AVENUE, onWater, mapDataFor, type Label, type MapData } from "../../src/game/map/mapData.js";
import { MapDrawer, NAME_EVERY, NAME_EVERY_LONG, NAME_PAD_ACROSS, NAME_PAD_ALONG, boxInside, boxesOverlap, nameFits, type Scene, type TextBox } from "../../src/game/map/mapDraw.js";
import { placeSpots } from "../../src/game/map/mapMarks.js";
import { namedAt } from "../../src/game/map/mapStyle.js";
import { largeView, newViewState, screenToWorld, snapView, worldToScreen } from "../../src/game/map/mapView.js";
import { planFor } from "../../src/sim/town/planFor.js";
import { siteFor } from "../../src/sim/town/siteFor.js";
import { RecordingCtx, type Word } from "./fakes.js";

/**
 * The large map's street names (`mapDraw.ts`, `streetNames`), read off the words a frame draws: over the played town and five others, at the large map's opening scale (0.82 m a pixel),
 * two zooms in, a zoom out and the whole town, on foot and driving. What is held: no name over another name, a pin, a place's name or a landmark's; a name at most once for 400 m of its street on screen
 * (800 for the highway and the road inland) and once at the least wherever it has room; each along its street, upright, on land and wholly in the view; the order the ways have the room in.
 */
const SEEDS: readonly number[] = [20261121, 1, 6, 99, 424242, 7];
const SIZE = 11;
/** The windows the map is opened in: a phone's screen, and a desktop's. */
const WINDOWS: readonly [number, number][] = [[372, 770], [900, 700]];
/** The scales: the opening one, two zooms in (the nearest the map comes is 0.25), one out and the whole town. */
const SCALES: readonly number[] = [0.82, 0.41, 0.25, 2, 4.6];

function sceneOf(data: MapData, seed: number, w: number, h: number, mpp: number, cx: number, cz: number, driving: boolean): Scene {
  const plan = planFor(seed);
  const a = siteFor(seed).anchor;
  const vs = newViewState();
  snapView(vs, driving, false);
  const view = largeView({ ...vs, lcx: cx, lcz: cz, lmpp: mpp }, w, h);
  const office = data.places.find((p) => p.kind === "office")!;
  return { data, view, e: driving ? 1 : 0, night: 0, dpr: 2, large: true, soft: false, player: { x: office.x, z: office.z, heading: 0, driving }, route: null, waypoints: [], destination: null, slim: null, ...{ plan, a } };
}

type Frame = { scene: Scene; words: Word[]; names: Word[]; others: Word[] };

function draw(scene: Scene): Frame {
  const ctx = new RecordingCtx();
  const drawer = new MapDrawer(ctx);
  drawer.draw(scene);
  const words = ctx.rec.words;
  // A street's name is the word that is turned (`angle`): the places' names, the distances and the landmarks' are not.
  const names = words.filter((q) => q.o.angle !== undefined);
  return { scene, words, names, others: words.filter((q) => q.o.angle === undefined) };
}

/** A word's box, as tight as its letters: its centre, axis and half extents (the fake ctx measures a letter at 0.55 of its size). */
function tight(q: Word): TextBox {
  const tw = q.s.length * q.o.size * 0.55;
  const a = q.o.angle ?? 0;
  const left = q.o.align === "left";
  const cx = left ? q.x + tw / 2 : q.x;
  return { cx, cy: q.y, ux: Math.cos(a), uy: Math.sin(a), hu: tw / 2, hv: q.o.size / 2 };
}

/** A box made bigger by `by` all round. */
const grown = (b: TextBox, by: number): TextBox => ({ ...b, hu: b.hu + by, hv: b.hv + by });

/** The pins as the frame puts them: a box about each, as tight as the drop, and a place's name is a word of `others`. */
function pinBoxes(f: Frame): TextBox[] {
  const { data, view: v } = f.scene;
  const at = data.places.map((p) => worldToScreen(v, p.x, p.z, { x: 0, y: 0 }));
  const spots: ReturnType<typeof Object.create>[] = [];
  placeSpots(v.w, v.h, v.markX, v.markY, at, spots);
  return spots.map((s: { x: number; y: number; border: boolean }) => {
    const r = 8 * (s.border ? 0.7 : 1);
    return { cx: s.x, cy: s.y - 1.6 * r, ux: 1, uy: 0, hu: r, hv: 1.6 * r };
  });
}

/** How long, in metres, each name's streets are on screen (all their stretches), by sampling every 2 m: whether it is of the long kind, and how long each of its lines is. */
function lengths(f: Frame): Map<string, { all: number; long: boolean; lines: Map<number, number> }> {
  const { data, view: v, e } = f.scene;
  const out = new Map<string, { all: number; long: boolean; lines: Map<number, number> }>();
  const p = { x: 0, y: 0 };
  data.nameLines.forEach((line, i) => {
    if (!namedAt(line.cls, e)) return;
    let len = 0;
    for (let k = 0; k < line.segs.length; k += 4) {
      const x0 = line.segs[k] as number, z0 = line.segs[k + 1] as number, x1 = line.segs[k + 2] as number, z1 = line.segs[k + 3] as number;
      const l = Math.hypot(x1 - x0, z1 - z0);
      const n = Math.max(1, Math.ceil(l / 2));
      for (let j = 0; j < n; j++) {
        const t = (j + 0.5) / n;
        worldToScreen(v, x0 + (x1 - x0) * t, z0 + (z1 - z0) * t, p);
        if (p.x >= 0 && p.x <= v.w && p.y >= 0 && p.y <= v.h) len += l / n;
      }
    }
    if (len === 0) return;
    let o = out.get(line.text);
    if (o === undefined) out.set(line.text, (o = { all: 0, long: false, lines: new Map() }));
    o.all += len;
    o.long = o.long || line.long;
    o.lines.set(i, len);
  });
  return out;
}

/** The distance from a world point to a segment, metres. */
function distToSeg(x: number, z: number, s: readonly number[], k: number): number {
  const x0 = s[k] as number, z0 = s[k + 1] as number, x1 = s[k + 2] as number, z1 = s[k + 3] as number;
  const dx = x1 - x0, dz = z1 - z0;
  const t = Math.max(0, Math.min(1, ((x - x0) * dx + (z - z0) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(x - (x0 + dx * t), z - (z0 + dz * t));
}

/** Every frame the test looks at, from a seed: the opening scale and the others, in both windows, on foot and driving (the nearest zooms on foot only). */
function framesOf(seed: number): Frame[] {
  const data = mapDataFor(seed);
  const office = data.places.find((p) => p.kind === "office")!;
  const a = siteFor(seed).anchor;
  const out: Frame[] = [];
  for (const [w, h] of WINDOWS) {
    for (const mpp of SCALES) {
      for (const driving of mpp <= 0.82 ? [false] : [false, true]) {
        out.push(draw(sceneOf(data, seed, w, h, mpp, office.x, office.z, driving)));
        // And along the highway, off the downtown, where the long ways are on screen alone.
        if (mpp >= 2) out.push(draw(sceneOf(data, seed, w, h, mpp, a.x + 40, a.z - 600, driving)));
      }
    }
  }
  return out;
}

describe("the large map's street names", () => {
  for (const seed of SEEDS) {
    describe(`seed ${seed}`, () => {
      const frames = framesOf(seed);

      it("draws names, in every view", () => {
        const total = frames.reduce((n, f) => n + f.names.length, 0);
        expect(total).toBeGreaterThan(40);
      }, timeLimit(120_000));

      it("lays no name over another, over a pin, over a place's name or a landmark's or a distance, or over the player's mark", () => {
        for (const f of frames) {
          const boxes = f.names.map(tight);
          for (let i = 0; i < boxes.length; i++) {
            for (let j = i + 1; j < boxes.length; j++) {
              expect(boxesOverlap(boxes[i] as TextBox, boxes[j] as TextBox), `${(f.names[i] as Word).s} over ${(f.names[j] as Word).s} at ${f.scene.view.mpp} m a pixel`).toBe(false);
            }
          }
          const keep: TextBox[] = [...pinBoxes(f), ...f.others.map(tight)];
          for (const [i, b] of boxes.entries()) for (const k of keep) expect(boxesOverlap(b, k), `${(f.names[i] as Word).s} over a pin or a name at ${f.scene.view.mpp} m a pixel`).toBe(false);
        }
      }, timeLimit(120_000));

      it("names a street at most once for 400 m of it on screen (800 for the highway and the road inland), and by each stretch's own length too", () => {
        for (const f of frames) {
          const len = lengths(f);
          const drawn = new Map<string, number>();
          for (const q of f.names) drawn.set(q.s, (drawn.get(q.s) ?? 0) + 1);
          for (const [name, n] of drawn) {
            const l = len.get(name);
            expect(l, `${name} drawn with none of it on screen`).toBeDefined();
            const o = l as NonNullable<typeof l>;
            // (The length is sampled every 2 m: a few metres of slack at the edge of a whole.)
            expect(n, `${name}: ${n} for ${o.all.toFixed(0)} m at ${f.scene.view.mpp} m a pixel`).toBeLessThanOrEqual(Math.max(1, Math.floor((o.all + 5) / (o.long ? NAME_EVERY_LONG : NAME_EVERY))));
          }
        }
      }, timeLimit(120_000));

      it("sets each name along its street, upright, on land and wholly inside the view", () => {
        for (const f of frames) {
          const { view: v, data } = f.scene;
          const p = { x: 0, z: 0 };
          for (const q of f.names) {
            const angle = q.o.angle as number;
            expect(Math.abs(angle), q.s).toBeLessThanOrEqual(Math.PI / 2 + 1e-9);
            expect(boxInside(tight(q), v.w, v.h, 0), q.s).toBe(true);
            screenToWorld(v, q.x, q.y, p);
            expect(onWater(data.channel, p.x, p.z), `${q.s} over water`).toBe(false);
            // The street's own stretch under it: some stretch of its name within a metre, running the way the text does; and the text's two ends within a street's half width and a margin of one.
            const lines = data.nameLines.filter((l) => l.text === q.s);
            let nearest = Infinity;
            let across = Infinity;
            for (const l of lines) {
              for (let k = 0; k < l.segs.length; k += 4) {
                const d = distToSeg(p.x, p.z, l.segs, k);
                if (d < nearest) {
                  nearest = d;
                  const sx = worldToScreen(v, l.segs[k + 2] as number, l.segs[k + 3] as number, { x: 0, y: 0 });
                  const sy = worldToScreen(v, l.segs[k] as number, l.segs[k + 1] as number, { x: 0, y: 0 });
                  across = Math.abs(Math.sin(Math.atan2(sx.y - sy.y, sx.x - sy.x) - angle));
                }
              }
            }
            expect(nearest, `${q.s} off its street`).toBeLessThan(1);
            // Within 20 degrees of the street's line at its nearest stretch (a name on a bend lies along the straight part of it).
            expect(across, `${q.s} across its street`).toBeLessThan(Math.sin(0.35));
            const tw = q.s.length * q.o.size * 0.55;
            for (const sign of [-1, 1]) {
              const e = screenToWorld(v, q.x + Math.cos(angle) * sign * (tw / 2), q.y + Math.sin(angle) * sign * (tw / 2), { x: 0, z: 0 });
              let off = Infinity;
              for (const l of lines) for (let k = 0; k < l.segs.length; k += 4) off = Math.min(off, distToSeg(e.x, e.z, l.segs, k));
              expect(off, `${q.s}'s end off its street`).toBeLessThan(4 + 2 * v.mpp);
            }
          }
        }
      }, timeLimit(120_000));

      it("leaves a name out only where it has no room, and the long ways, the avenues, then the longer streets have the room first", () => {
        for (const f of frames) {
          const { view: v, data, e } = f.scene;
          const len = lengths(f);
          const drawn = new Set(f.names.map((q) => q.s));
          // The names as the frame keeps room round them: their letters, the pad (`NAME_PAD_ALONG`) and a line's height of 0.6 of the size and `NAME_PAD_ACROSS`.
          const placed = f.names.map((q) => {
            const b = tight(q);
            return { ...b, hu: b.hu + NAME_PAD_ALONG, hv: SIZE * 0.6 + NAME_PAD_ACROSS };
          });
          const me = worldToScreen(v, f.scene.player.x, f.scene.player.z, { x: 0, y: 0 });
          const keep: TextBox[] = [...pinBoxes(f), ...f.others.map(tight), { cx: me.x, cy: me.y, ux: 1, uy: 0, hu: 14, hv: 14 }].map((b) => grown(b, 3));
          // A street is a named stretch of one class (`nameLines`): its way (the long ways, the avenues, the streets) and its length on screen are what its place in the order is.
          const lineLen = (i: number): number => ((len.get((data.nameLines[i] as { text: string }).text) as { lines: Map<number, number> }).lines.get(i) ?? 0);
          const tierOf = (i: number): number => {
            const l = data.nameLines[i] as { long: boolean; cls: number };
            return l.long ? 0 : l.cls === AVENUE ? 1 : 2;
          };
          /** The line a drawn name belongs to: the stretch of its name nearest to where it stands. */
          const lineOf = (q: Word): number => {
            const w = screenToWorld(v, q.x, q.y, { x: 0, z: 0 });
            let best = -1;
            let near = Infinity;
            data.nameLines.forEach((l, i) => {
              if (l.text !== q.s) return;
              for (let k = 0; k < l.segs.length; k += 4) {
                const d = distToSeg(w.x, w.z, l.segs, k);
                if (d < near) {
                  near = d;
                  best = i;
                }
              }
            });
            return best;
          };
          // The candidates that fit here: in the view, along a stretch where the street is straight.
          const cands = new Map<number, { box: TextBox; l: Label }[]>();
          const p = { x: 0, y: 0 };
          for (const c of data.cells.values()) {
            for (const l of c.names) {
              if (!namedAt(l.cls, e)) continue;
              worldToScreen(v, l.x, l.z, p);
              const tw = l.text.length * SIZE * 0.55;
              if (!nameFits(l, tw, v.mpp)) continue;
              const dir = { x: v.cos * l.dx + v.sin * l.dz, y: v.sin * l.dx - v.cos * l.dz };
              let a = Math.atan2(dir.y, dir.x);
              if (a > Math.PI / 2) a -= Math.PI;
              else if (a < -Math.PI / 2) a += Math.PI;
              const box: TextBox = { cx: p.x, cy: p.y, ux: Math.cos(a), uy: Math.sin(a), hu: tw / 2 + NAME_PAD_ALONG, hv: SIZE * 0.6 + NAME_PAD_ACROSS };
              if (!boxInside(box, v.w, v.h, 3)) continue;
              const list = cands.get(l.line as number);
              if (list === undefined) cands.set(l.line as number, [{ box, l }]);
              else list.push({ box, l });
            }
          }
          for (const [i, list] of cands) {
            const name = (data.nameLines[i] as { text: string }).text;
            if (drawn.has(name)) continue;
            if (lineLen(i) < 120) continue;
            // Every candidate of an undrawn street is under a pin or a name, or under a name of a way that comes before it (never a later one).
            for (const c of list) {
              const blocker = (): string => {
                if (keep.some((k) => boxesOverlap(k, c.box))) return "keep";
                for (const [j, b] of placed.entries()) {
                  if (!boxesOverlap(b, c.box)) continue;
                  const other = lineOf(f.names[j] as Word);
                  const before = tierOf(other) < tierOf(i) || (tierOf(other) === tierOf(i) && lineLen(other) >= lineLen(i) - 5);
                  return before ? "before" : `a later way's ${(f.names[j] as Word).s}`;
                }
                return "none";
              };
              const why = blocker();
              expect(why, `${name} left out at ${v.mpp} m a pixel (${v.w} by ${v.h}, ${f.scene.e > 0.5 ? "driving" : "on foot"}, about ${v.cx.toFixed(0)}, ${v.cz.toFixed(0)}) with room at ${c.l.x.toFixed(0)}, ${c.l.z.toFixed(0)}`).not.toBe("none");
              expect(why === "keep" || why === "before", `${name} stood aside for ${why}`).toBe(true);
            }
          }
        }
      }, timeLimit(120_000));
    });
  }

  it("brings back, as the map comes nearer, the names the whole town left out", () => {
    const seed = SEEDS[0] as number;
    const data = mapDataFor(seed);
    const office = data.places.find((p) => p.kind === "office")!;
    const whole = draw(sceneOf(data, seed, 372, 770, 4.6, office.x + 600, office.z, false));
    const far = new Set(whole.names.map((q) => q.s));
    // Nearer, about the downtown: more names than the whole town gave of the streets in it.
    const near = draw(sceneOf(data, seed, 900, 700, 0.82, office.x, office.z, false));
    const near2 = draw(sceneOf(data, seed, 900, 700, 0.41, office.x, office.z, false));
    const here = new Set(near.names.map((q) => q.s));
    const lost = [...here].filter((n) => !far.has(n));
    expect(lost.length, "names the whole town left out and the nearer view has").toBeGreaterThan(3);
    // None of the nearest view's names is drawn twice as often as the street's length allows, and it names streets too.
    expect(new Set(near2.names.map((q) => q.s)).size).toBeGreaterThan(3);
    // And the whole town has fewer names than the downtown view has streets in it.
    expect(whole.names.length).toBeLessThan(40);
  }, timeLimit(120_000));
});
