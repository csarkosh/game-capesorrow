/**
 * The jetties at a river's mouth (`port/estuary/jetties.ts`, `jettyDeck.ts`, `jettyGeometry.ts`): made from the site over the 41 worlds (how many get two, one, none, and why), the channel kept clear, the mound as
 * ground a walker walks along from the beach to the light and never falls through or floats over, a car held off the cap, the cost of a point outside the boxes, boats and floats clear of them, and the drawing's
 * vertex budget by level and its depth rule.
 */
import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { PLAYER_HALF } from "@csarkosh/engine/sim/constants";
import type { InputCommand } from "@csarkosh/engine/sim/core";
import { elevationSampleAt } from "@csarkosh/engine/sim/terrain";
import { addPlayer, tickPlayers } from "@csarkosh/engine/sim/tick";
import { createWalkWorld, WALK_RULES, type Walker } from "../../src/sim.js";
import { createForest } from "@csarkosh/engine/sim/forest";
import { walkGround } from "../../src/sim/car/start.js";
import { HULL_RADIUS } from "../../src/sim/town/hull.js";
import { JETTIES, hueOf, reachOf } from "../../src/sim/town/port/estuary/jetties.js";
import { PLINTH_HALF, constrainJetty, jettyTopAt, withJetties, worldJetties } from "../../src/sim/town/jettyDeck.js";
import { baseGround } from "../../src/sim/town/decks.js";
import { siteFor } from "../../src/sim/town/siteFor.js";
import { jettyArrays, jettyWorld } from "../../src/game/town/jettyGeometry.js";
import { distanceToJetty } from "../../src/game/town/jettyParts.js";
import { mapDataFor, onWater } from "../../src/game/map/mapData.js";
import type { MeshArrays } from "../../src/game/town/meshBuilder.js";
import { SEEDS, townFor } from "../town/sites.js";
import { trianglesOf as faceTrianglesOf } from "./nearPlanes.js";
import { describe as where, unsafePatches, type TownFaces } from "./townFaces.js";

const GAME_SEED = 20261121;
const ALL: readonly number[] = [...SEEDS, 2234311469];
const cmd = (seq: number, moveX: number, moveZ: number, yaw: number): InputCommand => ({ seq, moveX, moveZ, yaw, pitch: 0, buttons: 0 });

describe("the jetties in the plan", () => {
  it("are made over the worlds: each with its line, length and top, a light of its hue on the tip, and the banks with none say why", () => {
    const counts = [0, 0, 0];
    const why: Record<string, number> = {};
    for (const seed of ALL) {
      const { site, plan } = townFor(seed);
      const h = plan.harbour;
      counts[h.jetties.length] = (counts[h.jetties.length] as number) + 1;
      for (const j of h.jetties) {
        expect(j.length, `${seed}`).toBeGreaterThanOrEqual(JETTIES.LEAST);
        expect(j.length, `${seed}`).toBeLessThanOrEqual(JETTIES.MOST);
        expect(j.root.x - j.tip.x).toBeCloseTo(j.length, 9);
        expect(j.top).toBe(JETTIES.TOP);
        expect(Math.abs(Math.abs(j.root.z - site.estuary!.axisZ) - JETTIES.AT), `${seed}: the line is the plan's, moved at most 24 m to clear a stack`).toBeLessThanOrEqual(24);
        const light = h.lights.find((l) => l.kind === "jetty light" && l.z === j.tip.z);
        expect(light, `${seed}: a light on the tip`).toBeDefined();
        expect(light!.hue).toBe(hueOf(j.bank));
        // Red to the right entering from the sea, toward +x: the south side (-z), in every world.
        expect(light!.hue).toBe(j.root.z < site.estuary!.axisZ ? "red" : "green");
        // The channel is kept clear: the mound's foot, as wide as the water is deep under it, stays 40 m from the axis.
        expect(Math.abs(j.root.z - site.estuary!.axisZ) - reachOf(JETTIES.DEEPEST), `${seed}`).toBeGreaterThanOrEqual(JETTIES.CHANNEL_KEEP);
      }
      expect(h.lights.filter((l) => l.kind === "jetty light").length).toBe(h.jetties.length);
      expect(h.jettyNotes.length + h.jetties.length, `${seed}: every bank has a jetty or a reason`).toBe(2);
      for (const n of h.jettyNotes) why[n.why] = (why[n.why] ?? 0) + 1;
      // The history says so.
      const said = h.events.some((e) => /jetty|jetties/.test(e.text));
      if (h.jetties.length > 0) expect(said, `${seed}`).toBe(true);
    }
    process.stderr.write(`jetties over ${ALL.length} worlds: none ${counts[0]}, one ${counts[1]}, two ${counts[2]}; reasons ${JSON.stringify(why)}\n`);
    expect((counts[2] as number) + (counts[1] as number)).toBeGreaterThan(ALL.length / 2);
  });

  it("keep boats, floats, pilings and anchored craft off the mounds' footprints", () => {
    for (const seed of ALL) {
      const { plan } = townFor(seed);
      for (const j of plan.harbour.jetties) {
        const reach = reachOf(JETTIES.DEEPEST);
        const inBox = (x: number, z: number, pad: number): boolean => x <= j.root.x + 2 + pad && x >= j.tip.x - (reach - j.halfCap) - pad && Math.abs(z - j.root.z) <= reach + pad;
        for (const b of plan.harbour.boats) expect(inBox(b.x, b.z, 2), `${seed} boat`).toBe(false);
        for (const d of plan.decks) expect(inBox(d.centre.x, d.centre.z, d.halfAlong + d.halfAcross), `${seed} deck ${d.id}`).toBe(false);
        for (const f of plan.harbour.pilings) for (const p of f.piles) expect(inBox(p.x, p.z, 0), `${seed} piling`).toBe(false);
      }
    }
  });
});

describe("the jetties as ground", () => {
  it("are walked from the beach along the cap to the light with the feet on the cap's height all the way, and are the land's own off their boxes", () => {
    let walked = 0;
    for (const seed of ALL.slice(0, 12)) {
      const list = worldJetties(seed);
      if (list.length === 0) continue;
      const forest = createForest(seed);
      const world = createWalkWorld(forest, true);
      const ground = world.ground!;
      for (const b of list) {
        // Start on the land 12 m inland of the root and walk seaward (-x) along the line to the light; a prop or a tree on the line may turn him aside, so the start is tried a few metres either side of it.
        let done = false;
        for (const off of [0, 1.5, -1.5, 3, -3, 5, -5]) {
          const start = { x: b.x1 + 12, z: b.z + off };
          const p = addPlayer(world, WALK_RULES) as Walker;
          p.pos = { x: start.x, y: ground.heightAt(start.x, start.z) + PLAYER_HALF.y + 0.01, z: start.z };
          p.vel = { x: 0, y: 0, z: 0 };
          p.grounded = false;
          let onCap = 0;
          let t = 0;
          let reached = false;
          for (; t < 4000; t++) {
            tickPlayers(world, new Map([[p.id, cmd(t + 1, 0, 1, -Math.PI / 2)]]), WALK_RULES);
            // Back along the line once he is on the cap, so that the walk is a straight one: he steers to the line (a heading to it).
            if (p.pos.x <= b.lightX + PLINTH_HALF + HULL_RADIUS + 0.25) {
              reached = true;
              break;
            }
            if (p.pos.x < b.x1 - 3 && p.pos.x > b.lightX + 4 && Math.abs(p.pos.z - b.z) < b.half - 0.5) {
              expect(jettyTopAt(seed, p.pos.x, p.pos.z) as number, `${seed} x ${p.pos.x.toFixed(1)}`).toBeCloseTo(b.top, 9);
              // Never fallen through (the sea floor under it) and never floating over it: on the mound or, where the land (a bluff at the root) stands higher, on the land.
              expect(p.pos.y - PLAYER_HALF.y, `${seed} tick ${t}`).toBeGreaterThanOrEqual(b.top - 1e-6);
              expect(p.pos.y - PLAYER_HALF.y, `${seed} tick ${t}`).toBeLessThan(Math.max(b.top, ground.heightAt(p.pos.x, p.pos.z)) + 0.02);
              onCap++;
            }
          }
          if (reached && onCap > 30 && Math.abs(p.pos.z - b.z) < PLINTH_HALF + HULL_RADIUS + 0.5) {
            // The tower's plinth holds him: he stops at it and does not go through to the sea beyond.
            for (let k = 0; k < 60; k++) tickPlayers(world, new Map([[p.id, cmd(t + 2 + k, 0, 1, -Math.PI / 2)]]), WALK_RULES);
            expect(p.pos.x, `${seed}: held by the plinth`).toBeGreaterThanOrEqual(b.lightX - PLINTH_HALF - HULL_RADIUS - 0.5);
            done = true;
          }
          world.state.players.delete(p.id);
          if (done) break;
        }
        expect(done, `${seed}: walked from the land along the cap to the light`).toBe(true);
        walked++;
      }
    }
    expect(walked).toBeGreaterThanOrEqual(4);
  });

  it("have the profile of the plan: the cap flat, the sides at one in 1.5, the tip's end falling too, and the base's answers elsewhere", () => {
    const seed = GAME_SEED;
    const b = worldJetties(seed)[0]!;
    const base = baseGround(seed);
    const field = withJetties(base, seed);
    expect(field.heightAt(b.x0 + 20, b.z)).toBe(b.top);
    expect(field.heightAt(b.x0 + 20, b.z + b.half)).toBeCloseTo(b.top, 9);
    expect(field.heightAt(b.x0 + 20, b.z + b.half + 1.5)).toBeCloseTo(b.top - 1, 9);
    expect(field.heightAt(b.x0 - 3, b.z)).toBeCloseTo(b.top - 2, 9);
    const n = { x: 0, y: 0, z: 0 };
    field.normalAt(b.x0 + 20, b.z + b.half + 3, n);
    expect(Math.hypot(n.x, n.y, n.z)).toBeCloseTo(1, 12);
    expect(n.y).toBeGreaterThan(0.7);
    expect(n.z).toBeGreaterThan(0.4);
    // Inland of every root and far off the line, the field is the base's own.
    for (const [x, z] of [[b.x1 + 40, b.z], [b.x0 + 20, b.z + 80], [b.x0 - 60, b.z], [b.x0 + 20, 0]] as const) {
      expect(field.heightAt(x, z)).toBe(base.heightAt(x, z));
      expect(jettyTopAt(seed, x, z)).toBeNull();
    }
    // `above` answers as the point being over both.
    const h = field.heightAt(b.x0 + 20, b.z);
    for (const y of [h - 0.5, h - 1e-9, h, h + 1e-9, h + 2]) expect(field.above?.(b.x0 + 20, y, b.z)).toBe(y - h > 0);
    expect(walkGround(seed).heightAt(b.x0 + 20, b.z)).toBe(b.top);
  });

  it("pays one comparison for a point inland of the roots (the base's own answer), and wraps nothing where the world has no jetty", () => {
    const withNone = ALL.find((s) => worldJetties(s).length === 0);
    if (withNone !== undefined) {
      const base = baseGround(withNone);
      expect(withJetties(base, withNone)).toBe(base);
    }
    const seed = GAME_SEED;
    const b = worldJetties(seed)[0]!;
    const calls: number[] = [];
    const counting = { heightAt: (x: number) => { calls.push(x); return 1; }, normalAt: () => undefined, standNormalY: () => 1 };
    const field = withJetties(counting as never, seed);
    calls.length = 0;
    field.heightAt(b.x1 + 500, b.z);
    expect(calls.length).toBe(1);
  });

  it("holds a car's circle off the cap and the walker's off the plinth only", () => {
    const seed = GAME_SEED;
    const b = worldJetties(seed)[0]!;
    const car = { x: b.x0 + 30, y: b.top + 1, z: b.z + b.half + 0.2 };
    const v = { x: 0, y: 0, z: -1 };
    expect(constrainJetty(seed, car, v, 1.2)).toBe(true);
    expect(Math.abs(car.z - b.z)).toBeGreaterThanOrEqual(b.half + 0.5 + 1.2 - 1e-9);
    const walker = { x: b.x0 + 30, y: b.top + PLAYER_HALF.y, z: b.z };
    expect(constrainJetty(seed, walker, { x: 0, y: 0, z: 0 })).toBe(false);
    const atLight = { x: b.lightX, y: b.top + PLAYER_HALF.y, z: b.z };
    expect(constrainJetty(seed, atLight, { x: -1, y: 0, z: 0 })).toBe(true);
    expect(Math.abs(atLight.x - b.lightX) >= PLINTH_HALF + HULL_RADIUS - 1e-9 || Math.abs(atLight.z - b.z) >= PLINTH_HALF + HULL_RADIUS - 1e-9).toBe(true);
  });

  it("agrees with the elevation's own ground off the mounds, and is drawn at the ground's heights on the cap", () => {
    const seed = GAME_SEED;
    const b = worldJetties(seed)[0]!;
    const a = jettyArrays(jettyWorld(seed, b, (x, z) => elevationSampleAt(seed, x, z).h), 0) as MeshArrays;
    // The drawn faces that stand over the cap's flat (within its half width, the length of it) are at the cap's height or above it (the tower's plinth and the boulders): never under it where a walker stands.
    let tops = 0;
    for (let t = 0; t < a.indices.length; t += 3) {
      const ia = a.indices[t] as number;
      if ((a.normals[ia * 3 + 1] as number) < 0.99) continue;
      const ys = [0, 1, 2].map((k) => a.positions[(a.indices[t + k] as number) * 3 + 1] as number);
      const xs = [0, 1, 2].map((k) => a.positions[(a.indices[t + k] as number) * 3] as number);
      const zs = [0, 1, 2].map((k) => a.positions[(a.indices[t + k] as number) * 3 + 2] as number);
      if (Math.max(...zs.map((z) => Math.abs(z - b.z))) > b.half + 1e-3 || Math.min(...xs) < b.x0 + 3 || Math.max(...xs) > b.x1 - 3) continue;
      if (Math.abs(Math.max(...ys) - b.top) < 1e-4 && Math.abs(Math.min(...ys) - b.top) < 1e-4) tops++;
    }
    expect(tops).toBeGreaterThan(10);
    void distanceToJetty;
  });
});

describe("the jetties drawn", () => {
  it("hold their budget by level (both jetties at most 40,000 vertices near and 8,000 far), the same built twice", () => {
    for (const seed of [GAME_SEED, 1, 22]) {
      const list = worldJetties(seed);
      let near = 0;
      let far = 0;
      for (const b of list) {
        const w = jettyWorld(seed, b, (x, z) => elevationSampleAt(seed, x, z).h);
        const a = jettyArrays(w, 0) as MeshArrays;
        const c = jettyArrays(w, 0) as MeshArrays;
        expect(c.positions).toEqual(a.positions);
        near += a.positions.length / 3;
        far += (jettyArrays(w, 1) as MeshArrays).positions.length / 3;
        for (const v of a.positions) expect(Number.isFinite(v)).toBe(true);
      }
      expect(near, `seed ${seed}`).toBeLessThanOrEqual(40_000);
      expect(far, `seed ${seed}`).toBeLessThanOrEqual(8_000);
      process.stderr.write(`jetties seed ${seed}: near ${near} vertices, far ${far}\n`);
    }
  });

  it("hold the depth buffer's rules at both levels", () => {
    for (const seed of [GAME_SEED, 7]) {
      for (const b of worldJetties(seed)) {
        for (const lod of [0, 1] as const) {
          const a = jettyArrays(jettyWorld(seed, b, (x, z) => elevationSampleAt(seed, x, z).h), lod) as MeshArrays;
          const tris = faceTrianglesOf(a, "solid");
          const faces: TownFaces = { tris, seed, detail: "full", vertices: 0, triangles: tris.length };
          const { found } = unsafePatches(faces, (x, z) => elevationSampleAt(seed, x, z).h, 0);
          expect(found.map((f) => where(f.patch, seed, `jetty lod ${lod}`)).slice(0, 4), `seed ${seed} lod ${lod}`).toEqual([]);
        }
      }
    }
  });
});


describe("the jetties on the map", () => {
  it("are made ground over the sea in the map's data, and never reported as water", () => {
    for (const seed of [GAME_SEED, 1, 22]) {
      const data = mapDataFor(seed);
      const a = siteFor(seed).anchor;
      const { plan } = townFor(seed);
      for (const j of plan.harbour.jetties) {
        // The cap's middle (and the tip's end) lie in a made polygon of the cell that holds them, which is no water.
        for (const px of [(j.root.x + j.tip.x) / 2, j.tip.x + 3]) {
          const x = a.x + px;
          const z = a.z + j.root.z;
          expect(onWater(data.channel, x, z), `${seed}: the jetty is no water`).toBe(false);
          let covered = false;
          for (const cell of data.cells.values()) {
            for (const poly of cell.made) {
              let inside = false;
              for (let i = 0, k = poly.length - 2; i < poly.length; k = i, i += 2) {
                const xi = poly[i] as number;
                const zi = poly[i + 1] as number;
                const xk = poly[k] as number;
                const zk = poly[k + 1] as number;
                if (zi > z !== zk > z && x < ((xk - xi) * (z - zi)) / (zk - zi) + xi) inside = !inside;
              }
              if (inside) covered = true;
            }
          }
          expect(covered, `${seed}: made ground at x ${px.toFixed(0)}`).toBe(true);
        }
      }
    }
  });
});

