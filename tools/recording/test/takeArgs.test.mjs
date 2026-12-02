import { describe, expect, it } from 'vitest';
import { encodeArgsFor, ENCODE_SCRIPT, filmUrlFrom, parseTakeArgs, RECORD_SCRIPT, recordArgs, STILL_FILE, STREET_STILL_FILE, STREET_VIDEO_FILE, VIDEO_FILE } from '../lib/takeArgs.mjs';

describe('parseTakeArgs', () => {
  it('needs --out and takes a port and --fresh', () => {
    expect(parseTakeArgs(['--out', '/Volumes/x/title'])).toEqual({ out: '/Volumes/x/title', remote: null, fresh: false, film: 'title', shot: null, hour: null });
    expect(parseTakeArgs(['--remote', '9333', '--out', 'd', '--fresh'])).toEqual({ out: 'd', remote: 9333, fresh: true, film: 'title', shot: null, hour: null });
  });
  it('refuses what it cannot use', () => {
    expect(parseTakeArgs([])).toEqual({ error: '--out is required' });
    expect(parseTakeArgs(['--out'])).toEqual({ error: '--out needs a value' });
    expect(parseTakeArgs(['--out', '--fresh'])).toEqual({ error: '--out needs a value' });
    expect(parseTakeArgs(['--out', 'd', '--remote', 'nine'])).toEqual({ error: '--remote needs a port number' });
    expect(parseTakeArgs(['--out', 'd', '--remote', '70000'])).toEqual({ error: '--remote needs a port number' });
    expect(parseTakeArgs(['--out', 'd', '--live'])).toEqual({ error: 'unknown argument "--live"' });
  });
  it('takes --film title|street, defaulting to the title, with --shot and --hour for the street', () => {
    expect(parseTakeArgs(['--out', 'd', '--film', 'title'])).toMatchObject({ film: 'title', shot: null, hour: null });
    expect(parseTakeArgs(['--out', 'd'])).toMatchObject({ film: 'title' });
    expect(parseTakeArgs(['--out', 'd', '--film', 'street'])).toMatchObject({ film: 'street', shot: null, hour: null });
    expect(parseTakeArgs(['--out', 'd', '--film', 'street', '--shot', 'frances', '--hour', '18'])).toMatchObject({ film: 'street', shot: 'frances', hour: 18 });
    expect(parseTakeArgs(['--out', 'd', '--film', 'street', '--hour', '5.5'])).toMatchObject({ hour: 5.5 });
  });
  it('refuses a film, shot or hour it cannot use', () => {
    expect(parseTakeArgs(['--out', 'd', '--film', 'dusk'])).toEqual({ error: '--film must be title or street' });
    expect(parseTakeArgs(['--out', 'd', '--film', 'street', '--hour', 'noon'])).toEqual({ error: '--hour needs an hour from 0 to 24' });
    expect(parseTakeArgs(['--out', 'd', '--film', 'street', '--hour', '25'])).toEqual({ error: '--hour needs an hour from 0 to 24' });
    expect(parseTakeArgs(['--out', 'd', '--film', 'street', '--shot', 'a b'])).toEqual({ error: '--shot needs an id of letters and digits' });
    expect(parseTakeArgs(['--out', 'd', '--shot', 'frances'])).toEqual({ error: '--shot and --hour belong to --film street' });
    expect(parseTakeArgs(['--out', 'd', '--hour', '6'])).toEqual({ error: '--shot and --hour belong to --film street' });
  });
});

describe('the film page from the channel deploy', () => {
  it("is title.html under the last address the deploy printed", () => {
    const out = 'released 1 to channel film\n3 new, 0 changed\nhttps://fps-csarko--film-abc.web.app/portashford\n';
    expect(filmUrlFrom(out)).toBe('https://fps-csarko--film-abc.web.app/portashford/title.html');
    expect(filmUrlFrom('https://a.example.invalid/x/\n')).toBe('https://a.example.invalid/x/title.html');
  });
  it('is street.html with the shot and hour in its address for the street film', () => {
    const out = 'https://a.example.invalid/x/\n';
    expect(filmUrlFrom(out, { film: 'street', shot: null, hour: null })).toBe('https://a.example.invalid/x/street.html');
    expect(filmUrlFrom(out, { film: 'street', shot: 'frances', hour: 18 })).toBe('https://a.example.invalid/x/street.html?shot=frances&hour=18');
    expect(filmUrlFrom(out, { film: 'street', shot: null, hour: 5.5 })).toBe('https://a.example.invalid/x/street.html?hour=5.5');
    expect(filmUrlFrom(out, { film: 'title', shot: null, hour: null })).toBe('https://a.example.invalid/x/title.html');
    expect(filmUrlFrom('', { film: 'street', shot: null, hour: null })).toBe(null);
  });
  it('is null when no address was printed', () => {
    expect(filmUrlFrom('released 1 to channel film\n')).toBe(null);
    expect(filmUrlFrom('')).toBe(null);
  });
});

describe('the commands it runs', () => {
  it("records the film page into --out, over the rig's port when given", () => {
    expect(recordArgs({ url: 'https://u/title.html', out: 'd', remote: 9333, fresh: false })).toEqual([RECORD_SCRIPT, '--url', 'https://u/title.html', '--out', 'd', '--remote', '9333']);
    expect(recordArgs({ url: 'u', out: 'd', remote: null, fresh: true })).toEqual([RECORD_SCRIPT, '--url', 'u', '--out', 'd', '--fresh']);
  });
  it('encodes the frames into the committed video and still', () => {
    expect(encodeArgsFor({ out: 'd' })).toEqual([ENCODE_SCRIPT, '--frames', 'd', '--out', 'client/assets/video/title.mp4', '--still', 'client/assets/video/title.still.webp']);
    expect(VIDEO_FILE).toBe('client/assets/video/title.mp4');
    expect(STILL_FILE).toBe('client/assets/video/title.still.webp');
    expect(encodeArgsFor({ out: 'd', film: 'title' })).toEqual(encodeArgsFor({ out: 'd' }));
  });
  it("encodes the street film into the opening's drift and still", () => {
    expect(STREET_VIDEO_FILE).toBe('client/assets/video/opening.drift.mp4');
    expect(STREET_STILL_FILE).toBe('client/assets/video/opening.still.webp');
    expect(encodeArgsFor({ out: 'd', film: 'street' })).toEqual([ENCODE_SCRIPT, '--frames', 'd', '--out', 'client/assets/video/opening.drift.mp4', '--still', 'client/assets/video/opening.still.webp']);
  });
});
