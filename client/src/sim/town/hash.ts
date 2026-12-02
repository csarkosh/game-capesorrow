/** A hash of two integers to [0, 1), by multiplication only: the town's own, written out here since the simulation imports nothing of the game. */
export function hash01(n: number, salt: number): number {
  let h = Math.imul((n | 0) ^ Math.imul(salt | 0, 0x9e3779b1), 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
