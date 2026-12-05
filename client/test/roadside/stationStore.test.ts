/**
 * A gas station's store drawn by the town's own builders on a plan of one building (`game/town/padStation.ts`): it builds in the three states, in one synchronous call on records of its own that leave the town's module-level
 * records (the face ledger, the houses seen and spots taken, the boxes and boards on walls) exactly as they were, even in the middle of a town's build; N stores grow none of them; and two stops' stores built in either order are
 * the same arrays. A control builds a store outside the aside and shows the proof is able to fail.
 */
import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { buildingGeometry } from "../../src/game/town/buildingGeometry.js";
import { resetLedger } from "../../src/game/town/faceLedger.js";
import { resetSeam } from "../../src/game/town/houseSeam.js";
import { resetBoxes } from "../../src/game/town/buildingAttach.js";
import { resetBoards } from "../../src/game/town/shopSigns.js";
import { MeshBuilder, type MeshArrays } from "../../src/game/town/meshBuilder.js";
import { SignAtlas } from "../../src/game/town/signAtlas.js";
import { stationGround, stationPlan, storeArrays } from "../../src/game/town/padStation.js";
import { townScratch } from "../../src/game/town/padScratch.js";
import { townGround } from "../../src/game/town/townGeometry.js";
import { installStops } from "../../src/sim/roadside/prepare.js";
import { stationRecords } from "../../src/sim/roadside/stationUse.js";
import { layoutStation, stationState, STATE_LONG_DEAD, STATE_OPEN_ROUND_THE_CLOCK, STATE_SHUT_DOWN } from "../../src/sim/roadside/station.js";
import type { StopTable } from "../../src/sim/roadside/stops.js";
import { GAS } from "../../src/sim/roadside/tunables.js";
import { walked } from "./worlds.js";

const SEED = 20261121;
installStops(SEED, walked(SEED).table);
const TABLE = walked(SEED).table;
const GAS_STOPS: number[] = [];
for (let i = 0; i < TABLE.n; i++) if (TABLE.kind[i] === GAS) GAS_STOPS.push(i);

/** The table with stop `i`'s hash replaced by one whose state is `state` (the geometry of the record is the world's own). */
function withState(i: number, state: number): StopTable {
  let hash = TABLE.hash[i] as number;
  for (let k = 0; stationState(hash) !== state; k++) hash = (Math.imul(k + 1, 0x9e3779b1) ^ (TABLE.hash[i] as number)) >>> 0;
  const h = TABLE.hash.slice();
  h[i] = hash;
  return { ...TABLE, hash: h };
}

/** A hash of every array of a mesh, to compare two builds. */
function digest(a: MeshArrays | null): string {
  if (a === null) return "null";
  let h = 0x811c9dc5;
  for (const arr of [a.positions, a.normals, a.colors, a.uvs, a.surface, a.indices] as ArrayBufferView[]) {
    const bytes = new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength);
    for (let k = 0; k < bytes.length; k++) h = Math.imul(h ^ (bytes[k] as number), 0x01000193);
  }
  return `${a.positions.length / 3}:${(h >>> 0).toString(16)}`;
}

const build = (t: StopTable, i: number, detail: "full" | "low" = "full"): MeshArrays | null => storeArrays(SEED, t, layoutStation(SEED, t, i), detail);

describe("a station's store on a plan of one building", () => {
  it("is built by the town's builders in each of the three states, and has a front, a roof and a room", () => {
    const i = GAS_STOPS[0] as number;
    for (const state of [STATE_OPEN_ROUND_THE_CLOCK, STATE_SHUT_DOWN, STATE_LONG_DEAD]) {
      const t = withState(i, state);
      const st = layoutStation(SEED, t, i);
      expect(st.state).toBe(state);
      const rec = stationRecords(SEED, t, i, st);
      expect(rec.building.state).toBe(state === STATE_OPEN_ROUND_THE_CLOCK ? "open" : state === STATE_SHUT_DOWN ? "vacant" : "ruin");
      expect(rec.use.units[0]?.state).toBe(state === STATE_OPEN_ROUND_THE_CLOCK ? "open" : "vacant boarded");
      const a = build(t, i);
      expect(a, `state ${state}`).not.toBeNull();
      expect((a as MeshArrays).positions.length / 3, `state ${state}`).toBeGreaterThan(200);
      // The plan is one building at its own id, in a dense array indexed by id, with a lot for it.
      const plan = stationPlan(SEED, rec);
      expect(plan.buildings[rec.building.id]).toBe(rec.building);
      expect(plan.uses[rec.building.id]).toBe(rec.use);
      expect(plan.lots[rec.building.lot]).toBe(rec.lot);
    }
  });

  it("is the same build twice", () => {
    for (const i of GAS_STOPS) expect(digest(build(TABLE, i))).toBe(digest(build(TABLE, i)));
  });

  it("builds the same in either order of two stops", () => {
    const [a, b] = [GAS_STOPS[0] as number, GAS_STOPS[1] as number];
    const first = [digest(build(TABLE, a)), digest(build(TABLE, b))];
    const second = [digest(build(TABLE, b)), digest(build(TABLE, a))].reverse();
    expect(second).toEqual(first);
  });
});

describe("the town's module-level records", () => {
  it("are exactly as they were after a store is built in the middle of a town's build", () => {
    const g = townGround(SEED);
    resetLedger();
    resetSeam();
    resetBoxes();
    resetBoards();
    const atlas = new SignAtlas(2048, 1152, 36);
    const sink = new MeshBuilder();
    const scrap = new MeshBuilder();
    // The town's build, part of the way: its first buildings laid, the ledger, the seam, the boxes and boards holding what they laid.
    for (const b of g.plan.buildings.filter((q) => q.kind !== "pier").slice(0, 8)) buildingGeometry(g, b, null, () => sink, "full", { glass: () => scrap, sign: () => scrap, atlas });
    const before = townScratch();
    expect(before.text.length, "the town's build left something in the records").toBeGreaterThan(200);
    const i = GAS_STOPS[0] as number;
    build(TABLE, i);
    build(withState(i, STATE_SHUT_DOWN), i);
    build(withState(i, STATE_LONG_DEAD), i);
    const after = townScratch();
    expect(after.text).toBe(before.text);
    expect(after.boxes).toBe(before.boxes);
    expect(after.boards).toBe(before.boards);
    // And the town's own next building is laid as it would have been with no store between.
    const next = g.plan.buildings.filter((q) => q.kind !== "pier")[8] as (typeof g.plan.buildings)[number];
    const a = new MeshBuilder();
    buildingGeometry(g, next, null, () => a, "full", { glass: () => scrap, sign: () => scrap, atlas: new SignAtlas(2048, 1152, 36) });
    const saved = townScratch().text;
    resetLedger();
    resetSeam();
    resetBoxes();
    resetBoards();
    // (The same eight and the ninth with no store between.)
    const b = new MeshBuilder();
    for (const q of g.plan.buildings.filter((p) => p.kind !== "pier").slice(0, 9)) buildingGeometry(g, q, null, () => b, "full", { glass: () => scrap, sign: () => scrap, atlas: new SignAtlas(2048, 1152, 36) });
    expect(townScratch().text).toBe(saved);
  });

  it("do not grow by any number of stores", () => {
    resetLedger();
    resetSeam();
    resetBoxes();
    resetBoards();
    const before = townScratch();
    for (let k = 0; k < 3; k++) for (const i of GAS_STOPS) build(TABLE, i);
    const after = townScratch();
    expect(after.text).toBe(before.text);
    expect(after.text).toBe("#@@0||0|");
    expect(after.boxes).toBe(before.boxes);
    expect(after.boards).toBe(before.boards);
  });

  it("would be changed by a store built outside the aside: the proof can fail", () => {
    resetLedger();
    resetSeam();
    resetBoxes();
    resetBoards();
    const i = GAS_STOPS[0] as number;
    const rec = stationRecords(SEED, TABLE, i, layoutStation(SEED, TABLE, i));
    const g = stationGround(SEED, stationPlan(SEED, rec));
    const scrap = new MeshBuilder();
    buildingGeometry(g, rec.building, null, () => new MeshBuilder(), "full", { glass: () => scrap, sign: () => scrap, atlas: { place: () => null } });
    expect(townScratch().text).not.toBe("#@@0||0|");
  });
});
