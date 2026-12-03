import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { mapDataFor } from "../../src/game/map/mapData.js";
import { DETAIL_MPP, MapDrawer, type Scene } from "../../src/game/map/mapDraw.js";
import { paletteFor } from "../../src/game/map/mapStyle.js";
import { largeView, minimapView, newViewState, snapView } from "../../src/game/map/mapView.js";
import { planFor } from "../../src/sim/town/planFor.js";
import { siteFor } from "../../src/sim/town/siteFor.js";
import { RecordingCtx } from "./fakes.js";

const SEED = 20261121;
const plan = planFor(SEED);
const site = siteFor(SEED);
const a = site.anchor;
const data = mapDataFor(SEED);
const est = site.estuary!;

const AT = {
  bridge: { x: a.x + (est.bridge.xA + est.bridge.xB) / 2, z: a.z + (est.bridge.zA + est.bridge.zB) / 2 },
  gate: { x: a.x + plan.harbour.terminal!.gate!.x, z: a.z + plan.harbour.terminal!.gate!.z },
};

/** One frame of the map at a place: the corner (driving), the watch's (on foot), or the large map at `mpp` metres a pixel, by day or night. */
function draw(at: { x: number; z: number }, form: "corner" | "watch" | "large", night: 0 | 1, mpp = 0.8): { ctx: RecordingCtx; pal: ReturnType<typeof paletteFor> } {
  const vs = newViewState();
  const driving = form === "corner";
  snapView(vs, driving, night === 1);
  const large = form === "large";
  const view = large ? largeView({ ...vs, lcx: at.x, lcz: at.z, lmpp: mpp }, 900, 700) : minimapView(vs, 220, 220, at.x, at.z, 0);
  const scene: Scene = { data, view, e: driving ? 1 : 0, night, dpr: 2, large, soft: !large, player: { x: at.x, z: at.z, heading: 0, driving }, route: null, waypoints: [], destination: null, slim: null };
  const ctx = new RecordingCtx();
  new MapDrawer(ctx).draw(scene);
  return { ctx, pal: paletteFor(scene.e, night, scene.soft) };
}

const fills = (r: { ctx: RecordingCtx }, colour: string): number => r.ctx.rec.drawn.filter((d) => d.kind === "fill" && d.colour === colour).length;
const strokes = (r: { ctx: RecordingCtx }, colour: string): number => r.ctx.rec.drawn.filter((d) => d.kind === "stroke" && d.colour === colour).length;

describe("drawing the estuary", () => {
  for (const night of [0, 1] as const) {
    for (const form of ["corner", "watch", "large"] as const) {
      it(`${form}, ${night === 0 ? "day" : "night"}: the water is drawn over the land, the bridge is a bridge and the railroad's trestle a deck under it`, () => {
        const r = draw(AT.bridge, form, night);
        // The channel's water (the sea's colour) is filled once for each tile it is in, after the land is filled.
        expect(fills(r, r.pal.water)).toBeGreaterThan(0);
        // The bridge's casing is darker and wider than the road's, and the trestle's deck is under the line.
        expect(strokes(r, r.pal.bridge)).toBeGreaterThan(0);
        expect(strokes(r, r.pal.trestle)).toBeGreaterThan(0);
        expect(strokes(r, r.pal.trestleEdge)).toBeGreaterThan(0);
      });
    }
  }

  it("has colours for each new thing that differ by night, and a bridge darker than the road it carries in both", () => {
    for (const soft of [false, true]) for (const e of [0, 1]) {
      const day = paletteFor(e, 0, soft);
      const night = paletteFor(e, 1, soft);
      for (const k of ["shore", "bridge", "bridgeRail", "trestle", "trestleEdge", "swing", "crossing"] as const) expect(day[k], k).not.toBe(night[k]);
      const lum = (c: string): number => {
        const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(c) ?? /^rgb\((\d+),(\d+),(\d+)\)$/.exec(c)!;
        const v = c.startsWith("rgb") ? [Number(m[1]), Number(m[2]), Number(m[3])] : [parseInt(m[1]!, 16), parseInt(m[2]!, 16), parseInt(m[3]!, 16)];
        return 0.299 * v[0]! + 0.587 * v[1]! + 0.114 * v[2]!;
      };
      expect(lum(day.bridge), `day bridge ${soft}/${e}`).toBeLessThan(lum(day.major));
      expect(lum(night.bridge), `night bridge ${soft}/${e}`).toBeLessThan(lum(night.major));
    }
  });

  it("keeps the detail (the swing span, the crossings' marks, the piers, floats and gangways, the landmarks' names) to the zoomed large map", () => {
    const swing = { x: data.swing!.x, z: data.swing!.z };
    const near = draw(swing, "large", 0, 0.6);
    expect(strokes(near, near.pal.swing)).toBeGreaterThan(0);
    // Not in the corner map or the watch, nor on the large map zoomed out past the detail's scale.
    for (const form of ["corner", "watch"] as const) {
      const r = draw(swing, form, 0);
      expect(strokes(r, r.pal.swing), form).toBe(0);
    }
    const far = draw(swing, "large", 0, DETAIL_MPP + 0.5);
    expect(strokes(far, far.pal.swing)).toBe(0);
    // The crossings at the terminal: marked in the large map's detail, not in the corner map.
    const c = data.crossings[0]!;
    const closeUp = draw({ x: c.x, z: c.z }, "large", 0, 0.5);
    expect(strokes(closeUp, closeUp.pal.crossing)).toBeGreaterThan(0);
    const corner = draw({ x: c.x, z: c.z }, "corner", 0);
    expect(strokes(corner, corner.pal.crossing)).toBe(0);
    // The depot, the terminal and the mill are named when zoomed in: the terminal's name is drawn at its gate on the large map and not on the corner's.
    const terminal = data.named.find((n) => n.role === "port terminal")!;
    expect(draw({ x: terminal.x, z: terminal.z }, "large", 0, 0.7).ctx.rec.texts).toContain(terminal.name);
    expect(draw({ x: terminal.x, z: terminal.z }, "corner", 0).ctx.rec.texts).not.toContain(terminal.name);
    // Piers, sheds on piles, floats and gangways add a fill of the deck's colour for each tile that holds some, on the zoomed map and not past its scale.
    const dock = [...data.cells.values()].find((cell) => cell.deckDetail.length > 0)!;
    const where = { x: (dock.cx + 0.5) * 64, z: (dock.cz + 0.5) * 64 };
    const withDetail = draw(where, "large", 0, DETAIL_MPP - 0.1);
    const without = draw(where, "large", 0, DETAIL_MPP + 0.1);
    expect(fills(withDetail, withDetail.pal.deck)).toBeGreaterThan(fills(without, without.pal.deck));
  });

  it("draws every quay: the downtown's and the terminal's berth", () => {
    expect(data.quays).toHaveLength(2);
    const r = draw(AT.gate, "large", 0, 0.7);
    // One stroke of the quay's casing colour holds both, over the land and the made ground.
    expect(strokes(r, r.pal.streetCasing)).toBeGreaterThan(0);
  });
});
