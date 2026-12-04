/**
 * How the people's clips are baked into their models' table (`peopleParts.ts`, `SkinnedModelOptions.clipBake`): the rows for a second of the
 * file's clip, and whether a body stands between two rows or on the nearest. Pure; the models' test counts the table's rows by it.
 *
 * - **What people do standing and sitting, and the arms put up over it** (the shield and the covered ears): 30 rows, mixed. The files hold these
 *   two and a half times too fast, so that is twelve rows to a second of movement; mixed, a body moves as smoothly as it is drawn, and no point
 *   of one is more than 12 mm from where 24 rows had it (a hand, in `sit_table`).
 * - **The dive**: 30 rows, not mixed. The file has a key for each thirtieth of a second, some of them with a leg turned nearly half round from the
 *   one before: a row between two such keys had a foot 0.3 m away for a sixtieth of a second, and mixing two such rows would squeeze the leg.
 * - **The walk, the run, the falls and the shove**: as they were, 60 rows and the nearest.
 */
export type ClipBakeSpec = { readonly fps: number; readonly mixed: boolean };

/** The clips baked as they always were: sixty rows for a second of the file's clip, the nearest one drawn. */
export const WHOLE_CLIPS: ReadonlySet<string> = new Set(["walk", "run", "fall_back", "fall_front", "fall_left", "fall_right", "shove"]);

/** How the clip of this name is baked; undefined for one of `WHOLE_CLIPS`. */
export function clipBake(name: string): ClipBakeSpec | undefined {
  if (WHOLE_CLIPS.has(name)) return undefined;
  return { fps: 30, mixed: name !== "dive" };
}

/** The rows a clip of `seconds` (the file's) takes in the table. */
export function bakedRows(name: string, seconds: number): number {
  return Math.max(1, Math.round(seconds * (clipBake(name)?.fps ?? 60)) + 1);
}
