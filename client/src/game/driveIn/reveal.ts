/**
 * The HUD's fade at the drive-in's hand-over (`driveInSide.ts`), as levels by the time since it: each part comes in from nothing over
 * `REVEAL_FADE_MS`, the car's map first, then the gauges, the buttons and the door's line, and the controls' hint last, all whole at
 * `REVEAL_MS`. Pure: the HUD lays the levels on the page (`hud.ts`, `setReveal`) as opacity alone, so it is the same with reduced motion.
 */

/** How long each part's fade lasts, ms. */
export const REVEAL_FADE_MS = 450;
/** When each part begins to come in after the hand-over, ms. */
export const REVEAL_FROM_MS: Readonly<{ map: 0; gauges: 250; buttons: 500; hint: 750 }> = { map: 0, gauges: 250, buttons: 500, hint: 750 };
/** When the last part is whole, ms. */
export const REVEAL_MS = 1200;

/** Each part's level, 0 (not there) to 1 (whole). */
export type HudReveal = { readonly map: number; readonly gauges: number; readonly buttons: number; readonly hint: number };

/** A smoothstep over the part's own `REVEAL_FADE_MS` from `from`. */
function level(ms: number, from: number): number {
  const t = Math.min(1, Math.max(0, (ms - from) / REVEAL_FADE_MS));
  return t * t * (3 - 2 * t);
}

/** Each part's level, 0 to 1, `ms` after the hand-over: a smoothstep over REVEAL_FADE_MS from its own start. */
export function revealAt(ms: number): HudReveal {
  return {
    map: level(ms, REVEAL_FROM_MS.map),
    gauges: level(ms, REVEAL_FROM_MS.gauges),
    buttons: level(ms, REVEAL_FROM_MS.buttons),
    hint: level(ms, REVEAL_FROM_MS.hint),
  };
}
