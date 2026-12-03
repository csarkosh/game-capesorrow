/**
 * The game's words in the player's language, looked up where they are shown.
 *
 * The code says everything in English, and a word is translated only at the point it reaches the screen: the HUD's lines and
 * captions, the title page, the map's words, the gauges and the lettering a sign is painted with. Nothing the simulation makes
 * is translated, so a town and its digests are the same in every language and two players in different languages meet.
 *
 * A language's table (`tables/<id>.ts`) maps English to its own words, one entry per English string. A string with a part that
 * changes (a number, a name) is a template with `{name}` slots, looked up by its template (`trf`). A sign's line that is made from
 * parts (`HOME OF THE EAGLES`) is matched by a pattern of the table's. An English string a table does not have is shown in English.
 * English players load no table and every lookup gives back what it was handed.
 */
import { languageOf, type LanguageId } from "./languages.js";

/** A pattern for a sign's line: a regular expression over the whole English line and its replacement, `$1` for a captured part. */
export type SignPattern = readonly [source: string, replacement: string];

export type Table = {
  /** English to this language, one entry per string. */
  words: Readonly<Record<string, string>>;
  /** Sign lines made of parts, tried in order when a line is not in `words`. */
  signPatterns?: readonly SignPattern[];
};

let lang: LanguageId = "en";
let words: Readonly<Record<string, string>> = {};
let patterns: readonly [RegExp, string][] = [];

/** Sets the language and its table; English takes none. */
export function setLanguage(id: LanguageId, table: Table | null): void {
  lang = id;
  words = table?.words ?? {};
  patterns = (table?.signPatterns ?? []).map(([s, r]) => [new RegExp(`^${s}$`), r]);
}

export function currentLanguage(): LanguageId {
  return lang;
}

/** An English string in the player's language: itself where the table has none. */
export function tr(english: string): string {
  return words[english] ?? english;
}

/** A template (`"{d} m"`) in the player's language with its slots filled. The slots are named, so a language may put them in its own order. */
export function trf(template: string, vars: Readonly<Record<string, string | number>>): string {
  return (words[template] ?? template).replace(/\{(\w+)\}/g, (whole, key: string) => (key in vars ? String(vars[key]) : whole));
}

/**
 * A sign's line in the player's language: the line itself in English, its table entry, else the first of its patterns that matches
 * the whole line, else the line as it is (a business's or a street's name is a name and stays as the town has it). Only the words drawn
 * change: what the code decides from a sign's lines it decides on the English.
 */
export function signLine(english: string): string {
  if (lang === "en") return english;
  const whole = words[english];
  if (whole !== undefined) return whole;
  for (const [re, to] of patterns) if (re.test(english)) return english.replace(re, to);
  return english;
}

/** Whether a sign set in capitals is put in capitals in this language: languages with no capital letters are left as they are. */
export function cased(): boolean {
  return languageOf(lang).cased;
}

/**
 * The faces a canvas should try first for this language's letters, before a sign's or the map's own face, or "" for none: the faces
 * every system already has, by name (macOS, Windows, Android and Linux), so no font is ever downloaded and a machine draws the same
 * script in the same family it reads it in elsewhere.
 */
export function scriptFaces(): string {
  switch (lang) {
    case "zh-Hans":
      return `"PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans CJK SC", "Noto Sans SC", `;
    case "ja":
      return `"Hiragino Sans", "Hiragino Kaku Gothic ProN", "Yu Gothic", "Meiryo", "Noto Sans CJK JP", "Noto Sans JP", `;
    case "ko":
      return `"Apple SD Gothic Neo", "Malgun Gothic", "Noto Sans CJK KR", "Noto Sans KR", `;
    default:
      return "";
  }
}
