/**
 * The language tables against the catalog: every string has its translation, no table holds a string the game no longer says, a
 * template keeps its slots, and a translation fits where it is shown (estimated from its letters, never measured on a screen).
 * Nothing here is timed.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { catalog, type Entry } from "../../src/i18n/catalog.js";
import { ARRIVAL_SAID, CHECK_IN, CLERK_ENJOY, CLERK_HELLO, CLERK_ROOM_CORRIDOR, CLERK_ROOM_UPSTAIRS, DETECTIVE_RESERVATION, ROOM_LOCKED, WAIT_SAID } from "../../src/game/words.js";
import { LANGUAGES, languageOfTag, pickLanguage, type LanguageId } from "../../src/i18n/languages.js";
import { setLanguage, signLine, tr, trf, type Table } from "../../src/i18n/tr.js";
import de from "../../src/i18n/tables/de.json";
import es from "../../src/i18n/tables/es.json";
import fr from "../../src/i18n/tables/fr.json";
import ja from "../../src/i18n/tables/ja.json";
import ko from "../../src/i18n/tables/ko.json";
import ru from "../../src/i18n/tables/ru.json";
import zhHans from "../../src/i18n/tables/zh-Hans.json";

const TABLES = { "zh-Hans": zhHans, ru, de, fr, ko, ja, es } as unknown as Record<Exclude<LanguageId, "en">, Table>;
const CATALOG = catalog();
const PLAIN = CATALOG.filter((e) => e.kind !== "sign-pattern");
const PATTERNS = CATALOG.filter((e) => e.kind === "sign-pattern");

/** How wide a string is set, in ems of its own size: a CJK letter is a full em, any other about 0.55 (0.7 in capitals). */
function ems(s: string): number {
  let w = 0;
  for (const ch of s) {
    if (/[ᄀ-ᇿ⺀-鿿가-힯豈-﫿＀-￯]/u.test(ch)) w += 1;
    else if (/\p{Lu}/u.test(ch)) w += 0.7;
    else if (ch === " ") w += 0.3;
    else w += 0.55;
  }
  return w;
}

/** The lines a caption wraps to in a box `box` ems wide, with a margin for words that will not break where the estimate would. */
function wrapped(s: string, box: number): number {
  return Math.ceil((ems(s) * 1.12) / box);
}

/** Where each kind is shown and how much room it has: the HUD's caption boxes (`hud.ts`: 22 em over a head, 28 em at the foot). */
const ROOM: Partial<Record<Entry["kind"], (en: string, said: string) => string | null>> = {
  caption: (_en, said) => (wrapped(said, 22) > 3 ? `wraps to ${wrapped(said, 22)} lines in the 22 em caption (3 at most)` : null),
  heard: (_en, said) => (wrapped(said, 28) > 2 ? `wraps to ${wrapped(said, 28)} lines in the 28 em caption (2 at most)` : null),
  // A button or a HUD line: no more than twice the English, or 14 em, whichever is more.
  ui: (en, said) => (ems(said) > Math.max(14, ems(en) * 2) ? `is ${ems(said).toFixed(1)} em, more than twice the English (${ems(en).toFixed(1)} em)` : null),
  // A sign's rectangle is laid out for the English line, and a longer line is shrunk to fit it: no smaller than 55 percent. A short
  // English word stands on a sign no narrower than about five capitals (the window's neon that says OPEN also holds COCKTAILS), so
  // it is measured against that.
  sign: (en, said) => {
    const ratio = ems(said.toUpperCase()) / Math.max(5, ems(en.toUpperCase()));
    return ratio > 1 / 0.55 && ems(said) > 4 ? `would be shrunk to ${Math.round(100 / ratio)} percent of the English line's size (55 at least)` : null;
  },
};

describe("the catalog", () => {
  it("counts the strings by kind", () => {
    const counts: Record<string, number> = {};
    for (const e of CATALOG) counts[e.kind] = (counts[e.kind] ?? 0) + 1;
    // Printed for the record of what a language has to cover; the floor catches a module the catalog stopped reading.
    console.info("i18n catalog:", JSON.stringify(counts), "total", CATALOG.length);
    expect(counts.caption ?? 0).toBeGreaterThan(200);
    expect(counts.sign ?? 0).toBeGreaterThan(80);
    expect(counts.ui ?? 0).toBeGreaterThan(30);
  });

  it("lists the check-in's spoken and desk lines as captions, and its two lines at a door as the HUD's", () => {
    const kind = (t: string) => CATALOG.find((e) => e.text === t)?.kind;
    for (const t of [CLERK_HELLO, DETECTIVE_RESERVATION, CLERK_ROOM_UPSTAIRS, CLERK_ROOM_CORRIDOR, CLERK_ENJOY, ARRIVAL_SAID, WAIT_SAID]) expect(kind(t), t).toBe("caption");
    for (const t of [CHECK_IN, ROOM_LOCKED]) expect(kind(t), t).toBe("ui");
  });

  it("has every sign line still in the code that paints it", () => {
    const sources = ["sim/town/port/business/signs.ts", "game/town/shopSigns.ts", "sim/town/names.ts"].map((f) => readFileSync(new URL(`../../src/${f}`, import.meta.url), "utf8")).join("\n");
    const gone = CATALOG.filter((e) => e.kind === "sign" && !["REGULAR", "PLUS", "PREMIUM", "DIESEL"].includes(e.text) && !sources.includes(`"${e.text}"`));
    expect(gone.map((e) => e.text)).toEqual([]);
  });
});

describe.each(Object.entries(TABLES))("the %s table", (id, table) => {
  it("has a translation for every string", () => {
    const missing = PLAIN.filter((e) => typeof table.words[e.text] !== "string" || table.words[e.text]!.trim() === "").map((e) => e.text);
    expect(missing).toEqual([]);
  });

  it("holds nothing the game no longer says", () => {
    const known = new Set(PLAIN.map((e) => e.text));
    expect(Object.keys(table.words).filter((k) => !known.has(k))).toEqual([]);
  });

  it("has a pattern for every sign line made of parts, and the pattern keeps its parts", () => {
    const sources = (table.signPatterns ?? []).map(([s]) => s);
    expect(PATTERNS.filter((e) => !sources.includes(e.text)).map((e) => e.text)).toEqual([]);
    for (const [source, to] of table.signPatterns ?? []) {
      const groups = new RegExp(`${source}|`).exec("")!.length - 1;
      for (let g = 1; g <= groups; g++) expect(to, `${id} ${source}`).toContain(`$${g}`);
    }
  });

  it("keeps every template's slots (or leaves out {session}) and every caption's brackets", () => {
    for (const e of PLAIN) {
      const said = table.words[e.text];
      if (said === undefined) continue;
      const slots = (s: string): string[] => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]!).sort();
      // Every slot a translation has is one the English has; a language may leave one out where its sentence reads better without it.
      for (const slot of slots(said)) expect(slots(e.text), `${id}: ${e.text}`).toContain(slot);
      // A slot that is a number or a name is always kept: only a word put in for grammar's sake ({session}) may go.
      for (const slot of slots(e.text).filter((s) => s !== "session")) expect(slots(said), `${id}: ${e.text}`).toContain(slot);
      if (e.kind === "heard") expect(said, `${id}: ${e.text}`).toMatch(/^\[.*\]$/u);
    }
  });

  it("fits where each string is shown", () => {
    const over: string[] = [];
    for (const e of PLAIN) {
      const said = table.words[e.text];
      const fault = said === undefined ? null : (ROOM[e.kind]?.(e.text, said) ?? null);
      if (fault !== null) over.push(`${e.text} -> ${said}: ${fault}`);
    }
    expect(over).toEqual([]);
  });
});

describe("the lookup", () => {
  it("gives English back unchanged, with no table loaded", () => {
    setLanguage("en", null);
    for (const e of PLAIN) expect(tr(e.text)).toBe(e.text);
    expect(signLine("HOME OF THE GULLS")).toBe("HOME OF THE GULLS");
    expect(trf("{d} m", { d: 40 })).toBe("40 m");
  });

  it("translates a sign line by its table, then its patterns, and keeps a name", () => {
    setLanguage("de", { words: { OPEN: "GEÖFFNET" }, signPatterns: [["HOME OF THE (.+)", "HEIMAT DER $1"]] });
    expect(signLine("OPEN")).toBe("GEÖFFNET");
    expect(signLine("HOME OF THE GULLS")).toBe("HEIMAT DER GULLS");
    expect(signLine("HARBOR HARDWARE")).toBe("HARBOR HARDWARE");
    setLanguage("en", null);
  });
});

describe("the language a player gets", () => {
  it("follows the browser, then English", () => {
    expect(pickLanguage(["de-AT", "en"], null)).toBe("de");
    expect(pickLanguage(["zh-CN"], null)).toBe("zh-Hans");
    expect(pickLanguage(["pt-BR", "es-MX"], null)).toBe("es");
    expect(pickLanguage(["pt-BR"], null)).toBe("en");
  });

  it("gives Traditional Chinese readers English until there is a Traditional table", () => {
    expect(languageOfTag("zh-TW")).toBeNull();
    expect(languageOfTag("zh-Hant")).toBeNull();
    expect(languageOfTag("zh-HK")).toBeNull();
    expect(languageOfTag("zh")).toBe("zh-Hans");
  });

  it("prefers the choice made in Settings", () => {
    expect(pickLanguage(["fr-FR"], "ko")).toBe("ko");
    expect(pickLanguage(["fr-FR"], "xx")).toBe("fr");
  });

  it("lists every language in Settings once", () => {
    expect(new Set(LANGUAGES.map((l) => l.id)).size).toBe(8);
  });
});
