// A WAV file from float samples: 16-bit PCM, interleaved, with triangular dither from a fixed seed so the same samples always give the
// same bytes. Pure: no files.

/** A small seeded generator (mulberry32): the dither's draws. */
function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * The bytes of a 16-bit PCM WAV file holding `channels` (each a Float32Array of the same length, -1 to 1) at `sampleRate`. A sample past
 * full scale is held there. `dither` (on by default) adds triangular noise of one step either way before rounding.
 *
 * @param {readonly Float32Array[]} channels
 * @param {number} sampleRate
 * @param {{ dither?: boolean }} [options]
 * @returns {Buffer}
 */
export function encodeWav16(channels, sampleRate, options = {}) {
  if (channels.length === 0) throw new Error('a WAV file needs at least one channel');
  const frames = channels[0].length;
  if (channels.some((c) => c.length !== frames)) throw new Error('every channel must be as long as the first');
  const count = channels.length;
  const dataBytes = frames * count * 2;
  const out = Buffer.alloc(44 + dataBytes);
  out.write('RIFF', 0, 'ascii');
  out.writeUInt32LE(36 + dataBytes, 4);
  out.write('WAVE', 8, 'ascii');
  out.write('fmt ', 12, 'ascii');
  out.writeUInt32LE(16, 16);
  out.writeUInt16LE(1, 20);
  out.writeUInt16LE(count, 22);
  out.writeUInt32LE(sampleRate, 24);
  out.writeUInt32LE(sampleRate * count * 2, 28);
  out.writeUInt16LE(count * 2, 32);
  out.writeUInt16LE(16, 34);
  out.write('data', 36, 'ascii');
  out.writeUInt32LE(dataBytes, 40);
  const dither = options.dither !== false;
  const rand = seeded(0x2a17_93c1);
  let at = 44;
  for (let i = 0; i < frames; i++) {
    for (let c = 0; c < count; c++) {
      const x = Math.max(-1, Math.min(1, channels[c][i]));
      const noise = dither ? rand() - rand() : 0;
      const v = Math.round(x * 32767 + noise);
      out.writeInt16LE(Math.max(-32767, Math.min(32767, v)), at);
      at += 2;
    }
  }
  return out;
}
