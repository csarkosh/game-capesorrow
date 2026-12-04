/**
 * Scratch registers of doubles. A stage that leaves its answer in a module-level record, to be read at once by the one caller, makes no object per
 * call; but a number stored into a field of such a record is a heap number the engine's V8 makes anew at every store (about 12 bytes a store, and
 * the ground is read at a hundred thousand points a second at driving speed), where a store into a `Float64Array` makes nothing. So the registers are
 * typed arrays, one slot a field, the slot named at each use by its index: the same doubles, the same arithmetic, the same order.
 *
 * `R3` is a register of three doubles, and so on: the type says the slots there are, so that an index of one is a `number` and not `number | undefined`.
 */
export type R2 = Float64Array & { 0: number; 1: number };
export type R3 = R2 & { 2: number };
export type R4 = R3 & { 3: number };
export type R5 = R4 & { 4: number };
export type R9 = R5 & { 5: number; 6: number; 7: number; 8: number };

/** A register of `n` doubles, all +0. */
export function regs<T extends Float64Array>(n: number): T {
  return new Float64Array(n) as T;
}

/**
 * A read-only record of a register's slots under names, for what reads a register by name and not in a hot path (a test, a reader that asks once). Reads go to the
 * slots, so what it shows is what the register holds now.
 */
export function readView<K extends string>(r: Float64Array, names: readonly K[]): { readonly [P in K]: number } {
  const o: Record<string, number> = {};
  for (let i = 0; i < names.length; i++) {
    Object.defineProperty(o, names[i] as string, { get: (): number => r[i] as number, enumerable: true });
  }
  return o as { readonly [P in K]: number };
}
