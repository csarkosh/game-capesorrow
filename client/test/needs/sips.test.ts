import { describe, expect, it } from "vitest";
import { DRINK_TICKS, EAT_TICKS } from "../../src/sim/needs/rules.js";
import { SIPS, TIP, isDrink, liftPlace, sipAt, tipBasis, type Lifted } from "../../src/game/needs/sips.js";

const at = (seconds: number) => sipAt(EAT_TICKS - Math.round(seconds * 60));

describe("a plate is eaten in bites over about 20 s, a drink in one sip", () => {
  it("takes about 20 seconds", () => {
    expect(EAT_TICKS / 60).toBeGreaterThanOrEqual(18);
    expect(EAT_TICKS / 60).toBeLessThanOrEqual(22);
  });

  it("starts full and on the table, and ends empty and on the table", () => {
    expect(at(0)).toEqual({ lift: 0, left: 1, inHand: false });
    const end = sipAt(0);
    expect(end.lift).toBe(0);
    expect(end.left).toBe(0);
  });

  it("a drink is one sip: one lift to the mouth, empty by 4 s", () => {
    let lifts = 0;
    let up = false;
    for (let t = EAT_TICKS; t >= EAT_TICKS - DRINK_TICKS; t--) {
      const s = sipAt(t, true);
      if (s.lift === 1 && !up) lifts++;
      up = s.lift === 1;
    }
    expect(lifts).toBe(1);
    const end = sipAt(EAT_TICKS - DRINK_TICKS, true);
    expect(end.left).toBe(0);
    expect(end.lift).toBe(0);
  });

  it("a plate is not eaten in one go: it goes down in SIPS bites, each a lift to the mouth", () => {
    let lifts = 0;
    let up = false;
    let last = 1;
    for (let t = EAT_TICKS; t >= 0; t--) {
      const s = sipAt(t);
      expect(s.left).toBeLessThanOrEqual(last + 1e-9);
      last = s.left;
      if (s.lift === 1 && !up) lifts++;
      up = s.lift === 1;
      // The level only falls while it is at the mouth.
    }
    expect(lifts).toBe(SIPS);
    expect(SIPS).toBeGreaterThanOrEqual(4);
  });

  it("the level only falls while the glass is up", () => {
    let prev = sipAt(EAT_TICKS);
    for (let t = EAT_TICKS - 1; t >= 0; t--) {
      const s = sipAt(t);
      if (s.left < prev.left) expect(s.lift).toBeGreaterThan(0.99);
      prev = { ...s };
    }
  });

  it("drinks are the five drinks", () => {
    for (const d of ["beer", "whiskey", "water", "wine", "coffee"] as const) expect(isDrink(d)).toBe(true);
    for (const f of ["pretzels", "pastry", "sandwich", "meal"] as const) expect(isDrink(f)).toBe(false);
  });
});

describe("where the lifted thing is", () => {
  const rest = { x: 1, y: 0.8, z: 2 };
  const eye = { x: 1, y: 1.25, z: 1.5 };
  const out = (): Lifted => ({ x: 0, y: 0, z: 0, q: [0, 0, 0, 1] });

  it("is on the table, unturned, at lift 0", () => {
    const l = liftPlace(rest, eye.x, eye.y, eye.z, 0, 1, 0, true, 0.15, out());
    expect([l.x, l.y, l.z]).toEqual([1, 0.8, 2]);
    expect(l.q[3]).toBeCloseTo(1, 9);
  });

  it("at the mouth a glass has its rim just ahead of and below the eye, and its foot higher than its rim", () => {
    for (const [fx, fz] of [[0, 1], [1, 0], [0.6, -0.8]] as const) {
      const l = liftPlace(rest, eye.x, eye.y, eye.z, fx, fz, 1, true, 0.15, out());
      const b = [0, 0, 0, 0, 0, 0, 0, 0, 0];
      tipBasis(fz, -fx, Math.cos(TIP), -Math.sin(TIP), b);
      const up: [number, number, number] = [b[3] as number, b[4] as number, b[5] as number];
      const rim: [number, number, number] = [l.x + up[0] * 0.15, l.y + up[1] * 0.15, l.z + up[2] * 0.15];
      // The rim at the mouth: ahead along the way faced, a little below the eye.
      const ahead = (rim[0] - eye.x) * fx + (rim[2] - eye.z) * fz;
      expect(ahead).toBeGreaterThan(0.1);
      expect(ahead).toBeLessThan(0.25);
      expect(rim[1]).toBeLessThan(eye.y);
      // Tipped toward the drinker past level: the glass's up points back at them and a little down.
      expect(up[0] * fx + up[2] * fz).toBeLessThan(-0.9);
      expect(l.y).toBeGreaterThan(rim[1]);
    }
  });

  it("the tip's axes are a proper turn (unit, square, right-handed as the world's)", () => {
    const b = [0, 0, 0, 0, 0, 0, 0, 0, 0];
    tipBasis(0.6, 0.8, Math.cos(0.7), -Math.sin(0.7), b);
    const col = (i: number) => [b[i * 3] as number, b[i * 3 + 1] as number, b[i * 3 + 2] as number];
    const dot = (a: number[], c: number[]) => (a[0] as number) * (c[0] as number) + (a[1] as number) * (c[1] as number) + (a[2] as number) * (c[2] as number);
    for (let i = 0; i < 3; i++) expect(dot(col(i), col(i))).toBeCloseTo(1, 9);
    expect(dot(col(0), col(1))).toBeCloseTo(0, 9);
    expect(dot(col(1), col(2))).toBeCloseTo(0, 9);
    const [x, y] = [col(0), col(1)];
    const z = [(x[1] as number) * (y[2] as number) - (x[2] as number) * (y[1] as number), (x[2] as number) * (y[0] as number) - (x[0] as number) * (y[2] as number), (x[0] as number) * (y[1] as number) - (x[1] as number) * (y[0] as number)];
    expect(dot(z, col(2))).toBeCloseTo(1, 9);
  });

  it("a bite rises flat to the mouth", () => {
    const l = liftPlace(rest, eye.x, eye.y, eye.z, 0, 1, 1, false, 0, out());
    expect(l.q).toEqual([0, 0, 0, 1]);
    expect(l.y).toBeLessThan(eye.y);
    expect(l.z - eye.z).toBeCloseTo(0.16, 6);
  });
});
