/**
 * The units a player reads: whether a speed is shown in miles or in kilometres an hour, by where the browser's language
 * says the player is. The simulation's own units do not change: it works in metres and seconds everywhere.
 *
 * A language names its region outright ("en-GB") or leaves it to be the likeliest one ("en" is taken as the United
 * States, "es" as Spain: `Intl.Locale`'s own rule). The regions that post their roads in miles are few and are listed;
 * every other region, and a browser that names no language, reads kilometres.
 */

export type SpeedUnit = "mph" | "kmh";

/**
 * The regions whose road signs are in miles an hour: the United States and its territories, the United Kingdom, its
 * Crown dependencies and those of its overseas territories that follow it, Liberia, Myanmar, and the Caribbean and
 * Pacific states that kept the mile.
 */
export const MILE_REGIONS: readonly string[] = [
  "US", "PR", "GU", "VI", "AS", "MP", "UM",
  "GB", "IM", "JE", "GG", "GI", "FK", "SH", "AI", "KY", "MS", "TC", "VG",
  "LR", "MM", "BS", "BZ", "AG", "DM", "GD", "KN", "LC", "VC", "WS",
];

/** The region a language tag names or, naming none, most likely means ("US", "FR"); null for a tag that is not one. */
export function regionOf(language: string): string | null {
  try {
    const locale = new Intl.Locale(language);
    return locale.region ?? locale.maximize().region ?? null;
  } catch {
    return null;
  }
}

/** The unit speeds are shown in for a browser's languages, most wanted first (`navigator.languages`): the first that names a region decides. */
export function speedUnit(languages: readonly string[]): SpeedUnit {
  for (const language of languages) {
    const region = regionOf(language);
    if (region !== null) return MILE_REGIONS.includes(region) ? "mph" : "kmh";
  }
  return "kmh";
}

/** Metres a second as miles an hour, and as kilometres an hour. */
export const MPH = 2.2369362920544, KMH = 3.6;
