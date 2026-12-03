/**
 * The languages Port Ashford speaks, and which one a player gets.
 *
 * English is the source: every word in the code is English, and a language's table maps those English words to its own
 * (`tables/<id>.ts`). The others were chosen 2026-12-03 from where the portfolio's and Day Hike's visitors are (Chinese,
 * Russian, German, French, Korean, Japanese, Spanish). A player gets the language they chose in Settings; with no choice,
 * the first of their browser's languages the game speaks; with none of those, English.
 */

export type LanguageId = "en" | "zh-Hans" | "ru" | "de" | "fr" | "ko" | "ja" | "es";

export type Language = {
  id: LanguageId;
  /** The language's own name for itself, as the Settings list shows it: a player looking for their language reads it in their language. */
  label: string;
  /** Whether the language has capital letters: a sign set in capitals is left as it is in one that has none. */
  cased: boolean;
};

export const LANGUAGES: readonly Language[] = [
  { id: "en", label: "English", cased: true },
  { id: "zh-Hans", label: "简体中文", cased: false },
  { id: "ru", label: "Русский", cased: true },
  { id: "de", label: "Deutsch", cased: true },
  { id: "fr", label: "Français", cased: true },
  { id: "ko", label: "한국어", cased: false },
  { id: "ja", label: "日本語", cased: false },
  { id: "es", label: "Español", cased: true },
];

const IDS = new Set<string>(LANGUAGES.map((l) => l.id));

export function isLanguage(id: string | null | undefined): id is LanguageId {
  return typeof id === "string" && IDS.has(id);
}

/**
 * The game's language for one of the browser's language tags, or null when it speaks none like it. Chinese is Simplified
 * Chinese unless the tag names Traditional script or a place that writes it (Taiwan, Hong Kong, Macau): those players get
 * English until Traditional Chinese is added, rather than a script they do not read day to day.
 */
export function languageOfTag(tag: string): LanguageId | null {
  let locale: Intl.Locale;
  try {
    locale = new Intl.Locale(tag);
  } catch {
    return null;
  }
  const base = locale.language.toLowerCase();
  if (base === "zh") {
    const full = locale.maximize();
    return full.script === "Hans" ? "zh-Hans" : null;
  }
  return isLanguage(base) ? base : null;
}

/** The language a player gets: their saved choice, else the first of their browser's languages the game speaks, else English. */
export function pickLanguage(browser: readonly string[], saved: string | null): LanguageId {
  if (isLanguage(saved)) return saved;
  for (const tag of browser) {
    const id = languageOfTag(tag);
    if (id !== null) return id;
  }
  return "en";
}

export function languageOf(id: LanguageId): Language {
  return LANGUAGES.find((l) => l.id === id) as Language;
}
