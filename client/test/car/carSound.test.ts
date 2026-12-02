import { describe, expect, it } from "vitest";
import { HEARD_WITHIN, HORN_FALL, HORN_HIGH_HZ, HORN_LOW_HZ, HORN_PEAK, HORN_RISE, SLIDE_FULL, THUD_DROP, carSound, carVoice, slideShare, thudStrength, tyreHz, type CarMark } from "../../src/game/car/carSound.js";
import { stepCar } from "../../src/sim/car/step.js";
import { IDLE_RPM } from "../../src/sim/car/tuning.js";
import { GRAVEL, OPEN, PAVED, TRACKS, type Car, type CarControls, type CarEnv } from "../../src/sim/car/types.js";
import { FakeContext, FakeNode, reaches } from "./fakeAudio.js";

describe("the car's voice", () => {
  it("idles at 40 Hz, and the note rises with the revs", () => {
    expect(carVoice(0, 0, PAVED, 0).hz).toBeCloseTo(40, 6);
    expect(carVoice(0, 0, PAVED, 0, true, undefined, 0, IDLE_RPM).hz).toBeCloseTo(40, 6);
    expect(carVoice(10, 1, PAVED, 0, true, undefined, 0, 4700).hz).toBeGreaterThan(carVoice(10, 1, PAVED, 0, true, undefined, 0, 2700).hz);
  });

  it("caps the note at 5,000 rpm, and does not read the sign of the speed", () => {
    expect(carVoice(30, 1, PAVED, 0, true, undefined, 0, 5600).hz).toBe(carVoice(30, 1, PAVED, 0, true, undefined, 0, 5000).hz);
    expect(carVoice(30, 1, PAVED, 0, true, undefined, 0, 5000).hz).toBeCloseTo(110, 6);
    expect(carVoice(-12, 1, PAVED, 0, true, undefined, 0, 3000).hz).toBe(carVoice(12, 1, PAVED, 0, true, undefined, 0, 3000).hz);
  });

  it("is louder with boost than without at full throttle, and louder under throttle than with none", () => {
    expect(carVoice(10, 1, PAVED, 0, true, undefined, 0, 3000, true).engine).toBeGreaterThan(carVoice(10, 1, PAVED, 0, true, undefined, 0, 3000, false).engine);
    expect(carVoice(10, 1, PAVED, 0, true, undefined, 0, 3000, false).engine).toBeGreaterThan(carVoice(10, 0, PAVED, 0, true, undefined, 0, 3000, false).engine);
  });

  it("drops the note when the car changes gear", () => {
    const env: CarEnv = { grip: 7.6, front: 7.6, rear: 7.6, slope: 0, traction: 7.8, roll: 0.15, soft: 0, pull: 0 };
    const controls: CarControls = { throttle: 1, turn: 0, handbrake: false, boost: true, horn: false };
    const car: Car = {
      id: 1, x: 0, y: 0, z: 0, hx: 0, hz: 1, speed: 0, slip: 0, steer: 0, yaw: 0, gear: 1, rpm: IDLE_RPM, shift: 0,
      controls: { ...controls }, lights: false, owed: 0, seats: [0, 0, 0, 0],
    };
    const note = (): number => carVoice(car.speed, 1, PAVED, 0, true, undefined, 0, car.rpm, true).hz;
    let before = 0;
    let began = false;
    let after = 0;
    for (let i = 0; i < 2000 && after === 0; i++) {
      const hz = note();
      stepCar(car, controls, env);
      if (!began && car.gear === 2) {
        began = true;
        before = hz;
      }
      if (began && car.shift === 0) after = note();
    }
    expect(began).toBe(true);
    expect(after).toBeGreaterThan(0);
    expect(after).toBeLessThan(before);
  });

  it("is louder under throttle than coasting at the same speed", () => {
    for (const speed of [0, 5, 20]) {
      expect(carVoice(speed, 1, PAVED, 0).engine).toBeGreaterThan(carVoice(speed, 0, PAVED, 0).engine);
    }
    expect(carVoice(5, 0, PAVED, 0).engine).toBeGreaterThan(0);
  });

  it("makes the tyres louder on gravel than on pavement, and silent at rest", () => {
    expect(carVoice(10, 0, GRAVEL, 0).tyres).toBeGreaterThan(carVoice(10, 0, PAVED, 0).tyres);
    expect(carVoice(10, 0, TRACKS, 0).tyres).toBeGreaterThan(carVoice(10, 0, PAVED, 0).tyres);
    expect(carVoice(10, 0, OPEN, 0).tyres).toBeGreaterThan(carVoice(10, 0, PAVED, 0).tyres);
    for (const s of [PAVED, GRAVEL, TRACKS, OPEN] as const) expect(carVoice(0, 1, s, 0).tyres).toBe(0);
    expect(carVoice(30, 1, GRAVEL, 0).tyres).toBeLessThanOrEqual(1);
  });

  it("has no engine in a car with nobody at the wheel, and tyres only while it rolls", () => {
    expect(carVoice(0, 0, PAVED, 0, false).engine).toBe(0);
    expect(carVoice(5, 0, PAVED, 0, false)).toMatchObject({ engine: 0 });
    expect(carVoice(5, 0, PAVED, 0, false).tyres).toBeGreaterThan(0);
    expect(carVoice(0, 0, PAVED, 0, false).tyres).toBe(0);
    expect(carVoice(0, 0, PAVED, 0, true).engine).toBeGreaterThan(0);
  });

  it("writes into the record it is given and returns it", () => {
    const out = { hz: 0, engine: 0, tyres: 0 };
    expect(carVoice(8, 1, GRAVEL, 3, true, out)).toBe(out);
    expect(out).toEqual(carVoice(8, 1, GRAVEL, 3));
  });

  it("falls with distance and is silent past 80 m", () => {
    expect(carVoice(20, 1, PAVED, 81)).toMatchObject({ engine: 0, tyres: 0 });
    expect(carVoice(20, 1, PAVED, HEARD_WITHIN)).toMatchObject({ engine: 0, tyres: 0 });
    const near = carVoice(20, 1, GRAVEL, 5), mid = carVoice(20, 1, GRAVEL, 40), far = carVoice(20, 1, GRAVEL, 79);
    expect(near.engine).toBeGreaterThan(mid.engine);
    expect(mid.engine).toBeGreaterThan(far.engine);
    expect(far.engine).toBeGreaterThan(0);
    expect(near.tyres).toBeGreaterThan(mid.tyres);
    expect(carVoice(20, 1, PAVED, 0).engine).toBeLessThanOrEqual(1);
  });
});

const mark = (over: Partial<CarMark> = {}): CarMark => ({ tick: 100, x: 0, z: 0, speed: 20, ...over });

describe("when a car hits something hard enough to thud", () => {
  it("answers a strength for a fall of more than 3 m/s in one tick, and none for less", () => {
    expect(thudStrength(mark(), mark({ tick: 101, speed: 20 - THUD_DROP - 0.5 }))).toBeGreaterThan(0);
    expect(thudStrength(mark(), mark({ tick: 101, speed: 20 - THUD_DROP + 0.1 }))).toBe(0);
    expect(thudStrength(mark(), mark({ tick: 101, speed: 19.9 }))).toBe(0);
  });

  it("scales the threshold by the ticks the frame spans", () => {
    expect(thudStrength(mark(), mark({ tick: 103, speed: 20 - 2 * THUD_DROP }))).toBe(0);
    expect(thudStrength(mark(), mark({ tick: 103, speed: 20 - 4 * THUD_DROP }))).toBeGreaterThan(0);
  });

  it("is louder for a harder stop, within 0 to 1", () => {
    const soft = thudStrength(mark(), mark({ tick: 101, speed: 15 }));
    const hard = thudStrength(mark(), mark({ tick: 101, speed: 0 }));
    expect(hard).toBeGreaterThan(soft);
    expect(hard).toBeLessThanOrEqual(1);
    expect(soft).toBeGreaterThan(0);
  });

  it("counts a car in reverse by its speed and not its sign, and not a car speeding up", () => {
    expect(thudStrength(mark({ speed: -6 }), mark({ tick: 101, speed: 0 }))).toBeGreaterThan(0);
    expect(thudStrength(mark({ speed: 0 }), mark({ tick: 101, speed: 10 }))).toBe(0);
  });

  it("is silent when the car was brought back (it moved far with no speed to cover it) or the frame is no later", () => {
    expect(thudStrength(mark(), mark({ tick: 101, speed: 0, x: 300, z: -200 }))).toBe(0);
    expect(thudStrength(mark(), mark({ tick: 100, speed: 0 }))).toBe(0);
    expect(thudStrength(mark(), mark({ tick: 90, speed: 0 }))).toBe(0);
    // A long gap is a tab come back, not a stop.
    expect(thudStrength(mark(), mark({ tick: 100 + 600, speed: 0 }))).toBe(0);
  });
});

/** The gains the voices end in: the ones that feed the bus directly. */
const voices = (ctx: FakeContext, bus: FakeNode): FakeNode[] => ctx.of("gain").filter((n) => n.outputs.has(bus));

type Rig = { ctx: FakeContext; side: ReturnType<typeof carSound>["side"]; api: ReturnType<typeof carSound>["api"]; bus: FakeNode; noise: unknown };

function rig(): Rig {
  const ctx = new FakeContext();
  const { side, api } = carSound();
  const bus = new FakeNode("world", ctx);
  const noise = { duration: 2 };
  side.unlocked({ ctx, noise, world: bus, scene: new FakeNode("scene", ctx), master: new FakeNode("master", ctx), ear: {}, random: () => 0.5, muffle: () => undefined } as never);
  return { ctx, side, api, bus, noise };
}

describe("the car's graph", () => {
  it("makes nothing before unlock, and ignores the voice's calls then", () => {
    const { side, api } = carSound();
    expect(() => {
      api.car({ speed: 10, throttle: 1, surface: PAVED, distance: 3, driven: true });
      api.thud(1);
      api.door();
    }).not.toThrow();
    expect(() => side.disposed()).not.toThrow();
  });

  it("builds on unlock: four saws (the engine's two, the horn's two) and the looped noise, started once, all reaching the world's bus", () => {
    const { ctx, bus, noise } = rig();
    const saws = ctx.of("oscillator");
    expect(saws).toHaveLength(4);
    for (const s of saws) expect(s.type).toBe("sawtooth");
    const sources = ctx.of("source");
    expect(sources).toHaveLength(1);
    expect(sources[0]?.loop).toBe(true);
    expect(sources[0]?.buffer).toBe(noise);
    for (const n of [...saws, ...sources]) {
      expect(n.started).toBe(1);
      expect(reaches(n, bus)).toBe(true);
    }
    // Everything starts silent.
    const out = voices(ctx, bus);
    expect(out).toHaveLength(3);
    for (const g of out) expect(g.gain.target()).toBe(0);
  });

  it("follows the voice, smoothed, without making a node per call, and never starts a source again", () => {
    const { ctx, api, bus } = rig();
    const made = ctx.nodes.length, started = ctx.starts;
    const feed = { speed: 20, throttle: 1, surface: GRAVEL as 1, distance: 4, driven: true };
    for (let i = 0; i < 50; i++) {
      ctx.now += 0.016;
      api.car(feed);
    }
    expect(ctx.nodes.length).toBe(made);
    expect(ctx.starts).toBe(started);
    const want = carVoice(20, 1, GRAVEL, 4);
    const [low, high] = ctx.of("oscillator");
    expect((low as FakeNode).frequency.target()).toBeCloseTo(want.hz, 3);
    expect((high as FakeNode).frequency.target()).toBeCloseTo(want.hz * 1.5, 3);
    const gains = voices(ctx, bus).map((g) => g.gain.target());
    expect(Math.max(...gains)).toBeGreaterThan(0);
    for (const n of ctx.nodes) for (const c of [...n.gain.calls, ...n.frequency.calls]) expect(c.kind).not.toBe("set");
  });

  it("works the voice out into one record, the same one every frame, with no bare change of a running parameter", () => {
    const { ctx, api } = rig();
    const bare = ctx.nodes.map((n) => [n.gain.bare, n.frequency.bare, n.detune.bare, n.Q.bare]);
    const first = api.voice();
    for (let i = 0; i < 100; i++) {
      ctx.now += 0.016;
      api.car({ speed: i % 30, throttle: 1, surface: GRAVEL, distance: 4, driven: true });
      expect(api.voice()).toBe(first);
    }
    expect(first).toEqual(carVoice(99 % 30, 1, GRAVEL, 4));
    expect(ctx.nodes.map((n) => [n.gain.bare, n.frequency.bare, n.detune.bare, n.Q.bare])).toEqual(bare);
  });

  it("eases every change over the time constant chosen", () => {
    const { ctx, api } = rig();
    api.car({ speed: 10, throttle: 1, surface: PAVED, distance: 2, driven: true });
    const targets = ctx.nodes.flatMap((n) => [...n.gain.calls, ...n.frequency.calls]).filter((c) => c.kind === "target");
    expect(targets.length).toBeGreaterThan(0);
    for (const c of targets) expect(c.constant).toBe(0.06);
  });

  it("keeps the engine and the tyres well under full scale at their loudest", () => {
    const { ctx, api, bus } = rig();
    api.car({ speed: 30, throttle: 1, surface: GRAVEL, distance: 0, driven: true });
    ctx.now += 0.3;
    // The loudest path from each source to the bus: the gains along it multiplied (a saw and the noise are at most 1 before them).
    const best = (n: FakeNode): number => {
      if (n === bus) return 1;
      let top = 0;
      for (const o of n.outputs) top = Math.max(top, best(o));
      return top * (n.kind === "gain" ? n.gain.target() : 1);
    };
    const total = [...ctx.of("oscillator"), ...ctx.of("source")].reduce((sum, n) => sum + best(n), 0);
    expect(total).toBeGreaterThan(0.05);
    expect(total).toBeLessThan(0.3);
  });

  it("falls silent when the page stops feeding it", () => {
    const { ctx, api, bus } = rig();
    api.car({ speed: 20, throttle: 1, surface: PAVED, distance: 2, driven: true });
    expect(Math.max(...voices(ctx, bus).map((g) => g.gain.target()))).toBeGreaterThan(0);
    ctx.now += 5;
    expect(Math.max(...voices(ctx, bus).map((g) => g.gain.target()))).toBe(0);
  });

  it("falls silent when given no car", () => {
    const { ctx, api, bus } = rig();
    api.car({ speed: 20, throttle: 1, surface: PAVED, distance: 2, driven: true });
    api.car(null);
    expect(Math.max(...voices(ctx, bus).map((g) => g.gain.target()))).toBe(0);
  });

  it("plays a thud and a door as one-shots that stop and disconnect themselves, with an attack", () => {
    const { ctx, api, bus } = rig();
    const before = ctx.of("source").length;
    api.thud(1);
    api.door();
    const shots = ctx.of("source").slice(before);
    expect(shots).toHaveLength(2);
    for (const s of shots) {
      expect(s.started).toBe(1);
      expect(s.stopped).toBe(1);
      expect(reaches(s, bus)).toBe(true);
    }
    const envelopes = ctx.nodes.filter((n) => n.kind === "gain" && n.gain.calls.some((c) => c.kind === "ramp" && c.value > 0));
    expect(envelopes).toHaveLength(2);
    for (const e of envelopes) {
      const first = e.gain.calls[0];
      expect(first?.value).toBe(0);
      const up = e.gain.calls.find((c) => c.kind === "ramp" && c.value > 0);
      expect((up?.at ?? 0) - ctx.now).toBeGreaterThanOrEqual(0.003);
      expect((up?.at ?? 1) - ctx.now).toBeLessThan(0.02);
      expect(up?.value).toBeLessThan(0.4);
    }
    // The shot is done: its end takes it out of the graph.
    for (const s of shots) s.onended?.();
    for (const s of shots) expect(s.disconnected).toBeGreaterThan(0);
  });

  it("stops every source and disconnects every node on disposal, the one-shots in flight too, and goes inert", () => {
    const { ctx, api, side } = rig();
    api.thud(0.8);
    api.door();
    side.disposed();
    for (const n of ctx.nodes) {
      if (n.kind === "oscillator" || n.kind === "source") expect(n.stopped).toBeGreaterThanOrEqual(1);
      expect(n.disconnected).toBeGreaterThan(0);
    }
    const made = ctx.nodes.length;
    api.car({ speed: 10, throttle: 1, surface: PAVED, distance: 1, driven: true });
    api.thud(1);
    api.door();
    expect(ctx.nodes.length).toBe(made);
  });

  it("builds again when the bus unlocks again after a disposal", () => {
    const { ctx, side } = rig();
    side.disposed();
    const bus = new FakeNode("world", ctx);
    side.unlocked({ ctx, noise: {}, world: bus, scene: bus, master: bus, ear: {}, random: () => 0.5, muffle: () => undefined } as never);
    const live = ctx.of("oscillator").filter((o) => o.stopped === 0);
    expect(live).toHaveLength(4);
    for (const o of live) expect(reaches(o, bus)).toBe(true);
  });
});

describe("the horn", () => {
  /** The horn's gain: the one gain that feeds the bus and is fed by the horn's oscillators. */
  const hornGain = (ctx: FakeContext, bus: FakeNode): FakeNode => {
    const horn = ctx.of("oscillator").filter((o) => o.frequency.value === HORN_LOW_HZ || o.frequency.value === HORN_HIGH_HZ);
    const gain = voices(ctx, bus).find((g) => horn.every((o) => reaches(o, g)));
    if (gain === undefined) throw new Error("no horn gain");
    return gain;
  };

  it("has two sawtooth notes at 420 and 525 Hz, started once and silent until asked, reaching the bus through one gain", () => {
    const { ctx, bus } = rig();
    const horn = ctx.of("oscillator").filter((o) => o.frequency.value === HORN_LOW_HZ || o.frequency.value === HORN_HIGH_HZ);
    expect(horn.map((o) => o.frequency.value).sort()).toEqual([420, 525]);
    for (const o of horn) {
      expect(o.type).toBe("sawtooth");
      expect(o.started).toBe(1);
      expect(reaches(o, bus)).toBe(true);
    }
    expect(hornGain(ctx, bus).gain.target()).toBe(0);
    const filter = ctx.of("filter").find((f) => horn.every((o) => reaches(o, f)));
    expect(filter?.type).toBe("lowpass");
    expect(filter?.frequency.value).toBe(2200);
  });

  it("eases its gain toward the peak for the level, quickly up and slower down, and back to nothing on 0", () => {
    const { ctx, api, bus } = rig();
    const gain = hornGain(ctx, bus);
    api.horn(0.5);
    expect(gain.gain.target()).toBeCloseTo(HORN_PEAK * 0.5, 9);
    expect(gain.gain.calls.find((c) => c.kind === "target" && c.value > 0)?.constant).toBe(HORN_RISE);
    ctx.now += 0.016;
    api.horn(1);
    expect(gain.gain.target()).toBeCloseTo(HORN_PEAK, 9);
    ctx.now += 0.016;
    api.horn(0.4);
    expect(gain.gain.target()).toBeCloseTo(HORN_PEAK * 0.4, 9);
    expect(gain.gain.calls.find((c) => c.kind === "target" && c.value > 0 && c.at === ctx.now)?.constant).toBe(HORN_FALL);
    ctx.now += 0.016;
    api.horn(0);
    expect(gain.gain.target()).toBe(0);
    expect(HORN_PEAK).toBe(0.22);
    expect(HORN_RISE).toBeLessThan(HORN_FALL);
  });

  it("is held to 0..1, makes no node per call and changes no running parameter bare", () => {
    const { ctx, api, bus } = rig();
    const made = ctx.nodes.length, started = ctx.starts;
    const bare = ctx.nodes.map((n) => n.gain.bare);
    api.horn(7);
    expect(hornGain(ctx, bus).gain.target()).toBeCloseTo(HORN_PEAK, 9);
    api.horn(-3);
    expect(hornGain(ctx, bus).gain.target()).toBe(0);
    api.horn(Number.NaN);
    expect(hornGain(ctx, bus).gain.target()).toBe(0);
    expect(ctx.nodes.length).toBe(made);
    expect(ctx.starts).toBe(started);
    expect(ctx.nodes.map((n) => n.gain.bare)).toEqual(bare);
  });

  it("falls silent when the page stops feeding it", () => {
    const { ctx, api, bus } = rig();
    api.horn(1);
    expect(hornGain(ctx, bus).gain.target()).toBeGreaterThan(0);
    ctx.now += 5;
    expect(hornGain(ctx, bus).gain.target()).toBe(0);
  });

  it("peaks at 0.22 of full scale on its own, and is disposed with the rest", () => {
    const { ctx, api, side, bus } = rig();
    api.horn(1);
    const best = (n: FakeNode): number => {
      if (n === bus) return 1;
      let top = 0;
      for (const o of n.outputs) top = Math.max(top, best(o));
      return top * (n.kind === "gain" ? n.gain.target() : 1);
    };
    const horn = ctx.of("oscillator").filter((o) => o.frequency.value === HORN_LOW_HZ || o.frequency.value === HORN_HIGH_HZ);
    expect(horn.reduce((sum, o) => sum + best(o), 0)).toBeLessThanOrEqual(HORN_PEAK + 1e-9);
    side.disposed();
    for (const o of horn) expect(o.stopped).toBeGreaterThanOrEqual(1);
    for (const n of ctx.nodes) expect(n.disconnected).toBeGreaterThan(0);
    const made = ctx.nodes.length;
    expect(() => api.horn(1)).not.toThrow();
    expect(ctx.nodes.length).toBe(made);
  });
});

describe("a slide, heard", () => {
  it("raises the tyres to their loudest as the car slides, on any surface, and leaves a car that grips as it was", () => {
    const out = { hz: 0, engine: 0, tyres: 0 };
    for (const surface of [PAVED, GRAVEL, TRACKS, OPEN] as const) {
      const gripping = carVoice(10, 1, surface, 0).tyres;
      expect(carVoice(10, 1, surface, 0, true, out, 0).tyres).toBe(gripping);
      expect(carVoice(10, 1, surface, 0, true, out, SLIDE_FULL / 2).tyres).toBeGreaterThanOrEqual(gripping);
      expect(carVoice(10, 1, surface, 0, true, out, -SLIDE_FULL).tyres).toBe(1);
      expect(carVoice(10, 1, surface, 0, true, out, 40).tyres).toBe(1);
    }
    // A car that has stopped along its heading and still slides is still heard; one out of earshot is not.
    expect(carVoice(0, 0, PAVED, 0, true, out, 3).tyres).toBeCloseTo(3 / SLIDE_FULL, 6);
    expect(carVoice(0, 0, PAVED, HEARD_WITHIN, true, out, 5).tyres).toBe(0);
  });

  it("brightens the tyres with the slide, most on pavement, and takes what is not a number for no slide", () => {
    expect(slideShare(0)).toBe(0);
    expect(slideShare(-SLIDE_FULL * 2)).toBe(1);
    expect(slideShare(NaN)).toBe(0);
    for (const surface of [PAVED, GRAVEL, TRACKS, OPEN] as const) {
      expect(tyreHz(surface, 1)).toBeGreaterThan(tyreHz(surface, 0));
      expect(tyreHz(surface, 0.5)).toBeCloseTo((tyreHz(surface, 0) + tyreHz(surface, 1)) / 2, 6);
    }
    expect(tyreHz(PAVED, 1) / tyreHz(PAVED, 0)).toBeGreaterThan(tyreHz(GRAVEL, 1) / tyreHz(GRAVEL, 0));
  });
});
