/**
 * Where a session starts, as the world's worker is told it. The engine's requests to the worker carry a seed, a terrain and a tier and no
 * place: the worker's entry says where the first scene is centred, and it is the town's start unless the page made the worker for a session
 * that starts elsewhere (`page.ts`). The place then goes in the worker's name, which is there before any request is.
 */
export type WorldStart = { readonly x: number; readonly z: number };

const PREFIX = "start ";

/** The worker's name for a session that starts at `start`; none (null) for one that starts in the town. A number's text in JSON is the number to the bit. */
export function worldWorkerName(start: WorldStart | null): string {
  return start === null ? "" : PREFIX + JSON.stringify([start.x, start.z]);
}

/** The start a worker's name carries, or null for any other name. */
export function startOfWorkerName(name: string): WorldStart | null {
  if (!name.startsWith(PREFIX)) return null;
  try {
    const read: unknown = JSON.parse(name.slice(PREFIX.length));
    if (!Array.isArray(read) || read.length !== 2 || !read.every((v) => Number.isFinite(v))) return null;
    const [x, z] = read as [number, number];
    return { x, z };
  } catch {
    return null;
  }
}
