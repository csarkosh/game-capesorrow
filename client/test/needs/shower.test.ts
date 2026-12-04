import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { insideRooms } from "../../src/sim/inside/rooms.js";
import { spotsOf } from "../../src/sim/needs/spots.js";
import { WASH_TICKS } from "../../src/sim/needs/rules.js";
import { FALL, PERIOD, waterArrays, waterDrop } from "../../src/game/needs/showerWater.js";
import { WET_IN, WET_OUT, wetStep } from "../../src/game/needs/showerScreen.js";
import { humNotes } from "../../src/game/needs/showerSound.js";
import { HEAVY_SEEDS } from "../inside/seeds.js";

describe("the shower's water", () => {
  it("falls from the head to the tray, widening, and nowhere above the head", () => {
    const a = waterArrays();
    let top = -Infinity, bottom = Infinity, widestLow = 0, widestHigh = 0;
    for (let i = 0; i < a.positions.length; i += 3) {
      const x = a.positions[i] as number, y = a.positions[i + 1] as number, z = a.positions[i + 2] as number;
      top = Math.max(top, y);
      bottom = Math.min(bottom, y);
      const r = Math.hypot(x, z);
      if (y < -FALL * 0.8) widestLow = Math.max(widestLow, r);
      if (y > -FALL * 0.2) widestHigh = Math.max(widestHigh, r);
    }
    expect(top).toBeLessThanOrEqual(0.01);
    expect(bottom).toBeLessThan(-FALL);
    expect(widestLow).toBeGreaterThan(widestHigh);
    expect(widestLow).toBeLessThan(0.4);
  });

  it("slides down within one period, so a mesh made once runs forever", () => {
    for (let t = 0; t < 5; t += 0.013) {
      const d = waterDrop(t);
      expect(d).toBeGreaterThanOrEqual(0);
      expect(d).toBeLessThan(PERIOD);
    }
    expect(waterDrop(0.01)).toBeGreaterThan(waterDrop(0));
  });

  it("a washing player faces the head on the stall's back wall", () => {
    for (const seed of HEAVY_SEEDS) {
      const room = insideRooms(seed).find((r) => r.name === "lodging");
      const it = room?.design.items.find((i) => i.kind === "shower");
      const sp = room === undefined ? undefined : spotsOf(room).find((s) => s.kind === "shower");
      if (room === undefined || it === undefined || sp === undefined) continue;
      // The stall's front looks the item's way; the player looks the other way, to the back wall.
      const front = { x: room.tx * it.face.s - room.nx * it.face.d, z: room.tz * it.face.s - room.nz * it.face.d };
      expect(sp.fx * front.x + sp.fz * front.z).toBeCloseTo(-1, 6);
    }
  });

  it("lasts long enough to hum a tune (about 12 s)", () => {
    expect(WASH_TICKS / 60).toBeGreaterThanOrEqual(10);
    expect(WASH_TICKS).toBeLessThan(65536);
  });
});

describe("the water on the screen", () => {
  it("comes over the screen as the shower runs and runs off after", () => {
    let w = 0;
    for (let i = 0; i < 60; i++) w = wetStep(w, true, 1 / 60);
    expect(w).toBeCloseTo(Math.min(1, 1 / WET_IN), 6);
    w = 1;
    w = wetStep(w, false, WET_OUT / 2);
    expect(w).toBeGreaterThan(0);
    expect(w).toBeLessThan(1);
    for (let i = 0; i < 200; i++) w = wetStep(w, false, 1 / 60);
    expect(w).toBe(0);
  });
  it("a long frame does not jump it", () => {
    expect(wetStep(0, true, 5)).toBeLessThan(0.5);
  });
});

describe("the hum", () => {
  it("is a tune with a rhythm: notes of different lengths and pitches, with rests, through the whole wash", () => {
    const notes = humNotes(WASH_TICKS / 60);
    expect(notes.length).toBeGreaterThan(12);
    expect(new Set(notes.map((n) => n.seconds.toFixed(3))).size).toBeGreaterThan(1);
    expect(new Set(notes.map((n) => Math.round(n.hz))).size).toBeGreaterThan(3);
    let rests = 0;
    for (let i = 1; i < notes.length; i++) {
      const prev = notes[i - 1] as (typeof notes)[number], n = notes[i] as (typeof notes)[number];
      expect(n.at).toBeGreaterThanOrEqual(prev.at + prev.seconds - 1e-9);
      if (n.at > prev.at + prev.seconds + 1e-6) rests++;
    }
    expect(rests).toBeGreaterThan(0);
    // A hummed voice: between about 100 and 300 Hz.
    for (const n of notes) {
      expect(n.hz).toBeGreaterThan(100);
      expect(n.hz).toBeLessThan(300);
    }
  });
});
