import { describe, expect, it } from "vitest";
import { ALCOHOL, HOUR_TICKS, consume, drinksNow, levelOf, newNeeds, night, rest, startNeeds, wash, type NeedName, type Needs } from "../../src/sim/needs/needs.js";

const H = HOUR_TICKS;

/** Needs that have started at tick 0. */
function started(): Needs {
  const n = newNeeds();
  startNeeds(n, 0);
  return n;
}

describe("needs: drinks", () => {
  it("wears off one an hour", () => {
    const n = newNeeds();
    n.drinks = 3;
    n.drinksAt = 0;
    expect(drinksNow(n, 7199)).toBe(3);
    expect(drinksNow(n, 7200)).toBe(2);
    expect(drinksNow(n, 21600)).toBe(0);
    expect(drinksNow(n, 10 * H)).toBe(0);
  });
  it("counts beer up and water and food down, never below 0", () => {
    const n = started();
    consume(n, "beer", 100);
    consume(n, "beer", 100);
    expect(drinksNow(n, 100)).toBe(2);
    consume(n, "water", 100);
    expect(drinksNow(n, 100)).toBe(1);
    consume(n, "meal", 100);
    expect(drinksNow(n, 100)).toBe(0);
    consume(n, "meal", 100);
    consume(n, "coffee", 100);
    expect(drinksNow(n, 100)).toBe(0);
  });
  it("caps at 15", () => {
    const n = started();
    for (let i = 0; i < 20; i++) consume(n, "whiskey", 5);
    expect(drinksNow(n, 5)).toBe(15);
  });
  it("lists the alcohol", () => {
    expect([...ALCOHOL].sort()).toEqual(["beer", "whiskey", "wine"]);
  });
  it("treats a not-started tick as no change", () => {
    const n = newNeeds();
    n.drinks = 4;
    n.drinksAt = -1;
    expect(drinksNow(n, 10 * H)).toBe(4);
  });
});

describe("needs: levels", () => {
  const cases: [NeedName, number, number][] = [["thirst", 6, 12], ["hunger", 8, 16], ["sleep", 18, 30], ["smell", 48, 72]];
  for (const [need, due, strong] of cases) {
    it(`${need}: due at ${due} h and strong at ${strong} h`, () => {
      const n = started();
      expect(levelOf(n, need, due * H - 1)).toBe(0);
      expect(levelOf(n, need, due * H)).toBe(1);
      expect(levelOf(n, need, strong * H - 1)).toBe(1);
      expect(levelOf(n, need, strong * H)).toBe(2);
    });
  }
  it("is 0 for a need not started", () => {
    const n = newNeeds();
    for (const [need] of cases) expect(levelOf(n, need, 100 * H)).toBe(0);
  });
});

describe("needs: acts", () => {
  it("pretzels count as eating four hours ago at best", () => {
    const T = 50 * H;
    const n = newNeeds();
    n.ateAt = T - 10 * H;
    consume(n, "pretzels", T);
    expect(levelOf(n, "hunger", T)).toBe(0);
    expect(levelOf(n, "hunger", T + 4 * H - 1)).toBe(0);
    expect(levelOf(n, "hunger", T + 4 * H)).toBe(1);
  });
  it("pretzels do not undo a recent meal", () => {
    const T = 50 * H;
    const n = newNeeds();
    n.ateAt = T - H;
    consume(n, "pastry", T);
    expect(n.ateAt).toBe(T - H);
  });
  it("sandwich and meal reset hunger; water, coffee and alcohol meet thirst", () => {
    const n = started();
    consume(n, "sandwich", 9 * H);
    expect(n.ateAt).toBe(9 * H);
    for (const item of ["water", "coffee", "beer", "wine", "whiskey"] as const) {
      const m = started();
      consume(m, item, 7 * H);
      expect(m.drankAt).toBe(7 * H);
    }
    const f = started();
    consume(f, "meal", 7 * H);
    expect(f.drankAt).toBe(0);
  });
  it("wash resets smell", () => {
    const n = started();
    wash(n, 60 * H);
    expect(levelOf(n, "smell", 60 * H)).toBe(0);
    expect(n.washedAt).toBe(60 * H);
  });
  it("rest leaves drinks and sets sleep only", () => {
    const n = started();
    consume(n, "beer", 10);
    const before = { ...n };
    rest(n, 20 * H);
    expect(n).toEqual({ ...before, sleptAt: 20 * H });
    expect(drinksNow(n, 20 * H)).toBe(drinksNow(before, 20 * H));
  });
  it("night wears drinks off by the hours skipped and moves the rest earlier by the skip", () => {
    const n = started();
    n.drinks = 10;
    n.drinksAt = 12 * H;
    n.drankAt = 10 * H;
    n.ateAt = 9 * H;
    n.washedAt = 8 * H;
    night(n, 12 * H, 3 * H);
    expect(drinksNow(n, 12 * H)).toBe(7);
    expect(n.sleptAt).toBe(12 * H);
    expect(n.drinksAt).toBe(9 * H);
    expect(n.drankAt).toBe(7 * H);
    expect(n.ateAt).toBe(6 * H);
    expect(n.washedAt).toBe(5 * H);
  });
  it("an 8 h night: 3 drinks gone, 10 drinks leave 2; a skip of 0 changes no drinks", () => {
    const a = started();
    a.drinks = 3;
    a.drinksAt = 12 * H;
    night(a, 12 * H, 8 * H);
    expect(drinksNow(a, 12 * H)).toBe(0);
    const b = started();
    b.drinks = 10;
    b.drinksAt = 12 * H;
    night(b, 12 * H, 8 * H);
    expect(drinksNow(b, 12 * H)).toBe(2);
    const c = started();
    c.drinks = 5;
    c.drinksAt = 12 * H;
    night(c, 12 * H, 0);
    expect(drinksNow(c, 12 * H)).toBe(5);
    expect(c.drinksAt).toBe(12 * H);
  });
  it("a night before a small tick leaves a started need started", () => {
    const n = started();
    night(n, 0, 3 * H);
    expect(n.drankAt).toBe(-3 * H);
    expect(levelOf(n, "thirst", 3 * H - 1)).toBe(0);
    expect(levelOf(n, "thirst", 3 * H)).toBe(1);
    startNeeds(n, 99);
    expect(n.drankAt).toBe(-3 * H);
    expect(n.ateAt).toBe(-3 * H);
    expect(n.washedAt).toBe(-3 * H);
  });
  it("a night leaves not-started needs alone", () => {
    const n = newNeeds();
    night(n, 5, 3 * H);
    expect(n.drankAt).toBe(-1);
    expect(n.ateAt).toBe(-1);
    expect(n.washedAt).toBe(-1);
  });
  it("startNeeds sets only the -1 ones", () => {
    const n = newNeeds();
    n.ateAt = 5;
    startNeeds(n, 99);
    expect(n.ateAt).toBe(5);
    expect(n.drankAt).toBe(99);
    expect(n.sleptAt).toBe(99);
    expect(n.washedAt).toBe(99);
    expect(n.drinksAt).toBe(0);
  });
});
