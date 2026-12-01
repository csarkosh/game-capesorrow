import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { APPEARANCES, MOTIF_VARIANTS, motifScore, type MotifVariant } from "../../src/game/coldOpen/motif.js";
import { MOTIF_PEAK, MOTIF_TAIL, motifLength, renderMotif, type MotifSamples } from "../../src/game/coldOpen/motifVoice.js";

const RATE = 48_000;
const cache = new Map<MotifVariant, MotifSamples>();
const render = (v: MotifVariant): MotifSamples => {
  let s = cache.get(v);
  if (!s) cache.set(v, (s = renderMotif(motifScore(v), RATE)));
  return s;
};
const hash = (s: MotifSamples): string =>
  createHash("sha256").update(new Uint8Array(s.left.buffer)).update(new Uint8Array(s.right.buffer)).digest("hex");
const peak = (s: MotifSamples): number => {
  let p = 0;
  for (const ch of [s.left, s.right]) for (let i = 0; i < ch.length; i++) p = Math.max(p, Math.abs(ch[i] as number));
  return p;
};
const rms = (s: MotifSamples, from = 0, to = s.left.length): number => {
  let sum = 0;
  for (const ch of [s.left, s.right]) for (let i = from; i < to; i++) sum += (ch[i] as number) ** 2;
  return Math.sqrt(sum / (2 * Math.max(to - from, 1)));
};

/** An in-place radix-2 FFT of a power-of-two length. */
function fft(re: Float64Array, im: Float64Array): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j] as number, re[i] as number];
      [im[i], im[j]] = [im[j] as number, im[i] as number];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const w = (-2 * Math.PI) / len;
    for (let i = 0; i < n; i += len) {
      for (let k = 0; k < len / 2; k++) {
        const c = Math.cos(w * k), s = Math.sin(w * k);
        const a = i + k, b = a + len / 2;
        const xr = (re[b] as number) * c - (im[b] as number) * s, xi = (re[b] as number) * s + (im[b] as number) * c;
        re[b] = (re[a] as number) - xr;
        im[b] = (im[a] as number) - xi;
        re[a] = (re[a] as number) + xr;
        im[a] = (im[a] as number) + xi;
      }
    }
  }
}

/** The render's average power spectrum (Hann windows of 8192, half overlapped, both channels): its centroid (Hz) and its share above 3 kHz (dB). */
function spectrum(s: MotifSamples): { centroid: number; above3k: number } {
  const N = 8192;
  const power = new Float64Array(N / 2);
  const re = new Float64Array(N), im = new Float64Array(N);
  for (const ch of [s.left, s.right]) {
    for (let at = 0; at + N <= ch.length; at += N / 2) {
      for (let i = 0; i < N; i++) {
        re[i] = (ch[at + i] as number) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (N - 1)));
        im[i] = 0;
      }
      fft(re, im);
      for (let k = 0; k < N / 2; k++) power[k] = (power[k] as number) + (re[k] as number) ** 2 + (im[k] as number) ** 2;
    }
  }
  let total = 0, weighted = 0, high = 0;
  for (let k = 1; k < N / 2; k++) {
    const f = (k * RATE) / N, p = power[k] as number;
    total += p;
    weighted += f * p;
    if (f >= 3000) high += p;
  }
  return { centroid: weighted / total, above3k: 10 * Math.log10(high / total) };
}

/** The loudness of the whole arc (the omen and the five appearances), RMS over each phrase's sounding stretch, in dB. */
const arcLoudness = (): number => {
  let sum = 0, count = 0;
  for (const v of ["omen", "a0", "a1", "a2", "a3", "a4"] as const) {
    const s = render(v), r = rms(s, 0, Math.ceil(motifScore(v).end * RATE));
    sum += r * r * Math.ceil(motifScore(v).end * RATE);
    count += Math.ceil(motifScore(v).end * RATE);
  }
  return 10 * Math.log10(sum / count);
};

/** The arc's loudness the scene was mixed for, dB RMS over the phrases. */
const ARC_LOUDNESS = -20.6;

describe("the instrument as heard", () => {
  it("has not changed by a single sample", () => {
    // The bowed steel's samples: every variant at 48 kHz, the dry a0, and the catch at 44.1 kHz.
    const PINNED: Record<MotifVariant, string> = {
      omen: "c33a26a95164d2165697ca93161503b85d6e47133cd35b451a3be0e5af7b9282",
      a0: "d3944cb5290606c6383a4ec337833f1ee5ef2a8f36cbf70c837c46947ef0e046",
      a1: "2b88f5bd01683afeec9f7ab993c4e2a0bf08f4c110ae53be3d954ebd8cca6a9f",
      a2: "27e66cd62456dae33c46d5ad439f9fee26aa369a303fffbd1a0b4c6a0f750ca1",
      a3: "b974deb30e495ab3997d35e4053606dc22cda324a3e909ec3d5173fd1327f50a",
      a4: "bd715e6ff85b5b137997b87cb35c30b1a55c2f8aadd3ed88e0126ddcff5e74e9",
      fall: "a7c2c563cedba78cd1047c58a29bcb2b69b24ae53e2aa1aedd808d95b7a19ba6",
      catch: "35742fa48851c4e61eea1bd6cdc1769ce76da2d8697ce3250bdd6815af4fa7e5",
    };
    for (const v of MOTIF_VARIANTS) expect(hash(render(v)), v).toBe(PINNED[v]);
    expect(hash(renderMotif(motifScore("a0"), RATE, { reverb: false }))).toBe("95b4129c5de6834353ad31bc8f172fa2d977761ffebe2caf66fd2b31aec398d1");
    expect(hash(renderMotif(motifScore("catch"), 44_100))).toBe("036c27553819d2bdcc20b0d29c5718508ccdba16c0167a2750aa6fd00e1e0b56");
  });

  it("is as loud over the arc as the scene was mixed for, within 1 dB", () => {
    expect(Math.abs(arcLoudness() - ARC_LOUDNESS)).toBeLessThan(1);
  });

  it("is dark enough to sit under rain: centroid under 1 kHz, under a thousandth of the energy above 3 kHz", () => {
    const a0 = spectrum(render("a0"));
    expect(a0.centroid).toBeGreaterThan(250);
    expect(a0.centroid).toBeLessThan(350);
    expect(a0.above3k).toBeLessThan(-40);
    for (const v of ["a0", "a4", "catch"] as const) {
      const s = spectrum(render(v));
      expect(s.centroid, v).toBeLessThan(1000);
      expect(s.above3k, v).toBeLessThan(-30);
    }
  });
});

describe("the motif's instrument", () => {
  it("gives the same samples every time", () => {
    const a = render("a2");
    const b = renderMotif(motifScore("a2"), RATE);
    expect(hash(b)).toBe(hash(a));
    expect(hash(render("a3"))).not.toBe(hash(a));
  });

  it("is as long as its phrase and its reverb's tail, at any rate, and ends at rest", () => {
    for (const v of MOTIF_VARIANTS) {
      const s = render(v);
      const n = Math.ceil((motifScore(v).end + MOTIF_TAIL) * RATE);
      expect(s.left.length).toBe(n);
      expect(s.right.length).toBe(n);
      expect(motifLength(motifScore(v), RATE)).toBe(n);
      expect(s.sampleRate).toBe(RATE);
      expect(s.left[n - 1]).toBe(0);
      expect(s.right[n - 1]).toBe(0);
    }
    const at44 = renderMotif(motifScore("catch"), 44_100);
    expect(at44.left.length).toBe(Math.ceil((motifScore("catch").end + MOTIF_TAIL) * 44_100));
    expect(at44.left[at44.left.length - 1]).toBe(0);
    expect(at44.right[at44.right.length - 1]).toBe(0);
  });

  it("never clips, and none of it is silent", () => {
    expect(MOTIF_PEAK).toBeLessThanOrEqual(0.98);
    for (const v of MOTIF_VARIANTS) {
      const s = render(v);
      const p = peak(s);
      expect(p, v).toBeLessThanOrEqual(0.98);
      expect(p, v).toBeGreaterThan(0.02);
      for (const ch of [s.left, s.right]) expect(ch.every(Number.isFinite)).toBe(true);
    }
  });

  it("grows louder with each appearance, the omen and the title card's fall the softest", () => {
    const levels = APPEARANCES.map((_, i) => rms(render(`a${i}` as MotifVariant)));
    for (let i = 1; i < levels.length; i++) expect(levels[i]).toBeGreaterThan(levels[i - 1] as number);
    expect(rms(render("omen"))).toBeLessThan(levels[0] as number);
    expect(peak(render("fall"))).toBeLessThan(peak(render("a0")));
    expect(peak(render("a4"))).toBeGreaterThan(peak(render("a0")) * 1.5);
  });

  it("holds its pause: with no reverb nothing sounds between the rise and the fall", () => {
    for (const v of ["omen", "a0", "a2", "a4"] as const) {
      const score = motifScore(v);
      const dry = renderMotif(score, RATE, { reverb: false });
      const from = Math.ceil(score.riseEnd * RATE) + 1, to = Math.floor(score.fallStart * RATE) - 1;
      expect(to - from).toBeGreaterThan(RATE);
      expect(rms(dry, from, to)).toBeLessThan(1e-6);
      // And the reverb carries the town's ring into it.
      expect(rms(render(v), from, to)).toBeGreaterThan(1e-4);
    }
  });

  it("is heard climbing through the rise and sinking through the fall", () => {
    // The dry voice's zero crossings over each chord's held stretch follow its pitch.
    const score = motifScore("a0");
    const dry = renderMotif(score, RATE, { reverb: false });
    const crossings = (t0: number, t1: number): number => {
      let n = 0;
      const a = Math.floor(t0 * RATE), b = Math.floor(t1 * RATE);
      for (let i = a + 1; i < b; i++) if (((dry.left[i - 1] as number) < 0) !== ((dry.left[i] as number) < 0)) n++;
      return n / (t1 - t0);
    };
    const rate = score.chords.map((c) => {
      const top = c.at + c.swell + c.spread * (c.notes.length - 1);
      return crossings(top, top + Math.max(c.hold, 0.2));
    });
    expect(rate[1]).toBeGreaterThan(rate[0] as number);
    expect(rate[2]).toBeGreaterThan(rate[1] as number);
    expect(rate[4]).toBeLessThan(rate[3] as number);
    expect(rate[5]).toBeLessThan(rate[4] as number);
  });
});
