// The pure parts of `tools/audio/motif.mjs`: its arguments, the files it writes, and the arc of appearances laid end to end.

export const MOTIF_USAGE = 'Usage: node tools/audio/motif.mjs [--out <dir>] [--rate <Hz>] [--gap <seconds>]';

/** Each variant's file. */
export const MOTIF_FILES = Object.freeze({
  omen: 'motif-omen.wav',
  a0: 'motif-a0.wav',
  a1: 'motif-a1.wav',
  a2: 'motif-a2.wav',
  a3: 'motif-a3.wav',
  a4: 'motif-a4.wav',
  fall: 'motif-fall.wav',
  catch: 'motif-catch.wav',
});
/** The whole arc in one file: the omen on the walk, then each appearance, a stretch of rain between. */
export const SEQUENCE_FILE = 'motif-sequence.wav';
export const SEQUENCE_ORDER = Object.freeze(['omen', 'a0', 'a1', 'a2', 'a3', 'a4']);
/** The silence before the sequence's first sound, seconds. */
export const SEQUENCE_LEAD = 0.5;

/**
 * `{ out, rate, gap }` from the arguments after the script's name, or `{ error }`. `--out` defaults to `sound/motif` on the lab disk
 * (`ENGINE_LAB`); `--rate` is the files' sample rate (48000); `--gap` is the time from one appearance's last chord to the next one's
 * first in the sequence (10 s, a stretch of the walk in the rain).
 *
 * @param {readonly string[]} argv
 * @param {Record<string, string | undefined>} env
 * @returns {{ out: string, rate: number, gap: number } | { error: string }}
 */
export function parseMotifArgs(argv, env) {
  let out = env.ENGINE_LAB ? `${env.ENGINE_LAB.replace(/\/+$/, '')}/sound/motif` : null;
  let rate = 48000;
  let gap = 10;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg !== '--out' && arg !== '--rate' && arg !== '--gap') return { error: `unknown argument ${JSON.stringify(arg)}` };
    const value = argv[i + 1];
    if (value === undefined || value.startsWith('--')) return { error: `${arg} needs a value` };
    i++;
    if (arg === '--out') out = value;
    else if (arg === '--rate') {
      if (!/^\d+$/.test(value) || Number(value) < 8000 || Number(value) > 192000) return { error: '--rate needs a sample rate from 8000 to 192000' };
      rate = Number(value);
    } else {
      if (!/^\d+(\.\d+)?$/.test(value)) return { error: '--gap needs seconds, 0 or more' };
      gap = Number(value);
    }
  }
  if (out === null) return { error: '--out is required when ENGINE_LAB is not set' };
  return { out, rate, gap };
}

/**
 * Clips laid end to end at `rate`: the first after `lead` seconds, each next one `gap` seconds after the last one's phrase ended
 * (`phraseEnd`, seconds into its clip), so its reverb's tail rings into the gap. Where clips overlap they add, held within 0.98.
 *
 * @param {readonly { left: Float32Array, right: Float32Array, phraseEnd: number }[]} clips
 * @param {number} rate
 * @param {number} gap
 * @param {number} [lead]
 * @returns {{ left: Float32Array, right: Float32Array, starts: number[] }}
 */
export function sequence(clips, rate, gap, lead = SEQUENCE_LEAD) {
  const starts = [];
  let at = lead;
  for (const c of clips) {
    starts.push(at);
    at += c.phraseEnd + gap;
  }
  const first = starts.map((s) => Math.round(s * rate));
  const length = Math.max(0, ...clips.map((c, k) => first[k] + c.left.length));
  const left = new Float32Array(length), right = new Float32Array(length);
  clips.forEach((c, k) => {
    for (let i = 0; i < c.left.length; i++) {
      left[first[k] + i] += c.left[i];
      right[first[k] + i] += c.right[i];
    }
  });
  for (const ch of [left, right]) for (let i = 0; i < length; i++) ch[i] = Math.max(-0.98, Math.min(0.98, ch[i]));
  return { left, right, starts };
}
