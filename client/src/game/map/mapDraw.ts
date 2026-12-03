/**
 * Draws the map through a `MapCtx`: from the data through a view, back to front, only the parts of the grid the view shows. The grid's
 * 64 m cells are what the data is indexed by; the paths are made for a tile of 4 by 4 cells (256 m), once, in world metres, one path for
 * each class of feature, and drawn under the view's transform. A frame is then a few dozen path fills and strokes (a dozen for each tile
 * it shows, and a minimap shows a few tiles) and not a call for each feature, nor for each of the cells (which, driving, would be
 * several hundred operations a frame).
 *
 * Drawing operations are counted (`ops`), so that what a frame costs can be read.
 */
import type { MapCtx, PathLike } from "./mapCtx.js";
import { AVENUE, CELL, NAME_STEP, cellKey, type Label, type MapCell, type MapData, type MapPlace, type Poly, type Seg } from "./mapData.js";
import { PIN_R, drawDriver, drawFlag, drawPin, drawWalker, placeSpots, ringSpots, type Spot } from "./mapMarks.js";
import { WATCH_KEEP_OUT, WATCH_RING, drawWatchRim } from "./watchScreen.js";
import { namedAt, paletteFor, streetColours, streetWidths, type Palette } from "./mapStyle.js";
import { directionOnScreen, worldToScreen, type MapView } from "./mapView.js";

export type Waypoint = { readonly id: number; readonly x: number; readonly z: number };

/** What a frame is drawn from, besides the data and the view. */
export type Scene = {
  readonly data: MapData;
  readonly view: MapView;
  /** The eased look (0 on foot, 1 driving) and night (0 day, 1 night). */
  readonly e: number;
  readonly night: number;
  /** Device pixels to a pixel of the view. */
  readonly dpr: number;
  /** The large map shows more names. */
  readonly large: boolean;
  /** The small map sits back: muted colours, lighter lettering, smaller pins. The large map is not soft. */
  readonly soft: boolean;
  /** The player: where they are, the angle of the vector (sin, cos) they face, and whether they are in a car. */
  readonly player: { readonly x: number; readonly z: number; readonly heading: number; readonly driving: boolean };
  readonly route: { readonly pts: readonly number[] } | null;
  readonly waypoints: readonly Waypoint[];
  /** The chosen destination: a place (by id) or a waypoint (by id). */
  readonly destination: { readonly kind: "place" | "waypoint"; readonly id: number } | null;
  /** The slim line's words, or none. */
  readonly slim: string | null;
  /** The map is the watch's screen: the slim line stands lower, under the watch's status line, and the border pins keep clear of both. */
  readonly watch?: boolean;
};

type StreetGroup = { readonly cls: number; readonly w: number; readonly bridge: boolean; readonly path: PathLike };
type TilePaths = {
  green: PathLike | null; block: PathLike | null; water: PathLike | null; made: PathLike | null; deck: PathLike | null; deckDetail: PathLike | null; pavement: PathLike | null;
  building: PathLike | null; landmark: PathLike | null; enterable: PathLike | null;
  streets: StreetGroup[]; stairs: PathLike | null; rails: PathLike | null; trestles: PathLike | null;
};

/** The large map shows the detail (piers, floats and gangways, the crossings' marks, the swing span, the landmarks' names) at this many metres a pixel or fewer: the corner map and the watch never do. */
export const DETAIL_MPP = 2.5;

/** The side of a tile of the paths, in cells. */
export const TILE_CELLS = 4;

/** What a tile's paths cost at the most: a fill for each of its ten classes of ground and building, a stroke for the edges of three, two for the rails, two for a trestle and one for the stairs, and a casing and a fill for each group of streets (eleven at the most, from the classes and widths there are, a bridge's apart): the bound a frame is held to is this for each tile it shows. */
export const OPS_PER_TILE = 44;

/** How many drawing operations a frame has besides its tiles': the water, the land, the quays, the detail's few (a crossing's marks, the swing span, three landmarks' names), the route's two, the slim line, and the marks: three for a pin (four at the border) of each of four places, two for each of five flags, three for the player. The street names are one each besides, and a tile has at most as many as it has labels. */
export const OPS_FIXED = 70;

/** The survey grid's squares, pixels of the view. */
const GRID_PX = 30;

/** A tile: its place in the grid of tiles, its cells that hold something, and the world's rectangle it covers. */
export type Tile = { readonly tx: number; readonly tz: number; readonly cells: MapCell[]; readonly x0: number; readonly z0: number };

function polyPath(ctx: MapCtx, polys: readonly Poly[]): PathLike | null {
  if (polys.length === 0) return null;
  const path = ctx.newPath();
  for (const p of polys) {
    path.moveTo(p[0] as number, p[1] as number);
    for (let i = 2; i < p.length; i += 2) path.lineTo(p[i] as number, p[i + 1] as number);
    path.closePath();
  }
  return path;
}

function segPath(ctx: MapCtx, segs: readonly Seg[]): PathLike | null {
  if (segs.length === 0) return null;
  const path = ctx.newPath();
  for (const s of segs) {
    path.moveTo(s.x0, s.z0);
    path.lineTo(s.x1, s.z1);
  }
  return path;
}


/** A box on the screen, turned: its centre, its unit axis (along the text) and its half extents along and across. */
export type TextBox = { cx: number; cy: number; ux: number; uy: number; hu: number; hv: number };

/** Whether two turned boxes overlap (the separating-axis test: they do not where some side of either has the other wholly beyond it). */
export function boxesOverlap(a: TextBox, b: TextBox): boolean {
  const dx = b.cx - a.cx;
  const dy = b.cy - a.cy;
  for (const [ux, uy] of [[a.ux, a.uy], [-a.uy, a.ux], [b.ux, b.uy], [-b.uy, b.ux]] as const) {
    const reach = (q: TextBox): number => q.hu * Math.abs(q.ux * ux + q.uy * uy) + q.hv * Math.abs(-q.uy * ux + q.ux * uy);
    if (Math.abs(dx * ux + dy * uy) >= reach(a) + reach(b)) return false;
  }
  return true;
}

/** Whether a turned box lies wholly inside a view `w` by `h` pixels, `margin` in from its edges. */
export function boxInside(b: TextBox, w: number, h: number, margin: number): boolean {
  const ex = b.hu * Math.abs(b.ux) + b.hv * Math.abs(b.uy);
  const ey = b.hu * Math.abs(b.uy) + b.hv * Math.abs(b.ux);
  return b.cx - ex >= margin && b.cx + ex <= w - margin && b.cy - ey >= margin && b.cy + ey <= h - margin;
}

/** What a street's name keeps clear round its letters on the large map, pixels: along the text, and across it (the halo and a little air), and from the view's edge. */
export const NAME_PAD_ALONG = 3, NAME_PAD_ACROSS = 1.5, NAME_EDGE = 3;
/** The least distance between two labels of one street, metres (a street's own names are not run together even where the room allows). */
export const NAME_APART = 150;
/** A street's name is drawn at most once for each of these many metres of the street on screen (and once whatever its length): a way of the long kind (the highway, the road inland) has the second. */
export const NAME_EVERY = 400, NAME_EVERY_LONG = 800;

/** The length of the part of the segment (x0, y0)-(x1, y1) that lies in the rectangle 0, 0 to `w`, `h` (Liang and Barsky), in the segment's own units. */
function clippedLength(x0: number, y0: number, x1: number, y1: number, w: number, h: number): number {
  const dx = x1 - x0;
  const dy = y1 - y0;
  let t0 = 0;
  let t1 = 1;
  for (const [p, q] of [[-dx, x0], [dx, w - x0], [-dy, y0], [dy, h - y0]] as const) {
    if (p === 0) {
      if (q < 0) return 0;
    } else {
      const r = q / p;
      if (p < 0) t0 = Math.max(t0, r);
      else t1 = Math.min(t1, r);
      if (t0 > t1) return 0;
    }
  }
  return (t1 - t0) * Math.hypot(dx, dy);
}

/** The most a street may stray from the text's straight line under it, metres: a street's half width and a pixel and a half of the scale. */
export function strayAllowed(mpp: number): number {
  return 2.5 + 1.5 * mpp;
}

/** Whether a name `tw` pixels long fits along a candidate at `mpp` metres a pixel: the run goes on far enough either way, and strays from the straight line no further than allowed. */
export function nameFits(l: Label, tw: number, mpp: number): boolean {
  const half = (tw / 2 + NAME_PAD_ALONG) * mpp;
  const reach = l.reach as number;
  const bend = l.bend as readonly number[];
  if (half > reach) return false;
  const k = Math.min(bend.length - 1, Math.max(0, Math.ceil(half / NAME_STEP) - 1));
  return bend.length === 0 || (bend[k] as number) <= strayAllowed(mpp);
}

/** A street's name that could be drawn: the label, its box on the screen and where it stands. */
type Cand = { readonly l: Label; readonly box: TextBox; readonly angle: number };

export class MapDrawer {
  /** The drawing operations of the last frame, and the cells it showed. */
  ops = 0;
  /** The paths made while the last frame was drawn: how many tiles, and the milliseconds they took (a frame that made some is not a fair measure of drawing). */
  built = 0;
  buildMs = 0;
  tiles: Tile[] = [];
  /** Draws only the tiles whose paths are made (`makeNext` makes them, one a frame), so that no frame makes a view's all at once. Off, a draw makes what it lacks. */
  onlyMade = false;
  /** Whether the last frame left out a tile whose paths were not made. */
  partial = false;
  private readonly paths = new Map<Tile, TilePaths>();
  private readonly tileIndex = new Map<MapData, Map<number, Tile>>();
  private land: PathLike | null = null;
  private landFor: MapData | null = null;
  private quay: PathLike | null = null;
  private readonly widths = new Map<string, number>();
  private readonly spots: Spot[] = [];
  private readonly at: { x: number; y: number }[] = [];
  private readonly routeDots: { x: number; y: number }[] = [];
  private readonly dir = { x: 0, y: 0 };
  private readonly taken: TextBox[] = [];
  private onScreen: number[] = [];
  private readonly byName = new Map<string, { len: number; long: boolean }>();
  private readonly cands = new Map<number, Cand[]>();
  private readonly left = new Map<string, number>();

  constructor(private readonly ctx: MapCtx, private readonly clock: () => number = () => performance.now()) {}

  /** The tiles of a map's data, made on its first asking. */
  private tilesOf(data: MapData): Map<number, Tile> {
    let tiles = this.tileIndex.get(data);
    if (tiles === undefined) {
      tiles = new Map();
      for (const cell of data.cells.values()) {
        const tx = Math.floor(cell.cx / TILE_CELLS);
        const tz = Math.floor(cell.cz / TILE_CELLS);
        const key = cellKey(tx, tz);
        let tile = tiles.get(key);
        if (tile === undefined) {
          tile = { tx, tz, cells: [], x0: tx * TILE_CELLS * CELL, z0: tz * TILE_CELLS * CELL };
          tiles.set(key, tile);
        }
        tile.cells.push(cell);
      }
      this.tileIndex.set(data, tiles);
    }
    return tiles;
  }

  /** The paths of a tile, made on its first showing: what its cells hold, each feature once. */
  private pathsOf(tile: Tile): TilePaths {
    let p = this.paths.get(tile);
    if (p === undefined) {
      const t0 = this.clock();
      const ctx = this.ctx;
      const once = <T>(pick: (c: MapCell) => readonly T[]): T[] => {
        const seen = new Set<T>();
        for (const c of tile.cells) for (const v of pick(c)) seen.add(v);
        return [...seen];
      };
      const groups = new Map<string, { cls: number; w: number; bridge: boolean; segs: Seg[] }>();
      for (const s of once((c) => c.streets)) {
        const w = Math.round(s.w * 2) / 2;
        const bridge = s.bridge === true;
        const key = `${s.cls}:${w}:${bridge ? 1 : 0}`;
        const g = groups.get(key);
        if (g === undefined) groups.set(key, { cls: s.cls, w, bridge, segs: [s] });
        else g.segs.push(s);
      }
      const streets: StreetGroup[] = [];
      for (const g of groups.values()) streets.push({ cls: g.cls, w: g.w, bridge: g.bridge, path: segPath(ctx, g.segs) as PathLike });
      p = {
        green: polyPath(ctx, once((c) => c.green)), block: polyPath(ctx, once((c) => c.block)), water: polyPath(ctx, once((c) => c.water)), made: polyPath(ctx, once((c) => c.made)), deck: polyPath(ctx, once((c) => c.deck)), deckDetail: polyPath(ctx, once((c) => c.deckDetail)), pavement: polyPath(ctx, once((c) => c.pavement)),
        building: polyPath(ctx, once((c) => c.building)), landmark: polyPath(ctx, once((c) => c.landmark)), enterable: polyPath(ctx, once((c) => c.enterable)),
        streets, stairs: segPath(ctx, once((c) => c.stairs)), rails: segPath(ctx, once((c) => c.rails)), trestles: segPath(ctx, once((c) => c.trestles)),
      };
      this.paths.set(tile, p);
      this.built++;
      this.buildMs += this.clock() - t0;
    }
    return p;
  }

  /** How many of these tiles have their paths, 0 to 1. */
  madeOf(tiles: readonly Tile[]): number {
    let n = 0;
    for (const t of tiles) if (this.paths.has(t)) n++;
    return tiles.length === 0 ? 1 : n / tiles.length;
  }

  /** Makes the paths of one tile that has none, one of `first` (in their order) before the others. Answers false once every tile has its paths. */
  makeNext(data: MapData, first: readonly Tile[] = []): boolean {
    for (const list of [first, this.tilesOf(data).values()]) {
      for (const tile of list) {
        if (this.paths.has(tile)) continue;
        this.pathsOf(tile);
        return true;
      }
    }
    return false;
  }

  private landPath(data: MapData): PathLike {
    if (this.land === null || this.landFor !== data) {
      const path = this.ctx.newPath();
      const s = data.shore;
      path.moveTo(s[0] as number, s[1] as number);
      for (let i = 2; i < s.length; i += 2) path.lineTo(s[i] as number, s[i + 1] as number);
      path.lineTo(data.east, data.z1);
      path.lineTo(data.east, data.z0);
      path.closePath();
      this.land = path;
      const q = this.ctx.newPath();
      for (const quay of data.quays) {
        q.moveTo(quay.x0, quay.z0);
        q.lineTo(quay.x1, quay.z1);
      }
      this.quay = q;
      this.landFor = data;
    }
    return this.land;
  }

  /** The tiles of the data that the view shows, in no order. */
  tilesInView(data: MapData, v: MapView, out: Tile[] = []): Tile[] {
    out.length = 0;
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    const p = { x: 0, z: 0 };
    for (const [sx, sy] of [[0, 0], [v.w, 0], [v.w, v.h], [0, v.h]] as const) {
      screenToWorldInto(v, sx, sy, p);
      x0 = Math.min(x0, p.x);
      x1 = Math.max(x1, p.x);
      z0 = Math.min(z0, p.z);
      z1 = Math.max(z1, p.z);
    }
    const side = TILE_CELLS * CELL;
    // A tile is shown if a circle about it, with a margin for the width of a street at its edge, meets the view.
    const reach = (side * Math.SQRT1_2 + 12) / v.mpp;
    const tiles = this.tilesOf(data);
    const q = { x: 0, y: 0 };
    for (let tx = Math.floor(x0 / side); tx <= Math.floor(x1 / side); tx++) {
      for (let tz = Math.floor(z0 / side); tz <= Math.floor(z1 / side); tz++) {
        const tile = tiles.get(cellKey(tx, tz));
        if (tile === undefined) continue;
        worldToScreen(v, (tx + 0.5) * side, (tz + 0.5) * side, q);
        if (q.x < -reach || q.x > v.w + reach || q.y < -reach || q.y > v.h + reach) continue;
        out.push(tile);
      }
    }
    return out;
  }

  /** Draws a frame. */
  draw(s: Scene): void {
    const ctx = this.ctx;
    const { data, view: v, e } = s;
    const pal = paletteFor(e, s.night, s.soft);
    const k = s.dpr;
    this.ops = 0;
    this.built = 0;
    this.buildMs = 0;
    const tiles = this.tilesInView(data, v, this.tiles);
    const mpp = v.mpp;

    // The sea, then the land over it, under the view's transform.
    ctx.setTransform(k, 0, 0, k, 0, 0);
    ctx.fillRect(0, 0, v.w, v.h, pal.water);
    this.ops++;
    const a = (k * v.cos) / mpp;
    const b = (k * v.sin) / mpp;
    ctx.setTransform(a, b, b, -a, k * v.markX - a * v.cx - b * v.cz, k * v.markY - b * v.cx + a * v.cz);
    ctx.fill(this.landPath(data), pal.land);
    this.ops++;
    const quay = this.quay;
    if (quay !== null) {
      ctx.stroke(quay, pal.streetCasing, 1.5 * mpp);
      this.ops++;
    }
    const list: TilePaths[] = [];
    const shown: Tile[] = [];
    for (const t of tiles) {
      if (this.onlyMade && !this.paths.has(t)) continue;
      shown.push(t);
      list.push(this.pathsOf(t));
    }
    this.partial = list.length < tiles.length;
    if (this.partial) this.surveyGrid(v, pal);
    const detail = s.large && mpp <= DETAIL_MPP;
    const fillAll = (field: "water" | "made" | "green" | "block" | "deck" | "deckDetail" | "pavement" | "building" | "landmark" | "enterable", colour: string): void => {
      for (const c of list) {
        const p = c[field];
        if (p !== null) {
          ctx.fill(p, colour);
          this.ops++;
        }
      }
    };
    const edgeAll = (field: "building" | "landmark" | "enterable", colour: string, width: number): void => {
      for (const c of list) {
        const p = c[field];
        if (p !== null) {
          ctx.stroke(p, colour, width);
          this.ops++;
        }
      }
    };
    // The estuary's water over the land (the sea's colour), then the made ground, which stands over it.
    fillAll("water", pal.water);
    fillAll("made", pal.made);
    fillAll("green", pal.green);
    fillAll("block", pal.block);
    fillAll("deck", pal.deck);
    if (detail) fillAll("deckDetail", pal.deck);
    // The railroad: where it is on a trestle over the water, a timber deck under it; then its ties as short bars across a thin grey line.
    for (const c of list) {
      if (c.trestles === null) continue;
      ctx.stroke(c.trestles, pal.trestleEdge, 6 * mpp + 2);
      ctx.stroke(c.trestles, pal.trestle, 4.2 * mpp + 1);
      this.ops += 2;
    }
    for (const c of list) {
      if (c.rails === null) continue;
      ctx.stroke(c.rails, pal.rail, 4 * mpp, { dash: [1.1 * mpp, 3.4 * mpp] });
      ctx.stroke(c.rails, pal.rail, 1.4 * mpp);
      this.ops += 2;
    }
    // The streets, all their casings and then all their fills, so that where they cross they are one.
    for (let pass = 0; pass < 2; pass++) {
      for (const c of list) {
        for (const g of c.streets) {
          const w = streetWidths(g.cls, g.w, e, mpp);
          const col = streetColours(pal, g.cls);
          // A bridge's casing is a darker, wider edge and has square ends: it stands out of the road that runs on at either end.
          if (g.bridge) ctx.stroke(g.path, pass === 0 ? pal.bridge : col.fill, pass === 0 ? w.casing + 4 * mpp : w.fill, { cap: pass === 0 ? "butt" : "round" });
          else ctx.stroke(g.path, pass === 0 ? col.casing : col.fill, pass === 0 ? w.casing : w.fill, { cap: "round" });
          this.ops++;
        }
      }
    }
    fillAll("pavement", pal.street);
    if (detail) this.railDetail(s, pal);
    for (const c of list) {
      if (c.stairs === null) continue;
      ctx.stroke(c.stairs, pal.stair, Math.max(3, 2 * mpp), { dash: [0.5, 0.75] });
      this.ops++;
    }
    // Buildings, fainter and without edges driving.
    const edges = e < 0.98;
    fillAll("building", pal.building);
    if (edges) edgeAll("building", pal.buildingEdge, mpp);
    fillAll("landmark", pal.landmark);
    if (edges) edgeAll("landmark", pal.landmarkEdge, mpp);
    fillAll("enterable", pal.enterable);
    edgeAll("enterable", pal.enterableEdge, 1.5 * mpp);

    // Everything else is in the view's pixels.
    ctx.setTransform(k, 0, 0, k, 0, 0);
    this.labels(s, pal, shown);
    if (detail) this.namedPlaces(s, pal);
    if (s.route !== null) this.route(s, pal);
    this.marks(s, pal);
    if (s.slim !== null) this.slim(s, pal, s.slim);
    // The round screen's rim, over everything.
    if (s.watch === true) {
      drawWatchRim(ctx, v.w, v.h);
      this.ops += 2;
    }
  }

  /** The railroad's detail, in the view's world transform: the swing span's housing across the line and a crossbuck at each grade crossing. */
  private railDetail(s: Scene, pal: Palette): void {
    const { data, view: v } = s;
    const ctx = this.ctx;
    const mpp = v.mpp;
    const reach = 40 * mpp + 60;
    const near = (x: number, z: number): boolean => Math.abs(x - v.cx) < v.w * mpp + reach && Math.abs(z - v.cz) < v.h * mpp + reach;
    const sw = data.swing;
    if (sw !== null && near(sw.x, sw.z)) {
      const span = ctx.newPath();
      span.moveTo(sw.x - sw.dx * sw.half, sw.z - sw.dz * sw.half);
      span.lineTo(sw.x + sw.dx * sw.half, sw.z + sw.dz * sw.half);
      ctx.stroke(span, pal.swing, 3.4 * mpp + 1);
      const pivot = ctx.newPath();
      pivot.moveTo(sw.x + 3.2 * mpp + 2, sw.z);
      pivot.arc(sw.x, sw.z, 3.2 * mpp + 2, 0, Math.PI * 2);
      ctx.fill(pivot, pal.swing);
      this.ops += 2;
    }
    // The private drives to the station and the depot: thin tracks.
    let tracks: PathLike | null = null;
    for (const d of data.drives) {
      const first = d[0];
      if (first === undefined || !near(first.x, first.z)) continue;
      tracks ??= ctx.newPath();
      tracks.moveTo(first.x, first.z);
      for (let i = 1; i < d.length; i++) tracks.lineTo((d[i] as { x: number }).x, (d[i] as { z: number }).z);
    }
    if (tracks !== null) {
      ctx.stroke(tracks, pal.track, 1.1 * mpp + 0.5);
      this.ops++;
    }
    let marks: PathLike | null = null;
    for (const c of data.crossings) {
      if (!near(c.x, c.z)) continue;
      marks ??= ctx.newPath();
      // A crossbuck: two short bars crossing at the track, a little over the way's half width from its middle.
      const r = Math.max(5, 3 * mpp);
      for (const sgn of [-1, 1]) {
        const ax = c.dx * Math.cos(sgn * 0.7) - c.dz * Math.sin(sgn * 0.7);
        const az = c.dx * Math.sin(sgn * 0.7) + c.dz * Math.cos(sgn * 0.7);
        marks.moveTo(c.x - ax * r, c.z - az * r);
        marks.lineTo(c.x + ax * r, c.z + az * r);
      }
    }
    if (marks !== null) {
      ctx.stroke(marks, pal.crossing, 1.6 * mpp + 0.4);
      this.ops++;
    }
  }

  /** The names of the depot, the terminal and the mill beside their buildings, on the zoomed large map. */
  private namedPlaces(s: Scene, pal: Palette): void {
    const { data, view: v } = s;
    const p = { x: 0, y: 0 };
    for (const n of data.named) {
      worldToScreen(v, n.x, n.z, p);
      if (p.x < 40 || p.x > v.w - 40 || p.y < 20 || p.y > v.h - 14) continue;
      this.ctx.text(n.name, p.x, p.y - 12, { size: 10.5, colour: pal.text, halo: pal.halo, bold: false });
      this.ops++;
    }
  }

  /** The sheet the streets arrive on while some of the view's tiles are still to be made: a faint square grid, under the world's transform. */
  private surveyGrid(v: MapView, pal: Palette): void {
    const step = GRID_PX * v.mpp;
    const reach = Math.hypot(v.w, v.h) * v.mpp;
    const grid = this.ctx.newPath();
    for (let x = Math.floor((v.cx - reach) / step) * step; x <= v.cx + reach; x += step) {
      grid.moveTo(x, v.cz - reach);
      grid.lineTo(x, v.cz + reach);
    }
    for (let z = Math.floor((v.cz - reach) / step) * step; z <= v.cz + reach; z += step) {
      grid.moveTo(v.cx - reach, z);
      grid.lineTo(v.cx + reach, z);
    }
    this.ctx.stroke(grid, pal.stair, v.mpp, { alpha: 0.35 });
    this.ops++;
  }

  private labels(s: Scene, pal: Palette, tiles: readonly Tile[]): void {
    if (s.large) {
      this.streetNames(s, pal, tiles);
      return;
    }
    const { view: v, e } = s;
    const size = s.soft ? 9.5 : s.large || e > 0.5 ? 11 : 10;
    const p = { x: 0, y: 0 };
    for (const tile of tiles) {
      for (const c of tile.cells) for (const l of c.labels) {
        if (!namedAt(l.cls, e)) continue;
        const runPx = l.run / v.mpp;
        if (runPx < 60) continue;
        worldToScreen(v, l.x, l.z, p);
        if (p.x < 14 || p.x > v.w - 14 || p.y < 14 || p.y > v.h - 14) continue;
        const key = `${l.text}|${size}`;
        let tw = this.widths.get(key);
        if (tw === undefined) {
          tw = this.ctx.measure(l.text, size, !s.soft && e > 0.5);
          this.widths.set(key, tw);
        }
        if (runPx < tw + 12) continue;
        directionOnScreen(v, l.dx, l.dz, this.dir);
        let angle = Math.atan2(this.dir.y, this.dir.x);
        // Upright: never turned past a quarter turn either way.
        if (angle > Math.PI / 2) angle -= Math.PI;
        else if (angle < -Math.PI / 2) angle += Math.PI;
        this.ctx.text(l.text, p.x, p.y, { size, colour: pal.text, halo: pal.halo, angle, bold: !s.soft && e > 0.5 });
        this.ops++;
      }
    }
  }

  /**
   * The large map's street names. A street is every stretch of one name (`nameLines`), and it is named at most once for each 400 m of it that is on screen (800 for the highway and the road inland), and once at the
   * least where any of its candidates has room. The ways compete for room in this order: the highway and the road inland, then the avenues, then the streets, the longer on screen first; and the pins, the places'
   * names, the distances at the border, the landmarks' names and the player's mark are kept clear before any of them. A name lies along its street (a candidate's `reach` is how far the street stays
   * straight), upright, wholly inside the view, and clear of every other name: where there is no room a name is left out, and comes back as the view comes nearer.
   */
  private streetNames(s: Scene, pal: Palette, tiles: readonly Tile[]): void {
    const { view: v, e, data } = s;
    const size = 11;
    const bold = e > 0.5;
    const taken = this.taken;
    taken.length = 0;
    // What stands on the map already, kept clear: the pins and their names and distances, the landmarks' names, the player.
    const keep = (x0: number, y0: number, x1: number, y1: number): void => void taken.push({ cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, ux: 1, uy: 0, hu: (x1 - x0) / 2, hv: (y1 - y0) / 2 });
    this.placeMarks(s);
    data.places.forEach((place, i) => {
      const spot = this.spots[i] as Spot;
      const chosen = s.destination !== null && s.destination.kind === "place" && s.destination.id === place.id;
      const scale = spot.border ? (chosen ? 0.9 : 0.7) : chosen ? 1.35 : 1;
      const r = PIN_R * scale;
      keep(spot.x - r - 2, spot.y - 3.2 * r - 2, spot.x + r + 2, spot.y + 2);
      if (spot.border) {
        if (spot.label) {
          const tw = this.ctx.measure(`${Math.round(Math.hypot(place.x - s.player.x, place.z - s.player.z))} m`, 11, true);
          keep(spot.lx - tw / 2, spot.ly - 7, spot.lx + tw / 2, spot.ly + 7);
        }
        return;
      }
      const tw = this.ctx.measure(place.name, 11, true);
      const left = spot.x + 10 * scale + 2;
      if (left + tw <= v.w - 4) keep(left - 1, spot.y - 8 * scale * 1.1 - 7, left + tw + 1, spot.y - 8 * scale * 1.1 + 7);
    });
    const p = { x: 0, y: 0 };
    if (v.mpp <= DETAIL_MPP) {
      for (const n of data.named) {
        worldToScreen(v, n.x, n.z, p);
        if (p.x < 40 || p.x > v.w - 40 || p.y < 20 || p.y > v.h - 14) continue;
        const tw = this.ctx.measure(n.name, 10.5, false);
        keep(p.x - tw / 2 - 1, p.y - 12 - 7, p.x + tw / 2 + 1, p.y - 12 + 7);
      }
    }
    worldToScreen(v, s.player.x, s.player.z, p);
    keep(p.x - 16, p.y - 16, p.x + 16, p.y + 16);
    for (const w of s.waypoints) {
      worldToScreen(v, w.x, w.z, p);
      keep(p.x - 3, p.y - 22, p.x + 14, p.y);
    }

    // How much of each named street is on screen, and of each name.
    const lines = data.nameLines;
    const onScreen = this.onScreen;
    onScreen.length = lines.length;
    const byName = this.byName;
    byName.clear();
    const a = { x: 0, y: 0 };
    const b = { x: 0, y: 0 };
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]!;
      let len = 0;
      if (namedAt(line.cls, e)) {
        const sg = line.segs;
        for (let k = 0; k < sg.length; k += 4) {
          worldToScreen(v, sg[k]!, sg[k + 1]!, a);
          worldToScreen(v, sg[k + 2]!, sg[k + 3]!, b);
          len += clippedLength(a.x, a.y, b.x, b.y, v.w, v.h);
        }
      }
      onScreen[i] = len * v.mpp;
      if (len > 0) {
        const n = byName.get(line.text);
        if (n === undefined) byName.set(line.text, { len: len * v.mpp, long: line.long });
        else {
          n.len += len * v.mpp;
          n.long = n.long || line.long;
        }
      }
    }

    // The candidates that could be drawn here, by street.
    const cands = this.cands;
    cands.clear();
    for (const tile of tiles) {
      for (const c of tile.cells) {
        for (const l of c.names) {
          if (!namedAt(l.cls, e)) continue;
          worldToScreen(v, l.x, l.z, p);
          if (p.x < 0 || p.x > v.w || p.y < 0 || p.y > v.h) continue;
          const key = `${l.text}|${size}|${bold ? 1 : 0}`;
          let tw = this.widths.get(key);
          if (tw === undefined) {
            tw = this.ctx.measure(l.text, size, bold);
            this.widths.set(key, tw);
          }
          // The text lies within the run, and over a stretch where the street strays from the straight line no further than a street's width on this scale.
          if (!nameFits(l, tw, v.mpp)) continue;
          directionOnScreen(v, l.dx, l.dz, this.dir);
          let angle = Math.atan2(this.dir.y, this.dir.x);
          // Upright: never turned past a quarter turn either way.
          if (angle > Math.PI / 2) angle -= Math.PI;
          else if (angle < -Math.PI / 2) angle += Math.PI;
          const box: TextBox = { cx: p.x, cy: p.y, ux: Math.cos(angle), uy: Math.sin(angle), hu: tw / 2 + NAME_PAD_ALONG, hv: size * 0.6 + NAME_PAD_ACROSS };
          if (!boxInside(box, v.w, v.h, NAME_EDGE)) continue;
          const list = cands.get(l.line as number);
          const cand: Cand = { l, box, angle };
          if (list === undefined) cands.set(l.line as number, [cand]);
          else list.push(cand);
        }
      }
    }

    // The streets with a candidate, in the order they have the room: the long ways, the avenues, the streets by their length on screen.
    const order = [...cands.keys()];
    const tier = (i: number): number => ((lines[i] as { long: boolean }).long ? 0 : (lines[i] as { cls: number }).cls === AVENUE ? 1 : 2);
    order.sort((i, j) => tier(i) - tier(j) || (onScreen[j] as number) - (onScreen[i] as number) || (lines[i] as { text: string }).text.localeCompare((lines[j] as { text: string }).text) || i - j);
    const left = this.left;
    left.clear();
    const chosen: Cand[] = [];
    for (const i of order) {
      const line = lines[i]!;
      const name = byName.get(line.text) as { len: number; long: boolean };
      // What of each count is left: for the street itself and for its name over all its classes.
      const own = Math.max(1, Math.floor((onScreen[i] as number) / (line.long ? NAME_EVERY_LONG : NAME_EVERY)));
      let all = left.get(line.text);
      if (all === undefined) {
        all = Math.max(1, Math.floor(name.len / (name.long ? NAME_EVERY_LONG : NAME_EVERY)));
        left.set(line.text, all);
      }
      const list = cands.get(i) as Cand[];
      let cx = 0;
      let cy = 0;
      for (const c of list) {
        cx += c.box.cx;
        cy += c.box.cy;
      }
      cx /= list.length;
      cy /= list.length;
      const mine: Cand[] = [];
      for (let n = 0; n < own && (left.get(line.text) as number) > 0; n++) {
        let best: Cand | null = null;
        let bestScore = Infinity;
        for (const c of list) {
          if (mine.some((q) => Math.hypot(q.l.x - c.l.x, q.l.z - c.l.z) < NAME_APART)) continue;
          if (taken.some((q) => boxesOverlap(q, c.box))) continue;
          // The first of a street stands nearest its candidates' middle; the next, farthest from the street's others.
          let score = Math.hypot(c.box.cx - cx, c.box.cy - cy);
          if (mine.length > 0) {
            let near = Infinity;
            for (const q of mine) near = Math.min(near, Math.hypot(q.l.x - c.l.x, q.l.z - c.l.z));
            score = -near;
          }
          if (score < bestScore) {
            bestScore = score;
            best = c;
          }
        }
        if (best === null) break;
        mine.push(best);
        taken.push(best.box);
        left.set(line.text, (left.get(line.text) as number) - 1);
        chosen.push(best);
      }
    }
    for (const c of chosen) {
      this.ctx.text(c.l.text, c.box.cx, c.box.cy, { size, colour: pal.text, halo: pal.halo, angle: c.angle, bold });
      this.ops++;
    }
  }

  /** The route: a line of blue dots on foot, a blue band with a darker edge driving. */
  private route(s: Scene, pal: Palette): void {
    const { view: v, e } = s;
    const pts = (s.route as { pts: readonly number[] }).pts;
    const ctx = this.ctx;
    const p = { x: 0, y: 0 };
    if (e >= 0.5) {
      const band = ctx.newPath();
      for (let i = 0; i < pts.length; i += 2) {
        worldToScreen(v, pts[i] as number, pts[i + 1] as number, p);
        if (i === 0) band.moveTo(p.x, p.y);
        else band.lineTo(p.x, p.y);
      }
      ctx.stroke(band, pal.routeEdge, 10, { cap: "round" });
      ctx.stroke(band, pal.route, 6.5, { cap: "round" });
      this.ops += 2;
      return;
    }
    const ring = ctx.newPath();
    const dots = ctx.newPath();
    let px = 0, py = 0, carry = 0, n = 0;
    for (let i = 0; i < pts.length; i += 2) {
      worldToScreen(v, pts[i] as number, pts[i + 1] as number, p);
      if (i > 0) {
        const len = Math.hypot(p.x - px, p.y - py);
        let at = carry;
        while (at < len && n < 400) {
          const t = at / len;
          const x = px + (p.x - px) * t;
          const y = py + (p.y - py) * t;
          if (x > -8 && x < v.w + 8 && y > -8 && y < v.h + 8) {
            ring.moveTo(x + 4.2, y);
            ring.arc(x, y, 4.2, 0, Math.PI * 2);
            dots.moveTo(x + 2.8, y);
            dots.arc(x, y, 2.8, 0, Math.PI * 2);
            n++;
          }
          at += 9;
        }
        carry = at - len;
      }
      px = p.x;
      py = p.y;
    }
    ctx.fill(ring, pal.ring);
    ctx.fill(dots, pal.route);
    this.ops += 2;
  }

  /** Where the places' pins stand on the screen (into `spots`): at the place, or on the view's border (or the watch's ring) where it lies beyond. */
  private placeMarks(s: Scene): void {
    const { view: v, data } = s;
    const m = { x: v.markX, y: v.markY };
    const at = this.at;
    at.length = data.places.length;
    data.places.forEach((place, i) => {
      at[i] = worldToScreen(v, place.x, place.z, at[i] ?? { x: 0, y: 0 });
    });
    if (s.watch === true) {
      // The distances keep off the route's dots where they can: the route as points on the screen.
      const avoid = this.routeDots;
      avoid.length = 0;
      if (s.route !== null) {
        const q = { x: 0, y: 0 };
        for (let i = 0; i < s.route.pts.length && avoid.length < 200; i += 2) {
          worldToScreen(v, s.route.pts[i] as number, s.route.pts[i + 1] as number, q);
          avoid.push({ x: q.x, y: q.y });
        }
      }
      ringSpots(v.w / 2, v.h / 2, WATCH_RING, m.x, m.y, at, this.spots, 30, avoid, WATCH_KEEP_OUT);
    }
    else placeSpots(v.w, v.h, m.x, m.y, at, this.spots);
  }

  /** The places' pins, the waypoints' flags and the player. */
  private marks(s: Scene, pal: Palette): void {
    const { view: v, data } = s;
    const ctx = this.ctx;
    const p = { x: 0, y: 0 };
    const small = v.mpp > 1.3 && !s.large;
    // The small map's pins are a little smaller.
    const pin = s.soft ? 0.85 : 1;
    this.placeMarks(s);
    data.places.forEach((place, i) => {
      const spot = this.spots[i] as Spot;
      const chosen = s.destination !== null && s.destination.kind === "place" && s.destination.id === place.id;
      if (spot.border) {
        drawPin(ctx, pal, place.kind, spot.x, spot.y, (chosen ? 0.9 : 0.7) * pin);
        this.ops += 3;
        if (spot.label) {
          const d = Math.round(Math.hypot(place.x - s.player.x, place.z - s.player.z));
          ctx.text(`${d} m`, spot.lx, spot.ly, { size: s.large ? 11 : 9.5, colour: pal.text, halo: pal.halo, bold: !s.soft });
          this.ops++;
        }
        return;
      }
      const scale = (chosen ? 1.35 : 1) * pin;
      drawPin(ctx, pal, place.kind, spot.x, spot.y, scale);
      this.ops += 3;
      if (!small || chosen) this.placeName(s, pal, place, spot.x, spot.y, scale);
    });
    for (const w of s.waypoints) {
      worldToScreen(v, w.x, w.z, p);
      if (p.x < -20 || p.x > v.w + 20 || p.y < -20 || p.y > v.h + 20) continue;
      const chosen = s.destination !== null && s.destination.kind === "waypoint" && s.destination.id === w.id;
      drawFlag(ctx, pal, p.x, p.y, chosen ? 1.25 : 1);
      this.ops += 2;
    }
    worldToScreen(v, s.player.x, s.player.z, p);
    directionOnScreen(v, Math.sin(s.player.heading), Math.cos(s.player.heading), this.dir);
    if (s.e < 0.5) drawWalker(ctx, pal, p.x, p.y, this.dir.x, this.dir.y);
    else drawDriver(ctx, pal, p.x, p.y, this.dir.x, this.dir.y);
    this.ops += s.e < 0.5 ? 3 : 2;
  }

  /** A place's name beside its pin, when there is room for it in the view. */
  private placeName(s: Scene, pal: Palette, place: MapPlace, x: number, y: number, scale: number): void {
    const size = s.soft ? 10 : 11;
    const tw = this.ctx.measure(place.name, size, !s.soft);
    const left = x + 10 * scale + 2;
    if (left + tw > s.view.w - 4) return;
    this.ctx.text(place.name, left, y - 8 * scale * 1.1, { size, colour: pal.text, halo: pal.halo, align: "left", bold: !s.soft });
    this.ops++;
  }

  /** The slim line under the map's top edge: a destination and the distance left, or the street the player is on. */
  private slim(s: Scene, pal: Palette, text0: string): void {
    const ctx = this.ctx;
    const watch = s.watch === true;
    const size = watch ? 10.5 : 11.5;
    // On the round screen the line is short, inside the circle with a margin. What gives way is the name: the distance after it ("· 210 m") is kept whole, and a name too long for the room ends in an ellipsis.
    const room = watch ? 124 : s.view.w - 16;
    const pad = watch ? 14 : 22;
    const cut = text0.lastIndexOf(" \u00b7 ");
    const tail = cut > 0 ? text0.slice(cut) : "";
    let name = cut > 0 ? text0.slice(0, cut) : text0;
    while (name.length > 1 && ctx.measure(name + tail, size, true) + pad > room) name = `${name.slice(0, -2).trimEnd()}\u2026`;
    const words = name + tail;
    const tw = ctx.measure(words, size, true);
    const w = Math.min(room, tw + pad);
    const h = 21;
    const x = (s.view.w - w) / 2;
    const y = watch ? 25 : 7;
    const box = ctx.newPath();
    const r = h / 2;
    box.moveTo(x + r, y);
    box.lineTo(x + w - r, y);
    box.arc(x + w - r, y + r, r, -Math.PI / 2, Math.PI / 2);
    box.lineTo(x + r, y + h);
    box.arc(x + r, y + r, r, Math.PI / 2, Math.PI * 1.5);
    box.closePath();
    // On the watch the line has the face's own colour behind it, faintly, and no white lozenge.
    if (watch) ctx.fill(box, pal.land, 0.6);
    else ctx.fill(box, pal.panel, 0.92);
    ctx.text(words, s.view.w / 2, y + h / 2 + 0.5, { size, colour: pal.panelText, bold: true });
    this.ops += 2;
  }
}

function screenToWorldInto(v: MapView, sx: number, sy: number, out: { x: number; z: number }): void {
  const u = (sx - v.markX) * v.mpp;
  const t = (sy - v.markY) * v.mpp;
  out.x = v.cx + v.cos * u + v.sin * t;
  out.z = v.cz + v.sin * u - v.cos * t;
}
