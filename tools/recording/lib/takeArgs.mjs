// The arguments of `npm run recording:take`, and of the three commands it runs, as data.
// Pure: no process, no files, so a test can hold every case.

export const TAKE_USAGE = 'Usage: npm run recording:take -- --out <frames dir> [--remote <port>] [--fresh] [--film title|street [--shot <id>] [--hour <h>]]';

/** The engine's recorder and encoder, from the repository root. */
export const RECORD_SCRIPT = 'node_modules/@csarkosh/engine/tools/recording/record.mjs';
export const ENCODE_SCRIPT = 'node_modules/@csarkosh/engine/tools/recording/encode.mjs';

/** Where the street film is encoded: the opening's drift and still (`client/src/game/opening/footage.ts` finds them by glob). */
export const STREET_VIDEO_FILE = 'client/assets/video/opening.drift.mp4';
export const STREET_STILL_FILE = 'client/assets/video/opening.still.webp';

/** Where the title page reads its film and still from (`client/src/game/titleAssets.ts`). */
export const VIDEO_FILE = 'client/assets/video/title.mp4';
export const STILL_FILE = 'client/assets/video/title.still.webp';

/**
 * `{ out, remote, fresh, film, shot, hour }` from the arguments after the script's name, or `{ error }`. `--out` is where the frames go (on the external
 * disk: the encoder reads them from there); `--remote` is the port of the rig's Chrome; `--fresh` clears frames already there; `--film` is
 * the page recorded, `title` (the default) or `street`, which also takes `--shot <id>` and `--hour <h>` for its address.
 *
 * @param {readonly string[]} argv
 * @returns {{ out: string, remote: number | null, fresh: boolean, film: 'title' | 'street', shot: string | null, hour: number | null } | { error: string }}
 */
export function parseTakeArgs(argv) {
  let out = null;
  let remote = null;
  let fresh = false;
  let film = 'title';
  let shot = null;
  let hour = null;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--fresh') {
      fresh = true;
    } else if (arg === '--out' || arg === '--remote' || arg === '--film' || arg === '--shot' || arg === '--hour') {
      const value = argv[i + 1];
      if (value === undefined || value.startsWith('--')) return { error: `${arg} needs a value` };
      i++;
      if (arg === '--out') out = value;
      else if (arg === '--film') {
        if (value !== 'title' && value !== 'street') return { error: '--film must be title or street' };
        film = value;
      } else if (arg === '--shot') {
        if (!/^[A-Za-z0-9]+$/.test(value)) return { error: '--shot needs an id of letters and digits' };
        shot = value;
      } else if (arg === '--hour') {
        if (!/^\d+(\.\d+)?$/.test(value) || Number(value) > 24) return { error: '--hour needs an hour from 0 to 24' };
        hour = Number(value);
      } else {
        if (!/^\d+$/.test(value) || Number(value) < 1 || Number(value) > 65535) return { error: '--remote needs a port number' };
        remote = Number(value);
      }
    } else {
      return { error: `unknown argument ${JSON.stringify(arg)}` };
    }
  }
  if (out === null) return { error: '--out is required' };
  if (film !== 'street' && (shot !== null || hour !== null)) return { error: '--shot and --hour belong to --film street' };
  return { out, remote, fresh, film, shot, hour };
}

/**
 * The film page's address from what `recording:channel` printed: its last address is the channel's address of this game, and the page is
 * `title.html` under it, or for the street film `street.html` with its
 * `shot` and `hour` in the address. Null when it printed none.
 *
 * @param {string} output
 * @param {{ film: 'title' | 'street', shot: string | null, hour: number | null }} [which]
 * @returns {string | null}
 */
export function filmUrlFrom(output, which = { film: 'title', shot: null, hour: null }) {
  const found = output.split('\n').map((line) => line.trim()).filter((line) => /^https:\/\/\S+$/.test(line));
  const last = found[found.length - 1];
  if (last === undefined) return null;
  const base = last.replace(/\/+$/, '');
  if (which.film !== 'street') return `${base}/title.html`;
  const query = [which.shot === null ? null : `shot=${which.shot}`, which.hour === null ? null : `hour=${which.hour}`].filter((p) => p !== null).join('&');
  return `${base}/street.html${query === '' ? '' : `?${query}`}`;
}

/** The recorder's arguments. */
export function recordArgs({ url, out, remote, fresh }) {
  return [RECORD_SCRIPT, '--url', url, '--out', out, ...(remote === null ? [] : ['--remote', String(remote)]), ...(fresh ? ['--fresh'] : [])];
}

/** The encoder's arguments: the frames the recorder wrote, into the committed video and still. */
export function encodeArgsFor({ out, film = 'title' }) {
  const street = film === 'street';
  return [ENCODE_SCRIPT, '--frames', out, '--out', street ? STREET_VIDEO_FILE : VIDEO_FILE, '--still', street ? STREET_STILL_FILE : STILL_FILE];
}
