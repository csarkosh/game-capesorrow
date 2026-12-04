/**
 * The hit on each of the creature's seven visits and the snaps of its joints: two hits from the finale's own instruments, smaller and each
 * visit its own (`VISIT_HIT` chooses one): F the finale's shape in little (a bright swell through the view's turn, cut to a short silence,
 * then the beat: the crack, a high layer and a falling shriek), and G no warning (the crack, a burst of the roar and the shriek at once);
 * neither the finale's own sound. Each beat struck at once and out of the way of her reaction after the shriek's first 0.3 s, played
 * louder at each visit; the swell under the beat; the snaps under the visit's hit; nothing played before its samples are whole; and the
 * line still under way cut by the hit.
 */
import { afterEach, describe, expect, it } from "vitest";
import { COLD_MIX, RATTLE_GAIN, RATTLE_SUM, snapDb, visitHitDb } from "../../src/game/coldOpen/coldMix.js";
import { VISIT_HIT, VISIT_HITS, VISIT_SWELLS, VISITS_HIT, renderWork, visitHitLead } from "../../src/game/coldOpen/coldRenders.js";
import { RATTLES_A_SPAN, RATTLE_SPAN, TICK } from "../../src/game/coldOpen/twitch.js";
import { coldSound, type ColdJob } from "../../src/game/coldOpen/coldSound.js";
import { VISITS as TIMETABLE } from "../../src/game/coldOpen/visits.js";
import { useSliceClock } from "../../src/game/coldOpen/renderSlices.js";
import { whole, type Stereo } from "../../src/game/coldOpen/sound/dsp.js";
import { beatWork } from "../../src/game/coldOpen/sound/beat.js";
import { hitFBeat, hitFSwell, renderHitF, renderHitFSwell } from "../../src/game/coldOpen/sound/hitF.js";
import { hitGBeat, renderHitG } from "../../src/game/coldOpen/sound/hitG.js";
import { SHRIEK_HZ } from "../../src/game/coldOpen/sound/shriek.js";
import { SNAP_VARIANTS, SNAP_WET, renderSnap } from "../../src/game/coldOpen/sound/snap.js";
import { createCues } from "../../src/game/driveIn/cues.js";
import { buildLines, type ManifestEntry } from "../../src/game/driveIn/lines.js";
import { HER_LINES } from "../../src/game/coldOpen/herLines.js";
import { bandShare, db, envelope, peakOf, spectrumOf, type Samples } from "./sound/measure.js";
import { SceneContext, sceneHost, type FakeBuffer, type SceneNode } from "./sceneAudio.js";

type Which = "F" | "G";
const HITS: readonly { name: Which; render: (visit: number, rate: number) => Stereo; plan: typeof hitFBeat }[] = [
  { name: "F", render: (v, r) => renderHitF(v, r), plan: hitFBeat },
  { name: "G", render: (v, r) => renderHitG(v, r), plan: hitGBeat },
];
const VISITS = [1, 2, 3, 4, 5, 6, 7];
/** Where her reaction may begin in the beat: after the shriek's first 0.3 s, and her file's quiet lead (at least 0.12 s). */
const HER_FROM = 0.42;

const cache = new Map<string, Stereo>();
const hit = (name: Which, visit: number, rate: number): Stereo => {
  const key = `${name} ${visit} ${rate}`;
  let s = cache.get(key);
  if (s === undefined) cache.set(key, (s = HITS.find((h) => h.name === name)!.render(visit, rate)));
  return s;
};

/** The largest magnitude of either ear over [from, to) samples. */
function peakIn(s: Samples, from: number, to: number): number {
  let p = 0;
  for (const ch of [s.left, s.right]) for (let i = from; i < Math.min(to, ch.length); i++) p = Math.max(p, Math.abs(ch[i] as number));
  return p;
}

/** Both ears' RMS in 20 ms windows. */
function windows(s: Samples): Float64Array {
  const l = envelope(s.left, s.sampleRate, 0.02), r = envelope(s.right, s.sampleRate, 0.02);
  return l.map((v, k) => Math.sqrt((v * v + (r[k] as number) ** 2) / 2));
}

/**
 * How far (semitones) a later stretch's sound is moved from an earlier's: the shift, in quarter semitones, that best lines up their log
 * spectra between `lo` and `hi` Hz (each at its own loudest, floored 50 dB under it).
 */
function shiftOf(s: Samples, a: readonly [number, number], b: readonly [number, number], lo: number, hi: number): number {
  const steps = 4;
  const logSpectrum = ([from, to]: readonly [number, number]): Float64Array => {
    const sp = spectrumOf([s.left, s.right], s.sampleRate, Math.round(from * s.sampleRate), Math.round(to * s.sampleRate));
    const out = new Float64Array(Math.floor(12 * steps * Math.log2(hi / lo)));
    for (let j = 0; j < out.length; j++) {
      const f0 = lo * Math.pow(2, j / (12 * steps)), f1 = lo * Math.pow(2, (j + 1) / (12 * steps));
      let p = 0;
      for (let k = Math.floor(f0 / sp.binHz); k <= Math.ceil(f1 / sp.binHz); k++) p = Math.max(p, sp.power[k] ?? 0);
      out[j] = 10 * Math.log10(p + 1e-30);
    }
    const top = Math.max(...out);
    return out.map((v) => Math.max(v - top, -50) + 50);
  };
  const x = logSpectrum(a), y = logSpectrum(b);
  let best = 0, most = Number.NEGATIVE_INFINITY;
  for (let shift = -24 * steps; shift <= 12 * steps; shift++) {
    let c = 0, m = 0;
    for (let j = 0; j < x.length; j++) {
      const k = j + shift;
      if (k < 0 || k >= y.length) continue;
      c += (x[j] as number) * (y[k] as number);
      m++;
    }
    if (c / Math.max(m, 1) > most) {
      most = c / Math.max(m, 1);
      best = shift;
    }
  }
  return best / steps;
}

/** A render's third-octave bands from 200 Hz to 10 kHz over [from, to) s (dB of its whole). */
function bandsOf(s: Samples, from: number, to: number): number[] {
  const sp = spectrumOf([s.left, s.right], s.sampleRate, Math.round(from * s.sampleRate), Math.round(to * s.sampleRate));
  const total = sp.power.reduce((sum, p, k) => (k > 0 ? sum + p : sum), 0);
  const out: number[] = [];
  for (let f = 200; f < 10_000; f *= Math.pow(2, 1 / 3)) {
    let p = 0;
    for (let k = Math.ceil(f / sp.binHz); k < (f * Math.pow(2, 1 / 3)) / sp.binHz; k++) p += sp.power[k] ?? 0;
    out.push(10 * Math.log10(p / total + 1e-12));
  }
  return out;
}

describe("the visits' hits, as instruments", () => {
  it("are two, F until one is chosen, each a beat for each of the seven visits; F with a swell before it, G with none", () => {
    expect(VISIT_HIT).toBe("F");
    expect(Object.keys(VISIT_HITS).sort()).toEqual(["F", "G"]);
    expect(VISITS_HIT).toBe(7);
    for (const { name } of HITS) for (const v of [1, 7]) expect(whole(VISIT_HITS[name](v, 8_000)).sampleRate).toBe(8_000);
    expect(VISIT_SWELLS.G).toBeNull();
    expect(whole(VISIT_SWELLS.F!(3, 8_000)).sampleRate).toBe(8_000);
  });

  it.each(HITS.map((h) => h.name))("hit %s: every visit's beat reaches 90 % of its peak within 10 ms, at either rate", (name) => {
    for (const v of VISITS) {
      for (const rate of [48_000, 44_100]) {
        const s = hit(name, v, rate);
        expect(peakIn(s, 0, Math.round(0.01 * rate)), `${name} ${v} ${rate}`).toBeGreaterThanOrEqual(0.9 * peakOf(s));
      }
    }
  });

  it.each(HITS.map((h) => h.name))(
    "hit %s: every visit's beat lasts under 1.2 s, is under a third of its peak once her reaction may begin (0.3 s of shriek and her lead), and 20 dB under its loudest in every 20 ms from 0.6 s",
    (name) => {
      for (const v of VISITS) {
        for (const rate of [48_000, 44_100]) {
          const s = hit(name, v, rate);
          expect(s.left.length / rate, `${name} ${v} ${rate}`).toBeLessThan(1.2);
          expect(peakIn(s, Math.round(HER_FROM * rate), s.left.length), `${name} ${v} ${rate}`).toBeLessThanOrEqual(peakOf(s) / 3);
          const w = windows(s);
          const top = Math.max(...w);
          for (let k = Math.ceil(0.6 / 0.02); k < w.length; k++) expect(db((w[k] as number) / top), `${name} ${v} ${rate} at ${(k * 0.02).toFixed(2)} s`).toBeLessThan(-20);
        }
      }
    },
  );

  it.each(HITS.map((h) => h.name))("hit %s: grows visit by visit (longer, and brighter or heavier), and no two visits alike", (name) => {
    const h = HITS.find((x) => x.name === name)!;
    const plans = VISITS.map((v) => h.plan(v));
    // Drawn the same every time.
    expect(VISITS.map((v) => h.plan(v))).toEqual(plans);
    for (let i = 1; i < 7; i++) expect(plans[i]!.length, `${name} ${i + 1}`).toBeGreaterThan(plans[i - 1]!.length + 0.02);
    const first = hit(name, 1, 48_000), last = hit(name, 7, 48_000);
    const top = (s: Samples): number => bandShare(spectrumOf([s.left, s.right], s.sampleRate, 0, Math.round(0.3 * s.sampleRate)), 4000, 20_000);
    const low = (s: Samples): number => bandShare(spectrumOf([s.left, s.right], s.sampleRate, 0, Math.round(0.3 * s.sampleRate)), 20, 250);
    if (name === "F") expect(top(last)).toBeGreaterThan(1.2 * top(first));
    else expect(low(last)).toBeGreaterThan(1.2 * low(first));
    const bands = VISITS.map((v) => bandsOf(hit(name, v, 48_000), 0, 0.3));
    for (let i = 0; i < 7; i++) {
      for (let j = i + 1; j < 7; j++) {
        // Each its own shriek, a semitone apart or more.
        expect(Math.abs(plans[i]!.shriek.semitones - plans[j]!.shriek.semitones), `${name} ${i + 1}/${j + 1}`).toBeGreaterThanOrEqual(1);
        const apart = bands[i]!.reduce((sum, x, k) => sum + Math.abs(x - bands[j]![k]!), 0) / bands[i]!.length;
        expect(apart, `${name} ${i + 1}/${j + 1}`).toBeGreaterThan(0.75);
      }
    }
  });

  it.each(HITS.map((h) => h.name))("hit %s: its shriek falls as it goes (a clean shriek of each plan heard to fall as planned, within a semitone), never at the finale's pitch", (name) => {
    const h = HITS.find((x) => x.name === name)!;
    for (const v of VISITS) {
      const plan = h.plan(v);
      // Not the finale's: its cluster a semitone and more off the finale's, and never a second long as the finale's layers are.
      expect(Math.abs(plan.shriek.semitones), `${name} ${v}`).toBeGreaterThanOrEqual(1);
      expect(Math.abs(plan.length - 1), `${name} ${v}`).toBeGreaterThan(0.02);
      expect(plan.shriek.fall, `${name} ${v}`).toBeGreaterThanOrEqual(0.5);
      // Its lowest tone alone, nothing else of the beat: from before its fall to well into it.
      const clean = { ...plan, crack: 0, air: 0, roar: 0, slam: 0, shriek: { ...plan.shriek, count: 1 } };
      const tone = SHRIEK_HZ[0]! * Math.pow(2, plan.shriek.semitones / 12);
      const from = plan.shriek.hold;
      const planned = -12 * plan.shriek.fall * (1 - Math.exp(-0.32 / plan.shriek.fallTime));
      for (const rate of [48_000, 44_100]) {
        const s = whole(beatWork(clean, rate));
        const heard = shiftOf(s, [0.012, from], [from + 0.28, from + 0.36], tone / 2.5, tone * 5);
        expect(Math.abs(heard - planned), `${name} ${v} ${rate}: heard ${heard}, planned ${planned}`).toBeLessThanOrEqual(1);
      }
    }
  });

  it("F's swell: rising through the turn to its loudest at its end, cut dead, then a silence of 120 to 200 ms to the beat: the lead the turn's length", () => {
    for (const v of VISITS) {
      const turn = TIMETABLE[v - 1]!.turn;
      const plan = hitFSwell(v, turn);
      expect(plan.silence, `${v}`).toBeGreaterThanOrEqual(0.12);
      expect(plan.silence, `${v}`).toBeLessThanOrEqual(0.2);
      expect(plan.length + plan.silence, `${v}`).toBeCloseTo(turn, 9);
      expect(visitHitLead(v)).toBeCloseTo(VISIT_HIT === "F" ? turn : 0, 9);
      for (const rate of [48_000, 44_100]) {
        const s = renderHitFSwell(v, turn, rate);
        expect(Math.abs(s.left.length / rate - plan.length), `${v} ${rate}`).toBeLessThan(0.001);
        const w = windows(s);
        const top = Math.max(...w);
        // Rising: its last full window its loudest, its first a long way under; cut, not faded: its last 2 ms near its loudest.
        expect(w.at(-1), `${v} ${rate}`).toBe(top);
        expect(db((w[0] as number) / top), `${v} ${rate}`).toBeLessThan(-20);
        const end = s.left.length;
        expect(peakIn(s, end - Math.round(0.003 * rate), end - Math.round(0.001 * rate)), `${v} ${rate}`).toBeGreaterThan(0.3 * peakOf(s));
        expect(s.left[end - 1]).toBe(0);
        expect(s.right[end - 1]).toBe(0);
      }
    }
    // The silences differ, visit by visit.
    expect(new Set(VISITS.map((v) => hitFSwell(v, TIMETABLE[v - 1]!.turn).silence)).size).toBe(7);
  });
});

describe("the joints' snaps, as an instrument", () => {
  it("are dry snaps and one wet creak, each struck at once, short, the same in both ears (it is placed by the scene)", () => {
    expect(SNAP_VARIANTS).toBeGreaterThanOrEqual(3);
    expect(SNAP_WET).toBe(SNAP_VARIANTS - 1);
    for (let v = 0; v < SNAP_VARIANTS; v++) {
      for (const rate of [48_000, 44_100]) {
        const s = renderSnap(v, rate);
        expect(s.left).toEqual(s.right);
        expect(peakIn(s, 0, Math.round(0.01 * rate)), `${v} ${rate}`).toBeGreaterThanOrEqual(0.9 * peakOf(s));
        // Dry ones under 0.2 s; the wet creak under half a second.
        expect(s.left.length / rate, `${v}`).toBeLessThan(v === SNAP_WET ? 0.5 : 0.2);
      }
    }
  });
});

describe("the visits' hits and the snaps, played", () => {
  afterEach(() => useSliceClock(null));

  /** Visit `n`'s swell and hit rendered, as the queue does. */
  const prepareVisit = (api: ReturnType<typeof coldSound>["api"], n: number): void => {
    while (api.coldPrepare(`visitSwell${n}` as ColdJob) === "again");
    while (api.coldPrepare(`visitHit${n}` as ColdJob) === "again");
  };
  /** The scene's sound on a fake bus with every job rendered (or none). */
  function rig(prepare = true) {
    const bus = sceneHost(new SceneContext());
    const s = coldSound();
    s.side.unlocked(bus.host);
    s.api.coldStart();
    if (prepare) for (let n = 1; n <= 7; n++) prepareVisit(s.api, n);
    if (prepare) while (s.api.coldPrepare("snap") === "again");
    return { ...bus, api: s.api };
  }
  const oneShots = (ctx: SceneContext): SceneNode[] => ctx.nodesOf("source").filter((n) => !n.loop);
  /** The peak it is played at (dBFS at full volume): its gain times its buffer's peak. */
  const playedDb = (src: SceneNode): number => {
    const buf = src.buffer as unknown as FakeBuffer;
    let p = 0;
    for (const ch of buf.channels) for (const v of ch) p = Math.max(p, Math.abs(v));
    let gain = 1;
    for (const o of src.outputs) if (o.kind === "gain") gain = (o as SceneNode).gain.value;
    return db(gain * p);
  };
  /**
   * The peak a placed sound reaches in its louder ear (dBFS at full volume), followed through the graph: its gain, the mono gain before its
   * panner (the pan law's) and the panner's equal-power law for a mono sound at its pan (cos and sin of a quarter turn across).
   */
  const earDb = (src: SceneNode): number => {
    const level = [...src.outputs].find((o) => o.kind === "gain") as SceneNode;
    const down = [...level.outputs].find((o) => o.kind === "gain") as SceneNode;
    const pan = [...down.outputs].find((o) => o.kind === "panner") as SceneNode;
    const a = ((pan.pan.value + 1) * Math.PI) / 4;
    return playedDb(src) + db(down.gain.value) + db(Math.max(Math.cos(a), Math.sin(a)));
  };

  it("plays the hit at -14 dBFS peak at the first visit, 1.5 dB louder each visit, to -5 at the seventh (within half a dB)", () => {
    expect([1, 2, 3, 4, 5, 6, 7].map((n) => visitHitDb(n, { ...COLD_MIX }))).toEqual([-14, -12.5, -11, -9.5, -8, -6.5, -5]);
    for (let n = 1; n <= 7; n++) {
      const { ctx, api } = rig();
      ctx.now = 3 + n;
      api.coldVisitHit(n);
      const played = oneShots(ctx);
      expect(played.length, `visit ${n}`).toBe(1);
      expect(played[0]!.startedAt).toBe(ctx.now);
      expect(Math.abs(playedDb(played[0]!) - (-14 + 1.5 * (n - 1))), `visit ${n}`).toBeLessThanOrEqual(0.5);
    }
  });

  it("plays visit n's swell from now, its peak the mix's `visitSwellUnder` under the visit's beat; the beat takes a swell still sounding away within 10 ms", () => {
    expect(COLD_MIX.visitSwellUnder).toBeLessThanOrEqual(-3);
    for (const n of [1, 4, 7]) {
      const { ctx, api } = rig();
      ctx.now = 5;
      api.coldVisitSwell(n);
      const swell = oneShots(ctx);
      expect(swell.length, `visit ${n}`).toBe(1);
      expect(swell[0]!.startedAt).toBe(5);
      expect(Math.abs(playedDb(swell[0]!) - (visitHitDb(n, COLD_MIX) + COLD_MIX.visitSwellUnder)), `visit ${n}`).toBeLessThanOrEqual(0.5);
      // A beat that comes while it still sounds (no turn, or a late swell): the swell gone by 10 ms after it.
      ctx.now = 5.05;
      api.coldVisitHit(n);
      expect(swell[0]!.stoppedAt, `visit ${n}`).not.toBeNull();
      expect(swell[0]!.stoppedAt as number, `visit ${n}`).toBeLessThanOrEqual(5.05 + 0.01);
    }
    // Each visit its own swell.
    const { ctx, api } = rig();
    const buffers: unknown[] = [];
    for (let n = 1; n <= 7; n++) {
      api.coldVisitSwell(n);
      buffers.push(oneShots(ctx).at(-1)!.buffer);
    }
    expect(new Set(buffers).size).toBe(7);
  });

  it("plays no swell before its samples are whole (skipped, never late), none after the catch or the end", () => {
    const { ctx, api } = rig(false);
    api.coldVisitSwell(1);
    expect(oneShots(ctx)).toEqual([]);
    for (let n = 1; n <= 7; n++) prepareVisit(api, n);
    expect(oneShots(ctx)).toEqual([]);
    api.coldBeat({ kind: "catch" } as never);
    api.coldVisitSwell(2);
    expect(oneShots(ctx)).toEqual([]);
    const other = rig();
    other.api.coldEnd();
    other.api.coldVisitSwell(3);
    expect(oneShots(other.ctx)).toEqual([]);
  });

  it("plays each visit its own variant of the chosen hit, and says how much of each is left from a time into it", () => {
    const { ctx, api } = rig();
    const buffers: unknown[] = [];
    for (let n = 1; n <= 7; n++) {
      api.coldVisitHit(n);
      buffers.push(oneShots(ctx).at(-1)!.buffer);
    }
    expect(new Set(buffers).size).toBe(7);
    // Visit n's own render, read from `seconds` on: the same as measured on that render.
    for (const n of [1, 4, 7]) {
      const s = VISIT_HITS[VISIT_HIT](n, 8_000);
      const r = whole(s);
      const share = peakIn(r, Math.floor(0.12 * 8_000), r.left.length) / peakOf(r);
      expect(api.coldHitAfter(0.12, n), `visit ${n}`).toBeCloseTo(share, 6);
    }
    expect(api.coldHitAfter(0.12, 2)).not.toBeCloseTo(api.coldHitAfter(0.12, 5), 6);
  });

  it("plays a dry snap of the rattle 18 dB under the visit's hit at its loudest in either ear, once placed where it is asked; less as asked", () => {
    expect(snapDb(4, { ...COLD_MIX })).toBe(visitHitDb(4, { ...COLD_MIX }) - 18);
    const { ctx, api } = rig();
    api.coldVisitHit(4);
    const before = oneShots(ctx).length;
    // The dry snaps, each in its turn, and never the wet creak: a rattle is dry.
    const dry = SNAP_WET;
    for (let k = 0; k < 3 * dry; k++) api.coldSnap(1, -0.5);
    const snaps = oneShots(ctx).slice(before);
    expect(snaps.length).toBe(3 * dry);
    expect(new Set(snaps.map((s) => s.buffer)).size).toBe(dry);
    for (let k = 0; k < snaps.length; k++) expect(snaps[k]!.buffer).toBe(snaps[k % dry]!.buffer);
    // Every one short, as the dry snaps are (the creak is 0.38 s).
    for (const s of snaps) {
      const b = s.buffer as unknown as FakeBuffer;
      expect(b.length / b.sampleRate).toBeLessThan(0.2);
    }
    for (const s of snaps) expect(Math.abs(earDb(s) - (visitHitDb(4, { ...COLD_MIX }) - 18))).toBeLessThanOrEqual(0.5);
    const panners = ctx.nodesOf("panner").filter((p) => snaps.some((s) => [...s.outputs].some((g) => [...g.outputs].some((m) => m.outputs.has(p)))));
    expect(panners.map((p) => p.pan.value)).toEqual(snaps.map(() => -0.5));
    // Wherever it is placed, the middle and either side: 18 dB under the hit in the louder ear, never over.
    for (const pan of [-1, -0.5, 0, 0.3, 1]) {
      api.coldSnap(1, pan);
      const at = earDb(oneShots(ctx).at(-1)!);
      expect(Math.abs(at - (visitHitDb(4, { ...COLD_MIX }) - 18)), `pan ${pan}`).toBeLessThanOrEqual(0.5);
      expect(at, `pan ${pan}`).toBeLessThanOrEqual(visitHitDb(4, { ...COLD_MIX }) - 18 + 1e-9);
    }
    // At a share of its loudest: that much less.
    api.coldSnap(0.5, 0.25);
    const half = oneShots(ctx).at(-1)!;
    expect(Math.abs(earDb(half) - (visitHitDb(4, { ...COLD_MIX }) - 18 + db(0.5)))).toBeLessThanOrEqual(0.5);
  });

  it("plays a rattle's snap at its own time a short way ahead, when asked, and at once when not", () => {
    const { ctx, api } = rig();
    api.coldVisitHit(7);
    api.coldSnap(1, 0.2, 0.021);
    expect(oneShots(ctx).at(-1)!.startedAt).toBeCloseTo(ctx.now + 0.021, 12);
    api.coldSnap(1, 0.2);
    expect(oneShots(ctx).at(-1)!.startedAt).toBe(ctx.now);
    api.coldSnap(1, 0.2, -0.5);
    expect(oneShots(ctx).at(-1)!.startedAt).toBe(ctx.now);
  });

  it("renders only the dry snaps the rattle plays: the snaps' job holds no wet creak", () => {
    const out = whole(renderWork({ kind: "scene", job: "snap" }, 8_000));
    expect(out).toHaveLength(SNAP_WET);
    for (let v = 0; v < SNAP_WET; v++) expect(out[v]).toEqual(renderSnap(v, 8_000));
  });

  it("reserves, for the rattle at its loudest, what its dry snaps can sum to with at most 3 struck in any 33 ms, each about 9.5 dB under a snap", () => {
    expect(20 * Math.log10(RATTLE_GAIN)).toBeCloseTo(-9.54, 2);
    expect(RATTLES_A_SPAN * RATTLE_GAIN).toBeLessThanOrEqual(1 + 1e-12);
    // Each snap's loudest in each 33 ms after its strike, of its own peak, the worst of the three.
    const rate = 48_000;
    const span = (RATTLE_SPAN * TICK * rate);
    const worst: number[] = [];
    for (let v = 0; v < SNAP_WET; v++) {
      const s = renderSnap(v, rate);
      let peak = 0;
      for (const ch of [s.left, s.right]) for (const x of ch) peak = Math.max(peak, Math.abs(x));
      for (let k = 0; k * span < s.left.length; k++) {
        let m = 0;
        for (const ch of [s.left, s.right]) for (let i = Math.floor(k * span); i < Math.min(ch.length, Math.ceil((k + 1) * span) + 1); i++) m = Math.max(m, Math.abs(ch[i]!));
        worst[k] = Math.max(worst[k] ?? 0, m / peak);
      }
    }
    // At any moment, at most 3 struck within the last 33 ms, 3 more within the 33 ms before, and so on, each at the rattle's gain.
    const sum = RATTLES_A_SPAN * RATTLE_GAIN * worst.reduce((a, b) => a + b, 0);
    expect(RATTLE_SUM).toBeGreaterThanOrEqual(sum);
    expect(RATTLE_SUM).toBeLessThan(sum + 0.1);
  });

  it("plays no hit before its samples are whole: one asked before is skipped, never played late", () => {
    const { ctx, api } = rig(false);
    api.coldVisitHit(1);
    api.coldSnap(1, 0);
    expect(oneShots(ctx)).toEqual([]);
    for (let n = 1; n <= 7; n++) prepareVisit(api, n);
    while (api.coldPrepare("snap") === "again");
    ctx.now += 1;
    expect(oneShots(ctx)).toEqual([]);
    api.coldVisitHit(2);
    expect(oneShots(ctx).length).toBe(1);
    expect(oneShots(ctx)[0]!.startedAt).toBe(ctx.now);
  });

  it("plays nothing after the catch or the scene's end", () => {
    const { ctx, api } = rig();
    api.coldBeat({ kind: "catch" } as never);
    api.coldVisitHit(7);
    api.coldSnap(1, 0);
    expect(oneShots(ctx)).toEqual([]);
    const other = rig();
    other.api.coldEnd();
    other.api.coldVisitHit(3);
    expect(oneShots(other.ctx)).toEqual([]);
  });

  it("a hit cuts the line under way within 30 ms: her voice stopped as the hit starts, and not spoken again", () => {
    const { ctx, api } = rig();
    // Her lines on a voice stand-in that is the engine's: a source started on `speak`, stopped at once on `cutSpeech`.
    const manifest: ManifestEntry[] = HER_LINES.map((l, i) => ({ file: l.file, id: `her.0${i + 1}`, seconds: 3, lead: 0.1, tail: 0.1, sha256: "", paragraphEnds: false }));
    const lines = buildLines(manifest, HER_LINES.map((l) => l.caption));
    const voices: SceneNode[] = [];
    const cues = createCues(lines, {
      speak: () => {
        const src = ctx.createBufferSource();
        src.start();
        voices.push(src);
      },
      cut: () => {
        const v = voices.at(-1);
        if (v !== undefined && v.stoppedAt === null) v.stop();
      },
      caption: () => undefined,
    });
    // A line under way, a second into it.
    const line = lines[5]!;
    while (cues.time() < line.at + 1) {
      cues.step(1 / 60);
      ctx.now += 1 / 60;
    }
    const speaking = voices.at(-1)!;
    expect(speaking.stoppedAt).toBeNull();
    // The hit: the line cut, the hit played.
    cues.cutLine();
    api.coldVisitHit(6);
    const struck = oneShots(ctx).find((s) => !voices.includes(s))!;
    expect(speaking.stoppedAt).not.toBeNull();
    expect(Math.abs((speaking.stoppedAt as number) - (struck.startedAt as number))).toBeLessThanOrEqual(0.03);
    // A pause and play after it speak nothing again.
    const spoken = voices.length;
    cues.pause();
    cues.resume();
    expect(voices.length).toBe(spoken);
  });
});
