/**
 * What a gas station says and shows, held to the owner's rules: nothing taboo, ever (no liquor, beer, tobacco, lottery, gambling, firearms or cannabis in a name, a sign, a shelf or a window), no word that needs a
 * translation (the pole sign is a proper name and numerals; the sign ahead a pictogram), no name a fuel company's, and a name no other station within 10 km has, in the 41 worlds. A station's store is the town's
 * plain convenience store: its room is "retail aisles" or empty, and the town's dressing for a bar, a tavern, a liquor store or a grocery's bottles is not reached by it.
 */
import "../../src/terrain.js";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { STATION_WORDS, stationName } from "../../src/sim/roadside/names.js";
import { layoutStation, STATE_LONG_DEAD, STATE_OPEN_ROUND_THE_CLOCK, STATE_SHUT_DOWN } from "../../src/sim/roadside/station.js";
import { stationRecords } from "../../src/sim/roadside/stationUse.js";
import { GAS } from "../../src/sim/roadside/tunables.js";
import { textRuns } from "../../src/game/town/signFont.js";
import { WORLDS, walked } from "./worlds.js";

/** The taboo: a word (or the start of one) that no station's name, sign, shelf, window or source may carry. */
const TABOO = /beer|\bale\b|lager|wine|liquor|spirits|whisk|vodka|\brum\b|tobacco|cigar|smok|vape|nicotine|lotter|gambl|casino|poker|bet\b|pull.?tab|firearm|\bguns?\b|ammo|rifle|pistol|cannabis|marijuana|\bweed\b|\bpot\b|hemp|420/i;

/** Well-known fuel companies and station chains: no name here is one. */
const BRANDS = [
  "SHELL", "CHEVRON", "TEXACO", "EXXON", "MOBIL", "BP", "ARCO", "AMPM", "SUNOCO", "VALERO", "CITGO", "PHILLIPS", "CONOCO", "GULF", "MARATHON", "SINCLAIR", "HESS", "AMOCO", "SPEEDWAY", "WAWA", "SHEETZ", "CENEX",
  "KWIK", "CIRCLEK", "COSTCO", "UNION", "LUKOIL", "TOTAL", "ESSO", "CASEYS", "LOVES", "PILOT", "FLYING", "MAVERIK", "SINCLAIR", "GETTY", "SUNOCO", "MURPHY", "RACETRAC", "QUIKTRIP", "THORNTONS", "STEWARTS", "SAFEWAY",
  "FRED", "CHEVRON", "TOSCO", "ASHLAND", "CITGO", "DIAMOND", "FUELMAN", "NATIONAL", "PETRO", "MOTIVA", "SUNOCO", "CARDLOCK", "LITTLE", "CLARK", "OKLAHOMA", "PHILLIPS", "SKELLY", "MAPCO", "SINCLAIR", "BEACON", "SHAMROCK",
  "SUPERAMERICA", "HOLIDAY", "KWIKTRIP", "RUTTERS", "ROYAL", "TEXACO", "TIDEWATER", "TIDEWTR", "ASSOCIATED", "FLYINGJ", "TRAVEL", "PILOTJ",
];

describe("the names", () => {
  it("are letters of the sign's face only, at most 8 of them, distinct, and none a taboo word or a fuel company's", () => {
    expect(new Set(STATION_WORDS).size, "no word twice").toBe(STATION_WORDS.length);
    expect(STATION_WORDS.length).toBeGreaterThan(150);
    for (const w of STATION_WORDS) {
      expect(w, w).toMatch(/^[A-Z]{3,8}$/);
      expect(w, `${w} is taboo`).not.toMatch(TABOO);
      expect(BRANDS, `${w} is a fuel company's name`).not.toContain(w);
      // The face draws it: every letter has lit pixels.
      expect(textRuns(w).length).toBeGreaterThan(w.length);
    }
  });

  it("are the same for the same hash and spread over the list", () => {
    const seen = new Set<string>();
    for (let h = 1; h < 4000; h++) {
      expect(stationName(h * 7919)).toBe(stationName(h * 7919));
      seen.add(stationName(h * 7919));
    }
    expect(seen.size).toBeGreaterThan(STATION_WORDS.length * 0.95);
  });

  it("are not repeated within 10 km, in the 41 worlds, but for the one pair counted in the stage's notes", () => {
    let repeats = 0;
    for (const seed of WORLDS) {
      const t = walked(seed).table;
      const list: { z: number; name: string }[] = [];
      for (let i = 0; i < t.n; i++) if (t.kind[i] === GAS) list.push({ z: t.z[i] as number, name: layoutStation(seed, t, i).name });
      for (let a = 0; a < list.length; a++) for (let b = a + 1; b < list.length; b++) if (Math.abs((list[a] as { z: number }).z - (list[b] as { z: number }).z) <= 10000 && (list[a] as { name: string }).name === (list[b] as { name: string }).name) repeats++;
    }
    expect(repeats).toBe(1);
  }, 300_000);
});

describe("what a station can show, in the 41 worlds", () => {
  it("says nothing taboo and no word that needs translating: the unit has no sign, the tenant is a convenience store named by its proper name, the room is retail aisles (or empty, boarded)", () => {
    const kinds = new Set<string>();
    let stations = 0;
    for (const seed of WORLDS) {
      const t = walked(seed).table;
      for (let i = 0; i < t.n; i++) {
        if (t.kind[i] !== GAS) continue;
        for (const state of [STATE_OPEN_ROUND_THE_CLOCK, STATE_SHUT_DOWN, STATE_LONG_DEAD]) {
          const st = { ...layoutStation(seed, t, i), state };
          const rec = stationRecords(seed, t, i, st);
          const unit = rec.use.units[0];
          if (unit === undefined) throw new Error("no unit");
          expect(unit.signs, "no sign of the unit's: no lettering on an atlas").toEqual([]);
          expect(rec.use.signs).toEqual([]);
          expect(rec.use.units.length).toBe(1);
          expect(unit.tenant === null || unit.tenant.trade === "convenience store", "a convenience store").toBe(true);
          expect(unit.interior.type === "retail aisles" || unit.interior.type === "empty").toBe(true);
          const strings = [unit.tenant?.name ?? "", unit.tenant?.trade ?? "", unit.interior.type, unit.state, ...unit.past.map((p) => p.name + p.trade), ...unit.interior.furnishings.map((f) => f.kind), ...unit.interior.lights.map((l) => l.kind), ...unit.openings.map((o) => o.cover)];
          for (const s of strings) expect(s, `"${s}" in world ${seed} stop ${i}`).not.toMatch(TABOO);
          for (const f of unit.interior.furnishings) kinds.add(f.kind);
        }
        stations++;
      }
    }
    expect(stations).toBe(198);
    // The shelf kinds a station's room holds, for the owner's reading: all plain.
    expect([...kinds].sort()).toMatchInlineSnapshot(`
      [
        "bin",
        "cart",
        "checkout",
        "cooler",
        "counter",
        "display case",
        "endcap",
        "ladder",
        "leaner",
        "paint cans",
        "partition",
        "plant",
        "roll",
        "sheet",
        "shelf run",
        "stack",
        "stacked crates",
        "stand",
        "table",
      ]
    `);
  }, 600_000);

  it("is a room the town dresses with no beer sign, no bottles of drink and no pull-tabs: the bar's wall dressing and the liquor store's and grocery's bottles are reached by neither the type nor the trade", () => {
    const dressing = readFileSync(new URL("../../src/game/town/roomDressing.ts", import.meta.url), "utf8");
    // `beerSign` is laid by the wall dressing's category 13, which only the bar's list (`type === "bar"`) holds.
    const cats = dressing.match(/const cats = [^;]+;/);
    expect(cats).not.toBeNull();
    const lists = (cats as RegExpMatchArray)[0].split(" : ").map((x) => x.trim());
    const withThirteen = lists.filter((l) => /\b13\b/.test(l));
    expect(withThirteen.length, "one list holds the beer sign").toBe(1);
    expect(withThirteen[0]).toMatch(/bar \?/);
    // The bottles in the window are the liquor store's and the grocery's alone.
    expect(dressing).toMatch(/if \(t === "liquor store" \|\| t === "grocery"\) winCyl/);
  });

  it("has no taboo word in the stop's own sources", () => {
    for (const f of ["sim/roadside/names.ts", "sim/roadside/station.ts", "sim/roadside/stationUse.ts", "game/town/padStation.ts", "game/town/padLamps.ts", "game/town/padGeometry.ts", "game/town/padParts.ts"]) {
      const text = readFileSync(new URL(`../../src/${f}`, import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
      expect(text, f).not.toMatch(TABOO);
    }
  });
});
