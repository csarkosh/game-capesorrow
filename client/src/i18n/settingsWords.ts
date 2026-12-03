/**
 * The Language choice on the Settings panel, and the words the engine's screens say that are the game's own.
 *
 * The panel is the engine's (`@csarkosh/engine/game/settings`), which says its own words in the player's language once the game hands
 * it the lookup (`main.ts`: `setWords`), and which calls the game back to add its own controls (`setSettingsExtra`), on the title page
 * and on the pause menu alike.
 *
 * The Language choice stands under the panel's other groups, in the engine's markup and classes so that it looks like them. Each
 * language is listed by its own name. On the title page a pick is kept in the browser and the page is loaded again in that language: the
 * town's signs and the map's words are painted once, as the world is built, so a reload is the one way every word changes together. In a
 * case (the pause menu) a reload would end it, so the pick is kept for the next time the game starts, and a line says so.
 */
import type { SettingsPlace } from "@csarkosh/engine/game/words";
import { LANGUAGES, isLanguage } from "./languages.js";
import { saveLanguage } from "./load.js";
import { currentLanguage, tr } from "./tr.js";

/** The Language group's own label. */
export const LANGUAGE_GROUP = "Language";

/** Under the Language choice on the pause menu, once another language is picked. */
export const LANGUAGE_NEXT_TIME = "The game will be in this language the next time it starts.";

/**
 * Words the engine's screens show that are the game's own, handed to the engine by the game: its word for a session, its one mode, and
 * that mode's lines. The engine's own words are its `ENGINE_WORDS`.
 */
export const GAME_WORDS_ON_ENGINE_SCREENS: readonly (readonly [string, string])[] = [
  ["case", "The game's word for a session of play (the player is a detective working a case), put into Settings lines such as \"Auto tests this computer when your next {session} starts.\" Lower case, one word."],
  ["Walk", "The game's one mode, in Settings: walking around the town (with anyone who joined)."],
  ["The world, and whoever is in it with you.", "Settings: the description of the Walk mode."],
  ["Picking another mode starts the world again.", "Pause Settings: changing the mode restarts the game."],
  [LANGUAGE_GROUP, "Settings group: the language of the game's text."],
  [LANGUAGE_NEXT_TIME, "Pause Settings: shown after the player picks another language during a game."],
];

let ids = 0;

/**
 * The Language group, put into the engine's Settings panel before its Back button: a label and a select, as the panel's own groups are.
 * `reload` is the page's reload (a test hands its own).
 */
export function renderLanguageChoice(panel: HTMLElement, back: HTMLElement, place: SettingsPlace, reload: () => void = () => location.reload()): HTMLElement {
  const n = ++ids;
  const select = document.createElement("select");
  select.className = "choice language";
  select.id = `settings-language-${n}`;
  select.name = "language";
  for (const l of LANGUAGES) {
    const option = document.createElement("option");
    option.value = l.id;
    option.textContent = l.label;
    option.lang = l.id;
    select.append(option);
  }
  select.value = currentLanguage();
  const group = document.createElement("label");
  group.className = "group language";
  group.htmlFor = select.id;
  // The group's name in the player's language, and in English beside it when that is not English: a player who landed in a language
  // they do not read can still find the way back.
  const own = tr(LANGUAGE_GROUP);
  group.textContent = own === LANGUAGE_GROUP ? own : `${own} · ${LANGUAGE_GROUP}`;
  const line = document.createElement("p");
  line.className = "line";
  line.setAttribute("aria-live", "polite");
  select.setAttribute("aria-describedby", (line.id = `settings-language-line-${n}`));
  select.addEventListener("change", () => {
    if (!isLanguage(select.value)) return;
    saveLanguage(select.value);
    if (place === "title") {
      if (select.value !== currentLanguage()) reload();
      return;
    }
    line.textContent = select.value === currentLanguage() ? "" : tr(LANGUAGE_NEXT_TIME);
  });
  for (const node of [group, select, line]) panel.insertBefore(node, back);
  return select;
}
