import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { timeLimit } from "@csarkosh/engine/testing/timeLimit";
import {
  ACROSS_RATE, ARM_TRAVEL, CHEST_TRAVEL, HEAD_TRAVEL, JOINTS, LIMB_TRAVEL, RATTLES_A_SPAN, RATTLE_GAP, RATTLE_SPAN, SHAKE_HZ, SMEAR_LAGS, TICK, createTwitch, type Joint,
} from "../../src/game/coldOpen/twitch.js";
import { creatureSkeleton, poseSkeleton } from "../../src/game/coldOpen/creatureSkeleton.js";
import { VISITS } from "../../src/game/coldOpen/visits.js";

/**
 * The creature's shaking, by played time alone: each part in bursts of violent vibration (12 to 20 Hz, its own per burst, jittered),
 * dead still between them; short and rare at the first visit, the head first; long and overlapping by the sixth and the hold, larger
 * the nearer it comes; the legs only lifted, one at a time; the poses of the last 50 ms kept for the smear; nothing at all under calm;
 * and the same seed shaking the same way at any frame rate.
 */


type Frame = {
  angles: Record<Joint, [number, number, number]>;
  head: [number, number, number];
  shaking: Record<Joint, boolean>;
  past: { angles: Record<Joint, [number, number, number]>; head: [number, number, number] }[];
  rattled: Joint[];
};

const copyAngles = (a: Record<Joint, { yaw: number; pitch: number; roll: number }>): Record<Joint, [number, number, number]> => {
  const out = {} as Record<Joint, [number, number, number]>;
  for (const j of JOINTS) out[j] = [a[j].yaw, a[j].pitch, a[j].roll];
  return out;
};

/** `seconds` of the shake at `visit`, a step of `dt` (or the step's own from `dts`), each step copied. */
function run(seed: number, visit: number, calm: boolean, seconds: number, dt: number | ((k: number) => number)): Frame[] {
  const t = createTwitch(seed);
  const out: Frame[] = [];
  let k = 0;
  for (let played = 0; played < seconds - 1e-9; k++) {
    const d = typeof dt === "number" ? dt : dt(k);
    played += d;
    const s = t.step(d, visit, calm);
    const shaking = {} as Record<Joint, boolean>;
    for (const j of JOINTS) shaking[j] = s.shaking[j];
    out.push({
      angles: copyAngles(s.angles),
      head: [s.head.x, s.head.y, s.head.z],
      shaking,
      past: s.past.map((p) => ({ angles: copyAngles(p.angles), head: [p.head.x, p.head.y, p.head.z] as [number, number, number] })),
      rattled: [...s.rattled],
    });
  }
  return out;
}

const size = (v: readonly number[]): number => Math.hypot(v[0]!, v[1]!, v[2]!);
const off = (f: Frame, j: Joint): boolean => size(f.angles[j]) > 0;
/** How many parts are turned from rest in a step. */
const turnedAt = (f: Frame): number => JOINTS.filter((j) => off(f, j)).length;

/** Each burst of joint `j` (a run of steps turned from rest) ended before the record ends: its first step, its length in steps, its rattles, its peak. */
function burstsOf(f: Frame[], j: Joint): { first: number; steps: number; rattles: number; peak: number; peaks: number[] }[] {
  const out: { first: number; steps: number; rattles: number; peak: number; peaks: number[] }[] = [];
  let first = -1;
  let rattles = 0;
  let peak = 0;
  let peaks: number[] = [];
  let rising = 0;
  let last = 0;
  for (let k = 0; k < f.length; k++) {
    const fr = f[k]!;
    const on = off(fr, j);
    if (on && first < 0) {
      first = k;
      // The rattle that began it, in the step before it moved.
      rattles = k > 0 && f[k - 1]!.rattled.includes(j) ? 1 : 0;
      peak = 0;
      peaks = [];
      rising = 0;
      last = 0;
    }
    if (first >= 0 && on) {
      if (k > first) rattles += fr.rattled.filter((r) => r === j).length;
      const m = size(fr.angles[j]);
      peak = Math.max(peak, m);
      // Each swing's peak: where the size turns from rising to falling.
      if (m < last && rising > 0) peaks.push(last);
      rising = m > last ? 1 : m < last ? 0 : rising;
      last = m;
    }
    if (!on && first >= 0) {
      out.push({ first, steps: k - first, rattles, peak, peaks });
      first = -1;
    }
  }
  return out;
}

/**
 * A visit's time on the stage after its voice's beat, as the spec's table shows it (its time seen, and the second the first two once took
 * to fade, less the turn of the view to it): it stays while she looks, so this is what a player who looks at it for that long sees.
 */
const stageTime = (n: number): number => {
  const v = VISITS[n - 1]!;
  return v.seen + (v.leave === "fade" ? 1 : 0) - v.turn;
};

const LEGS: Record<string, number> = { "thigh.left": -1, "shin.left": -1, "thigh.right": 1, "shin.right": 1 };

describe("the shake", () => {
  it("names its joints: head, neck, chest, the arms' upper and lower parts, the hands, the thighs and the shins", () => {
    expect([...JOINTS]).toEqual([
      "head", "neck", "chest", "arm.upper.left", "arm.upper.right", "arm.lower.left", "arm.lower.right", "hand.left", "hand.right",
      "thigh.left", "thigh.right", "shin.left", "shin.right",
    ]);
  });

  it("shakes a part in bursts: a vibration of 12 to 20 a second, rattled once a swing from the step before it moves, dead still between", () => {
    expect([...SHAKE_HZ]).toEqual([12, 20]);
    for (const visit of [1, 4, 7]) {
      let bursts = 0;
      for (const seed of [3, 4, 5]) {
        const f = run(seed, visit, false, visit === 1 ? 2.5 : 6, TICK);
        for (const j of JOINTS) {
          for (const b of burstsOf(f, j)) {
            bursts++;
            const where = `${j}, visit ${visit}, seed ${seed}`;
            // The rattle that began it, heard in the step before it first moved.
            expect(f[b.first - 1]!.rattled, where).toContain(j);
            // A rattle at its start and one each swing: 12 to 20 swings a second over its length.
            const seconds = b.steps * TICK;
            expect((b.rattles - 1) / seconds, where).toBeLessThanOrEqual(20 + 1e-9);
            expect((b.rattles + 1) / seconds, where).toBeGreaterThanOrEqual(12);
            // Many swings, not a turn and a hold: it comes back near rest within every swing.
            expect(b.rattles, where).toBeGreaterThanOrEqual(3);
          }
          // Between bursts, every step of it at rest: nothing drifts.
          for (const fr of f) if (!fr.shaking[j]) expect(size(fr.angles[j]), j).toBe(0);
        }
      }
      expect(bursts, `visit ${visit}`).toBeGreaterThan(2);
    }
  });

  it("is not a clean sine: the swings of a burst differ in size", () => {
    let spread = 0;
    let n = 0;
    for (const seed of [1, 2, 3, 4]) {
      const f = run(seed, 7, false, 4, TICK);
      for (const j of JOINTS) {
        for (const b of burstsOf(f, j)) {
          // The swings of its middle, past its rise and before its fall.
          const mid = b.peaks.slice(1, -1);
          if (mid.length < 4) continue;
          spread += (Math.max(...mid) - Math.min(...mid)) / Math.max(...mid);
          n++;
        }
      }
    }
    expect(n).toBeGreaterThan(10);
    // On the mean, the largest swing of a burst is at least a quarter again its smallest.
    expect(spread / n).toBeGreaterThan(0.2);
  });

  it("shakes harder the nearer it comes, by how far its tip travels: the head's 5 to 30 cm, the feet's 10 to 45 cm, an arm's hand 5 to 13 cm and the chest's 2 to 4 cm", () => {
    expect([...HEAD_TRAVEL]).toEqual([0.05, 0.3]);
    expect([...LIMB_TRAVEL]).toEqual([0.1, 0.45]);
    expect([...ARM_TRAVEL]).toEqual([0.05, 0.13]);
    expect([...CHEST_TRAVEL]).toEqual([0.02, 0.04]);
    const sk = creatureSkeleton();
    const segs = sk.segments;
    // Far ahead, so the head's turn to the eye is the same at rest and moved.
    const at = { x: 0, y: 0, z: 0, yaw: 0 };
    const eye = { x: -0.15, y: 9.3, z: 1e5 };
    /** Each joint's segment and all that hangs from it, and their corners once each. */
    const below = (j: Joint): number[] => {
      const top = segs.findIndex((g) => g.joint === j);
      return segs.map((_, i) => i).filter((i) => {
        for (let k = i; k >= 0; k = segs[k]!.parent) if (k === top) return true;
        return false;
      });
    };
    const corners = segs.map((g) => {
      const seen = new Set<string>();
      const out: number[] = [];
      for (let i = 0; i < g.geometry.positions.length; i += 3) {
        const key = `${g.geometry.positions[i]},${g.geometry.positions[i + 1]},${g.geometry.positions[i + 2]}`;
        if (seen.has(key)) continue;
        seen.add(key);
        out.push(g.geometry.positions[i]!, g.geometry.positions[i + 1]!, g.geometry.positions[i + 2]!);
      }
      return out;
    });
    const apply = (m: ArrayLike<number>, c: number[], k: number): [number, number, number] => [
      c[k]! * m[0]! + c[k + 1]! * m[4]! + c[k + 2]! * m[8]! + m[12]!,
      c[k]! * m[1]! + c[k + 1]! * m[5]! + c[k + 2]! * m[9]! + m[13]!,
      c[k]! * m[2]! + c[k + 1]! * m[6]! + c[k + 2]! * m[10]! + m[14]!,
    ];
    const rest = poseSkeleton(sk, null, at, eye).map((m) => m.slice());
    const lists = Object.fromEntries(JOINTS.map((j) => [j, below(j)])) as Record<Joint, number[]>;
    const alone = Object.fromEntries(JOINTS.map((j) => [j, { yaw: 0, pitch: 0, roll: 0 }])) as Record<Joint, { yaw: number; pitch: number; roll: number }>;
    const held: Float32Array[] = [];
    /** How far the farthest-moving corner of joint `j`'s part goes, with only its own angles (and the head its shift). */
    const travel = (j: Joint, a: { yaw: number; pitch: number; roll: number }, head: { x: number; y: number; z: number }): number => {
      alone[j] = a;
      const ms = poseSkeleton(sk, alone, at, eye, held, j === "head" ? head : null);
      alone[j] = { yaw: 0, pitch: 0, roll: 0 };
      let most = 0;
      for (const i of lists[j]) {
        const c = corners[i]!;
        for (let k = 0; k < c.length; k += 3) {
          const p = apply(ms[i]!, c, k);
          const q = apply(rest[i]!, c, k);
          most = Math.max(most, Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]));
        }
      }
      return most;
    };
    type Kind = "head" | "limb" | "arm" | "chest";
    const kind = (j: Joint): Kind => (j === "head" || j === "neck" ? "head" : j === "chest" ? "chest" : j.startsWith("arm") || j.startsWith("hand") ? "arm" : "limb");
    const mean: Record<Kind, (number | null)[]> = { head: [], limb: [], arm: [], chest: [] };
    const lerpIn = (r: readonly [number, number], t: number): number => r[0] + (r[1] - r[0]) * t;
    for (let visit = 1; visit <= 7; visit++) {
      const share = (visit - 1) / 6;
      const most: Record<Kind, number> = { head: lerpIn(HEAD_TRAVEL, share), limb: lerpIn(LIMB_TRAVEL, share), arm: lerpIn(ARM_TRAVEL, share), chest: lerpIn(CHEST_TRAVEL, share) };
      const peaks: Record<Kind, number[]> = { head: [], limb: [], arm: [], chest: [] };
      for (const seed of [1, 2, 3]) {
        const t = createTwitch(seed);
        const peak = Object.fromEntries(JOINTS.map((j) => [j, 0])) as Record<Joint, number>;
        for (let k = 0; k < 5 / TICK; k++) {
          const s = t.step(TICK, visit, false);
          for (const j of JOINTS) {
            const a = s.angles[j];
            if (a.yaw === 0 && a.pitch === 0 && a.roll === 0) {
              if (peak[j] > 0) {
                // A burst ended: never past its visit's travel, and (the head's and the legs', which no copies' spacing holds back) never far short of it.
                expect(peak[j], `${j}, visit ${visit}, seed ${seed}`).toBeLessThanOrEqual(most[kind(j)] * 1.03);
                if (kind(j) === "head" || kind(j) === "limb") expect(peak[j], `${j}, visit ${visit}, seed ${seed}`).toBeGreaterThanOrEqual(0.4 * most[kind(j)]);
                peaks[kind(j)].push(peak[j]);
                peak[j] = 0;
              }
              continue;
            }
            peak[j] = Math.max(peak[j], travel(j, a, s.head));
          }
        }
      }
      expect(peaks.head.length + peaks.limb.length + peaks.arm.length + peaks.chest.length, `visit ${visit}`).toBeGreaterThan(0);
      // On the mean, near its visit's travel.
      for (const k of ["head", "limb"] as const) {
        if (peaks[k].length > 0) expect(peaks[k].reduce((a, b) => a + b, 0) / peaks[k].length, `${k}, visit ${visit}`).toBeGreaterThanOrEqual(0.65 * most[k]);
      }
      for (const k of ["head", "limb", "arm", "chest"] as const) mean[k].push(peaks[k].length > 0 ? peaks[k].reduce((a, b) => a + b, 0) / peaks[k].length : null);
    }
    // Rising from visit to visit, where both shook it.
    for (const k of ["head", "limb"] as const) {
      let compared = 0;
      for (let n = 1; n < 7; n++) {
        const a = mean[k][n - 1], b = mean[k][n];
        if (a === null || a === undefined || b === null || b === undefined) continue;
        expect(b, `${k}, visit ${n + 1} over ${n}`).toBeGreaterThan(a);
        compared++;
      }
      expect(compared, k).toBeGreaterThanOrEqual(4);
    }
  });

  it("shakes one joint of an arm at a time, and keeps a hand's copies overlapping at every visit, the chest shaking as well: its hand at most 17 cm out at the hold", () => {
    const sk = creatureSkeleton();
    const segs = sk.segments;
    const at = { x: 0, y: 0, z: 0, yaw: 0 };
    const eye = { x: -0.15, y: 9.3, z: 1e5 };
    const hands = ["hand.left", "hand.right"].map((name) => segs.findIndex((g) => g.name === name));
    const corners = hands.map((i) => Array.from(segs[i]!.geometry.positions));
    // The hand's width: its narrowest extent.
    const g = corners[0]!;
    const ext = [0, 1, 2].map((a) => {
      let lo = Infinity, hi = -Infinity;
      for (let k = a; k < g.length; k += 3) {
        lo = Math.min(lo, g[k]!);
        hi = Math.max(hi, g[k]!);
      }
      return hi - lo;
    });
    const width = Math.min(...ext);
    expect(width).toBeCloseTo(0.2, 2);
    const rest = poseSkeleton(sk, null, at, eye).map((m) => m.slice());
    const arms = (["left", "right"] as const).map((side) => [`arm.upper.${side}`, `arm.lower.${side}`, `hand.${side}`] as Joint[]);
    const pose: Float32Array[][] = [[], [], [], []];
    let together = 0;
    let widest = 0;
    let farthest = 0;
    // Each step's checks kept as their worst case and where it fell, asserted once after the loops: a failing step still fails the test.
    let armJoints = 0;
    let armAt = "";
    let gapAt = "";
    /** A vertex of the hand placed by a pose's matrix, written in place. */
    const put = (m: ArrayLike<number>, c: number[], k: number, out: [number, number, number]): void => {
      out[0] = c[k]! * m[0]! + c[k + 1]! * m[4]! + c[k + 2]! * m[8]! + m[12]!;
      out[1] = c[k]! * m[1]! + c[k + 1]! * m[5]! + c[k + 2]! * m[9]! + m[13]!;
      out[2] = c[k]! * m[2]! + c[k + 1]! * m[6]! + c[k + 2]! * m[10]! + m[14]!;
    };
    const a = [0, 1, 2, 3].map((): [number, number, number] => [0, 0, 0]);
    const r: [number, number, number] = [0, 0, 0];
    for (let visit = 1; visit <= 7; visit++) {
      for (const seed of [1, 2, 3, 4]) {
        const t = createTwitch(seed + 10 * visit);
        for (let k = 0; k < 4 / TICK; k++) {
          const s = t.step(TICK, visit, false);
          // One joint of each arm at a time.
          for (const arm of arms) {
            let n = 0;
            for (const j of arm) if (size([s.angles[j].yaw, s.angles[j].pitch, s.angles[j].roll]) > 0) n++;
            if (n > armJoints) {
              armJoints = n;
              armAt = `visit ${visit}`;
            }
          }
          const armShakes = arms.flat().some((j) => s.shaking[j]);
          if (!armShakes && !s.shaking.chest) continue;
          if (s.shaking.chest && armShakes) together++;
          poseSkeleton(sk, s.angles, at, eye, pose[0], s.head);
          s.past.forEach((p, i) => poseSkeleton(sk, p.angles, at, eye, pose[i + 1], p.head));
          hands.forEach((h, n) => {
            const c = corners[n]!;
            for (let v = 0; v < c.length; v += 3) {
              for (let i = 0; i < 4; i++) put(pose[i]![h]!, c, v, a[i]!);
              // Each copy within the hand's width of the next: they overlap into one blur.
              for (let i = 0; i < 3; i++) {
                const gap = Math.hypot(a[i]![0] - a[i + 1]![0], a[i]![1] - a[i + 1]![1], a[i]![2] - a[i + 1]![2]);
                if (gap > widest) {
                  widest = gap;
                  gapAt = `visit ${visit}, seed ${seed}, step ${k}`;
                }
              }
              put(rest[h]!, c, v, r);
              farthest = Math.max(farthest, Math.hypot(a[0]![0] - r[0], a[0]![1] - r[1], a[0]![2] - r[2]));
            }
          });
        }
      }
    }
    expect(armJoints, armAt).toBeLessThanOrEqual(1);
    expect(widest, gapAt).toBeLessThan(width);
    // The chest and an arm shook together, often.
    expect(together).toBeGreaterThan(500);
    expect(widest).toBeGreaterThan(0.05);
    // The hand's travel: the chest's and its arm's together, at most 17 cm.
    expect(farthest).toBeLessThanOrEqual(0.17 * 1.03);
    // Seconds, not minutes: every step's checks are numbers kept, not an assertion a vertex.
  }, timeLimit(20_000));

  it("lays no swing near a multiple of 30 a second, so no frame rate shows it as a slow lean", () => {
    for (let hz = SHAKE_HZ[0]; hz <= SHAKE_HZ[1] + 1e-9; hz += 0.05) {
      for (const rate of [hz, hz * ACROSS_RATE]) {
        const off = Math.abs(rate - 30 * Math.round(rate / 30));
        expect(off, `${rate.toFixed(2)} Hz`).toBeGreaterThanOrEqual(5);
      }
    }
  });

  it("times each rattle by its step of the clock and hears at most 3 in any 33 ms, never two within 8 ms, alike at 30 and at 144 frames a second", () => {
    expect(RATTLE_SPAN * TICK).toBeCloseTo(1 / 30, 9);
    expect(RATTLES_A_SPAN).toBe(3);
    // Never two within 8 ms: two steps of the clock apart at least.
    expect(RATTLE_GAP).toBe(2);
    expect(RATTLE_GAP * TICK).toBeGreaterThanOrEqual(0.008);
    for (const visit of [1, 4, 7]) {
      /** Every rattle at its played time from the beat, its joint and whether it is heard. */
      const play = (dt: number): string[] => {
        const t = createTwitch(31);
        const out: string[] = [];
        let played = 0;
        for (let k = 0; played < 6 - 1e-9; k++) {
          played += dt;
          const s = t.step(dt, visit, false);
          expect(s.rattleAge).toHaveLength(s.rattled.length);
          expect(s.rattleHeard).toHaveLength(s.rattled.length);
          s.rattled.forEach((j, i) => {
            const age = s.rattleAge[i]!;
            expect(age).toBeGreaterThanOrEqual(-1e-9);
            expect(age).toBeLessThan(dt + TICK);
            out.push(`${(played - age).toFixed(6)} ${j} ${s.rattleHeard[i]}`);
          });
        }
        return out;
      };
      const a = play(1 / 30);
      const b = play(1 / 144);
      expect(a.length, `visit ${visit}`).toBeGreaterThan(0);
      // Of the same played time: those within 6 s at both.
      const upTo = (l: string[]): string[] => l.filter((x) => Number(x.split(" ")[0]) <= 5.9);
      expect(upTo(a), `visit ${visit}`).toEqual(upTo(b));
      const heard = a.filter((x) => x.endsWith("true")).map((x) => Number(x.split(" ")[0]));
      for (let i = 0; i + RATTLES_A_SPAN < heard.length; i++) expect(heard[i + RATTLES_A_SPAN]! - heard[i]!, `visit ${visit}`).toBeGreaterThanOrEqual(RATTLE_SPAN * TICK - 1e-6);
      for (let i = 0; i + 1 < heard.length; i++) expect(heard[i + 1]! - heard[i]!, `visit ${visit}`).toBeGreaterThanOrEqual(RATTLE_GAP * TICK - 1e-6);
      if (visit === 7) expect(a.some((x) => x.endsWith("false"))).toBe(true);
    }
  });

  it("at the first visit: one or two bursts of 0.3 to 0.6 s, the head's first within 0.3 s of the beat, one part at a time", () => {
    const after = stageTime(1);
    let two = 0;
    for (let seed = 1; seed <= 16; seed++) {
      for (const dt of [1 / 30, 1 / 60, 1 / 144]) {
        const f = run(seed, 1, false, after, dt);
        const where = `seed ${seed}, dt ${dt}`;
        const all = JOINTS.flatMap((j) => burstsOf(f, j).map((b) => ({ j, ...b })));
        // Those still under way at the record's end count too.
        const open = JOINTS.filter((j) => off(f.at(-1)!, j));
        expect(all.length + open.length, where).toBeGreaterThanOrEqual(1);
        expect(all.length + open.length, where).toBeLessThanOrEqual(2);
        all.sort((a, b) => a.first - b.first);
        expect(all[0]!.j, where).toBe("head");
        expect(all[0]!.first * dt, where).toBeLessThanOrEqual(0.3);
        for (const b of all) {
          // Its length, from the step it first moved to the first it stood still, within a step of a burst's.
          expect(b.steps * dt, `${b.j}, ${where}`).toBeGreaterThanOrEqual(0.3 - dt - 1e-9);
          expect(b.steps * dt, `${b.j}, ${where}`).toBeLessThanOrEqual(0.6 + dt + 1e-9);
        }
        if (all.length + open.length === 2) two++;
        for (const fr of f) expect(turnedAt(fr), where).toBeLessThanOrEqual(1);
      }
    }
    // Most often two: the head, then one other part.
    expect(two).toBeGreaterThan(16);
  });

  it("by the sixth and the hold: long bursts, several parts at once most of the time", () => {
    for (const visit of [6, 7]) {
      for (const seed of [1, 2, 3, 99]) {
        const seconds = visit === 7 ? stageTime(7) : 2;
        const f = run(seed, visit, false, seconds, 1 / 60);
        // From the first burst on.
        const from = f.findIndex((fr) => turnedAt(fr) > 0);
        const rest = f.slice(from);
        const several = rest.filter((fr) => turnedAt(fr) >= 3).length / rest.length;
        const any = rest.filter((fr) => turnedAt(fr) >= 1).length / rest.length;
        expect(from / 60, `visit ${visit}, seed ${seed}`).toBeLessThanOrEqual(0.3);
        expect(several, `visit ${visit}, seed ${seed}`).toBeGreaterThan(0.6);
        expect(any, `visit ${visit}, seed ${seed}`).toBeGreaterThan(0.9);
        let longest = 0;
        for (const j of JOINTS) for (const b of burstsOf(f, j)) longest = Math.max(longest, b.steps / 60);
        expect(longest, `visit ${visit}, seed ${seed}`).toBeGreaterThan(0.6);
      }
    }
  });

  it("shakes more and more of the time, and more parts together, from the first visit to the sixth and the hold", () => {
    const share: number[] = [];
    const together: number[] = [];
    for (let visit = 1; visit <= 7; visit++) {
      let on = 0;
      let parts = 0;
      let steps = 0;
      for (let seed = 1; seed <= 8; seed++) {
        // The same two seconds from each beat.
        for (const fr of run(seed, visit, false, 2, 1 / 60)) {
          const n = turnedAt(fr);
          if (n > 0) on++;
          parts += n;
          steps++;
        }
      }
      share.push(on / steps);
      together.push(parts / steps);
    }
    for (let n = 1; n < 6; n++) {
      // Near all of the time from the fourth on: the share may stand still there.
      expect(share[n]!, `share, visit ${n + 1} over ${n}`).toBeGreaterThanOrEqual(share[n - 1]! - 0.02);
      expect(together[n]!, `together, visit ${n + 1} over ${n}`).toBeGreaterThan(together[n - 1]!);
    }
    expect(share[6]!).toBeGreaterThanOrEqual(share[5]! - 0.02);
    expect(together[6]!).toBeGreaterThanOrEqual(together[5]!);
  });

  it("shakes each visit from its beat, the first burst within 0.3 s of it, at every visit's own time on the stage", () => {
    for (let n = 1; n <= 7; n++) {
      for (let seed = 1; seed <= 8; seed++) {
        const f = run(seed, n, false, stageTime(n), 1 / 60);
        const first = f.findIndex((fr) => fr.rattled.length > 0);
        expect(first, `visit ${n}, seed ${seed}`).toBeGreaterThanOrEqual(0);
        expect((first + 1) / 60, `visit ${n}, seed ${seed}`).toBeLessThanOrEqual(0.3);
      }
    }
  });

  it("only lifts a leg, and one leg at a time: a thigh by a twist and a roll outward, a shin by a roll outward alone", () => {
    for (let visit = 1; visit <= 7; visit++) {
      let legs = 0;
      for (const seed of [40, 41, 42]) {
        for (const fr of run(seed + visit, visit, false, 8, 1 / 60)) {
          const left = off(fr, "thigh.left") || off(fr, "shin.left");
          const right = off(fr, "thigh.right") || off(fr, "shin.right");
          expect(left && right, `visit ${visit}`).toBe(false);
          for (const p of [fr, ...fr.past]) {
            for (const j of ["thigh.left", "thigh.right", "shin.left", "shin.right"] as const) {
              const [yaw, pitch, roll] = p.angles[j];
              expect(pitch, `${j} at visit ${visit}`).toBe(0);
              expect(roll! * LEGS[j]!, `${j} at visit ${visit}`).toBeGreaterThanOrEqual(0);
              if (j.startsWith("shin")) expect(yaw, `${j} at visit ${visit}`).toBe(0);
            }
          }
          if (left || right) legs++;
        }
      }
      if (visit >= 3) expect(legs, `visit ${visit}`).toBeGreaterThan(0);
    }
  });

  it("keeps the poses of the last 50 ms for the smear: each past pose is exactly the pose its lag ago, a part counted shaking until its last moves have passed", () => {
    expect(SMEAR_LAGS.map((l) => l * TICK * 1000)).toEqual([4, 8, 12].map((t) => expect.closeTo((t * 1000) / 240, 9)));
    expect(SMEAR_LAGS.at(-1)! * TICK).toBeGreaterThanOrEqual(0.04);
    expect(SMEAR_LAGS.at(-1)! * TICK).toBeLessThanOrEqual(0.06);
    const f = run(8, 7, false, 3, TICK);
    for (let k = 0; k < f.length; k++) {
      SMEAR_LAGS.forEach((lag, i) => {
        const then = k - lag;
        for (const j of JOINTS) {
          const want = then >= 0 ? f[then]!.angles[j] : [0, 0, 0];
          expect(f[k]!.past[i]!.angles[j], `${j}, step ${k}, lag ${lag}`).toEqual(want);
        }
        expect(f[k]!.past[i]!.head, `head, step ${k}, lag ${lag}`).toEqual(then >= 0 ? f[then]!.head : [0, 0, 0]);
      });
      // Shaking while any of its kept poses is turned; still once all are at rest.
      for (const j of JOINTS) {
        const moves = [f[k]!.angles[j], ...f[k]!.past.map((p) => p.angles[j])].some((a) => size(a) > 0);
        if (moves) expect(f[k]!.shaking[j], `${j}, step ${k}`).toBe(true);
        let quiet = true;
        for (let m = Math.max(0, k - SMEAR_LAGS.at(-1)! - 1); m <= k; m++) if (size(f[m]!.angles[j]) > 0) quiet = false;
        // (A burst begun in this step has not moved yet, and counts already.)
        if (quiet && !f[k]!.rattled.includes(j) && k > SMEAR_LAGS.at(-1)! + 2) expect(f[k]!.shaking[j], `${j}, step ${k}`).toBe(false);
      }
    }
  });

  it("calm: nothing shakes, nothing is smeared and nothing rattles, at every visit; the head at rest on the eye", () => {
    for (let visit = 1; visit <= 7; visit++) {
      for (const seed of [1, 2, 3]) {
        for (const fr of run(seed, visit, true, 10, 1 / 60)) {
          expect(fr.rattled, `visit ${visit}`).toEqual([]);
          expect(fr.head).toEqual([0, 0, 0]);
          for (const j of JOINTS) {
            expect(size(fr.angles[j]), `${j}, visit ${visit}`).toBe(0);
            expect(fr.shaking[j], `${j}, visit ${visit}`).toBe(false);
            for (const p of fr.past) expect(size(p.angles[j]), `${j}, visit ${visit}`).toBe(0);
          }
        }
      }
    }
  });

  it("shakes the same way for the same seed and played time, and another way for another seed", () => {
    // Uneven frames, as a browser hands them.
    const dts = (k: number): number => [1 / 60, 1 / 144, 1 / 30, 0.1, 1 / 90][k % 5]!;
    const plan = (seed: number): Frame[] => [...run(seed, 1, false, 8, dts), ...run(seed, 6, false, 8, dts), ...run(seed, 4, true, 8, dts)];
    expect(plan(20261204)).toEqual(plan(20261204));
    expect(plan(20261204)).not.toEqual(plan(20261205));
  });

  it("counts played time only: a step of nothing moves nothing, and with no visit on the stage every part is still and nothing begins", () => {
    const t = createTwitch(4);
    for (let k = 0; k < 600; k++) t.step(1 / 60, 7, false);
    const before = JSON.stringify(t.step(0, 7, false));
    const held = t.step(0, 7, false);
    expect(JSON.stringify(held)).toBe(before);
    expect(held.rattled).toEqual([]);
    for (let k = 0; k < 600; k++) t.step(1 / 60, 0, false);
    const rest = t.step(1 / 60, 0, false);
    expect(rest.rattled).toEqual([]);
    expect([rest.head.x, rest.head.y, rest.head.z]).toEqual([0, 0, 0]);
    for (const j of JOINTS) {
      expect(Math.hypot(rest.angles[j].yaw, rest.angles[j].pitch, rest.angles[j].roll), j).toBe(0);
      expect(rest.shaking[j], j).toBe(false);
    }
  });

  it("starts afresh at each visit: nothing begins before it, nothing is carried into it, and its shaking is its own whatever came before", () => {
    const t = createTwitch(12);
    const play = (visit: number, seconds: number): Frame[] => {
      const out: Frame[] = [];
      for (let k = 0; k < Math.round(seconds * 60); k++) {
        const s = t.step(1 / 60, visit, false);
        const shaking = {} as Record<Joint, boolean>;
        for (const j of JOINTS) shaking[j] = s.shaking[j];
        out.push({
          angles: copyAngles(s.angles),
          head: [s.head.x, s.head.y, s.head.z],
          shaking,
          past: s.past.map((p) => ({ angles: copyAngles(p.angles), head: [p.head.x, p.head.y, p.head.z] as [number, number, number] })),
          rattled: [...s.rattled],
        });
      }
      return out;
    };
    for (const fr of play(0, 3)) expect(fr.rattled).toEqual([]);
    play(1, 2.3);
    play(7, 1.3);
    const between = play(0, 1);
    for (const fr of between) {
      expect(fr.rattled).toEqual([]);
      for (const j of JOINTS) {
        expect(size(fr.angles[j]), j).toBe(0);
        for (const p of fr.past) expect(size(p.angles[j]), j).toBe(0);
      }
    }
    const after = play(4, 0.7);
    const fresh = run(12, 4, false, 0.7, 1 / 60);
    expect(after).toEqual(fresh.slice(0, after.length));
  });

  it("shakes alike at 30 and at 144 frames a second: the same rattles in the same order, the same poses and smear at the same played time", () => {
    for (const visit of [1, 4, 7]) {
      const a = run(77, visit, false, 6, 1 / 30).slice(0, 180);
      const b = run(77, visit, false, 6, 1 / 144).slice(0, 864);
      expect(a.flatMap((fr) => fr.rattled)).toEqual(b.flatMap((fr) => fr.rattled));
      expect(a.flatMap((fr) => fr.rattled).length).toBeGreaterThan(0);
      // Every sixth of a second both have played the same whole steps of the clock.
      for (let k = 1; 5 * k <= a.length && 24 * k <= b.length; k++) {
        const x = a[5 * k - 1]!;
        const y = b[24 * k - 1]!;
        for (const j of JOINTS) {
          for (let i = 0; i < 3; i++) expect(x.angles[j][i]!, `visit ${visit}, ${j} at ${k / 6} s`).toBeCloseTo(y.angles[j][i]!, 12);
          for (let p = 0; p < SMEAR_LAGS.length; p++) for (let i = 0; i < 3; i++) expect(x.past[p]!.angles[j][i]!).toBeCloseTo(y.past[p]!.angles[j][i]!, 12);
          expect(x.shaking[j]).toBe(y.shaking[j]);
        }
        for (let i = 0; i < 3; i++) expect(x.head[i]!).toBeCloseTo(y.head[i]!, 12);
      }
    }
  });

  it("makes nothing in the code each step and each frame runs: no closure, no array, no object, in the shake's steps and the pose", () => {
    const made = ["=>", "new ", "function ", ".map(", ".flat(", ".filter(", ".slice(", "[...", "{ ...", "`"];
    const check = (file: string, heads: readonly [string, string][]): void => {
      const text = readFileSync(new URL(`../../src/game/coldOpen/${file}`, import.meta.url), "utf8");
      for (const [head, end] of heads) {
        const from = text.indexOf(head);
        expect(from, head).toBeGreaterThanOrEqual(0);
        const body = text.slice(from + head.length, text.indexOf(end, from)).replace(/\/\/.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, "");
        for (const m of made) expect(body.includes(m), `${file}: ${head} ${m}`).toBe(false);
      }
    };
    check("twitch.ts", [
      ["const tick = (): void => {", "\n  };\n"],
      ["const report = (): void => {", "\n  };\n"],
      ["const pose = (k: number): void => {", "\n  };\n"],
      ["const begin = (k: number): void => {", "\n  };\n"],
      ["const aim = (k: number): void => {", "\n  };\n"],
      ["const lever = (k: number): number => {", "\n  };\n"],
      ["step(dt, visit, calm) {", "\n    },\n"],
    ]);
    check("creatureSkeleton.ts", [
      ["export function posePlaces(", "\n}\n"],
      ["function holdClear(", "\n}\n"],
      ["function poseSegment(", "\n}\n"],
      ["function lowestOf(", "\n}\n"],
      ["export function meanPose(", "\n}\n"],
    ]);
  });

  it("makes nothing new as it steps: the same records, written in place", () => {
    const t = createTwitch(9);
    const first = t.step(1 / 60, 7, false);
    const angles = first.angles;
    const past = first.past;
    const pastAngles = past.map((p) => p.angles);
    const head = first.head;
    const shaking = first.shaking;
    for (let k = 0; k < 300; k++) {
      const s = t.step(k % 7 === 0 ? 0.1 : 1 / 60, k < 200 ? 7 : 3, false);
      expect(s.angles).toBe(angles);
      expect(s.past).toBe(past);
      s.past.forEach((p, i) => expect(p.angles).toBe(pastAngles[i]));
      expect(s.head).toBe(head);
      expect(s.shaking).toBe(shaking);
      for (const j of JOINTS) expect(s.angles[j]).toBe(angles[j]);
    }
  });
});
