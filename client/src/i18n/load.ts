/**
 * Which language the page starts in, and its table loaded before anything is painted: `?lang=` in the address (for a check),
 * else the language chosen in Settings (kept in the browser), else the browser's own. Each language's table is a chunk of its
 * own, fetched only by the players who use it: an English player fetches none.
 */
import { PORTASHTON_IDENTITY } from "../identity.js";
import { isLanguage, pickLanguage, type LanguageId } from "./languages.js";
import { setLanguage, type Table } from "./tr.js";

/** Each language's table, a JSON file of its own (machine-drafted: `README.md`), as a chunk fetched only when the language is used. */
const TABLES: Record<Exclude<LanguageId, "en">, () => Promise<{ default: unknown }>> = {
  "zh-Hans": () => import("./tables/zh-Hans.json"),
  ru: () => import("./tables/ru.json"),
  de: () => import("./tables/de.json"),
  fr: () => import("./tables/fr.json"),
  ko: () => import("./tables/ko.json"),
  ja: () => import("./tables/ja.json"),
  es: () => import("./tables/es.json"),
};

function storageKey(): string {
  return `${PORTASHTON_IDENTITY.storage}.language`;
}

/** The language chosen in Settings, or null for none (the browser's, then). */
export function savedLanguage(): string | null {
  try {
    return localStorage.getItem(storageKey());
  } catch {
    return null;
  }
}

/** Keeps a choice from Settings, or forgets it (null: the browser's language again). */
export function saveLanguage(id: LanguageId | null): void {
  try {
    if (id === null) localStorage.removeItem(storageKey());
    else localStorage.setItem(storageKey(), id);
  } catch {
    // A browser that keeps nothing: the choice lasts this page.
  }
}

/** The language this page starts in, by the order above. */
export function startLanguage(): LanguageId {
  const asked = new URLSearchParams(location.search).get("lang");
  if (isLanguage(asked)) return asked;
  const browser = typeof navigator === "undefined" ? [] : (navigator.languages ?? [navigator.language]);
  return pickLanguage(browser, savedLanguage());
}

/** Loads a language's table and makes it the page's. A table that fails to load leaves the page in English, and says so in the console. */
export async function useLanguage(id: LanguageId): Promise<void> {
  if (id === "en") {
    setLanguage("en", null);
  } else {
    try {
      setLanguage(id, (await TABLES[id]()).default as Table);
    } catch (error) {
      console.error(`i18n: the ${id} words could not be loaded; the page stays in English.`, error);
      setLanguage("en", null);
      return;
    }
  }
  document.documentElement.lang = id;
}
