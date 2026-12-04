import { afterEach, describe, expect, it } from "vitest";
import { COLD_ANCHORS, COLD_GAINS, COLD_GATES, COLD_RED, COLD_SCORE, COLD_SOUNDS, PATTERN_FRAMES, ROAR_NOTCH, SEEN_FLASH, SEEN_LOOP, checkColdScore, coldScore, finishEnd, seenParts, setColdScore } from "../../src/game/coldOpen/coldScore.js";
import { SCARE_FPS, type ScareLook, type ScarePart } from "../../src/game/scare/score.js";

/** The cold open's scare: the build over the lull and the finish on the sting, frame by frame, as the tables have them. */

afterEach(() => {
  setColdScore(COLD_SCORE);
});

/** The build's table: from (frames from the lull's start) and its states, one a frame. R red, T the picture untouched, g opacity, f the clip's place, b brightness. */
const BUILD: readonly [number, readonly string[]][] = [
  [0, ["R"]],
  [34, ["R g.25 f.04", "T", "R"]],
  [60, ["R g.4 f.06", "T", "R g.45 f.08 b1.2", "R tear", "T", "R g.5 f.10 b1.4", "R b1.5", "T"]],
  [74, ["R", "T", "R g.4 f.12", "T", "R"]],
  [84, ["R g.6 f.14 b1.3 tear", "R g.6 f.16 b1.5", "T", "R g.7 f.18 b1.7", "R tear", "T"]],
  [99, ["R g.7 f.20 b1.4", "T", "R g.7 f.22 b1.6 tear", "T", "R g.8 f.24 b1.8", "T", "R g.8 f.26 b1.8 tear", "T"]],
];

type Want = { tint: boolean; clip: number; opacity: number; bright: number; tear: boolean };
function parse(s: string): Want {
  const w: Want = { tint: false, clip: -1, opacity: 1, bright: 1, tear: false };
  for (const tok of s.split(" ")) {
    if (tok === "R") w.tint = true;
    else if (tok === "T") continue;
    else if (tok === "tear") w.tear = true;
    else if (tok[0] === "g") w.opacity = Number(`0${tok.slice(1)}`);
    else if (tok[0] === "f") w.clip = Number(`0${tok.slice(1)}`);
    else if (tok[0] === "b") w.bright = Number(tok.slice(1));
    else throw new Error(tok);
  }
  return w;
}

const part = (parts: readonly ScarePart[], name: string): ScarePart => parts.find((p) => p.name === name)!;
/** The look at a frame of a section, the held one past its end. */
const at = (p: ScarePart, f: number): ScareLook | null => (f >= p.end ? p.held : f < p.from ? null : (p.looks[f - p.from] ?? null));

describe("the cold open's score", () => {
  it("is sound, names only the scene's anchors and sounds, and is the score in use", () => {
    expect(COLD_ANCHORS).toEqual(["visit1", "visit2", "visit3", "visit4", "visit5", "visit6", "lull", "sting"]);
    expect(COLD_SOUNDS).toEqual(["tear", "crackle"]);
    expect(COLD_GAINS).toEqual(["roar"]);
    expect(COLD_GATES).toEqual(["seen"]);
    expect(checkColdScore(COLD_SCORE)).toEqual([]);
    expect(coldScore().score).toEqual(COLD_SCORE);
    expect(coldScore().full.map((p) => [p.name, p.anchor])).toEqual([
      ["seen1", "visit1"], ["seen2", "visit2"], ["seen3", "visit3"], ["seen4", "visit4"], ["seen5", "visit5"], ["seen6", "visit6"], ["seen7", "lull"],
      ["build", "lull"], ["finish", "sting"],
    ]);
  });

  it("builds over the lull as its table says: red frames, glimpses coming faster, longer and brighter, and the picture between", () => {
    const build = part(coldScore().full, "build");
    const want = new Map<number, Want>();
    for (const [from, states] of BUILD) states.forEach((s, k) => want.set(from + k, parse(s)));
    expect(build.from).toBe(0);
    expect(build.end).toBe(107);
    expect(build.held).toBeNull();
    for (let f = 0; f < build.end; f++) {
      const l = at(build, f);
      const w = want.get(f);
      if (w === undefined) {
        expect(l, `frame ${f}`).toBeNull();
        continue;
      }
      expect(l, `frame ${f}`).not.toBeNull();
      expect(l!.tint === COLD_RED, `frame ${f} tint`).toBe(w.tint);
      expect(l!.clip, `frame ${f} clip`).toBeCloseTo(w.clip, 9);
      expect(l!.opacity, `frame ${f} opacity`).toBeCloseTo(w.opacity, 9);
      expect(l!.bright, `frame ${f} bright`).toBeCloseTo(w.bright, 9);
      expect(l!.bands !== null, `frame ${f} tear`).toBe(w.tear);
      expect([l!.black, l!.solid, l!.static, l!.mirror, l!.duck]).toEqual([false, false, 0, false, -1]);
    }
  });

  it("carries a tear on every red frame of the build, its level rising, and none on the picture's own frames; the black warnings are silent", () => {
    const { full } = coldScore();
    const build = part(full, "build");
    const levels: number[] = [];
    for (let f = 0; f < build.end; f++) {
      const l = at(build, f);
      if (l === null) continue;
      if (l.tint !== null) {
        expect(l.sound, `frame ${f}`).toBe("tear");
        levels.push(l.level);
      } else expect(l.sound, `frame ${f}`).toBeNull();
    }
    expect(levels.length).toBe(19);
    for (let i = 1; i < levels.length; i++) expect(levels[i]!).toBeGreaterThan(levels[i - 1]!);
    expect(levels[0]!).toBeGreaterThan(0);
    const finish = part(full, "finish");
    // The warnings fall in the silence before the sting: black frames with no sound of their own.
    for (const f of [-10, -6, -3]) expect([at(finish, f)!.black, at(finish, f)!.sound, at(finish, f)!.sounds], `frame ${f}`).toEqual([true, null, []]);
    // Nothing of the finish makes a sound of its own: the hit is the sting's.
    for (let f = -10; f <= 30; f++) expect(at(finish, f)?.sound ?? null, `frame ${f}`).toBeNull();
  });

  it("finishes on the sting as its table says: warnings, the clip dark on bright static, the pattern, the cut-up clip, the patterned stretch, then black held", () => {
    const finish = part(coldScore().full, "finish");
    expect(finish.from).toBe(-10);
    expect(finish.end).toBe(57);
    expect(finish.held).toMatchObject({ black: true });
    const black = (f: number): void => expect(at(finish, f), `frame ${f}`).toMatchObject({ black: true, clip: -1, static: 0, tint: null });
    for (const f of [-10, -6, -3]) black(f);
    for (const f of [-9, -8, -7, -5, -4, -2, -1]) expect(at(finish, f), `frame ${f}`).toBeNull();
    // 0: static .85 with the clip dark at f.16, five frames; the fourth instead static .3 with the clip screened at b1.6.
    for (let k = 0; k < 5; k++) {
      const l = at(finish, k)!;
      if (k === 3) expect(l).toMatchObject({ static: 0.3, clip: 0.16, dark: false, bright: 1.6 });
      else expect(l).toMatchObject({ static: 0.85, clip: 0.16, dark: true, bright: 1 });
    }
    // 5 to 10: the pattern's frames 25 to 30 of 60 (its position k / 59, its turn k), over black.
    for (let f = 5; f < 11; f++) expect(at(finish, f), `frame ${f}`).toMatchObject({ pattern: (20 + f) / 59, turn: 20 + f, black: false, clip: -1, static: 0, tint: null });
    // 11: static .9 with the clip dark, f.50 rising .02 a frame, scale 1.3, shifted on some frames; the fourth the clip on black at b2.0.
    let shifted = 0;
    for (let k = 0; k < 7; k++) {
      const l = at(finish, 11 + k)!;
      expect(l.clip, `${11 + k}`).toBeCloseTo(0.5 + 0.02 * k, 9);
      expect(l.scale).toBe(1.3);
      if (k === 3) expect(l).toMatchObject({ solid: true, static: 0, bright: 2 });
      else expect(l).toMatchObject({ static: 0.9, dark: true });
      if (l.dx !== 0 || l.dy !== 0) {
        shifted++;
        // A few tens of pixels of the 1280 frame.
        const px = Math.hypot(l.dx * 1280, l.dy * 720);
        expect(px).toBeGreaterThanOrEqual(10);
        expect(px).toBeLessThanOrEqual(80);
      }
    }
    expect(shifted).toBeGreaterThanOrEqual(2);
    expect(shifted).toBeLessThan(7);
    // 18: static .4 with the clip screened, mirrored, at .7, f.78, three frames.
    for (let f = 18; f < 21; f++) expect(at(finish, f), `${f}`).toMatchObject({ static: 0.4, dark: false, clip: 0.78, mirror: true, opacity: 0.7 });
    // 21: the clip on black, no static, scale 1.15, b1.6, through the mouth.
    const places = [0.76, 0.76, 0.83, 0.83, 0.9, 0.9, 0.96, 1, 1];
    places.forEach((p, k) => expect(at(finish, 21 + k), `${21 + k}`).toMatchObject({ solid: true, static: 0, clip: p, scale: 1.15, bright: 1.6 }));
    // 30 to 56: the patterned stretch, the pattern from its start to its end (k / 26, turn k), 0.9 s; black held from 57.
    expect(PATTERN_FRAMES).toBe(27);
    for (let k = 0; k < 27; k++) expect(at(finish, 30 + k), `frame ${30 + k}`).toMatchObject({ pattern: k / 26, turn: k, black: false, clip: -1, static: 0, tint: null });
    black(57);
    black(200);
    expect(finish.end / SCARE_FPS).toBe(1.9);
    expect(finishEnd(false)).toBe(1.9);
    expect(finishEnd(true)).toBe(0.5);
    // Each frame of the pattern its own (its static new each frame).
    expect(new Set([5, 6, 7, 30, 31, 32].map((f) => at(finish, f)!.grain)).size).toBe(6);
  });

  it("under reduced motion is one still of the clip on black for half a second, then black: no build, no static, no warnings, no sound", () => {
    const { calm } = coldScore();
    expect(calm.map((p) => [p.name, p.anchor])).toEqual([["finish", "sting"]]);
    const finish = calm[0]!;
    expect(finish.from).toBe(0);
    expect(finish.end).toBe(15);
    for (let f = 0; f < 15; f++) expect(at(finish, f)).toMatchObject({ solid: true, clip: 0.16, static: 0, pattern: -1, dark: false, bright: 1, scale: 1, dx: 0, dy: 0, mirror: false, bands: null, tint: null, sound: null, duck: -1 });
    expect(finish.held).toMatchObject({ black: true, pattern: -1, sound: null });
  });

  it("under reduced motion changes the screen twice in all: the sting's own cut into the still, and black half a second on", () => {
    for (const p of coldScore().calm) {
      // From the frame before the sting (the game, under the scene's black from the sting on) to three seconds past the end.
      const shown: (ScareLook | null)[] = [];
      for (let f = -1; f < p.end + 3 * SCARE_FPS; f++) shown.push(at(p, f));
      const changes: number[] = [];
      for (let i = 1; i < shown.length; i++) if (shown[i] !== shown[i - 1]) changes.push(i - 1);
      // Frame 0 is the sting's cut (the brief's: the still on the sting); frame 15, half a second on, black; then nothing changes.
      expect(changes, p.name).toEqual([0, 15]);
      expect((changes[1]! - changes[0]!) / SCARE_FPS).toBe(0.5);
      // Two changes in half a second, under three a second, and none in the seconds after.
    }
  });

  it("takes a score for the next play only whole and sound for the scene: its anchors, its sounds, and a finish on the sting in both variants", () => {
    const before = coldScore();
    const bad = { sections: [{ name: "build", anchor: "door", cues: [{ at: 0, states: [{}] }] }], calm: [] };
    const problems = setColdScore(bad);
    expect(problems.join()).toMatch(/door/);
    expect(problems.join()).toMatch(/finish/);
    expect(coldScore()).toBe(before);
    expect(setColdScore({ ...COLD_SCORE, sections: [{ name: "finish", anchor: "sting", cues: [{ at: 0, states: [{ sound: { name: "thud", level: 1 } }] }] }] }).join()).toMatch(/thud/);
    expect(coldScore()).toBe(before);
    const good = { sections: [{ name: "finish", anchor: "sting", cues: [{ at: 0, states: [{ black: true }], held: true }] }], calm: [{ name: "finish", anchor: "sting", cues: [{ at: 0, states: [{ black: true }], held: true }] }] };
    expect(setColdScore(good)).toEqual([]);
    expect(coldScore().score).toEqual(good);
  });
});

describe("the cold open's score: its sound", () => {
  it("crackles on the build's glimpses only (its red frames with the clip), at the frame's tear's level, with the tear", () => {
    const build = part(coldScore().full, "build");
    let glimpses = 0;
    for (let f = 0; f < build.end; f++) {
      const l = at(build, f);
      if (l === null) continue;
      const names = l.sounds.map((s) => s.name);
      if (l.clip >= 0) {
        glimpses++;
        expect(names, `frame ${f}`).toEqual(["tear", "crackle"]);
        expect(l.sounds[1]!.level, `frame ${f}`).toBe(l.sounds[0]!.level);
      } else expect(names, `frame ${f}`).not.toContain("crackle");
      expect([l.gain, l.duck], `frame ${f}`).toEqual([null, -1]);
    }
    expect(glimpses).toBe(12);
    for (const p of [...coldScore().full, ...coldScore().calm]) {
      for (const l of [...p.looks, p.held]) if (l !== null && p.name === "finish") expect(l.sounds.map((s) => s.name)).not.toContain("crackle");
    }
  });

  it("ducks the scene's bus on no frame: the silence before the sting is the scene's own, from the catch", () => {
    const finish = part(coldScore().full, "finish");
    for (let f = -10; f <= 31; f++) expect(at(finish, f)?.duck ?? -1, `${f}`).toBe(-1);
    for (const l of part(coldScore().full, "build").looks) expect(l?.duck ?? -1).toBe(-1);
    for (const l of coldScore().calm[0]!.looks) expect(l?.duck ?? -1).toBe(-1);
  });

  it("holds the finish's level at full on every frame of it, through the pattern and the held black, but a notch on the mirrored frames", () => {
    const finish = part(coldScore().full, "finish");
    const want = (f: number): number => (f < 0 ? -1 : f >= 18 && f < 21 ? ROAR_NOTCH : 1);
    for (let f = -10; f <= 120; f++) {
      const l = at(finish, f);
      const level = l === null || l.gain === null ? -1 : l.gainLevel;
      if (f < 0) expect(l?.gain ?? null, `${f}`).toBeNull();
      else {
        expect(l!.gain, `${f}`).toBe("roar");
        expect(level, `${f}`).toBe(want(f));
      }
    }
    expect(ROAR_NOTCH).toBeGreaterThan(0.1);
    expect(ROAR_NOTCH).toBeLessThan(0.5);
    // Calm: full (the scene takes its 6 dB off) for the still's half second and the black after it, where the blast's fade is.
    const calm = coldScore().calm[0]!;
    for (let f = 0; f < 15; f++) expect([at(calm, f)!.gain, at(calm, f)!.gainLevel], `${f}`).toEqual(["roar", 1]);
    expect([calm.held!.gain, calm.held!.gainLevel]).toEqual(["roar", 1]);
    expect([finish.held!.gain, finish.held!.gainLevel]).toEqual(["roar", 1]);
  });

  it("refuses a score whose gain the scene does not hold", () => {
    expect(checkColdScore({ ...COLD_SCORE, calm: [{ name: "finish", anchor: "sting", cues: [{ at: 0, states: [{ black: true, gain: { name: "hum", level: 1 } }], held: true }] }] }).join()).toMatch(/hum/);
  });
});

describe("the cold open's score: the picture distorted while she looks at the creature", () => {
  const seenOf = (n: number): ScarePart => part(coldScore().full, `seen${n}`);
  const looks = (n: number): ScareLook[] => seenOf(n).looks.map((l) => l!);

  it("is a loop for each visit, on its own anchor (the last's on its hold), drawn only while the `seen` gate is open, a state on every frame, silent", () => {
    for (let n = 1; n <= 7; n++) {
      const p = seenOf(n);
      expect([p.anchor, p.loop, p.gate, p.from, p.end, p.held], `visit ${n}`).toEqual([n === 7 ? "lull" : `visit${n}`, true, "seen", 0, SEEN_LOOP, null]);
      for (const l of p.looks) {
        expect(l, `visit ${n}`).not.toBeNull();
        expect([l!.tint, l!.clip, l!.black, l!.solid, l!.static, l!.pattern, l!.sound, l!.duck, l!.gain], `visit ${n}`).toEqual([null, -1, false, false, 0, -1, null, -1, null]);
      }
    }
    // Listed before the build, on the same anchor as it for the last: the build's frames win where it has them.
    const names = coldScore().full.map((p) => p.name);
    expect(names.indexOf("seen7")).toBeLessThan(names.indexOf("build"));
  });

  it("matches the look it was shown at visits 1, 4 and 7: the split, the static and the edges by the visit's strength", () => {
    // 4.5, 8 and 12 pixels of a 960 frame; the static's 11, 20 and 30 % mixed, as a screen; the edges 0.14, 0.33 and 0.55.
    expect(seenParts(1).split * 960).toBeCloseTo(4.5, 1);
    expect(seenParts(4).split * 960).toBeCloseTo(8, 1);
    expect(seenParts(7).split * 960).toBeCloseTo(12, 1);
    expect([seenParts(1).edge, seenParts(4).edge, seenParts(7).edge]).toEqual([0.1375, 0.33, 0.55]);
    expect([seenParts(1).snow, seenParts(4).snow, seenParts(7).snow]).toEqual([0.0675, 0.12, 0.18]);
  });

  it("grows visit by visit: faint and rare at the first (its glitches in short bursts), constant and strong at the last", () => {
    const share = (n: number, f: (l: ScareLook) => boolean): number => looks(n).filter(f).length / SEEN_LOOP;
    const split = (n: number): number => share(n, (l) => l.split > 0);
    const torn = (n: number): number => share(n, (l) => l.bands !== null);
    expect(split(1)).toBeGreaterThan(0.1);
    expect(split(1)).toBeLessThan(1 / 3);
    expect(torn(1)).toBeLessThan(1 / 6);
    expect(split(7)).toBe(1);
    expect(torn(7)).toBeGreaterThan(0.6);
    for (let n = 2; n <= 7; n++) {
      const mean = (m: number, k: "split" | "edge"): number => looks(m).reduce((a, l) => a + l[k], 0) / SEEN_LOOP;
      expect(mean(n, "split"), `visit ${n}`).toBeGreaterThan(mean(n - 1, "split"));
      expect(mean(n, "edge"), `visit ${n}`).toBeGreaterThan(mean(n - 1, "edge"));
      expect(torn(n), `visit ${n}`).toBeGreaterThanOrEqual(torn(n - 1));
    }
    // The first's glitches come in bursts of 2 to 6 frames, apart.
    const on = looks(1).map((l) => l.split > 0);
    const runs: number[] = [];
    for (let f = 0, run = 0; f <= SEEN_LOOP; f++) {
      if (f < SEEN_LOOP && on[f]) run++;
      else if (run > 0) {
        runs.push(run);
        run = 0;
      }
    }
    expect(runs.length).toBeGreaterThan(3);
    for (const r of runs) expect(r).toBeLessThanOrEqual(6);
    // The static and the edges are on every frame, the same through the loop but for the flashes.
    for (let n = 1; n <= 7; n++) {
      expect(new Set(looks(n).map((l) => l.edge)).size, `visit ${n}`).toBe(1);
      expect(new Set(looks(n).filter((l) => l.snow < SEEN_FLASH).map((l) => l.snow)).size, `visit ${n}`).toBe(1);
    }
  });

  it("flashes bright static from visit 4 to 6 on single frames, never more than two in any second, across the loop's wrap too; none before, none at the last, none under calm", () => {
    const flashes = (n: number): number[] => looks(n).flatMap((l, f) => (l.snow >= SEEN_FLASH ? [f] : []));
    for (const n of [1, 2, 3, 7]) expect(flashes(n), `visit ${n}`).toEqual([]);
    for (const n of [4, 5, 6]) {
      const at = flashes(n);
      expect(at.length, `visit ${n}`).toBeGreaterThan(0);
      // Single frames: the frames either side are the visit's own faint static.
      for (const f of at) for (const g of [f - 1, f + 1]) expect(looks(n)[(g + SEEN_LOOP) % SEEN_LOOP]!.snow, `visit ${n} frame ${g}`).toBeLessThan(SEEN_FLASH);
      // Any 30 frames, across the loop's wrap too: at most two.
      for (let f = 0; f < SEEN_LOOP; f++) {
        const inSecond = at.filter((x) => (x - f + SEEN_LOOP) % SEEN_LOOP < SCARE_FPS).length;
        expect(inSecond, `visit ${n} from ${f}`).toBeLessThanOrEqual(2);
      }
    }
    expect(flashes(6).length).toBeGreaterThan(flashes(4).length);
  });

  it("carries the last's split, static and edges on every frame of the build, so the build lies over the last's distortion with no jump", () => {
    const build = part(coldScore().full, "build");
    const last = seenParts(7);
    for (let f = 0; f < build.end; f++) {
      const l = at(build, f);
      if (l === null) continue;
      expect([l.split, l.snow, l.edge], `frame ${f}`).toEqual([last.split, last.snow, last.edge]);
    }
  });

  it("under calm draws none of it: no tint, tear, static, pattern, split, static over the picture or darkened edges, and no warning", () => {
    for (const p of coldScore().calm) {
      expect(p.loop).toBe(false);
      expect(p.gate).toBeNull();
      for (const l of [...p.looks, p.held]) {
        if (l === null) continue;
        expect([l.tint, l.bands, l.static, l.pattern, l.split, l.snow, l.edge]).toEqual([null, null, 0, -1, 0, 0, 0]);
      }
    }
  });
});
