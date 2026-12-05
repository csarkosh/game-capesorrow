/**
 * Every English string the game translates, with what a translator needs to know of it: the one list each language's table is
 * held to (`client/test/i18n/`), and the list a translation is drafted from.
 *
 * The words and captions are read from the modules that hold them, so a line added there is in the catalog with no change here.
 * A sign's lines are made inside the simulation (`sim/town/port/business/signs.ts`, `game/town/shopSigns.ts`, `sim/town/names.ts`),
 * which this list does not import from, so they are written out below; a test checks each still appears in those files.
 *
 * Kept English on purpose, and so not here: the game's title, every name (streets, businesses, the town, people, gas brands and
 * school mascots), the keys drawn on buttons, and the lettering of the pixel font (`signFont.ts`: STOP, street blades, the rooms'
 * EXIT and posters), which has Latin capitals alone.
 */
import * as WORDS from "../game/words.js";
import * as PEOPLE from "../game/peopleWords.js";
import { OPENING_WORDS } from "../game/opening/openingWords.js";
import { ENGINE_WORDS } from "@csarkosh/engine/game/engineWords";
import { GAME_WORDS_ON_ENGINE_SCREENS } from "./settingsWords.js";

export type Kind =
  /** A button, a label or a line of the HUD. */
  | "ui"
  /** A label read only by a screen reader. */
  | "aria"
  /** A line a person in the town says, shown as a caption over their head (nobody is voiced). */
  | "caption"
  /** A closed caption of a sound with no speaker, at the foot of the screen. */
  | "heard"
  /** A line of lettering painted on a sign, a notice or a door's plate in the town. */
  | "sign"
  /** A sign's line made from parts: the table gives a pattern instead (`signPatterns`). */
  | "sign-pattern";

export type Entry = {
  text: string;
  kind: Kind;
  /** What the string is, where it is seen and who says it, for a translator. */
  context: string;
};

/** The words of `words.ts` that are not translated: the title stays as it is in every language. */
const KEPT = new Set(["TITLE_LEAD", "TITLE_NAME", "TITLE"]);

/** Which words of `words.ts` a screen reader alone reads. */
const ARIA = new Set(["PAUSE_LABEL", "MAP_BUTTON_LABEL", "SPORT_LABEL", "HORN_LABEL", "MAP_ZOOM_IN", "MAP_ZOOM_OUT", "MAP_CENTRE", "MAP_OPEN"]);

/** Which words of `words.ts` are lines a person says, shown as captions over a head. */
const CAPTION_WORDS = new Set(["CLERK_HELLO", "DETECTIVE_RESERVATION", "CLERK_ROOM_UPSTAIRS", "CLERK_ROOM_CORRIDOR", "CLERK_ENJOY", "ARRIVAL_SAID", "WAIT_SAID"]);

const WORD_CONTEXT: Record<string, string> = {
  CHECK_IN: "Shown at a hotel's front desk; clicking checks the player in and gets the room's key. Short.",
  ROOM_LOCKED: "Shown at a hotel room's shut door: the key has to be fetched from the front desk first.",
  CLERK_HELLO: "A hotel clerk (friendly) greeting the detective who walks up to the front desk. A caption.",
  DETECTIVE_RESERVATION: "The detective (a relaxed, plain-spoken man in his mid thirties) answering the clerk at the front desk. Masculine first-person forms are right here. A caption.",
  CLERK_ROOM_UPSTAIRS: "A hotel clerk (friendly) giving the detective his key. {n} is a three-digit room number: keep the slot. The room is up the stairs. A caption.",
  CLERK_ROOM_CORRIDOR: "A hotel clerk (friendly) giving the detective his key. {n} is a three-digit room number: keep the slot. The room is down the corridor. A caption.",
  CLERK_ENJOY: "A hotel clerk (friendly) wishing the detective a good stay as he leaves the desk. A caption.",
  ARRIVAL_SAID: "The detective (a relaxed, plain-spoken man in his mid thirties) saying to himself, in his car, first person, on arriving in a small port town. Masculine first-person forms are right here. A caption.",
  WAIT_SAID: "The detective (a relaxed, plain-spoken man in his mid thirties) saying to himself, first person, that the hotel check-in can wait. Masculine first-person forms are right here. A caption.",
  NEW_GAME: "The title page's main button that starts a new game (a fresh start in the town).",
  RESUME: "The title page's first button, shown when the browser has a saved game: continues that game where the player left it.",
  LOADING: "The Play button's label while the world is being built (disabled).",
  WAITING_FOR_HOST: "Shown in Play's place to a player who joined someone else's game.",
  SETTINGS: "Title page button: opens Settings.",
  CREDITS: "Title page button: opens the credits.",
  GET_IN: "Shown at a car's door; clicking gets the player into the car.",
  GET_OUT: "Shown while seated; clicking gets the player out of the car.",
  NO_ROOM_TO_GET_OUT: "Shown when the car is parked too close to something to open the door.",
  CAR_RETURNED: "Brief message: the player's car has been brought back to their office (the detective's office).",
  HOST_RETURNS_CAR: "Brief message to a guest in a multiplayer game: only the host may bring the car back.",
  GO_IN: "Shown at the street door of a bar, cafe or hotel; clicking walks in.",
  GO_OUT: "Shown at a room's door; clicking goes back out to the street.",
  HOST_PUTS_IN: "Brief message to a guest: only the host can put a player in a room (a console command).",
  MAP_ZOOM_IN: "Map button (screen reader).",
  MAP_ZOOM_OUT: "Map button (screen reader).",
  MAP_CENTRE: "Map button that centres the map on the player (screen reader).",
  MAP_CLEAR: "Map button that removes the chosen destination.",
  MAP_PLACES: "Title of the map's list of the four places.",
  MAP_OPEN: "The small map in the corner, for a screen reader: activating it opens the large map.",
  MAP_WAYPOINT: "A point the player marked on the map, as its label says.",
  MAP_BAR: "Kind of place in the map's list (short).",
  MAP_CAFE: "Kind of place in the map's list (short).",
  MAP_LODGING: "Kind of place in the map's list: a hotel or inn (short).",
  MAP_OFFICE: "Kind of place in the map's list: the detective's office (short).",
  MAP_BAR_NAME: "A bar's name on the map when it has no name of its own.",
  MAP_CAFE_NAME: "A cafe's name on the map when it has no name of its own.",
  MAP_LODGING_NAME: "A hotel's name on the map when it has no name of its own.",
  MAP_OFFICE_NAME: "The town hall's name on the map when it has no name of its own.",
  ITEM_SALMON: "A dish on the restaurant's menu card (a Pacific Northwest salmon house): salmon smoked on a cedar plank. Keep it short, a dish's name.",
  MENU_NOT_NOW: "Button on the paper menu a waiter hands the player: puts the menu away (the player stays seated). Short.",
  MENU_OPEN: "Button that brings the paper menu back after it was put away. One word.",
  MENU_LINE_BAR_BEER: "One line under 'Beer' on the bar's menu board. Dry and short.",
  MENU_LINE_BAR_WHISKEY: "One line under 'Whiskey' on the bar's menu board.",
  MENU_LINE_BAR_WATER: "One line under 'Water' on the bar's menu board.",
  MENU_LINE_BAR_PRETZELS: "One line under 'Pretzels' on the bar's menu board.",
  MENU_LINE_CAFE_COFFEE: "One line under 'Coffee' on the cafe's chalkboard menu. Friendly and short.",
  MENU_LINE_CAFE_PASTRY: "One line under 'Pastry' on the cafe's chalkboard menu.",
  MENU_LINE_CAFE_SANDWICH: "One line under 'Sandwich' on the cafe's chalkboard menu.",
  MENU_LINE_CAFE_WATER: "One line under 'Water' on the cafe's chalkboard menu.",
  MENU_LINE_RESTAURANT_SALMON: "One line under the salmon dish on the restaurant's printed menu. A little formal.",
  MENU_LINE_RESTAURANT_WINE: "One line under 'Wine' on the restaurant's printed menu.",
  MENU_LINE_RESTAURANT_WATER: "One line under 'Water' on the restaurant's printed menu.",
  PAUSE_LABEL: "Pause button (screen reader).",
  MAP_BUTTON_LABEL: "Button that raises the wristwatch map (screen reader).",
  MAP_SEARCH: "Placeholder in the phone map's search field.",
  GAUGE_REVS: "Lettering on the car's rev counter: thousands of revolutions per minute. Keep very short.",
  GAUGE_MPH: "Unit lettering on the speedometer: miles per hour. Keep the usual abbreviation.",
  GAUGE_KMH: "Unit lettering on the speedometer: kilometres per hour. Keep the usual abbreviation.",
  SPORT_LABEL: "Toggle button for the car's sport mode (screen reader).",
  HORN_LABEL: "Button that sounds the car's horn (screen reader).",
};

const PEOPLE_CONTEXT: Record<string, string> = {
  MEAN: "Shouted at the player by someone who just had to dive out of the way of the player's car. Angry, mild swearing at most.",
  BUMPED: "Said by someone the player (a detective, on foot) walked into. Annoyed.",
  DAZZLED: "Said by someone the player shone a flashlight in the eyes of.",
  DAZZLED_AGAIN: "Said by someone the player keeps shining a flashlight at. More annoyed.",
  TACKLED: "Said by someone the player ran into at a sprint and knocked down.",
  FLEEING: "Said by someone running away from the player in fear.",
  OVERBOARD: "Shouted by someone falling off the harbour's edge into the water.",
  IN_WATER: "Said by someone in the cold harbour water after falling in.",
  SCARED: "Said by a frightened person backing away from the player.",
  STANDING: "Said by someone who stands their ground against the player.",
  SHOVING: "Said by someone shoving the player back.",
  FED_UP: "Said by someone the player keeps bothering. Exasperated.",
  FENCE_SHOCKED: "Said by a bystander when the player's car knocks down a fence.",
  FENCE_ANGRY: "Said angrily by a bystander when the player's car knocks down a fence (maybe theirs).",
  FENCE_SCARED: "Said by a bystander scared by a fence the player's car knocked down nearby.",
  FENCE_GRUMBLE: "Grumbled by a passer-by whose way is blocked by a fallen fence.",
  FENCE_TERROR: "Screamed by someone a fence nearly fell on.",
  HONKED: "Said by someone the player honked the car horn at. One angry word or short phrase.",
  FRIEND_ANGRY: "Said by the friend of someone the player knocked down.",
  STAFF_ANGRY: "Said by a shop or bar worker angry at the player.",
  GREET_MORNING: "A townsperson greeting the player (a detective) in passing, in the morning.",
  GREET_DAY: "A townsperson greeting the player (a detective) in passing, in the afternoon.",
  GREET_EVENING: "A townsperson greeting the player (a detective) in passing, in the evening.",
  GREET_NIGHT: "A townsperson greeting the player (a detective) in passing, late at night.",
  GREET_ANY: "A townsperson greeting the player (a detective) in passing, any time.",
  SMELL_DUE_REMARKS: "Said by a townsperson near the detective (a man), to him or to nobody, when he is overdue for a shower. Mildly rude, short.",
  SMELL_STRONG_REMARKS: "Said by a townsperson near the detective (a man), in place of a greeting, when he has gone far too long without a shower. Rude, short.",
  DRUNK_REMARKS: "Said by a townsperson near the detective when he has had four or more drinks and shows it. Short.",
  HUNGER_REMARKS: "Said by a townsperson to the detective when he has gone a very long time without food. Short.",
  THIRST_REMARKS: "Said by a townsperson to the detective when he has gone a very long time without a drink. Short.",
  SLEEP_REMARKS: "Said by a townsperson to the detective when he has been awake a very long time. Short.",
};

const CHATTER_CONTEXT: Record<string, string> = {
  bar: "Overheard: two locals talking to each other in a bar in a small Pacific Northwest port town.",
  cafe: "Overheard: two locals talking to each other in a cafe in a small Pacific Northwest port town.",
  restaurant: "Overheard: two people talking over a meal in a small-town restaurant.",
  work: "Overheard: two workers talking at work (a shop, a workshop, the docks).",
  shop: "Overheard: two people talking in a shop.",
  street: "Overheard: two locals talking on the street of a small port town.",
};

/** A sign's fixed lines, with where they are seen. */
const SIGN_LINES: readonly (readonly [string, string])[] = [
  ["OPEN", "A shop's open sign or neon in the window."],
  ["CLOSED", "A shop's closed sign, or the door plate's heading."],
  ["NOW OPEN", "A banner over a new shop."],
  ["UNDER NEW MANAGEMENT", "A banner over a shop."],
  ["SALE", "A poster in a shop window."],
  ["NOW HIRING", "A poster in a shop window."],
  ["GRAND OPENING", "A poster in a shop window."],
  ["FOR LEASE", "A sign in an empty shop's window, over a phone number."],
  ["VACANCY", "A motel's sign: rooms free."],
  ["NO VACANCY", "A motel's sign: no rooms free."],
  ["WEEKLY RATES", "A motel's sign."],
  ["FREE WI-FI", "A motel's sign."],
  ["COLOR TV", "An old motel's sign: rooms have colour TV."],
  ["OPEN DAILY 7 TO 3", "Opening hours on a shop's sign."],
  ["MON-FRI 9 TO 5", "Opening hours on a shop's sign."],
  ["TUES-SAT 10 TO 6", "Opening hours on a shop's sign."],
  ["MON-SAT 9 TO 5:30", "Opening hours on a shop's sign."],
  ["CLOSED SUNDAY", "Opening hours on a shop's sign."],
  ["OPEN 7 DAYS 8 TO 8", "Opening hours on a shop's sign."],
  ["WELCOME BACK", "A school's sign, under its team's name."],
  ["EMERGENCY", "A hospital's sign over the emergency entrance."],
  ["CITY HALL", "A sign by a door of the town hall."],
  ["SHERIFF", "A sign by a door of the town hall: the sheriff's office."],
  ["PORT OF ENTRY", "The customs house's sign, under its name."],
  ["TSUNAMI", "A tsunami refuge building's sign, first line."],
  ["VERTICAL EVACUATION", "A tsunami refuge building's sign, second line."],
  ["REFUGE", "A tsunami refuge building's sign, third line."],
  ["FIRE STATION", "A fire station's sign."],
  ["TERMINAL", "The port terminal's sign, under the port's name."],
  ["LOG EXPORT", "The port terminal's sign: what it ships."],
  ["BULK CARGO", "The port terminal's sign: what it ships."],
  ["AUTO IMPORT", "The port terminal's sign: what it ships."],
  ["SEAFOOD LANDING", "The port terminal's sign: what it lands."],
  ["NO ADMITTANCE", "The port terminal's sign: keep out."],
  ["Salmon - Halibut - Crab", "Painted on a seafood packing plant's wall, under its name."],
  ["GRAIN", "Painted on a warehouse wall."],
  ["SOY MEAL", "Painted on a warehouse wall."],
  ["CHIPS", "Painted on a warehouse wall: wood chips."],
  ["AUTO WRECKING", "A scrapyard's sign."],
  ["WE BUY JUNK CARS", "A scrapyard's sign."],
  ["SHAKE & SHINGLE", "Painted on a mill's wall: a cedar shake and shingle mill."],
  ["REGULAR", "A gas station's price sign: the grade of fuel (beside a price)."],
  ["PLUS", "A gas station's price sign: the grade of fuel (beside a price)."],
  ["PREMIUM", "A gas station's price sign: the grade of fuel (beside a price)."],
  ["DIESEL", "A gas station's price sign (beside a price)."],
  ["SUNDAY WORSHIP 10:00 AM", "A church's notice board."],
  ["SUNDAY SCHOOL 9:00 AM", "A church's notice board."],
  ["SUNDAY SERVICE 9:30 & 11:00", "A church's notice board."],
  ["WED BIBLE STUDY 7 PM", "A church's notice board."],
  ["MASS SAT 5 PM - SUN 8 & 10:30 AM", "A Catholic church's notice board."],
  ["CONFESSION SAT 4 PM", "A Catholic church's notice board."],
  ["SUNDAY WORSHIP 11:00 AM", "A church's notice board."],
  ["ALL ARE WELCOME", "A church's notice board."],
  ["LOST CAT", "A paper notice in a shop window, heading."],
  ["Gray tabby, Biscuit", "A lost-cat notice: the cat's colour and its name (Biscuit is a name; keep it)."],
  ["YARD SALE", "A paper notice in a shop window, heading."],
  ["Saturday 8 to 2", "A yard-sale notice: when."],
  ["Fourth Street", "A yard-sale notice: where (a street name; keep it as it is)."],
  ["CHOWDER FEED", "A paper notice: a community chowder dinner, heading."],
  ["Fire hall, Sat 5 pm", "A chowder-dinner notice: where and when."],
  ["$10 a bowl", "A chowder-dinner notice: the price."],
  ["HELP WANTED", "A paper notice in a shop window."],
  ["Apply within", "A help-wanted notice."],
  ["BOAT FOR SALE", "A paper notice, heading."],
  ["16 ft skiff", "A boat-for-sale notice: a small 16-foot boat."],
  ["BAKE SALE", "A paper notice, heading."],
  ["Sunday after church", "A bake-sale notice: when."],
  ["LOST DOG", "A paper notice, heading."],
  ["Brown lab, collar", "A lost-dog notice: a brown Labrador wearing a collar."],
  ["PORT COMMISSION", "A paper notice: a public meeting of the port's commission, heading."],
  ["Thursday 7 pm", "A meeting notice: when."],
  ["Open to all", "A meeting notice."],
  ["FREE KITTENS", "A paper notice."],
  ["Ask inside", "A free-kittens notice."],
  ["TIDE TABLES", "A paper notice: free tide tables."],
  ["Free, this month", "A tide-tables notice."],
  ["SEWING LESSONS", "A paper notice."],
  ["Wednesdays", "A sewing-lessons notice: when."],
  ["FOUND KEYS", "A paper notice."],
  ["Ask at the counter", "A found-keys notice."],
  ["ATM", "A sticker on a shop door: cash machine inside."],
  ["PUSH", "A sticker on a shop door."],
  ["PULL", "A sticker on a shop door."],
  ["WELCOME", "A sticker on a shop door."],
  ["NO SMOKING", "A sticker on a shop door."],
  ["EXIT", "A sticker on a shop door."],
  ["COLD DRINKS", "A sticker on a shop door."],
  ["Mon-Fri 9-5", "Opening hours on a shop door's plate."],
  ["Closed weekends", "Opening hours on a shop door's plate."],
  ["Mon-Sat 10-6", "Opening hours on a shop door's plate."],
  ["Closed Sunday", "Opening hours on a shop door's plate."],
  ["Daily 7-3", "Opening hours on a shop door's plate."],
  ["Tue-Sat 11-7", "Opening hours on a shop door's plate."],
  ["Closed Sun, Mon", "Opening hours on a shop door's plate."],
  ["Mon-Fri 8-4:30", "Opening hours on a shop door's plate."],
  ["Sat 9-noon", "Opening hours on a shop door's plate."],
  ["Daily 6 am-9 pm", "Opening hours on a shop door's plate."],
  ["Back at 1:30", "A closed shop's door plate: the owner will be back at 1:30."],
];

/** A sign's lines made of parts, by the English pattern a table's `signPatterns` must cover (the captured part is a name or a number, kept). */
const SIGN_PATTERNS: readonly (readonly [string, string])[] = [
  ["HOME OF THE (.+)", "A high school's sign: home of the school's sports team ($1 is the team's name, kept in English)."],
  ["(.+) FIRE DISTRICT No\\. (\\d+)", "A fire station's sign: the county's fire district and its number ($1 is the county's name, kept)."],
  ["No\\. (\\d+)", "A lodge hall's sign under its name: its lodge number."],
  ["TENANT: (.+)", "The port terminal's sign: the company that leases it ($1 is a company name, kept)."],
];

/** Templates: a string with named slots, filled by the code. */
const TEMPLATES: readonly (readonly [string, string])[] = [
  ["{d} m", "A distance on the map in metres ({d} is the number). Keep the slot."],
  ["{d} km", "A distance on the map in kilometres ({d} is the number, already written the language's way). Keep the slot."],
];

function wordEntries(): Entry[] {
  const out: Entry[] = [];
  for (const [name, value] of Object.entries(WORDS)) {
    if (typeof value !== "string" || KEPT.has(name)) continue;
    out.push({ text: value, kind: ARIA.has(name) ? "aria" : CAPTION_WORDS.has(name) ? "caption" : "ui", context: WORD_CONTEXT[name] ?? name });
  }
  out.push({ text: OPENING_WORDS.downloadLabel, kind: "ui", context: "A step of the loading screen: the town's files are downloading (beside a size and a percentage)." });
  out.push({ text: OPENING_WORDS.waiting, kind: "ui", context: "A loading step that has not started yet (beside the step's name). One word." });
  return out;
}

function peopleEntries(): Entry[] {
  const out: Entry[] = [];
  for (const [name, value] of Object.entries(PEOPLE)) {
    if (!Array.isArray(value)) continue;
    for (const line of value as readonly string[]) out.push({ text: line, kind: "caption", context: PEOPLE_CONTEXT[name] ?? name });
  }
  // The detective's own thoughts, by need and by how pressing it is: shown to the player alone in the heard line (`needsSide.ts`).
  for (const [need, levels] of Object.entries(PEOPLE.THOUGHTS)) {
    for (const [level, lines] of Object.entries(levels)) {
      for (const line of lines) out.push({ text: line, kind: "caption", context: `The detective (a relaxed, plain-spoken man in his mid thirties) thinking to himself, first person, when his ${need} need is ${level === "due" ? "starting" : "pressing"}. Shown to the player as a caption. Masculine first-person forms are right here. Short.` });
    }
  }
  for (const [venue, lines] of Object.entries(PEOPLE.CHATTER)) for (const line of lines) out.push({ text: line, kind: "caption", context: CHATTER_CONTEXT[venue] ?? venue });
  for (const line of Object.values(PEOPLE.LIFE_CAPTIONS)) out.push({ text: line, kind: "heard", context: "Closed caption for the murmur of people heard through a building's wall. Keep the square brackets." });
  return out;
}

/** The catalog: every string once (a string said in two places is translated once, with the first place's context). */
export function catalog(): Entry[] {
  const all = [
    ...wordEntries(),
    ...ENGINE_WORDS.map(([text, context]): Entry => ({ text, kind: "ui", context: `The engine's screens: ${context}` })),
    ...GAME_WORDS_ON_ENGINE_SCREENS.map(([text, context]): Entry => ({ text, kind: "ui", context })),
    ...TEMPLATES.map(([text, context]): Entry => ({ text, kind: "ui", context })),
    ...peopleEntries(),
    ...SIGN_LINES.map(([text, context]): Entry => ({ text, kind: "sign", context })),
    ...SIGN_PATTERNS.map(([text, context]): Entry => ({ text, kind: "sign-pattern", context })),
  ];
  const seen = new Set<string>();
  return all.filter((e) => (seen.has(e.text) ? false : (seen.add(e.text), true)));
}
