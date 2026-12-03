/**
 * Which language the page starts in, and its table loaded before anything is painted: `?lang=` in the address (for a check),
 * else the language chosen in Settings (kept in the browser), else the browser's own. Each language's table is a file of its
 * own, fetched only by the players who use it: an English player fetches none.
 */
import { PORTASHTON_IDENTITY } from "../identity.js";
import { isLanguage, pickLanguage, type LanguageId } from "./languages.js";
import { setLanguage, type Table } from "./tr.js";

/**
 * Each language's table, a JSON file of its own (machine-drafted: `README.md`), by its address: a file of data the page fetches only when
 * the language is used. Not a module: the engine's load list downloads every code chunk of the build up front, so a table imported as
 * code would reach every player; as data it reaches only those who read it.
 */
const TABLE_URLS = import.meta.glob("./tables/*.json", { query: "?url", import: "default", eager: true }) as Record<string, string>;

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
      const url = TABLE_URLS[`./tables/${id}.json`];
      if (url === undefined) throw new Error(`no table for ${id}`);
      const response = await fetch(url);
      if (!response.ok) throw new Error(`the ${id} table answered ${response.status}`);
      setLanguage(id, (await response.json()) as Table);
    } catch (error) {
      console.error(`i18n: the ${id} words could not be loaded; the page stays in English.`, error);
      setLanguage("en", null);
      return;
    }
  }
  document.documentElement.lang = id;
}
