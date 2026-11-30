/**
 * The title film's look: Port Ashton's look held at one hour a little after sunset, after a TV key art: a teal sky, paler and hazier teal
 * ridges with distance, near-black foreground, and red lit windows as the only warm colour. One palette (no grades), so the hour is held.
 * Chosen by eye against the reference on stills of the film (2026-11-28).
 */
import { gameLook, type GameLook, type LookFinish, type LookGlow, type LookRain, type LookWater } from "@csarkosh/engine/game/gameLook";
import type { FilmLightning } from "@csarkosh/engine/game/lightning";
import type { PaintPalette } from "@csarkosh/engine/game/gradeParams";
import type { WeatherParams } from "@csarkosh/engine/game/weather";
import type { WindowLight } from "../game/town/townMaterial.js";
import { PORTASHTON_LOOK } from "../look.js";

/**
 * The hour the film's sky is held at: 18:00, the sun on the horizon. A little later the sky goes violet; at the horizon, under the
 * film's palette, it and the haze are the reference's teal. The town's lights are lit as at a later hour (`TITLE_WINDOWS.lightsHour`).
 */
const HOUR = 18;

/** The weather: the game's damp cloud, no mist of the weather's own (the town's air already layers the ridges), wet streets, a steady rain (its look is `RAIN`). */
const WEATHER: WeatherParams = { cloudCover: 0.85, mist: 0, rain: 0.45, wetness: 0.8, dread: 0 };

/**
 * The rain, calm and read as rain, not snow: long, thin, faint streaks at the engine's speed, none within 3 m of the lens; rings on the
 * harbour that read at a distance; splashes on the streets, roofs and quay out to 150 m, a soft speckle of their own light; and drops on
 * the lens in a level shot. The streaks' and the splashes' light keep the frame at the dry film's darkness. Chosen by eye on clips of the
 * film (2026-11-29). Past 20 m the splashes lie a tenth as thick as near the eye, and their light is 0.3: at the engine's spread all the
 * way out, and 0.4, the far streets read as flooded (2026-11-29).
 */
const RAIN: LookRain = { speed: 1, light: 0.25, near: 3, lens: 1.5, length: 3, width: 0.4, alpha: 0.42, ripples: 2, splashes: 150, lensFloor: 0.7, splashLight: 0.3, splashFar: 0.1 };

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

/**
 * The halo round the lit windows: an absolute grade gain (the engine's own halation is 0.04), wider in mist. A saturated red counts as
 * bright (`warm` 1: luminance weighs red at a fifth), so the windows glow under a threshold the teal sky does not reach. Tuned by eye.
 */
const GLOW: LookGlow = { threshold: 0.5, strength: 3, radius: 3, mist: 1, warm: 1 };

/**
 * The harbour's water: near black, with the wind sea's chop catching the teal. Its own colour and the air over it are darkened (`deep`,
 * `haze`); the chop is kept on the surface at this distance (`chop`); below 0.45 of elevation toward the land the sky is not reflected
 * (`skyline`), so flat water mirrors the dark waterfront and only the facets that turn up catch the sky (`reflect`, `gloss`, `ripple`).
 * Chosen by eye on clips of the film (2026-11-29). Held to the bed under it as in play (`HARBOUR_WATER`).
 */
const WATER: LookWater = { ...PORTASHTON_LOOK.water, gloss: 0.6, ripple: 2, reflect: 3.5, chop: 1, skyline: 0.45, deep: 0.75, haze: 0.5 };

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
  water: WATER,
  rain: RAIN,
});

/**
 * The windows' light in the film: a pure red, the one warm colour. The night lights are lit as at 21:00 while the sky stays at 18:00;
 * the rooms seen through the shops' and offices' windows take the red; 20 % of the windows never lit in play (above the shops and offices)
 * are lit, each window whole, a scatter; every other night light (a lamp, a porch light, a boat's cabin) is at a quarter.
 */
export const TITLE_WINDOWS: WindowLight = { colour: [1, 0.015, 0.01], gain: 5, others: 0.25, lightsHour: 21, rooms: 1, darkWindows: 0.2 };

/**
 * The film's one flash of sheet lightning, at 14 s: the middle of the loop, clear of the still (frame 0) and of the seam's blend, so
 * neither shows it. At 0.75 the sky flares cold white-blue and the red windows stay red (at 1 they go a little pink). Chosen by eye on
 * clips of the film (2026-11-29).
 */
export const TITLE_LIGHTNING: FilmLightning = { at: [14], strength: 0.75 };
