import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { timeLimit } from "@csarkosh/engine/testing/timeLimit";
import { COLD_WINDOWS } from "../../src/game/coldOpen/coldWindows.js";
import { LINE_AT, barExitAt, barExitStop, redLookedAt } from "../../src/game/coldOpen/barExit.js";
import { HER_LINES } from "../../src/game/coldOpen/herLines.js";
import { directorTown } from "../../src/game/coldOpen/coldTown.js";
import { RED_REACH, coldOpening, openingFor, redWindows, sceneRedFor } from "../../src/game/coldOpen/coldWorld.js";
import { homeFor } from "../../src/game/coldOpen/home.js";
import { buildingGeometry, buildingLitWindows } from "../../src/game/town/buildingGeometry.js";
import { isClear, ledgerAside, noteFace, noteStanding, resetLedger, standClear } from "../../src/game/town/faceLedger.js";
import { isNightCode, nightShare } from "../../src/game/town/hours.js";
import { MeshBuilder, type MeshArrays } from "../../src/game/town/meshBuilder.js";
import { keptSteps } from "../../src/game/town/townMaterial.js";
import { drawnBuildings, townGround } from "../../src/game/town/townGeometry.js";
import { WINDOW_GLOW_MAX, onStepOf } from "../../src/game/town/windowNight.js";
import { walkGround } from "../../src/sim/car/start.js";

/**
 * The cold open's red windows near the bar are the town's own: what its model counts red within `RED_REACH` of her stop (where the circle
 * kept whole keeps every lit window red) is what the drawing's geometry lights red there, and her first look turns to one the drawing lights
 * red (or to a place the scene lights red). The drawing's are read off its meshes as the town's material reads them (`townWindowLight.wgsl`): a
 * textured surface whose hours code is a night code and whose glow is above 0 and at most `WINDOW_GLOW_MAX` is a lit window, red where the
 * code is lit at the film's hour and its on-step is under the keep's at its distance (`keptSteps`). Home's own building is washed white, not red.
 */

/** The game's seed, and three worlds where the scene once lit windows red for itself while the flats over the shops about the bar were drawn red. */
const SEEDS = [20261121, 1, 7, 17];
/** How near two corners of one night code must be to be of one window, metres (a window's backing, curtain and blind are drawn as separate polygons). */
const JOIN = 0.35;

/** The windows a mesh draws lit by night: each a set of corners of one night code joined by their triangles and by nearness, with its middle. */
function drawnLit(m: MeshArrays): { x: number; y: number; z: number; code: number }[] {
  const n = m.positions.length / 3;
  const lit: number[] = [];
  const codeOf = (v: number): number => Math.floor((m.surface[v * 12 + 10] as number) + 0.5);
  for (let v = 0; v < n; v++) {
    const layer = Math.floor((m.surface[v * 12] as number) + 0.5);
    const glow = m.surface[v * 12 + 3] as number;
    if (layer >= 0 && isNightCode(codeOf(v)) && glow > 0.001 && glow <= WINDOW_GLOW_MAX) lit.push(v);
  }
  const root = new Map<number, number>(lit.map((v) => [v, v]));
  const find = (v: number): number => {
    let r = v;
    while (root.get(r) !== r) r = root.get(r) as number;
    root.set(v, r);
    return r;
  };
  const join = (a: number, b: number): void => {
    if (root.has(a) && root.has(b) && codeOf(a) === codeOf(b)) root.set(find(a), find(b));
  };
  for (let t = 0; t < m.indices.length; t += 3) {
    join(m.indices[t] as number, m.indices[t + 1] as number);
    join(m.indices[t + 1] as number, m.indices[t + 2] as number);
  }
  const p = (v: number, k: number): number => m.positions[v * 3 + k] as number;
  for (let i = 0; i < lit.length; i++) {
    for (let j = i + 1; j < lit.length; j++) {
      const a = lit[i] as number;
      const b = lit[j] as number;
      if (codeOf(a) === codeOf(b) && Math.hypot(p(a, 0) - p(b, 0), p(a, 1) - p(b, 1), p(a, 2) - p(b, 2)) < JOIN) join(a, b);
    }
  }
  const sets = new Map<number, number[]>();
  for (const v of lit) {
    const r = find(v);
    const list = sets.get(r);
    if (list === undefined) sets.set(r, [v]);
    else list.push(v);
  }
  return [...sets.values()].map((vs) => {
    const xs = vs.map((v) => p(v, 0));
    const ys = vs.map((v) => p(v, 1));
    const zs = vs.map((v) => p(v, 2));
    return { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2, z: (Math.min(...zs) + Math.max(...zs)) / 2, code: codeOf(vs[0] as number) };
  });
}

/** The drawing's red windows about her stop (the circle's middle): every building that reaches the circle, drawn as the town draws it, but home's. */
function drawnRed(seed: number): { x: number; y: number; z: number; d: number }[] {
  const hour = COLD_WINDOWS.lightsHour ?? 18;
  const keep = sceneRedFor(seed)!.keep;
  const g = townGround(seed);
  const home = homeFor(seed)?.building ?? -1;
  resetLedger();
  const red: { x: number; y: number; z: number; d: number }[] = [];
  for (const { b, role } of drawnBuildings(g.plan)) {
    if (b.id === home) continue;
    const far = Math.hypot(g.anchor.x + b.centre.x - keep.x, g.anchor.z + b.centre.z - keep.z) - Math.hypot(b.halfAlong, b.halfAcross);
    if (far > keep.radius + 1) continue;
    const out = new MeshBuilder();
    buildingGeometry(g, b, role, () => out, "full");
    for (const w of drawnLit(out.finish())) {
      const d = Math.hypot(w.x - keep.x, w.z - keep.z);
      if (d < keep.radius && nightShare(w.code, hour) >= 0.5 && onStepOf(w.code) < keptSteps(d, keep.radius, keep.litSteps)) red.push({ ...w, d });
    }
  }
  return red;
}

/** Her first look on a seed: the window it turns to, the pitch of the script's key on it (radians, up negative), and her stop and door. */
function firstLook(seed: number) {
  const town = directorTown(seed, walkGround(seed));
  const { door, aim } = coldOpening(seed)!;
  const stop = barExitStop(door, aim).pos;
  const look = redLookedAt(door, stop, aim, redWindows(seed, { x: stop.x, y: door.y + 1.6, z: stop.z }, town));
  const keys = openingFor(seed, false, town)!.keys;
  const at = LINE_AT + HER_LINES[0]!.marks![0]!;
  return { look, pitch: barExitAt(keys, at).look.pitch, stop, door };
}

describe("the cold open's red windows near the bar", () => {
  it("are the drawing's: as many as its geometry lights within reach of her stop, and her first look turns to one of them", () => {
    const rows: string[] = [];
    let wrong = 0;
    for (const seed of SEEDS) {
      const scene = sceneRedFor(seed)!;
      const red = drawnRed(seed);
      // Within `RED_REACH` the circle keeps every lit window red: the model's count there is the drawing's.
      const drawn = red.filter((w) => w.d <= RED_REACH).length;
      // Her first look: to a window the drawing lights red (its glass 0.4 m out of the wall, the lit cloth behind it), or to a place the scene lights red.
      const { look } = firstLook(seed);
      const forced = look !== null && scene.forcedAt.some((p) => Math.hypot(p.x - look.x, p.y - look.y, p.z - look.z) < 1e-9);
      const lit = look !== null && red.some((w) => Math.hypot(w.x - look.x, w.y - look.y, w.z - look.z) < 1.2);
      rows.push(`seed ${seed}: the model's ${scene.counts.near}, the drawing's ${drawn}; first look ${look === null ? "none" : forced ? "a place lit red" : lit ? "a drawn red window" : "nothing drawn red"}`);
      if (scene.counts.near !== drawn || look === null || !(forced || lit)) wrong++;
    }
    expect(wrong, rows.join("; ")).toBe(0);
  }, timeLimit(600_000));

  it("are looked at as a person looks: on the worlds where the nearest red flat stands over her, her first look lifts at most 0.35 rad, 12 m or more off, to a window drawn red", () => {
    const rows: string[] = [];
    let wrong = 0;
    for (const seed of [1, 5, 6, 11, 12, 14, 21, 20261121]) {
      const red = drawnRed(seed);
      const { look, pitch, stop } = firstLook(seed);
      const d = look === null ? 0 : Math.hypot(look.x - stop.x, look.z - stop.z);
      const lit = look !== null && red.some((w) => Math.hypot(w.x - look.x, w.y - look.y, w.z - look.z) < 1.2);
      rows.push(`seed ${seed}: ${d.toFixed(1)} m, pitch ${pitch.toFixed(2)}${lit ? "" : ", nothing drawn red"}`);
      if (look === null || Math.abs(pitch) > 0.35 + 1e-9 || d < 12 || !lit) wrong++;
    }
    expect(wrong, rows.join("; ")).toBe(0);
  }, timeLimit(600_000));

  it("are read from the walls' plan without changing what is drawn: the face ledger is as it was", () => {
    const seed = 20261121;
    const g = townGround(seed);
    const scene = sceneRedFor(seed)!;
    const near = drawnBuildings(g.plan).filter(({ b }) => Math.hypot(g.anchor.x + b.centre.x - scene.keep.x, g.anchor.z + b.centre.z - scene.keep.z) < 60);
    expect(near.length).toBeGreaterThan(10);
    const drawn = (plan: boolean): number => {
      resetLedger();
      const out = new MeshBuilder();
      for (const { b, role } of near) {
        if (plan) for (const o of near) buildingLitWindows(g, o.b, o.role);
        buildingGeometry(g, b, role, () => out, "full");
      }
      return out.hashFrom(0);
    };
    expect(drawn(true)).toBe(drawn(false));
  }, timeLimit(300_000));

  it("are planned on a ledger of their own: what the pass notes is gone after it, and what was noted before is back", () => {
    resetLedger();
    noteFace(1, 0, 5, 0, 5, 2, 0, 2);
    noteStanding(10, 10, 1);
    ledgerAside(() => {
      expect(isClear(1, 0, 5, 0, 5, 2, 0, 2)).toBe(true);
      expect(standClear(10, 10, 1)).toBe(true);
      noteFace(1, 0, 7, 0, 7, 2, 0, 2);
      noteStanding(20, 20, 1);
    });
    expect(isClear(1, 0, 5, 0, 5, 2, 0, 2)).toBe(false);
    expect(standClear(10, 10, 1)).toBe(false);
    expect(isClear(1, 0, 7, 0, 7, 2, 0, 2)).toBe(true);
    expect(standClear(20, 20, 1)).toBe(true);
    resetLedger();
  });
});
