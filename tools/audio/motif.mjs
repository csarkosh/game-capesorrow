// Renders the creature's motif, every variant, to 16-bit WAV files to be heard before it goes into a scene:
//
//   node tools/audio/motif.mjs [--out <dir>] [--rate <Hz>] [--gap <seconds>]
//
// The files go to `sound/motif` on the lab disk (`ENGINE_LAB`) unless `--out` says otherwise: one per variant (`motif-a0.wav` to
// `motif-a4.wav`, `motif-omen.wav`, `motif-fall.wav`, `motif-catch.wav`) and `motif-sequence.wav`, the omen then the five appearances
// with a stretch of rain between each. The samples are the game's own (`client/src/game/coldOpen/motifVoice.ts`), read straight from
// its TypeScript by Node's type stripping: a resolve hook maps the client's `./x.js` imports to the `./x.ts` beside them.
import { mkdirSync, writeFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { join } from 'node:path';
import { MOTIF_FILES, MOTIF_USAGE, SEQUENCE_FILE, SEQUENCE_ORDER, parseMotifArgs, sequence } from './lib/motifTool.mjs';
import { encodeWav16 } from './lib/wav.mjs';

registerHooks({
  resolve(specifier, context, next) {
    try {
      return next(specifier, context);
    } catch (err) {
      if (/^\.\.?\//.test(specifier) && specifier.endsWith('.js')) return next(`${specifier.slice(0, -3)}.ts`, context);
      throw err;
    }
  },
});

const args = parseMotifArgs(process.argv.slice(2), process.env);
if ('error' in args) {
  console.error(`${args.error}\n${MOTIF_USAGE}`);
  process.exit(2);
}

const here = new URL('../../client/src/game/coldOpen/', import.meta.url);
const { motifScore, MOTIF_VARIANTS } = await import(new URL('motif.ts', here).href);
const { renderMotif } = await import(new URL('motifVoice.ts', here).href);

mkdirSync(args.out, { recursive: true });
const clips = new Map();
for (const variant of MOTIF_VARIANTS) {
  const score = motifScore(variant);
  const s = renderMotif(score, args.rate);
  clips.set(variant, { left: s.left, right: s.right, phraseEnd: score.end });
  let peak = 0;
  for (const ch of [s.left, s.right]) for (const x of ch) peak = Math.max(peak, Math.abs(x));
  const file = join(args.out, MOTIF_FILES[variant]);
  writeFileSync(file, encodeWav16([s.left, s.right], args.rate));
  const pause = score.pause === null ? '' : `, pause ${score.pause} s`;
  console.log(`${file}: ${(s.left.length / args.rate).toFixed(2)} s, peak ${(20 * Math.log10(peak)).toFixed(1)} dBFS${pause}`);
}
const seq = sequence(SEQUENCE_ORDER.map((v) => clips.get(v)), args.rate, args.gap);
const seqFile = join(args.out, SEQUENCE_FILE);
writeFileSync(seqFile, encodeWav16([seq.left, seq.right], args.rate));
console.log(`${seqFile}: ${(seq.left.length / args.rate).toFixed(2)} s, appearances at ${seq.starts.map((t) => t.toFixed(1)).join(', ')} s`);
