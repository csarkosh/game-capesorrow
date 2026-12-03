/**
 * The title page's Settings panel in the player's language, and its Language choice.
 *
 * The panel is the engine's (`@csarkosh/engine/game/settings`): its words come as a view of plain strings, which the game translates
 * before the panel is painted (`translateSettings`), so the title page needs no engine release to speak the player's language. The
 * pause screen's panel is still the engine's own and English until the engine takes a table of words (its next release).
 *
 * The Language choice stands under the panel's other groups, in the engine's markup and classes so that it looks like them. Each
 * language is listed by its own name. A pick is kept in the browser and the page is loaded again in that language: the town's signs and
 * the map's words are painted once, as the world is built, so a reload is the one way every word on the screen changes together.
 */
import type { SettingsView } from "@csarkosh/engine/game/settings";
import { LANGUAGES, isLanguage } from "./languages.js";
import { saveLanguage } from "./load.js";
import { currentLanguage, tr } from "./tr.js";

/** The Language group's own label. */
export const LANGUAGE_GROUP = "Language";

/**
 * The engine's Settings words, for the catalog: every string its view can hold on the title page (its lines are made from parts, and
 * these are all of them with the game's word for a session, "case", and its one mode).
 */
export const ENGINE_SETTINGS_WORDS: readonly (readonly [string, string])[] = [
  ["Settings", "Heading of the Settings panel."],
  ["Graphics", "Settings group: the graphics quality."],
  ["Auto (Recommended)", "Graphics quality choice: chosen automatically for this computer (recommended)."],
  ["High", "Graphics quality choice."],
  ["Medium", "Graphics quality choice."],
  ["Low", "Graphics quality choice."],
  ["Higher than recommended for this computer.", "Settings: a warning under a graphics quality above what this computer is recommended."],
  ["Auto picks High on this computer.", "Settings: what the automatic graphics choice picked."],
  ["Auto picks Medium on this computer.", "Settings: what the automatic graphics choice picked."],
  ["Auto picks Low on this computer.", "Settings: what the automatic graphics choice picked."],
  ["Auto tests this computer when your next case starts.", "Settings: the automatic graphics choice measures the computer at the start of the player's next case (a game session; the player is a detective)."],
  ["This browser is not keeping settings, so this choice lasts until the page closes.", "Settings: the browser blocks saved settings."],
  ["Mode", "Settings group: the game mode."],
  ["Walk", "The game's one mode: walking around the town (with anyone who joined)."],
  ["The world, and whoever is in it with you.", "Settings: the description of the Walk mode."],
  ["Back", "Settings: the button that goes back to the title page."],
  [LANGUAGE_GROUP, "Settings group: the language of the game's text."],
];

/** The view with every string in the player's language. */
export function translateSettings(view: SettingsView): SettingsView {
  return {
    ...view,
    heading: tr(view.heading),
    group: tr(view.group),
    choices: view.choices.map((c) => ({ ...c, label: tr(c.label) })),
    ...(view.caution === undefined ? {} : { caution: tr(view.caution) }),
    lines: view.lines.map(tr),
    mode: { ...view.mode, group: tr(view.mode.group), choices: view.mode.choices.map((c) => ({ ...c, label: tr(c.label) })), lines: view.mode.lines.map(tr) },
    ...(view.apply === undefined ? {} : { apply: { ...view.apply, label: tr(view.apply.label) } }),
    back: { ...view.back, label: tr(view.back.label) },
  };
}

let ids = 0;

/**
 * The Language group, put into the engine's Settings panel before its Back button: a label and a select, as the panel's own groups are.
 * `reload` is the page's reload (a test hands its own).
 */
export function renderLanguageChoice(panel: HTMLElement, reload: () => void = () => location.reload()): HTMLElement {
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
  select.addEventListener("change", () => {
    if (!isLanguage(select.value) || select.value === currentLanguage()) return;
    saveLanguage(select.value);
    reload();
  });
  const group = document.createElement("label");
  group.className = "group language";
  group.htmlFor = select.id;
  // The group's name in the player's language, and in English beside it when that is not English: a player who landed in a language
  // they do not read can still find the way back.
  const own = tr(LANGUAGE_GROUP);
  group.textContent = own === LANGUAGE_GROUP ? own : `${own} · ${LANGUAGE_GROUP}`;
  const wrap = document.createElement("div");
  wrap.style.display = "contents";
  wrap.append(group, select);
  panel.insertBefore(wrap, panel.querySelector("button.back"));
  return select;
}
