/**
 * The catch clip's file, through Vite's glob as the title film's is (`titleAssets.ts`): the hashed url of
 * `assets/video/coldopen.catch.mp4`, or null where the file is absent, and then the catch is the black it was without it. The glob names
 * the file exactly, so a stray file beside it is never served as the clip. Only the cold open's scare imports this (`coldScare.ts`), so
 * play's game and the title page's modules never reach it, and a url is no fetch: the file is fetched only once a cold open's session
 * makes its scare.
 */
const CLIP = import.meta.glob("../../../assets/video/coldopen.catch.mp4", { query: "?url", import: "default", eager: true }) as Record<string, string>;

/** The catch clip's address, or null where it does not ship. */
export function catchClipUrl(): string | null {
  return Object.values(CLIP)[0] ?? null;
}
