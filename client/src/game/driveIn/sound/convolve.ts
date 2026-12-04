/**
 * A loop through a kernel, in slices: what a filter or a room makes of a sound that goes round for ever, so that what rings past the loop's
 * end is at its start. Each ear has its own kernel. The kernel and the loop are taken `BLOCK` samples at a time and multiplied as spectra
 * (a partitioned overlap-save), both ears in one transform, as a complex number's two parts. Pure arithmetic.
 */
import type { Stereo } from "../../coldOpen/sound/dsp.js";

/** The samples taken at a time: a slice makes two such blocks of the loop. */
export const BLOCK = 4096;

export type Ears = Pick<Stereo, "left" | "right">;
export type Kernel = { readonly left: Float64Array; readonly right: Float64Array };
export type Transform = (re: Float64Array, im: Float64Array) => void;

/** The forward transform of `size` (a power of two) complex numbers, in place. The inverse is the same with the two parts changed over, over `size`. */
export function transform(size: number): Transform {
  const cos = new Float64Array(size / 2), sin = new Float64Array(size / 2);
  for (let k = 0; k < size / 2; k++) {
    cos[k] = Math.cos((2 * Math.PI * k) / size);
    sin[k] = -Math.sin((2 * Math.PI * k) / size);
  }
  return (re, im) => {
    for (let i = 1, j = 0; i < size; i++) {
      let bit = size >> 1;
      for (; j & bit; bit >>= 1) j ^= bit;
      j ^= bit;
      if (i >= j) continue;
      const r = re[i] as number, m = im[i] as number;
      re[i] = re[j] as number;
      im[i] = im[j] as number;
      re[j] = r;
      im[j] = m;
    }
    for (let half = 1; half < size; half *= 2) {
      const by = size / (2 * half);
      for (let from = 0; from < size; from += 2 * half) {
        for (let k = 0; k < half; k++) {
          const a = from + k, b = a + half, c = cos[k * by] as number, s = sin[k * by] as number;
          const r = (re[b] as number) * c - (im[b] as number) * s, m = (re[b] as number) * s + (im[b] as number) * c;
          re[b] = (re[a] as number) - r;
          im[b] = (im[a] as number) - m;
          re[a] = (re[a] as number) + r;
          im[a] = (im[a] as number) + m;
        }
      }
    }
  };
}

/**
 * `to` made of `from` (of the same length, another place) through `kernel`, `ahead` samples early (half of a kernel that is the same
 * either side of its middle: no delay). Each `next` is a slice: a block of the kernel, or two of the loop.
 */
export function* loopThrough(from: Ears, to: Ears, kernel: Kernel, ahead: number): Generator<void, void> {
  const n = from.left.length, size = 2 * BLOCK, fft = transform(size);
  const parts = Math.ceil(kernel.left.length / BLOCK);
  /** Each block of the kernel as two spectra: half the ears' sum, and half their difference. */
  const both: Kernel[] = [], apart: Kernel[] = [];
  for (let p = 0; p < parts; p++) {
    const re = new Float64Array(size), im = new Float64Array(size);
    re.set(kernel.left.subarray(p * BLOCK, (p + 1) * BLOCK));
    im.set(kernel.right.subarray(p * BLOCK, (p + 1) * BLOCK));
    fft(re, im);
    const b = { left: new Float64Array(size), right: new Float64Array(size) }, a = { left: new Float64Array(size), right: new Float64Array(size) };
    for (let k = 0; k < size; k++) {
      const m = (size - k) % size;
      const lr = ((re[k] as number) + (re[m] as number)) / 2, li = ((im[k] as number) - (im[m] as number)) / 2;
      const rr = ((im[k] as number) + (im[m] as number)) / 2, ri = ((re[m] as number) - (re[k] as number)) / 2;
      b.left[k] = (lr + rr) / 2;
      b.right[k] = (li + ri) / 2;
      a.left[k] = (lr - rr) / 2;
      a.right[k] = (li - ri) / 2;
    }
    both.push(b);
    apart.push(a);
    yield;
  }
  /** The last `parts` blocks of the loop, as spectra, round and round. */
  const heard: Kernel[] = both.map(() => ({ left: new Float64Array(size), right: new Float64Array(size) }));
  const re = new Float64Array(size), im = new Float64Array(size);
  const blocks = Math.ceil(n / BLOCK);
  // From before the loop's start by the kernel's length: that is its end.
  for (let block = 1 - parts; block < blocks; block++) {
    const now = heard[(block + parts) % parts] as Kernel;
    let i = (((block - 1) * BLOCK + ahead) % n + n) % n;
    for (let k = 0; k < size; k++) {
      now.left[k] = from.left[i] as number;
      now.right[k] = from.right[i] as number;
      if (++i === n) i = 0;
    }
    fft(now.left, now.right);
    if (block >= 0) {
      re.fill(0);
      im.fill(0);
      for (let p = 0; p < parts; p++) through(heard[(block + parts - p) % parts] as Kernel, both[p] as Kernel, apart[p] as Kernel, re, im);
      fft(im, re);
      const at = block * BLOCK, count = Math.min(BLOCK, n - at);
      for (let k = 0; k < count; k++) {
        to.left[at + k] = (re[BLOCK + k] as number) / size;
        to.right[at + k] = (im[BLOCK + k] as number) / size;
      }
    }
    if (block % 2 === 0) yield;
  }
}

/** Adds one block of the loop through one block of the kernel: the spectrum by the ears' half sum, its mirror by their half difference. */
function through(z: Kernel, both: Kernel, apart: Kernel, re: Float64Array, im: Float64Array): void {
  const size = re.length;
  for (let k = 0; k < size; k++) {
    const m = (size - k) & (size - 1);
    const zr = z.left[k] as number, zi = z.right[k] as number, yr = z.left[m] as number, yi = -(z.right[m] as number);
    const br = both.left[k] as number, bi = both.right[k] as number, ar = apart.left[k] as number, ai = apart.right[k] as number;
    re[k] = (re[k] as number) + zr * br - zi * bi + yr * ar - yi * ai;
    im[k] = (im[k] as number) + zr * bi + zi * br + yr * ai + yi * ar;
  }
}
