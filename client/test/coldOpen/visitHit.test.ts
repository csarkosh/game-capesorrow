/**
 * The hit on each of the creature's seven visits and the snaps of its joints: three hits of different kinds (`VISIT_HIT` chooses one),
 * each struck at once and out of the way of her line after it, played louder at each visit; the snaps under the visit's hit; nothing
 * played before its samples are whole; and the line still under way cut by the hit.
 */
import { afterEach, describe, expect, it } from "vitest";
import { COLD_MIX, snapDb, visitHitDb } from "../../src/game/coldOpen/coldMix.js";
import { VISIT_HIT, VISIT_HITS } from "../../src/game/coldOpen/coldRenders.js";
import { coldSound } from "../../src/game/coldOpen/coldSound.js";
import { useSliceClock } from "../../src/game/coldOpen/renderSlices.js";
import { whole, type Stereo } from "../../src/game/coldOpen/sound/dsp.js";
import { renderHitA } from "../../src/game/coldOpen/sound/hitA.js";
import { renderHitB } from "../../src/game/coldOpen/sound/hitB.js";
import { renderHitC } from "../../src/game/coldOpen/sound/hitC.js";
import { SNAP_VARIANTS, SNAP_WET, renderSnap } from "../../src/game/coldOpen/sound/snap.js";
import { createCues } from "../../src/game/driveIn/cues.js";
import { buildLines, type ManifestEntry } from "../../src/game/driveIn/lines.js";
import { HER_LINES } from "../../src/game/coldOpen/herLines.js";
import { bandShare, centroidOf, db, envelope, mono, peakOf, spectrumOf, voicing, type Samples } from "./sound/measure.js";
import { SceneContext, sceneHost, type FakeBuffer, type SceneNode } from "./sceneAudio.js";

const HITS: readonly { name: "A" | "B" | "C"; render: (rate: number) => Stereo }[] = [
  { name: "A", render: (r) => renderHitA(r) },
  { name: "B", render: (r) => renderHitB(r) },
  { name: "C", render: (r) => renderHitC(r) },
];

const cache = new Map<string, Stereo>();
const hit = (name: "A" | "B" | "C", rate: number): Stereo => {
  const key = `${name} ${rate}`;
  let s = cache.get(key);
  if (s === undefined) cache.set(key, (s = HITS.find((h) => h.name === name)!.render(rate)));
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

describe("the visits' hits, as instruments", () => {
  it("are three, A until one is chosen, each a render at a rate", () => {
    expect(VISIT_HIT).toBe("A");
    expect(Object.keys(VISIT_HITS).sort()).toEqual(["A", "B", "C"]);
    for (const { name } of HITS) expect(whole(VISIT_HITS[name](8_000)).sampleRate).toBe(8_000);
  });

  it.each(HITS.map((h) => h.name))("hit %s: reaches 90 % of its peak within 10 ms, at either rate", (name) => {
    for (const rate of [48_000, 44_100]) {
      const s = hit(name, rate);
      expect(peakIn(s, 0, Math.round(0.01 * rate)), `${name} ${rate}`).toBeGreaterThanOrEqual(0.9 * peakOf(s));
    }
  });

  it.each(HITS.map((h) => h.name))("hit %s: lasts under 1.2 s, and is out of the way of her line after half a second (every 20 ms 20 dB under its loudest)", (name) => {
    for (const rate of [48_000, 44_100]) {
      const s = hit(name, rate);
      expect(s.left.length / rate, `${name} ${rate}`).toBeLessThan(1.2);
      const w = windows(s);
      const top = Math.max(...w);
      const from = Math.ceil(0.5 / 0.02);
      for (let k = from; k < w.length; k++) expect(db((w[k] as number) / top), `${name} ${rate} at ${(k * 0.02).toFixed(2)} s`).toBeLessThan(-20);
    }
  });

  it("differ in kind: A rings as struck steel, B is a low thud under a rising screech, C a burst of static under a bowed, voiced cry", () => {
    const rate = 48_000;
    const at = (t: number): number => Math.round(t * rate);
    const a = hit("A", rate), b = hit("B", rate), c = hit("C", rate);
    // A: from 60 to 400 ms, most of its power in the steel's band (150 Hz to 3 kHz), little of it low, and it still rings there.
    const aRing = spectrumOf([a.left, a.right], rate, at(0.06), at(0.4));
    expect(bandShare(aRing, 150, 3000)).toBeGreaterThan(0.6);
    expect(bandShare(aRing, 20, 120)).toBeLessThan(0.15);
    // B: its first 120 ms mostly under 150 Hz; its screech (over 600 Hz) higher from 200 to 320 ms than from 40 to 120 ms.
    expect(bandShare(spectrumOf([b.left, b.right], rate, 0, at(0.12)), 20, 150)).toBeGreaterThan(0.4);
    const over = (from: number, to: number): number => {
      const sp = spectrumOf([b.left, b.right], rate, at(from), at(to));
      const p = sp.power.map((v, k) => (k * sp.binHz >= 600 ? v : 0));
      return centroidOf({ power: p, binHz: sp.binHz });
    };
    expect(over(0.2, 0.32)).toBeGreaterThan(1.25 * over(0.04, 0.12));
    // C: its first 60 ms bright noise (a third or more over 3 kHz, unvoiced); from 120 to 400 ms a voiced tone.
    const cFirst = spectrumOf([c.left, c.right], rate, 0, at(0.06));
    expect(bandShare(cFirst, 3000, 20_000)).toBeGreaterThan(0.3);
    expect(voicing(mono(c), rate, 70, 0, at(0.06))).toBeLessThan(0.5);
    expect(voicing(mono(c), rate, 70, at(0.12), at(0.4))).toBeGreaterThan(0.7);
    // And A neither: its first 120 ms not mostly low, as B's are.
    expect(bandShare(spectrumOf([a.left, a.right], rate, 0, at(0.12)), 20, 150)).toBeLessThan(0.4);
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
