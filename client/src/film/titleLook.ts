/**
 * The title film's look: Port Ashton's look held at one hour a little after sunset, after a TV key art: a teal sky, paler and hazier teal
 * ridges with distance, near-black foreground, and red lit windows as the only warm colour. One palette (no grades), so the hour is held.
 * Chosen by eye against the reference on stills of the film (2026-11-28).
 */
import { gameLook, type GameLook, type LookFinish, type LookGlow } from "@csarkosh/engine/game/gameLook";
import type { PaintPalette } from "@csarkosh/engine/game/gradeParams";
import type { WeatherParams } from "@csarkosh/engine/game/weather";
import type { WindowLight } from "../game/town/townMaterial.js";
import { PORTASHTON_LOOK } from "../look.js";

/**
 * The hour the film's sky is held at: 18:00, the sun on the horizon. A little later the sky goes violet; at the horizon, under the
 * film's palette, it and the haze are the reference's teal. The town's lights are lit as at a later hour (`TITLE_WINDOWS.lightsHour`).
 */
const HOUR = 18;

/** The weather: the game's damp cloud, no mist of the weather's own (the town's air already layers the ridges), wet streets, no rain (rain greys the teal). */
const WEATHER: WeatherParams = { cloudCover: 0.85, mist: 0, rain: 0, wetness: 0.8, dread: 0 };

/**
 * The palette: everything pulled hard to teal (a band's pull is its density times 0.35 of the way, so 2.6 is about 90 %), the shadows to
 * a near-black teal and the midtones to the sky's, the highlights left alone; contrast high. A saturated warm colour is kept out of the
 * pull (`keepWarm`) and taken back to its hue after it (`warmSaturation`: the glass over a lit window reflects the teal sky and pales its
 * red to pink), so the lit windows are the frame's one red.
 */
const PALETTE: PaintPalette = {
  shadows: { r: 0.01, g: 0.04, b: 0.05, density: 2.6, saturation: 0 },
  midtones: { r: 0.12, g: 0.4, b: 0.42, density: 2.6, saturation: 0 },
  highlights: { r: 1, g: 1, b: 1, density: 0.1, saturation: 0 },
  saturation: 0,
  contrast: 1.6,
  pivot: 0.18,
  lift: { r: 0.003, g: 0.004, b: 0.005 },
  keepWarm: 1,
  warmSaturation: 3,
};

/** The halo round the lit windows: an absolute grade gain (the engine's own halation is 0.04), from what passes 0.2 of exposed luminance, wider in mist. Tuned by eye. */
const GLOW: LookGlow = { threshold: 0.2, strength: 0.8, radius: 3, mist: 1 };

/** The finish: the game's grain and edge, no ink line (it drew every silhouette as a cartoon). */
const FINISH = { ...(PORTASHTON_LOOK.finish as LookFinish), line: 0 };

export const TITLE_LOOK: GameLook = gameLook({
  ...PORTASHTON_LOOK,
  hour: HOUR,
  exposure: 1,
  weather: WEATHER,
  grades: [],
  palette: PALETTE,
  finish: FINISH,
  glow: GLOW,
});

/**
 * The windows' light in the film: a pure red, the one warm colour. The night lights are lit as at 21:00 while the sky stays at 18:00;
 * the rooms seen through the shops' and offices' windows take the red; 45 % of the windows never lit in play (above the shops and offices)
 * are lit, a scatter; every other night light (a lamp, a porch light, a boat's cabin) is at a quarter.
 */
export const TITLE_WINDOWS: WindowLight = { colour: [1, 0.015, 0.01], gain: 5, others: 0.25, lightsHour: 21, rooms: 1, darkWindows: 0.45 };
