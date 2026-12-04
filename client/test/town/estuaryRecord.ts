/**
 * The estuary record's invariants as a function of any site that carries one (the synthetic estuary's and the engine's real one): a list of what is wrong with it, empty
 * when it holds. The conventions are G1's: x0 is the narrows, stations every 16 m to the head of tide plus 200 m, north is +z with the south lines decreasing, a straight run is
 * the longest stretch of waterline stations within a 4 m band. What only the synthetic estuary promises (its exact span, its bank's width, the bridge's water equal to the first
 * station's) is left to its own tests.
 */
import { straightRunOf } from "../../src/sim/town/shore.js";
import type { TownSite } from "../../src/sim/town/site.js";

/**
 * `onlyOnRun`: the road inland's place against the bank is held only along its own bank's straight run (a synthetic estuary draws it behind the bank at every station; the engine's road runs close to the water in the
 * funnel and the taper, and may stand off the flats there).
 */
export function recordProblems(site: TownSite, options: { readonly onlyOnRun?: boolean } = {}): string[] {
  const out: string[] = [];
  const e = site.estuary;
  if (e === undefined) return ["no estuary on the site"];
  const n = e.waterN.length;
  const xs = Array.from({ length: n }, (_, i) => e.x0 + i * e.step);
  const say = (ok: boolean, what: string): void => {
    if (!ok && out.length < 24) out.push(what);
  };
  say(e.step === 16, `step ${e.step}`);
  say(e.x0 === e.narrowsX, "x0 is not the narrows");
  say(e.narrowsX < e.taperX && e.taperX < e.headX, "narrows < taper < head");
  say(xs[n - 1]! + e.step > e.headX + 200 && xs[n - 1]! <= e.headX + 200, "the last station is not the head plus 200 m");
  for (const [name, a] of [["waterN", e.waterN], ["waterS", e.waterS], ["topN", e.topN], ["topS", e.topS], ["footN", e.footN], ["footS", e.footS], ["road.z", e.road.z], ["road.grade", e.road.grade]] as const) {
    say(a.length === n, `${name} has ${a.length} stations of ${n}`);
    say(a.every((v) => Number.isFinite(v)), `${name} is not finite`);
  }
  for (let i = 0; i < n; i++) {
    say(e.waterN[i]! > e.axisZ && e.topN[i]! > e.waterN[i]! && e.footN[i]! > e.topN[i]!, `north lines out of order at station ${i}`);
    say(e.waterS[i]! < e.axisZ && e.topS[i]! < e.waterS[i]! && e.footS[i]! < e.topS[i]!, `south lines out of order at station ${i}`);
  }
  for (const [bank, run, water] of [[1, e.straight.N, e.waterN], [-1, e.straight.S, e.waterS]] as const) {
    say(straightRunOf(site, bank) === run, `straightRunOf(${bank}) is not the record's run`);
    say(run.x0 >= e.x0 && run.x1 <= xs[n - 1]! && run.x1 > run.x0, `run ${bank} outside the stations`);
    let lo = Infinity;
    let hi = -Infinity;
    let inside = 0;
    for (let i = 0; i < n; i++) {
      if (xs[i]! < run.x0 || xs[i]! > run.x1) continue;
      inside++;
      lo = Math.min(lo, water[i]!);
      hi = Math.max(hi, water[i]!);
      say(Math.abs(water[i]! - run.z) <= 2.0001, `run ${bank}: station ${i} is ${Math.abs(water[i]! - run.z).toFixed(2)} m off its line`);
    }
    say(inside === (run.x1 - run.x0) / e.step + 1, `run ${bank} is not whole stations`);
    // Longest: neither neighbouring station can join it within the band.
    for (const nb of [run.x0 - e.step, run.x1 + e.step]) {
      const i = Math.round((nb - e.x0) / e.step);
      if (i < 0 || i >= n) continue;
      say(Math.max(hi, water[i]!) - Math.min(lo, water[i]!) > 4, `run ${bank} could take station ${i}`);
    }
  }
  const b = e.bridge;
  say(b.zA < -b.waterHalf && b.zB > b.waterHalf && b.zA < e.axisZ && b.zB > e.axisZ, "the bridge does not span the water");
  say(Math.abs(b.xA - e.narrowsX) < 60 && Math.abs(b.xB - e.narrowsX) < 60, "the bridge's ends are not at the narrows");
  say(b.deck === 9, `deck ${b.deck}`);
  say(b.channelHalf === e.channel.half && e.channel.half === 75, `channel ${b.channelHalf} / ${e.channel.half}`);
  const r = e.road;
  say(r.side === 1 || r.side === -1, "road side");
  say(r.startZ === (r.side === 1 ? b.zB : b.zA), "the road does not start at the bridge's end on its bank");
  for (let i = 0; i < n; i++) {
    const s = r.side;
    const edge = s === 1 ? e.waterN[i]! : -e.waterS[i]!;
    const top = s === 1 ? e.topN[i]! : -e.topS[i]!;
    const foot = s === 1 ? e.footN[i]! : -e.footS[i]!;
    const run = s === 1 ? e.straight.N : e.straight.S;
    if (options.onlyOnRun === true && !(xs[i]! >= run.x0 && xs[i]! <= run.x1)) continue;
    say(r.z[i]! * s > edge + 20, `the road is ${(r.z[i]! * s - edge).toFixed(1)} m behind the water's edge at station ${i}`);
    say(r.z[i]! * s > top && r.z[i]! * s < foot, `the road is off the flats at station ${i}`);
  }
  say(Math.abs(r.grade[0]! - b.deck) < 0.5, `the road's grade starts at ${r.grade[0]}, the deck at ${b.deck}`);
  say(r.grade[n - 1]! < b.deck && r.grade[n - 1]! > 2, "the road's grade does not settle under the deck");
  return out;
}
