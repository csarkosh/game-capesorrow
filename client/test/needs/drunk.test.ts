import { describe, expect, it } from "vitest";
import { drunkCmd } from "../../src/sim/needs/drunk.js";

const cmd = { seq: 1, moveX: 0, moveZ: 1, yaw: 0, pitch: 0, buttons: 0 };
const len = (c: { moveX: number; moveZ: number }): number => Math.sqrt(c.moveX * c.moveX + c.moveZ * c.moveZ);

const bend = <C extends { seq: number; moveX: number; moveZ: number }>(d: number, t: number, c: C): C => drunkCmd(d, { ...c, seq: t });

describe("drunkCmd", () => {
  it("returns the identical object below 4 drinks", () => {
    const c77 = { ...cmd, seq: 77 };
    for (const d of [0, 1, 2, 3]) expect(drunkCmd(d, c77)).toBe(c77);
  });

  it("drifts sideways at 4 and 5, by at most 0.25 of the move, over a whole wave", () => {
    let seen = 0;
    const diag = { ...cmd, moveX: 0.6, moveZ: 0.8 };
    for (const d of [4, 5]) {
      for (let t = 1; t < 240; t++) {
        const out = bend(d, t, cmd);
        expect(Math.abs(out.moveX)).toBeLessThanOrEqual(0.25 * len(cmd) + 1e-9);
        // On a diagonal the sideways part is what is across the input's own direction.
        const o = bend(d, t, diag);
        expect(Math.abs(o.moveX * 0.8 - o.moveZ * 0.6)).toBeLessThanOrEqual(0.25 * len(diag) + 1e-9);
        if (Math.abs(out.moveX) > 0.1) seen++;
      }
    }
    expect(seen).toBeGreaterThan(0);
    expect(bend(4, 120, cmd).moveX).not.toBe(0);
  });

  it("is a triangle that swings both ways", () => {
    expect(bend(4, 0, cmd).moveX).toBeLessThan(0);
    expect(bend(4, 120, cmd).moveX).toBeGreaterThan(0);
    expect(bend(4, 60, cmd).moveX).toBe(0);
  });

  it("drifts up to 0.4 at 6 and over, and stumbles for 20 ticks in 600 at 0.3 of the move", () => {
    let widest = 0;
    for (let t = 20; t < 600; t++) widest = Math.max(widest, Math.abs(bend(6, t, cmd).moveX));
    expect(widest).toBeGreaterThan(0.25);
    expect(widest).toBeLessThanOrEqual(0.4 + 1e-9);
    let stumbles = 0;
    for (let t = 0; t < 600; t++) {
      const out = bend(8, t, cmd);
      if (len(out) <= 0.3 + 1e-9) stumbles++;
    }
    expect(stumbles).toBe(20);
    expect(len(bend(6, 5, cmd))).toBeLessThanOrEqual(0.3 + 1e-9);
    // Not stumbling at 4 or 5.
    expect(len(bend(5, 5, cmd))).toBeGreaterThan(0.9);
  });

  it("never walks faster than the input, drunk or sober", () => {
    for (const d of [4, 5, 6, 9]) for (let t = 0; t < 1200; t++) {
      for (const c of [cmd, { ...cmd, moveX: 0.6, moveZ: 0.8 }, { ...cmd, moveX: -0.3, moveZ: 0.2 }]) {
        const out = bend(d, t, c);
        const stumbling = d >= 6 && t % 600 < 20;
        if (stumbling) expect(len(out)).toBeLessThanOrEqual(0.3 * len(c) + 1e-9);
        else expect(Math.abs(len(out) - len(c))).toBeLessThan(1e-9);
      }
    }
  });

  it("gives no move out for no move in", () => {
    const still = { ...cmd, moveZ: 0 };
    for (const d of [4, 6, 9]) for (const t of [0, 5, 60, 120, 599]) {
      const out = bend(d, t, still);
      expect(out.moveX).toBe(0);
      expect(out.moveZ).toBe(0);
    }
  });

  it("is deterministic and never mutates its input", () => {
    const frozen = Object.freeze({ ...cmd });
    expect(bend(6, 130, frozen)).toEqual(bend(6, 130, frozen));
    expect(frozen.moveX).toBe(0);
    expect(bend(6, 130, frozen)).not.toBe(frozen);
  });
});
