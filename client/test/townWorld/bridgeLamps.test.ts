/**
 * The bridge's lamps in the town's lamp list (`bridgeLamps.ts`): every lamp standard, pylon light and channel light is a record; the four nearest the eye enter the list and no more, only within the lamps' reach,
 * and the list stays the town's 24.
 */
import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { worldSpans } from "../../src/sim/town/bridgeDeck.js";
import { townLamps, townSpanOf, type TownSpan } from "../../src/sim/town/townBridgeDeck.js";
import { fillStands, lampStands } from "../../src/game/town/bridgeStructure.js";
import { BRIDGE_LAMPS_MAX, bridgeLamps, nearestBridgeLamps } from "../../src/game/town/bridgeLamps.js";
import { MAX_LAMPS, LAMP_REACH, emptyLampList, fillLamps } from "../../src/game/town/lampLight.js";

const SEED = 20261121;

describe("the bridge's lamps", () => {
  it("are a record each (the standards, four pylon lights, two channel lights, and the railroad's swing span's three: its red lamp over the pivot and the channel's two on the pivot pier), the sodium ones street lamps by kind", () => {
    const b = worldSpans(SEED)[0]!;
    const all = bridgeLamps(SEED);
    // (Restated at G9c: the swing span's red lamp and the two channel lights on its pivot pier join the list: 22 became 25.)
    // (Restated at G10: the town bridge's lamp standards and its two channel lights join the list: 30 became 37 on the played world.)
    const town = townLamps(townSpanOf(SEED) as TownSpan).length;
    expect(all.length).toBe(lampStands(b).length + fillStands(b).length + 4 + 2 + 3 + town + 2);
    expect(all.filter((l) => l.kind === "street").length).toBe(lampStands(b).length + fillStands(b).length + town);
    for (const l of all) {
      expect(Number.isFinite(l.x + l.y + l.z)).toBe(true);
      expect(l.code).toBeGreaterThan(600);
    }
  });

  it("enter the list by the four nearest the eye only, and none from beyond their reach", () => {
    const b = worldSpans(SEED)[0]!;
    const mid = (b.zA + b.zB) / 2;
    // (The list is the module's own, read before the next call: a copy is kept.)
    const near = [...nearestBridgeLamps(SEED, b.centreX(mid), b.gradeAt(mid) + 1.7, mid)];
    expect(near.length).toBe(BRIDGE_LAMPS_MAX);
    const eye = { x: b.centreX(mid), y: b.gradeAt(mid) + 1.7, z: mid };
    const d = (l: { x: number; y: number; z: number }): number => Math.hypot(l.x - eye.x, l.y - eye.y, l.z - eye.z);
    const chosen = [...near];
    for (let i = 1; i < chosen.length; i++) expect(d(chosen[i]!)).toBeGreaterThanOrEqual(d(chosen[i - 1]!));
    for (const l of bridgeLamps(SEED)) if (!chosen.includes(l)) expect(d(l)).toBeGreaterThanOrEqual(d(chosen[chosen.length - 1]!) - 1e-9);
    // Far from the bridge: none.
    expect(nearestBridgeLamps(SEED, b.centreX(mid) + 1000, 5, mid).length).toBe(0);
    expect(LAMP_REACH).toBeGreaterThan(100);
    // In the list: at night the four are among the lit lamps the material is written from, the list no longer than MAX_LAMPS.
    const out = emptyLampList();
    fillLamps([], eye.x, eye.y, eye.z, 22, out, MAX_LAMPS, near);
    expect(out.count).toBeGreaterThan(0);
    expect(out.count).toBeLessThanOrEqual(BRIDGE_LAMPS_MAX);
    expect(MAX_LAMPS).toBe(24);
    // By day, none is lit.
    fillLamps([], eye.x, eye.y, eye.z, 12, out, MAX_LAMPS, near);
    expect(out.count).toBe(0);
  });
});
