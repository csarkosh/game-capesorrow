/**
 * The snaps of the creature's joints: dry snaps and one wet creak, the dry ones played as its rattle, each under the voice of the visit
 * whose voice came last; nothing played before its samples are whole, or after the catch or the scene's end.
 */
import { afterEach, describe, expect, it } from "vitest";
import { COLD_MIX, RATTLE_GAIN, RATTLE_SUM, snapDb, visitVoiceDb } from "../../src/game/coldOpen/coldMix.js";
import { renderWork } from "../../src/game/coldOpen/coldRenders.js";
import { RATTLES_A_SPAN, RATTLE_SPAN, TICK } from "../../src/game/coldOpen/twitch.js";
import { coldSound } from "../../src/game/coldOpen/coldSound.js";
import { useSliceClock } from "../../src/game/coldOpen/renderSlices.js";
import { whole } from "../../src/game/coldOpen/sound/dsp.js";
import { SNAP_VARIANTS, SNAP_WET, renderSnap } from "../../src/game/coldOpen/sound/snap.js";
import { db, peakOf, type Samples } from "./sound/measure.js";
import { SceneContext, sceneHost, type FakeBuffer, type SceneNode } from "./sceneAudio.js";

/** The largest magnitude of either ear over [from, to) samples. */
function peakIn(s: Samples, from: number, to: number): number {
  let p = 0;
  for (const ch of [s.left, s.right]) for (let i = from; i < Math.min(to, ch.length); i++) p = Math.max(p, Math.abs(ch[i] as number));
  return p;
}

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

describe("the snaps, played", () => {
  afterEach(() => useSliceClock(null));

  /** The scene's sound on a fake bus with the snaps rendered (or not). */
  function setUp(prepare = true) {
    const bus = sceneHost(new SceneContext());
    const s = coldSound();
    s.side.unlocked(bus.host);
    s.api.coldStart();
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

  it("plays a dry snap of the rattle 18 dB under the voice of the visit whose voice came last, at its loudest in either ear, once placed where it is asked; less as asked", () => {
    expect(snapDb(4, { ...COLD_MIX })).toBe(visitVoiceDb(4, { ...COLD_MIX }) - 18);
    const { ctx, api } = setUp();
    api.coldBeat({ kind: "voice", n: 4 });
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
    for (const s of snaps) expect(Math.abs(earDb(s) - (visitVoiceDb(4, { ...COLD_MIX }) - 18))).toBeLessThanOrEqual(0.5);
    const panners = ctx.nodesOf("panner").filter((p) => snaps.some((s) => [...s.outputs].some((g) => [...g.outputs].some((m) => m.outputs.has(p)))));
    expect(panners.map((p) => p.pan.value)).toEqual(snaps.map(() => -0.5));
    // Wherever it is placed, the middle and either side: 18 dB under the voice in the louder ear, never over.
    for (const pan of [-1, -0.5, 0, 0.3, 1]) {
      api.coldSnap(1, pan);
      const at = earDb(oneShots(ctx).at(-1)!);
      expect(Math.abs(at - (visitVoiceDb(4, { ...COLD_MIX }) - 18)), `pan ${pan}`).toBeLessThanOrEqual(0.5);
      expect(at, `pan ${pan}`).toBeLessThanOrEqual(visitVoiceDb(4, { ...COLD_MIX }) - 18 + 1e-9);
    }
    // At a share of its loudest: that much less.
    api.coldSnap(0.5, 0.25);
    const half = oneShots(ctx).at(-1)!;
    expect(Math.abs(earDb(half) - (visitVoiceDb(4, { ...COLD_MIX }) - 18 + db(0.5)))).toBeLessThanOrEqual(0.5);
  });

  it("plays a rattle's snap at its own time a short way ahead, when asked, and at once when not", () => {
    const { ctx, api } = setUp();
    api.coldBeat({ kind: "voice", n: 7 });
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

  it("plays no snap before its samples are whole: one asked before is skipped, never played late", () => {
    const { ctx, api } = setUp(false);
    api.coldSnap(1, 0);
    expect(oneShots(ctx)).toEqual([]);
    while (api.coldPrepare("snap") === "again");
    ctx.now += 1;
    expect(oneShots(ctx)).toEqual([]);
    api.coldSnap(1, 0);
    expect(oneShots(ctx).length).toBe(1);
    expect(oneShots(ctx)[0]!.startedAt).toBe(ctx.now);
  });

  it("plays nothing after the catch or the scene's end", () => {
    const { ctx, api } = setUp();
    api.coldBeat({ kind: "catch" } as never);
    api.coldSnap(1, 0);
    expect(oneShots(ctx)).toEqual([]);
    const other = setUp();
    other.api.coldEnd();
    other.api.coldSnap(1, 0);
    expect(oneShots(other.ctx)).toEqual([]);
  });

});
