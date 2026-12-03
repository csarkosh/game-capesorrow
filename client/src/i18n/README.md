# The game's languages

Port Ashford speaks English, Simplified Chinese, Russian, German, French, Korean, Japanese and Spanish (chosen 2026-12-03
from where the portfolio's and Day Hike's visitors are).

- `languages.ts`: the list, and the language a player gets (`?lang=`, then their choice in Settings, then their browser's,
  then English). Traditional Chinese readers get English until a Traditional table exists.
- `tr.ts`: `tr(english)`, `trf(template, slots)` and `signLine(english)`, the lookups made where text reaches the screen. Nothing the
  simulation makes is translated, so the town, its digests and the wire are the same in every language.
- `load.ts`: the table loaded before the page starts (`main.ts`). Each table is a chunk of its own; English loads none.
- `catalog.ts`: every English string that is translated, with its context. `client/test/i18n/tables.test.ts` holds each
  table to it: nothing missing, nothing stale, slots kept, and each string estimated to fit where it is shown.
- `settingsWords.ts`: the title page's Settings panel in the player's language, and its Language choice (a pick reloads the
  page in that language).
- `tables/<id>.json`: `{ words: { English: translation }, signPatterns: [[regex, replacement]] }`.

**The tables are machine translations** (drafted by Claude Sonnet from the catalog and its context, then checked by a second
pass). None has been read by a native speaker yet. The lines each pass was unsure of are kept with the working notes, not here.

Kept in English on purpose: the game's title, every name (streets, businesses, the town, people, brands, teams), the keys on
buttons, and the pixel font's lettering (`game/town/signFont.ts`: STOP, street-name blades, the rooms' EXIT and posters),
which has Latin capitals alone.

Adding a string: say it in English where it is shown and wrap it there in `tr()`, add it to the catalog if its module is not
one the catalog reads, then give every table its translation (the test fails until each has one). Adding a language: its entry in
`languages.ts`, its table, its line in `load.ts`, and its script's system faces in `tr.ts`'s `scriptFaces` if it is not in
Latin or Cyrillic letters.

The engine's own screens on the pause menu (its Settings, its loading steps, the "cannot run" page) are still English: they
need the engine to take a table of words.
