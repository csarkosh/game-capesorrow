/**
 * The estuary's zones (`port/estuary/zones.ts`) on the 41 real estuaries and the synthetic one with its three stress variants: ordered, not overlapping, within the stations, clear of the kept channel and the water
 * except the water uses; the downtown, the terminal (and its seaward variant), the mill and its pond, the port road; the fallbacks; determinism. With `TOWN_ZONES_DIR` set the test also writes a table of the seeds and
 * the zones' pictures there (SVG), for looking at.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { edgeD, lineD, waterD, zOf } from "../../src/sim/town/port/estuary/bank.js";
import { estuaryZones, ZONES, zoneBand, type EstuaryZones, type Zone } from "../../src/sim/town/port/estuary/zones.js";
import { WATERFRONT } from "../../src/sim/town/port/estuary/waterfront.js";
import { estuaryEnd, roadAt, straightRunOf } from "../../src/sim/town/shore.js";
import type { TownSite } from "../../src/sim/town/site.js";
import { zonesSvg } from "../../src/townMap/zonesSvg.js";
import { CASES, ESTUARY_SEEDS, estuaryFor } from "./estuarySite.js";
import { ALL_SEEDS, PLAIN, realZones } from "./estuaryZones.js";

/** What is wrong with a set of zones on a site, as a list. */
function zoneProblems(site: TownSite, zr: EstuaryZones): string[] {
  const out: string[] = [];
  const say = (ok: boolean, what: string): void => {
    if (!ok && out.length < 16) out.push(what);
  };
  const est = site.estuary!;
  const zones = zr.zones;
  // Ordered: north bank first, then by x.
  for (let i = 1; i < zones.length; i++) {
    const a = zones[i - 1]!;
    const b = zones[i]!;
    say(a.bank > b.bank || (a.bank === b.bank && a.x0 <= b.x0), `${a.id} is not before ${b.id}`);
  }
  const ids = zones.map((z) => z.id);
  say(new Set(ids).size === ids.length, "an id is used twice");
  for (const z of zones) {
    say(z.x1 > z.x0, `${z.id} has no length`);
    if (z.reach === "estuary") say(z.x0 >= est.x0 - 1e-6 && z.x1 <= estuaryEnd(est) + 1e-6, `${z.id} is outside the stations`);
    else {
      // A cove zone is on the beach seaward of the highway's bed (the highway bends, so it is the bed's edge over the zone's own z that bounds it, not the narrows).
      const d0 = zoneBand(site, z, z.x0).near;
      const d1 = zoneBand(site, z, z.x0).far;
      let hi = -Infinity;
      for (let d = d0; d <= d1 + 1e-6; d += 8) hi = Math.max(hi, roadAt(site, zOf(site, z.bank, d)) - ZONES.HIGHWAY_HALF);
      say(z.x1 <= hi + 1e-6, `${z.id} reaches inland of the highway's bed`);
    }
    for (let x = z.x0; x <= z.x1 + 1e-6; x += 8) {
      const xs = Math.min(z.x1, x);
      const { near, far } = zoneBand(site, z, xs);
      say(far - near >= 3, `${z.id} is ${(far - near).toFixed(1)} m across at ${xs}`);
      // Nothing reaches the kept channel: made ground (a quay's) and the beach's strips stay 75 m from the axis, a float or a deck 40 m; natural bank is the waterline's own business, below.
      if (z.edge === "water") say(near >= ZONES.FLOAT_KEEP - 1e-6, `${z.id} (water) comes within ${near.toFixed(0)} m of the axis`);
      else if (z.edge === "quay" || z.reach === "cove") say(near >= ZONES.CHANNEL - 1e-6, `${z.id} comes within ${near.toFixed(0)} m of the axis, inside the kept channel`);
      if (z.reach === "estuary") {
        const wd = waterD(site, z.bank, xs);
        if (z.edge === "land") say(near >= wd - 1e-6, `${z.id} reaches the water at ${xs}`);
        if (z.edge === "quay") say(near >= wd - WATERFRONT.SETBACK - 1e-6, `${z.id}'s wall stands ${(wd - near).toFixed(1)} m toward the water`);
        if (z.edge === "water") say(far <= wd + 1e-6, `${z.id} reaches over the bank at ${xs}`);
      }
    }
  }
  // No two overlap: same bank, a shared stretch of x, bands that share more than a metre.
  for (let i = 0; i < zones.length; i++) {
    for (let j = i + 1; j < zones.length; j++) {
      const a = zones[i]!;
      const b = zones[j]!;
      if (a.bank !== b.bank) continue;
      const lo = Math.max(a.x0, b.x0);
      const hi = Math.min(a.x1, b.x1);
      if (hi - lo < 1) continue;
      for (let x = lo; x <= hi + 1e-6; x += 8) {
        const xs = Math.min(hi, x);
        const A = zoneBand(site, a, xs);
        const B = zoneBand(site, b, xs);
        if (Math.min(A.far, B.far) - Math.max(A.near, B.near) > 1) {
          say(false, `${a.id} and ${b.id} overlap at ${xs}`);
          break;
        }
      }
    }
  }
  return out;
}

const byUse = (zr: EstuaryZones, use: Zone["use"]): Zone[] => zr.zones.filter((z) => z.use === use);

/** What the downtown, terminal, mill and port road must satisfy, as a list. */
function recordProblems(site: TownSite, zr: EstuaryZones, history = PLAIN): string[] {
  const out: string[] = [];
  const say = (ok: boolean, what: string): void => {
    if (!ok && out.length < 16) out.push(what);
  };
  const est = site.estuary!;
  const dt = zr.downtown;
  // The downtown: on the bank the record names, within its run, long enough, with the road behind it.
  const dz = byUse(zr, "downtown");
  say(dz.length === 1, "one downtown zone");
  const d = dz[0]!;
  const run = straightRunOf(site, zr.downtownBank)!;
  say(d.bank === zr.downtownBank && dt.bank === zr.downtownBank, "the downtown is not on the bank the record names");
  say(zr.industrialBank === -zr.downtownBank, "the industrial bank is not the other");
  say(zr.mirrored === (zr.downtownBank !== zr.roadBank), "mirrored");
  say(zr.quaySegments === dt.segments.length, "quaySegments");
  if (zr.quaySegments === 1) say(d.x0 >= run.x0 - 1e-6 && d.x1 <= run.x1 + 1e-6, "the downtown leaves its straight run");
  const len = dt.length;
  say(len <= WATERFRONT.LENGTH_HARD && (len >= WATERFRONT.LENGTH_MIN - 1e-6 || len >= dt.run.length - 1e-6 || zr.quaySegments === 2), `the downtown is ${len.toFixed(0)} m of quay`);
  say(zr.mirrored ? dt.back === "street" : d.far.line === "road" && dt.back === "road", "the road is not behind the downtown");
  if (!zr.mirrored) for (let x = d.x0; x <= d.x1; x += 16) say(lineD(site, d.bank, "road", x) > waterD(site, d.bank, x) + 20, `the road is under 20 m behind the water at ${x}`);
  // The terminal: a berth of at least 200 m on the industrial bank's straight run, a yard of at least 2.5 ha on land the rule allows.
  const t = zr.terminal;
  say(t.bank === zr.industrialBank, "the terminal is on the wrong bank");
  say(t.valid, `the terminal is not valid: ${t.problems.join("; ")}`);
  say(t.berth.length >= ZONES.BERTH_MIN, `berth ${t.berth.length}`);
  say(t.yard.area >= ZONES.YARD_AREA - 1, `yard ${t.yard.area}`);
  say(t.yard.good === t.yard.nodes, `${t.yard.nodes - t.yard.good} of ${t.yard.nodes} yard nodes are not land`);
  say(t.cargo === history.port.handles, "the cargo is the history's");
  if (zr.terminalOption === "estuary") {
    const irun = straightRunOf(site, zr.industrialBank)!;
    say(t.option === "estuary", "option");
    say(t.berth.a.x >= irun.x0 - 1e-6 && t.berth.b.x <= irun.x1 + 1e-6, "the berth leaves the straight run");
    say(t.waterDepth !== undefined && t.waterDepth >= ZONES.BERTH_DEPTH, `the water 20 m off the berth is ${t.waterDepth} m`);
    const tz = zr.zones.find((z) => z.id === t.zone);
    say(tz !== undefined && tz.use === "terminal" && tz.x0 === t.yard.x0 && tz.x1 === t.yard.x1, "the terminal's zone is its yard's span");
  }
  // The mill: upriver of the terminal, its pond where the water's half width is at least 60 m.
  const m = zr.mill;
  say(m !== null, "no mill");
  if (m !== null) {
    say(m.bank === zr.industrialBank, "the mill's bank");
    say(m.pondX0 >= t.yard.x1 || zr.terminal.option === "cove", "the mill is not upriver of the terminal");
    say(m.waterHalf >= ZONES.POND_HALF, `the pond's water is ${m.waterHalf} m half wide`);
    for (let x = m.pondX0; x <= m.pondX1 + 1e-6; x += 16) say(waterD(site, m.bank, x) >= ZONES.POND_HALF, `the pond's water is under 60 m half wide at ${x}`);
    const mz = zr.zones.find((z) => z.id === m.zone);
    const pz = zr.zones.find((z) => z.id === m.pond);
    say(mz !== undefined && pz !== undefined && pz.x0 >= mz.x0 && pz.x1 <= mz.x1 && pz.edge === "water", "the pond is not off the mill");
    say(m.state === history.mill.fate, "the mill's state is the history's");
  }
  // A closed mill's pilings, upriver on the downtown's bank, in the water.
  if (history.mill.fate === "closed") {
    const p = byUse(zr, "mill pilings");
    for (const z of p) say(z.bank === zr.downtownBank && z.x0 >= d.x1 && z.edge === "water", "the pilings' place");
  } else say(byUse(zr, "mill pilings").length === 0, "pilings of a mill that works");
  // The port road: an interval of x from the highway to the mill (or the terminal), that crosses no downtown zone.
  const pr = zr.portRoad;
  say(pr.bank === zr.industrialBank && pr.x1 > pr.x0, "the port road has no length");
  for (const z of byUse(zr, "downtown")) {
    if (z.bank !== pr.bank) continue;
    for (let x = Math.max(pr.x0, z.x0); x <= Math.min(pr.x1, z.x1) + 1e-6; x += 8) {
      const c = edgeD(site, pr.bank, pr.line, x);
      const b = zoneBand(site, z, x);
      say(!(c + pr.width / 2 > b.near && c - pr.width / 2 < b.far), "the port road crosses the downtown");
    }
  }
  for (let x = pr.x0; x <= pr.x1 + 1e-6; x += 16) say(edgeD(site, pr.bank, pr.line, x) > waterD(site, pr.bank, x) + ZONES.PORT_ROAD / 2, `the port road is in the water at ${x}`);
  say(Math.abs(pr.junction.z - (est.axisZ + pr.bank * edgeD(site, pr.bank, pr.line, pr.x0))) < 1e-9, "the junction");
  return out;
}

const TABLE: string[] = [];
const PICTURES: { name: string; svg: string }[] = [];

describe("the zones on the 41 real estuaries", () => {
  it("are ordered, do not overlap, lie within the stations, and keep clear of the channel and the water but for the water uses", () => {
    for (const seed of ALL_SEEDS) {
      const { site, zones } = realZones(seed);
      expect(zoneProblems(site, zones), `seed ${seed}`).toEqual([]);
    }
  });

  it("hold the downtown, the terminal, the mill and the port road as the plan says, and take no fallback", () => {
    let fallbacks = 0;
    for (const seed of ALL_SEEDS) {
      const { site, history, zones } = realZones(seed);
      expect(recordProblems(site, zones, history), `seed ${seed}`).toEqual([]);
      if (zones.fallback !== "none") fallbacks++;
    }
    expect(fallbacks).toBe(0);
  });

  it("put the downtown on the road's bank on every seed, and the industrial bank on the other", () => {
    for (const seed of ALL_SEEDS) {
      const { site, zones } = realZones(seed);
      expect(zones.downtownBank).toBe(site.estuary!.road.side);
      expect(zones.mirrored).toBe(false);
      expect(zones.quaySegments).toBe(1);
    }
  });

  it("are the same zones every time, as plain data", () => {
    for (const seed of [20261121, 7, 99]) {
      const { site, history, zones } = realZones(seed);
      const again = estuaryZones(site, history);
      expect(JSON.stringify(again)).toBe(JSON.stringify(zones));
      expect(JSON.parse(JSON.stringify(zones))).toEqual(zones);
    }
  });

  it("make the terminal's seaward variant a change of that one record, valid where the cove strip is wide enough", () => {
    let valid = 0;
    const widths: number[] = [];
    for (const seed of ALL_SEEDS) {
      const { site, zones: e } = realZones(seed);
      const { zones: c } = realZones(seed, "cove");
      expect(c.terminalOption).toBe("cove");
      expect(c.terminal.option).toBe("cove");
      expect(c.terminal.bank).toBe(e.terminal.bank);
      expect(zoneProblems(site, c), `seed ${seed}`).toEqual([]);
      // Only the terminal and what hangs on it move: the downtown, the fallback and the mill's pond are the estuary variant's.
      expect(JSON.stringify(c.downtown)).toBe(JSON.stringify(e.downtown));
      expect(c.fallback).toBe(e.fallback);
      const strip = c.coves.find((s) => s.bank === c.industrialBank)!;
      expect(strip.x1).toBeGreaterThan(strip.x0 - 400);
      expect(strip.width).toBeGreaterThan(0);
      widths.push(strip.width);
      // The cove variant's yard: the same 2.5 ha, between the rail's corridor and the shore (made ground over the beach seaward of it).
      expect(c.terminal.yard.area).toBeGreaterThanOrEqual(ZONES.YARD_AREA - 1);
      if (c.terminal.valid) valid++;
      expect(c.terminal.valid, `seed ${seed}`).toBe(c.terminal.yard.good === c.terminal.yard.nodes);
    }
    // Reported in the session, not a hard rule: how many cove strips take the 2.5 ha yard.
    expect(valid).toBeGreaterThanOrEqual(0);
    expect(valid).toBeLessThan(ALL_SEEDS.length);
    TABLE.push(`cove variant valid on ${valid} of ${ALL_SEEDS.length}; the industrial bank's cove strip is ${Math.min(...widths).toFixed(0)} to ${Math.max(...widths).toFixed(0)} m wide at its narrowest between the shore and the highway's bed`);
  });

  it("writes the table of the seeds and the pictures when asked", () => {
    const dir = process.env.TOWN_ZONES_DIR;
    const rows: string[] = [
      "| seed | downtown bank | fallback | quay m | rows (2 / 1 + across) | cross streets | terminal berth m | yard ha | depth off berth m | mill (x) | pond (x) | pond in taper | cove strip m | cove terminal |",
      "|---|---|---|---|---|---|---|---|---|---|---|---|---|---|",
    ];
    for (const seed of ALL_SEEDS) {
      const { zones: z } = realZones(seed);
      const { zones: c } = realZones(seed, "cove");
      const dt = z.downtown;
      const seg = dt.segments[0]!;
      const mz = z.zones.find((q) => q.id === z.mill?.zone);
      const strip = z.coves.find((s) => s.bank === z.industrialBank)!;
      rows.push(
        `| ${seed} | ${z.downtownBank === 1 ? "N" : "S"} | ${z.fallback} | ${Math.round(dt.length)} | ${dt.rows.two} / ${dt.rows.oneAndAcross} | ${seg.cross.length} | ${Math.round(z.terminal.berth.length)} | ${(z.terminal.yard.area / 10000).toFixed(2)} | ${z.terminal.waterDepth?.toFixed(1)} | ${mz === undefined ? "none" : `${mz.x0} to ${mz.x1}`} | ${z.mill === null ? "none" : `${z.mill.pondX0} to ${z.mill.pondX1}`} | ${z.mill?.inTaper === true ? "yes" : "no"} | ${strip.width.toFixed(0)} | ${c.terminal.valid ? "fits" : "no"} |`,
      );
      if (dir !== undefined && (seed === 20261121 || seed === 2234311469 || (seed >= 1 && seed <= 12))) PICTURES.push({ name: `seed-${seed}`, svg: zonesSvg(realZones(seed).site, z, { title: `seed ${seed}` }) });
      if (dir !== undefined && seed === 20261121) PICTURES.push({ name: `seed-${seed}-cove`, svg: zonesSvg(realZones(seed, "cove").site, c, { title: `seed ${seed}, terminal on the cove` }) });
    }
    if (dir !== undefined) {
      mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, "table.md"), rows.join("\n") + "\n\n" + TABLE.join("\n") + "\n");
    }
    expect(rows.length).toBe(ALL_SEEDS.length + 2);
  });
});

describe("the zones on the synthetic estuary and its fallbacks", () => {
  for (const seed of ESTUARY_SEEDS) {
    for (const which of CASES) {
      const site = estuaryFor(seed, which);
      it(`hold (seed ${seed}, ${which})`, () => {
        const zr = estuaryZones(site, { ...PLAIN, mill: { fate: "closed" } });
        expect(zoneProblems(site, zr)).toEqual([]);
        expect(zr.downtown.fits, zr.downtown.problems.join("; ")).toBe(true);
        // Where the road's bank cannot hold the yard the terminal goes to the cove, if the cove strip can take it (on some synthetic coasts it cannot, and the record says so).
        const coveFits = which === "roadNear" && estuaryZones(site, { ...PLAIN, mill: { fate: "closed" } }, { terminal: "cove" }).terminal.valid;
        if (which !== "roadNear" || coveFits) expect(zr.terminal.valid, zr.terminal.problems.join("; ")).toBe(true);
        else expect(zr.terminal.valid).toBe(false);
        const road = site.estuary!.road.side;
        if (which === "default") {
          expect(zr.fallback).toBe("none");
          expect(zr.downtownBank).toBe(road);
          expect(zr.mirrored).toBe(false);
          expect(zr.quaySegments).toBe(1);
          expect(recordProblems(site, zr, { ...PLAIN, mill: { fate: "closed" } })).toEqual([]);
        }
        if (which === "roadShort") {
          // The road's run is under 380 m: the downtown takes the other bank and the zones mirror.
          expect(zr.fallback).toBe("bank");
          expect(zr.mirrored).toBe(true);
          expect(zr.downtownBank).toBe(-road);
          expect(zr.industrialBank).toBe(road);
          expect(zr.downtown.back).toBe("street");
          expect(zr.runs.road).toBeLessThan(WATERFRONT.SHORT_RUN);
          expect(recordProblems(site, zr, { ...PLAIN, mill: { fate: "closed" } })).toEqual([]);
          // The road inland is the industrial bank's port road.
          expect(zr.portRoad.line.line).toBe("road");
        }
        if (which === "roadNear") {
          // The road is within 90 m of the water's edge: the downtown takes the other bank; the road's bank cannot hold the terminal's yard, so the terminal is on the cove.
          expect(zr.fallback).toBe("bank");
          expect(zr.mirrored).toBe(true);
          expect(zr.roadOffset).toBeLessThan(WATERFRONT.ROAD_NEAR);
          expect(zr.downtownBank).toBe(-road);
          expect(zr.terminal.option).toBe(coveFits ? "cove" : "estuary");
          if (coveFits) expect(recordProblems(site, zr, { ...PLAIN, mill: { fate: "closed" } })).toEqual([]);
          else expect(recordProblems(site, zr, { ...PLAIN, mill: { fate: "closed" } }).filter((p) => !/terminal|yard|berth/.test(p))).toEqual([]);
        }
        if (which === "bothShort") {
          // Both runs are under 380 m: the downtown's quay is two segments, a chord into the funnel and the run, on the road's bank.
          expect(zr.fallback).toBe("quay");
          expect(zr.mirrored).toBe(false);
          expect(zr.downtownBank).toBe(road);
          expect(zr.quaySegments).toBe(2);
          expect(zr.downtown.segments.length).toBe(2);
          expect(zr.runs.road).toBeLessThan(WATERFRONT.SHORT_RUN);
          expect(zr.runs.other).toBeLessThan(WATERFRONT.SHORT_RUN);
          expect(recordProblems(site, zr, { ...PLAIN, mill: { fate: "closed" } })).toEqual([]);
        }
        if (process.env.TOWN_ZONES_DIR !== undefined && seed === 7) PICTURES.push({ name: `synthetic-${which}`, svg: zonesSvg(site, zr, { title: `synthetic estuary, ${which}` }) });
      });
    }
  }

  it("keeps the same fallback each time, as plain data", () => {
    const site = estuaryFor(7, "bothShort");
    expect(JSON.stringify(estuaryZones(site, PLAIN))).toBe(JSON.stringify(estuaryZones(site, PLAIN)));
  });

  it("writes the synthetic pictures when asked", () => {
    const dir = process.env.TOWN_ZONES_DIR;
    if (dir === undefined) return;
    mkdirSync(dir, { recursive: true });
    for (const p of PICTURES) writeFileSync(join(dir, `${p.name}.svg`), p.svg);
    expect(PICTURES.length).toBeGreaterThan(0);
  });
});
