/**
 * The hit on each of the creature's seven visits and the snaps of its joints: two hits from the title card's screeching strings' family
 * (`VISIT_HIT` chooses one), D a high glassy screech that climbs and E a lower grinding screech that falls, each visit its own variant and
 * none the title's own sound; each struck at once and out of the way of her line after it, played louder at each visit; the snaps under
 * the visit's hit; nothing played before its samples are whole; and the line still under way cut by the hit.
 */
import { afterEach, describe, expect, it } from "vitest";
import { COLD_MIX, snapDb, visitHitDb } from "../../src/game/coldOpen/coldMix.js";
import { VISIT_HIT, VISIT_HITS, VISITS_HIT } from "../../src/game/coldOpen/coldRenders.js";
import { coldSound } from "../../src/game/coldOpen/coldSound.js";
import { useSliceClock } from "../../src/game/coldOpen/renderSlices.js";
import { whole, type Stereo } from "../../src/game/coldOpen/sound/dsp.js";
import { hitDScreech, renderHitD } from "../../src/game/coldOpen/sound/hitD.js";
import { screechWork } from "../../src/game/coldOpen/sound/screech.js";
import { hitEScreech, renderHitE } from "../../src/game/coldOpen/sound/hitE.js";
import { HIGH_HZ, LOW_HZ } from "../../src/game/coldOpen/sound/strings.js";
import { SNAP_VARIANTS, SNAP_WET, renderSnap } from "../../src/game/coldOpen/sound/snap.js";
import { createCues } from "../../src/game/driveIn/cues.js";
import { buildLines, type ManifestEntry } from "../../src/game/driveIn/lines.js";
import { HER_LINES } from "../../src/game/coldOpen/herLines.js";
import { centroidOf, db, envelope, peakOf, spectrumOf, type Samples } from "./sound/measure.js";
import { SceneContext, sceneHost, type FakeBuffer, type SceneNode } from "./sceneAudio.js";

type Which = "D" | "E";
const HITS: readonly { name: Which; render: (visit: number, rate: number) => Stereo; plan: typeof hitDScreech }[] = [
  { name: "D", render: (v, r) => renderHitD(v, r), plan: hitDScreech },
  { name: "E", render: (v, r) => renderHitE(v, r), plan: hitEScreech },
];
const VISITS = [1, 2, 3, 4, 5, 6, 7];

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

/** The power-weighted centroid (Hz) of a stretch over `lo` Hz. */
function centroidOver(s: Samples, from: number, to: number, lo: number): number {
  const sp = spectrumOf([s.left, s.right], s.sampleRate, Math.round(from * s.sampleRate), Math.round(to * s.sampleRate));
  return centroidOf({ power: sp.power.map((v, k) => (k * sp.binHz >= lo ? v : 0)), binHz: sp.binHz });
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
  for (let shift = -12 * steps; shift <= 12 * steps; shift++) {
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

describe("the visits' hits, as instruments", () => {
  it("are two, D until one is chosen, each a render for each of the seven visits at a rate", () => {
    expect(VISIT_HIT).toBe("D");
    expect(Object.keys(VISIT_HITS).sort()).toEqual(["D", "E"]);
    expect(VISITS_HIT).toBe(7);
    for (const { name } of HITS) for (const v of [1, 7]) expect(whole(VISIT_HITS[name](v, 8_000)).sampleRate).toBe(8_000);
  });

  it.each(HITS.map((h) => h.name))("hit %s: every visit reaches 90 % of its peak within 10 ms, at either rate", (name) => {
    for (const v of VISITS) {
      for (const rate of [48_000, 44_100]) {
        const s = hit(name, v, rate);
        expect(peakIn(s, 0, Math.round(0.01 * rate)), `${name} ${v} ${rate}`).toBeGreaterThanOrEqual(0.9 * peakOf(s));
      }
    }
  });

  it.each(HITS.map((h) => h.name))(
    "hit %s: every visit lasts under 1.2 s, gives her reaction room from 0.12 s (at most half its peak), and is out of her way after half a second (every 20 ms 20 dB under its loudest)",
    (name) => {
      for (const v of VISITS) {
        for (const rate of [48_000, 44_100]) {
          const s = hit(name, v, rate);
          expect(s.left.length / rate, `${name} ${v} ${rate}`).toBeLessThan(1.2);
          expect(peakIn(s, Math.round(0.12 * rate), s.left.length), `${name} ${v} ${rate}`).toBeLessThanOrEqual(0.5 * peakOf(s));
          const w = windows(s);
          const top = Math.max(...w);
          for (let k = Math.ceil(0.5 / 0.02); k < w.length; k++) expect(db((w[k] as number) / top), `${name} ${v} ${rate} at ${(k * 0.02).toFixed(2)} s`).toBeLessThan(-20);
        }
      }
    },
  );

  it.each(HITS.map((h) => h.name))("hit %s: no two visits alike: each its own pitch (a semitone apart or more), cluster and length, and its sound apart from every other's", (name) => {
    const h = HITS.find((x) => x.name === name)!;
    const plans = VISITS.map((v) => h.plan(v));
    // Drawn the same every time.
    expect(VISITS.map((v) => h.plan(v))).toEqual(plans);
    /** Each render's third-octave bands from 200 Hz to 10 kHz over its first 0.3 s (dB of its whole). */
    const bands = VISITS.map((v) => {
      const s = hit(name, v, 48_000);
      const sp = spectrumOf([s.left, s.right], s.sampleRate, 0, Math.round(0.3 * s.sampleRate));
      const total = sp.power.reduce((sum, p, k) => (k > 0 ? sum + p : sum), 0);
      const out: number[] = [];
      for (let f = 200; f < 10_000; f *= Math.pow(2, 1 / 3)) {
        let p = 0;
        for (let k = Math.ceil(f / sp.binHz); k < (f * Math.pow(2, 1 / 3)) / sp.binHz; k++) p += sp.power[k] ?? 0;
        out.push(10 * Math.log10(p / total + 1e-12));
      }
      return out;
    });
    for (let i = 0; i < VISITS.length; i++) {
      for (let j = i + 1; j < VISITS.length; j++) {
        const [a, b] = [plans[i]!, plans[j]!];
        expect(Math.abs(12 * Math.log2(a.voices[0]!.hz / b.voices[0]!.hz)), `${name} ${i + 1}/${j + 1}`).toBeGreaterThanOrEqual(1 - 1e-9);
        expect(Math.abs(a.length - b.length), `${name} ${i + 1}/${j + 1}`).toBeGreaterThanOrEqual(0.02);
        expect(a.voices.map((x) => Math.round(12 * Math.log2(x.hz / a.voices[0]!.hz))), `${name} ${i + 1}/${j + 1}`).not.toEqual(b.voices.map((x) => Math.round(12 * Math.log2(x.hz / b.voices[0]!.hz))));
        // Their spectra apart: on average 0.75 dB and more a band.
        const apart = bands[i]!.reduce((sum, x, k) => sum + Math.abs(x - bands[j]![k]!), 0) / bands[i]!.length;
        expect(apart, `${name} ${i + 1}/${j + 1}`).toBeGreaterThan(0.75);
      }
    }
  });

  it("are of the title's family but never its sound: no voice at any of the title's pitches (within 10 cents), and nothing as long", () => {
    const title = [...HIGH_HZ, ...LOW_HZ];
    for (const h of HITS) {
      for (const v of VISITS) {
        const plan = h.plan(v);
        expect(plan.length).toBeLessThan(1.2);
        for (const voice of plan.voices) for (const t of title) expect(Math.abs(1200 * Math.log2(voice.hz / t)), `${h.name} ${v}`).toBeGreaterThan(10);
      }
    }
  });

  it("differ in kind: D high and climbing, E lower, grinding and falling", () => {
    for (const v of VISITS) {
      const d = hit("D", v, 48_000), e = hit("E", v, 48_000);
      const dPlan = hitDScreech(v), ePlan = hitEScreech(v);
      // D climbs, E falls, four semitones and more, further the nearer the visit; and a voice of the plan, alone and clean, is heard
      // to move so (within a semitone) at either rate.
      expect(dPlan.glide, `D ${v}`).toBeGreaterThanOrEqual(4);
      expect(ePlan.glide, `E ${v}`).toBeLessThanOrEqual(-4);
      if (v > 1) expect(dPlan.glide, `D ${v}`).toBeGreaterThan(hitDScreech(v - 1).glide - 1);
      if (v > 1) expect(ePlan.glide, `E ${v}`).toBeLessThan(hitEScreech(v - 1).glide + 1);
      for (const plan of [dPlan, ePlan]) {
        const one = plan.voices[0]!;
        const clean = { ...plan, voices: [{ ...one, pan: 0 }], grit: 0, grind: 0, drive: 0, scrape: 0, thud: 0, glass: 0, vibrato: 0, shiverDepth: 0 };
        for (const rate of [48_000, 44_100]) {
          const s = whole(screechWork(clean, rate));
          expect(Math.abs(shiftOf(s, [0.005, 0.03], [0.22, 0.32], one.hz / 1.6, one.hz * 8) - plan.glide), `${v} ${rate}`).toBeLessThanOrEqual(1);
        }
      }
      // D high, E low: D's lowest voice over E's highest, an octave and more.
      expect(Math.min(...dPlan.voices.map((x) => x.hz))).toBeGreaterThan(2 * Math.max(...ePlan.voices.map((x) => x.hz)));
      // E grinds: its stick and slip and its drive; D is glassy: neither.
      expect(ePlan.grind).toBeGreaterThan(0.3);
      expect(ePlan.drive).toBeGreaterThan(1);
      expect(dPlan.grind).toBe(0);
      expect(dPlan.glass).toBeGreaterThan(0);
      expect(centroidOver(d, 0, 0.2, 100)).toBeGreaterThan(centroidOver(e, 0, 0.2, 100));
    }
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

  /** The scene's sound on a fake bus with every job rendered (or none). */
  function rig(prepare = true) {
    const bus = sceneHost(new SceneContext());
    const s = coldSound();
    s.side.unlocked(bus.host);
    s.api.coldStart();
    if (prepare) while (s.api.coldPrepare("visitHit") === "again");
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

  it("plays a snap 18 dB under the visit's hit at its loudest in either ear, once placed where it is asked; less as asked", () => {
    expect(snapDb(4, { ...COLD_MIX })).toBe(visitHitDb(4, { ...COLD_MIX }) - 18);
    const { ctx, api } = rig();
    api.coldVisitHit(4);
    const before = oneShots(ctx).length;
    for (let k = 0; k < SNAP_VARIANTS; k++) api.coldSnap(1, -0.5);
    const snaps = oneShots(ctx).slice(before);
    expect(snaps.length).toBe(SNAP_VARIANTS);
    // Each variant in its turn.
    expect(new Set(snaps.map((s) => s.buffer)).size).toBe(SNAP_VARIANTS);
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

  it("plays no hit before its samples are whole: one asked before is skipped, never played late", () => {
    const { ctx, api } = rig(false);
    api.coldVisitHit(1);
    api.coldSnap(1, 0);
    expect(oneShots(ctx)).toEqual([]);
    while (api.coldPrepare("visitHit") === "again");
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
