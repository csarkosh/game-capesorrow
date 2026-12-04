import { describe, expect, it } from "vitest";
import { SCARE_FPS, checkScore, makeScore, tearBands, type ScareScore } from "../../src/game/scare/score.js";

/** The score: plain records, validated once and resolved to a table of looks, a frame to a look. */

const R = { tint: "#ff0000" };
const small: ScareScore = {
  sections: [
    { name: "build", anchor: "lull", cues: [{ at: 0, states: [R] }, { at: 3, states: [{ ...R, clip: 0.5, opacity: 0.4 }, {}, { ...R, tear: true, sound: { name: "tear", level: 0.5 } }] }] },
    { name: "finish", anchor: "sting", cues: [{ at: -2, states: [{ black: true }] }, { at: 0, states: [{ solid: true, clip: 0.2, bright: 2 }, { static: 0.85, clip: 1, dark: true }] }, { at: 4, states: [{ black: true }], held: true }] },
  ],
  calm: [{ name: "finish", anchor: "sting", cues: [{ at: 0, states: [{ solid: true, clip: 0.2 }] }, { at: 1, states: [{ black: true }], held: true }] }],
};

describe("a scare's score", () => {
  it("counts in thirtieths of a second", () => {
    expect(SCARE_FPS).toBe(30);
  });

  it("takes a well-formed score with no problems, and resolves each variant to a table of looks", () => {
    expect(checkScore(small)).toEqual([]);
    const s = makeScore(small);
    expect(s.full.map((p) => [p.name, p.anchor, p.from, p.end])).toEqual([
      ["build", "lull", 0, 6],
      ["finish", "sting", -2, 4],
    ]);
    const build = s.full[0]!;
    // A frame with no state is nothing; `{}` is the game's picture untouched (a look that draws nothing over it).
    expect(build.looks.map((l) => (l === null ? null : l.tint ?? "T"))).toEqual(["#ff0000", null, null, "#ff0000", "T", "#ff0000"]);
    const glimpse = build.looks[3]!;
    expect(glimpse).toMatchObject({ clip: 0.5, opacity: 0.4, bright: 1, scale: 1, dx: 0, dy: 0, mirror: false, black: false, solid: false, static: 0, dark: false, sound: null, duck: -1, bands: null, tintPath: null, light: null });
    const torn = build.looks[5]!;
    expect(torn.sound).toBe("tear");
    expect(torn.level).toBe(0.5);
    expect(torn.bands).not.toBeNull();
    expect(torn.tintPath).toMatch(/^polygon\(/);
    // The untouched picture is a look with nothing on it: no clip, no tint, no black.
    expect(build.looks[4]).toMatchObject({ tint: null, clip: -1, black: false, solid: false });
    expect(build.held).toBeNull();
    const finish = s.full[1]!;
    expect(finish.looks[0]).toMatchObject({ black: true });
    expect(finish.looks[1]).toBeNull();
    expect(finish.looks[2]).toMatchObject({ solid: true, clip: 0.2, bright: 2 });
    expect(finish.looks[3]).toMatchObject({ static: 0.85, clip: 1, dark: true });
    // The held state is the section's end: its first frame.
    expect(finish.end).toBe(4);
    expect(finish.held).toMatchObject({ black: true });
    expect(s.calm.map((p) => [p.name, p.from, p.end])).toEqual([["finish", 0, 1]]);
  });

  it("keeps its own copy of what it was given, frozen, so nothing done to the records reaches it", () => {
    const given = JSON.parse(JSON.stringify(small)) as { sections: { cues: { states: { clip?: number }[] }[] }[] };
    const s = makeScore(given);
    given.sections[0]!.cues[1]!.states[0]!.clip = 0.9;
    expect(s.full[0]!.looks[3]!.clip).toBe(0.5);
    expect(s.score.sections[0]!.cues[1]!.states[0]!.clip).toBe(0.5);
    expect(Object.isFrozen(s.score)).toBe(true);
    expect(Object.isFrozen(s.full[0]!.looks[3])).toBe(true);
  });

  it("says what is wrong, and makeScore refuses the whole of it", () => {
    const bad = (score: unknown): string[] => checkScore(score);
    expect(bad(null).length).toBeGreaterThan(0);
    expect(bad({ sections: [] }).join()).toMatch(/calm/);
    expect(bad({ sections: [{ name: "a", anchor: "x", cues: [] }], calm: [] }).join()).toMatch(/no cues/);
    // Names unique, anchors named.
    expect(bad({ sections: [{ name: "a", anchor: "x", cues: [{ at: 0, states: [{}] }] }, { name: "a", anchor: "y", cues: [{ at: 0, states: [{}] }] }], calm: [] }).join()).toMatch(/twice/);
    expect(bad({ sections: [{ name: "a", anchor: "", cues: [{ at: 0, states: [{}] }] }], calm: [] }).join()).toMatch(/anchor/);
    // Cues: whole frames, in order, never overlapping; states one a frame, at least one.
    const one = (cues: unknown[]): string[] => bad({ sections: [{ name: "a", anchor: "x", cues }], calm: [] });
    expect(one([{ at: 0.5, states: [{}] }]).join()).toMatch(/whole/);
    expect(one([{ at: 0, states: [] }]).join()).toMatch(/no states/);
    expect(one([{ at: 0, states: [{}, {}] }, { at: 1, states: [{}] }]).join()).toMatch(/overlaps/);
    expect(one([{ at: 5, states: [{}] }, { at: 2, states: [{}] }]).join()).toMatch(/overlaps|order/);
    expect(one([{ at: 0, states: [{}], held: true }, { at: 2, states: [{}] }]).join()).toMatch(/held/);
    // States: only their own names, numbers in range, and nothing that cannot be drawn together.
    const state = (s: unknown): string[] => one([{ at: 0, states: [s] }]);
    expect(state({ glow: 1 }).join()).toMatch(/glow/);
    expect(state({ tint: "red" }).join()).toMatch(/tint/);
    expect(state({ clip: 1.5 }).join()).toMatch(/clip/);
    expect(state({ clip: 0.5, opacity: 2 }).join()).toMatch(/opacity/);
    expect(state({ clip: 0.5, bright: -1 }).join()).toMatch(/bright/);
    expect(state({ clip: 0.5, scale: 0 }).join()).toMatch(/scale/);
    expect(state({ clip: 0.5, dx: 3 }).join()).toMatch(/dx/);
    expect(state({ clip: 0.5, mirror: 1 }).join()).toMatch(/mirror/);
    // Brightness with no clip is the picture's, which can only be raised.
    expect(state({ tint: "#ff0000", bright: 1.5 })).toEqual([]);
    expect(state({ bright: 0.5 }).join()).toMatch(/bright/);
    expect(state({ solid: true, bright: 1.5 }).join()).toMatch(/bright/);
    expect(state({ negative: true }).join()).toMatch(/negative/);
    expect(state({ static: 0.5, dark: true }).join()).toMatch(/clip/);
    expect(state({ clip: 0.5, dark: true }).join()).toMatch(/static/);
    expect(state({ static: 0.5, tint: "#ff0000" }).join()).toMatch(/static/);
    expect(state({ static: 1.5 }).join()).toMatch(/static/);
    expect(state({ black: true, static: 0.5 }).join()).toMatch(/black/);
    expect(state({ static: 0.5, bright: 1.5 }).join()).toMatch(/bright/);
    expect(state({ duck: 2 }).join()).toMatch(/duck/);
    expect(state({ static: 0.9, clip: 0.5, dark: true, duck: 0.5 })).toEqual([]);
    expect(state({ black: true, clip: 0.5 }).join()).toMatch(/black/);
    expect(state({ black: true, tint: "#ff0000" }).join()).toMatch(/black/);
    expect(state({ solid: true, tint: "#ff0000" }).join()).toMatch(/solid/);
    expect(state({ tear: true }).join()).toMatch(/tear/);
    expect(state({ sound: { name: "", level: 1 } }).join()).toMatch(/sound/);
    expect(state({ sound: { name: "tear", level: 2 } }).join()).toMatch(/sound/);
    expect(state({ clip: Number.NaN }).join()).toMatch(/clip/);
    expect(() => makeScore({ sections: [], calm: 3 })).toThrow(/calm/);
  });

  it("checks the anchors and the sounds a scene names against what it has, where it says", () => {
    expect(checkScore(small, { anchors: ["lull", "sting"], sounds: ["tear"] })).toEqual([]);
    expect(checkScore(small, { anchors: ["sting"] }).join()).toMatch(/lull/);
    expect(checkScore(small, { sounds: ["thud"] }).join()).toMatch(/tear/);
  });

  it("works out once, as the score is made, the grey that raises the picture's own light: none where the light is the clip's", () => {
    const s = makeScore({ sections: [{ name: "s", anchor: "a", cues: [{ at: 0, states: [{ tint: "#ff0000", bright: 1.5 }, { tint: "#ff0000", clip: 0.5, bright: 1.5 }, { bright: 2 }] }] }], calm: [] });
    const [a, b, c] = s.full[0]!.looks;
    // 1 / (1 - 85/255) = 1.5; 1 / (1 - 128/255) is about 2.
    expect(a!.light).toBe("rgb(85, 85, 85)");
    expect(b!.light).toBeNull();
    expect(c!.light).toBe("rgb(128, 128, 128)");
  });

  it("gives each frame of static its own pattern, and a run of the same state without it one look, drawn once", () => {
    const s = makeScore({ sections: [{ name: "s", anchor: "a", cues: [{ at: 0, states: [{ static: 0.5 }, { static: 0.5 }, { tint: "#ff0000" }, { tint: "#ff0000" }] }] }], calm: [] });
    const [a, b, c, d] = s.full[0]!.looks;
    expect(a).not.toBe(b);
    expect(a!.grain).not.toBe(b!.grain);
    expect(c).toBe(d);
  });

  it("tears a few bands, the same for the same frame, in the picture, each shifted sideways", () => {
    const a = tearBands(7);
    expect(a).toEqual(tearBands(7));
    expect(a).not.toEqual(tearBands(8));
    expect(a.length % 3).toBe(0);
    const n = a.length / 3;
    expect(n).toBeGreaterThanOrEqual(2);
    expect(n).toBeLessThanOrEqual(5);
    for (let i = 0; i < n; i++) {
      const [y0, y1, shift] = [a[3 * i]!, a[3 * i + 1]!, a[3 * i + 2]!];
      expect(y0).toBeGreaterThanOrEqual(0);
      expect(y1).toBeLessThanOrEqual(1);
      expect(y1).toBeGreaterThan(y0);
      expect(Math.abs(shift)).toBeGreaterThan(0.005);
      expect(Math.abs(shift)).toBeLessThan(0.2);
    }
  });
});

describe("a scare's score: sounds together, and a held level", () => {
  it("takes a few sounds on one frame, played in the order given; its first is the frame's `sound`", () => {
    const score = { sections: [{ name: "s", anchor: "a", cues: [{ at: 0, states: [{ tint: "#ff0000", sound: [{ name: "tear", level: 0.4 }, { name: "crackle", level: 0.6 }] }, { tint: "#ff0000", sound: { name: "tear", level: 0.2 } }] }] }], calm: [] };
    expect(checkScore(score, { sounds: ["tear", "crackle"] })).toEqual([]);
    expect(checkScore(score, { sounds: ["tear"] }).join()).toMatch(/crackle/);
    const [two, one] = makeScore(score).full[0]!.looks;
    expect([two!.sound, two!.level]).toEqual(["tear", 0.4]);
    expect(two!.sounds).toEqual([{ name: "tear", level: 0.4 }, { name: "crackle", level: 0.6 }]);
    expect(Object.isFrozen(two!.sounds)).toBe(true);
    expect(one!.sounds).toEqual([{ name: "tear", level: 0.2 }]);
    const none = makeScore({ sections: [{ name: "s", anchor: "a", cues: [{ at: 0, states: [{}] }] }], calm: [] }).full[0]!.looks[0]!;
    expect([none.sound, none.sounds]).toEqual([null, []]);
  });

  it("refuses a list of sounds that is empty, too long or holds a bad sound", () => {
    const state = (s: unknown): string[] => checkScore({ sections: [{ name: "s", anchor: "a", cues: [{ at: 0, states: [s] }] }], calm: [] });
    expect(state({ sound: [] }).join()).toMatch(/sound/);
    expect(state({ sound: Array.from({ length: 5 }, () => ({ name: "tear", level: 1 })) }).join()).toMatch(/sound/);
    expect(state({ sound: [{ name: "tear", level: 1 }, { name: "tear", level: 3 }] }).join()).toMatch(/sound/);
  });

  it("holds a named gain at a level for the frame (`gain`), checked against the gains a scene has", () => {
    const score = { sections: [{ name: "s", anchor: "a", cues: [{ at: 0, states: [{ solid: true, clip: 0.5, gain: { name: "roar", level: 1 } }, { black: true, gain: { name: "roar", level: 0 } }, { black: true }] }] }], calm: [] };
    expect(checkScore(score, { gains: ["roar"] })).toEqual([]);
    expect(checkScore(score, { gains: ["hum"] }).join()).toMatch(/roar/);
    const [a, b, c] = makeScore(score).full[0]!.looks;
    expect([a!.gain, a!.gainLevel, b!.gain, b!.gainLevel, c!.gain]).toEqual(["roar", 1, "roar", 0, null]);
    const state = (s: unknown): string[] => checkScore({ sections: [{ name: "s", anchor: "a", cues: [{ at: 0, states: [s] }] }], calm: [] });
    expect(state({ gain: { name: "roar", level: 1.5 } }).join()).toMatch(/gain/);
    expect(state({ gain: { name: "", level: 1 } }).join()).toMatch(/gain/);
    expect(state({ gain: [{ name: "roar", level: 1 }] }).join()).toMatch(/gain/);
  });

  it("draws a frame of the patterned static (`pattern`, a position through it, 0 to 1; `turn`, its own frame count), over black, each frame its own", () => {
    const score = { sections: [{ name: "s", anchor: "a", cues: [{ at: 0, states: [{ pattern: 0.25, turn: 4, gain: { name: "roar", level: 1 } }, { pattern: 0.25, turn: 4 }, { pattern: 1 }, { black: true }] }] }], calm: [] };
    expect(checkScore(score)).toEqual([]);
    const [a, b, c, d] = makeScore(score).full[0]!.looks;
    expect(a).toMatchObject({ pattern: 0.25, turn: 4, clip: -1, static: 0, black: false, gain: "roar", gainLevel: 1 });
    // Its static is its frame's own, as the static's is.
    expect(a).not.toBe(b);
    expect(a!.grain).not.toBe(b!.grain);
    expect(c).toMatchObject({ pattern: 1, turn: 0 });
    expect(d).toMatchObject({ pattern: -1, turn: 0 });
    const state = (s: unknown): string[] => checkScore({ sections: [{ name: "s", anchor: "a", cues: [{ at: 0, states: [s] }] }], calm: [] });
    for (const bad of [-0.1, 1.5, Number.NaN, "0.5"]) expect(state({ pattern: bad }).join()).toMatch(/pattern/);
    for (const bad of [-1, 1.5, 4000]) expect(state({ pattern: 0.5, turn: bad }).join()).toMatch(/turn/);
    expect(state({ turn: 3 }).join()).toMatch(/turn is the pattern's/);
    // It hides the picture and is a picture of its own: nothing of the clip, the static, the tint, the black or the tear with it.
    for (const other of [{ clip: 0.5 }, { static: 0.5 }, { tint: "#ff0000" }, { black: true }, { solid: true, clip: 0.2 }, { tear: true }, { bright: 2 }]) {
      expect(state({ pattern: 0.5, ...other }).join(), JSON.stringify(other)).toMatch(/pattern/);
    }
  });
});

describe("a scare's score: the picture distorted, over and over while the scene says", () => {
  const state = (s: unknown): string[] => checkScore({ sections: [{ name: "s", anchor: "a", cues: [{ at: 0, states: [s] }] }], calm: [] });

  it("draws the game's picture split red from blue (`split`, a share of the width), white static over it (`snow`), its edges darkened (`edge`), and tears the split picture", () => {
    const score = { sections: [{ name: "s", anchor: "a", cues: [{ at: 0, states: [{ split: 0.01, snow: 0.2, edge: 0.5, tear: true }, { snow: 0.2 }, { snow: 0.2 }, { edge: 0.3 }, { edge: 0.3 }, {}] }] }], calm: [] };
    expect(checkScore(score)).toEqual([]);
    const [a, b, c, d, e, f] = makeScore(score).full[0]!.looks;
    expect(a).toMatchObject({ split: 0.01, snow: 0.2, edge: 0.5, clip: -1, static: 0, black: false });
    // A torn split picture: its bands, and no tint's edge to cut (there is no tint).
    expect(a!.bands).not.toBeNull();
    expect(a!.tintPath).toBeNull();
    // The static over the picture is its frame's own, as the static's is; the edges alone are one look, drawn once.
    expect(b).not.toBe(c);
    expect(b!.grain).not.toBe(c!.grain);
    expect(d).toBe(e);
    expect(f).toMatchObject({ split: 0, snow: 0, edge: 0 });
    // A part reads the game's picture where any of its looks tears it or splits it.
    expect(makeScore(score).full[0]!.torn).toBe(true);
    expect(makeScore({ sections: [{ name: "s", anchor: "a", cues: [{ at: 0, states: [{ split: 0.01 }] }] }], calm: [] }).full[0]!.torn).toBe(true);
    expect(makeScore({ sections: [{ name: "s", anchor: "a", cues: [{ at: 0, states: [{ snow: 0.2, edge: 0.4 }] }] }], calm: [] }).full[0]!.torn).toBe(false);
  });

  it("refuses them out of range, or where the game's picture is not seen", () => {
    for (const bad of [-0.01, 0.2, Number.NaN]) expect(state({ split: bad }).join()).toMatch(/split/);
    for (const bad of [-0.1, 1.5]) expect(state({ snow: bad }).join()).toMatch(/snow/);
    for (const bad of [-0.1, 1.5]) expect(state({ edge: bad }).join()).toMatch(/edge/);
    for (const hidden of [{ black: true }, { solid: true, clip: 0.2 }, { static: 0.5 }, { pattern: 0.5 }]) {
      expect(state({ split: 0.01, ...hidden }).join(), JSON.stringify(hidden)).not.toBe("");
      expect(state({ snow: 0.2, ...hidden }).join(), JSON.stringify(hidden)).not.toBe("");
    }
    expect(state({ black: true, edge: 0.3 }).join()).toMatch(/black/);
    // A tear tears the clip, the tint or the split picture: still nothing alone.
    expect(state({ tear: true }).join()).toMatch(/tear/);
    expect(state({ tear: true, split: 0.01 })).toEqual([]);
    expect(state({ tint: "#ff0000", clip: 0.3, opacity: 0.5, split: 0.01, snow: 0.1, edge: 0.4 })).toEqual([]);
  });

  it("loops a section (`loop`) from its first frame to its end, again and again, and shows a section with a `gate` only while the scene holds it open", () => {
    const score = {
      sections: [{ name: "near", anchor: "visit", loop: true, gate: "seen", cues: [{ at: 0, states: [{ snow: 0.1 }, { snow: 0.1, split: 0.01 }] }, { at: 4, states: [{ edge: 0.2 }] }] }],
      calm: [],
    };
    expect(checkScore(score, { anchors: ["visit"], gates: ["seen"] })).toEqual([]);
    const p = makeScore(score).full[0]!;
    expect([p.loop, p.gate, p.from, p.end, p.held]).toEqual([true, "seen", 0, 5, null]);
    const plain = makeScore({ sections: [{ name: "s", anchor: "a", cues: [{ at: 0, states: [{}] }] }], calm: [] }).full[0]!;
    expect([plain.loop, plain.gate]).toEqual([false, null]);
    const one = (sec: Record<string, unknown>, known = {}): string[] => checkScore({ sections: [{ name: "s", anchor: "a", cues: [{ at: 0, states: [{}] }], ...sec }], calm: [] }, known);
    expect(one({ loop: 1 }).join()).toMatch(/loop/);
    expect(one({ gate: "" }).join()).toMatch(/gate/);
    expect(one({ gate: 3 }).join()).toMatch(/gate/);
    expect(one({ gate: "seen" }, { gates: ["near"] }).join()).toMatch(/seen/);
    expect(one({ colour: 1 }).join()).toMatch(/colour/);
    // A loop runs from frame 0 and holds nothing: it ends only when a later anchor comes.
    expect(one({ loop: true, cues: [{ at: 0, states: [{}] }], extra: 0 }).join()).toMatch(/extra/);
    expect(checkScore({ sections: [{ name: "s", anchor: "a", loop: true, cues: [{ at: 0, states: [{}], held: true }] }], calm: [] }).join()).toMatch(/loop/);
    expect(checkScore({ sections: [{ name: "s", anchor: "a", loop: true, cues: [{ at: -2, states: [{}] }] }], calm: [] }).join()).toMatch(/loop/);
    expect(checkScore({ sections: [{ name: "s", anchor: "a", loop: true, cues: [{ at: 2, states: [{}] }] }], calm: [] }).join()).toMatch(/loop/);
  });
});
