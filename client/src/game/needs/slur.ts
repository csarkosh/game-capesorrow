/**
 * A drunk player's speech, as it is shown: `slur` changes the words at display and never the stored text. It acts only in English; every other language is returned as it came,
 * since its sounds are not these. An `s` in a word of three letters or more becomes `sh`, and every third word has its first vowel doubled. The word count never changes.
 */

const VOWEL = /[aeiouAEIOU]/;

/** Whether `language` (a tag like `en` or `en-US`) is English. */
function english(language: string): boolean {
  const l = language.toLowerCase();
  return l === "en" || l.startsWith("en-");
}

/** `text` slurred in English, else `text` itself. */
export function slur(text: string, language: string): string {
  if (!english(language)) return text;
  const words = text.split(" ");
  for (let i = 0; i < words.length; i++) {
    let w = words[i] as string;
    const letters = w.replace(/[^A-Za-z]/g, "").length;
    if (letters >= 3) w = w.replace(/s/g, "sh").replace(/S/g, "Sh");
    if (i % 3 === 2) {
      const at = w.search(VOWEL);
      if (at >= 0) w = w.slice(0, at + 1) + w.slice(at);
    }
    words[i] = w;
  }
  return words.join(" ");
}

/**
 * The language the game's words are shown in. The game is English-only today, so this is "en" whatever the browser says; the translation branch replaces it with the chosen language.
 */
export function displayLanguage(): string {
  return "en";
}
