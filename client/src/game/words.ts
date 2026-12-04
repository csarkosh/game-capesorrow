/**
 * Every word the title page says that is Port Ashford's own, in one place, so a line is changed
 * here and nowhere else. (The engine's screens, Settings and Credits, say their own.)
 */

/** The game's name in its two parts: the heading sets the lead small on its own line above the name. */
export const TITLE_LEAD = "There’s something haunting";
export const TITLE_NAME = "Port Ashford";
/** The game's name, as the browser's tab and the page's heading (read whole) carry it. */
export const TITLE = `${TITLE_LEAD} ${TITLE_NAME}`;

export const PLAY = "Play";
/** Play's label while the world is being built: the button is disabled and says so. */
export const LOADING = "Loading…";
/** A follower, in a lobby someone else hosts, in Play's place. */
export const WAITING_FOR_HOST = "Waiting for the host…";

/** The warning of flashing images and sudden sounds, on the title page above Play, and the offer of its calm version. */
export const FLASHING_HEAD = "Warning";
export const FLASHING_LINE = "This game contains flashing images and sudden sounds.";
export const FLASHING_CALM = "Play without flashing";
/** In the choice's place where the device already asks for reduced motion. */
export const FLASHING_DEVICE = "Reduced motion is on, so it plays without flashing.";

export const SETTINGS = "Settings";
export const CREDITS = "Credits";

/** The line at a car's door: to take a seat, to leave it, and when leaving changes nothing. */
export const GET_IN = "Click to get in";
export const GET_OUT = "Click to get out";
export const NO_ROOM_TO_GET_OUT = "No room to get out here";

/** What `carhome` says when the car is back, and what a follower is told in its place. */
export const CAR_RETURNED = "The car is back at the office.";
export const HOST_RETURNS_CAR = "Only the host can bring the car back.";

/** The line at the door of a bar, a cafe or a lodging: to go in from the street, and to go out from the room. */
export const GO_IN = "Click to go in";
export const GO_OUT = "Click to go out";

/** What `goin` says when it is not the host's to do, and when the room is not one of the town's. */
export const HOST_PUTS_IN = "Only the host can put you in a room.";

/** The map in the corner of the screen and the large map a paused game shows: its buttons, its list of the four places and what its marks are called. */
export const MAP_ZOOM_IN = "Zoom in";
export const MAP_ZOOM_OUT = "Zoom out";
export const MAP_CENTRE = "Centre on me";
export const MAP_CLEAR = "Clear destination";
export const MAP_PLACES = "Places";
export const MAP_OPEN = "Open the map";
/** What a waypoint the player placed on the map is called, on the slim line and in a pin's label. */
export const MAP_WAYPOINT = "Waypoint";
/** The kinds of the four places, as the list says them. */
export const MAP_BAR = "Bar";
export const MAP_CAFE = "Cafe";
export const MAP_LODGING = "Lodging";
export const MAP_OFFICE = "Office";
export const MAP_RESTAURANT = "Restaurant";
/** What a place is called when the plan gives its unit no tenant's name. */
export const MAP_BAR_NAME = "The tavern";
export const MAP_CAFE_NAME = "The cafe";
export const MAP_LODGING_NAME = "The lodging";
export const MAP_OFFICE_NAME = "The municipal building";
export const MAP_RESTAURANT_NAME = "The restaurant";

/** The Pause button's label for a screen reader. */
export const PAUSE_LABEL = "Pause";

/** The map button's label for a screen reader: it puts the watch on and takes it off. */
export const MAP_BUTTON_LABEL = "Map";

/** The phone's search field when there is no destination. */
export const MAP_SEARCH = "Search places";

/** The title card after the cold open, under the title, when the mouse must be taken again before the game begins. */
export const CLICK_TO_BEGIN = "Click to begin";
/** The line on the black after the card, where the world is not yet ready to be cut to. */
export const STILL_LOADING = "Almost there...";
/** The Settings row that plays the cold open on the next Play, and the line under it once it is set. */
export const REPLAY_OPENING = "Play the opening again";
export const REPLAY_OPENING_QUEUED = "The opening plays on your next Play.";
/** What the console's `coldopen` says where it does nothing: a public build without `?cmd=debug`, a party, and a page with no cold open to play. */
export const COLD_OPEN_DEV_ONLY = "coldopen plays only in a development build, or with ?cmd=debug in the address.";
/** What `coldopen` says to an argument that is no look's name: the names it takes (`COLD_LOOK_NAMES`). */
export const COLD_OPEN_BAD_LOOK = "coldopen takes one look or none: plain, dry or plaindry.";
export const COLD_OPEN_NOT_IN_PARTY = "The opening is never played in a party.";
export const COLD_OPEN_NO_PAGE = "There is no opening to play here.";
/** What `coldstate` and `coldnext` say where they do nothing: in a production build without `?cmd=debug`, and outside the opening. */
export const COLD_DEBUG_DEV_ONLY = "coldstate and coldnext work only in a development build, or with ?cmd=debug in the address.";
export const COLD_OPEN_NOT_PLAYING = "The opening is not playing.";
/** What the console's `coldskip` says in a session, where it does nothing: it is read from the title page's address at Play. */
export const COLD_SKIP_ON_ADDRESS = "coldskip belongs on the title page's address (?cmd=debug;coldskip), where it skips the opening at Play.";

/** The gauges' lettering: what each dial is of. The numbers round them are numerals, and the selector's P R N D are the car's own letters. */
export const GAUGE_REVS = "rpm x1000";
export const GAUGE_MPH = "mph";
export const GAUGE_KMH = "km/h";

/** The button that changes between Drive and Sport, for a screen reader: it is pressed in Sport. The letters on it are the selector's own. */
export const SPORT_LABEL = "Sport mode";

/** A touch driver's handbrake, for a screen reader. */
export const HANDBRAKE_LABEL = "Handbrake";

/** The horn control's label for a screen reader. */
export const HORN_LABEL = "Horn";

/** The hint as the drive in's wheel becomes the player's: the keys, or a touch driver's controls. */
export const DRIVE_HINT = "W A S D to drive, Space for the handbrake, Shift for Sport";
export const DRIVE_HINT_TOUCH = "The stick drives. The handbrake is at the right.";

/**
 * What the voice says over the drive in, one entry per sentence, as written: the punctuation and the capitals are the author's and are
 * never tidied. The captions show these words; the recorded files carry the same sentences, in the same order.
 */
export const DRIVE_IN_SENTENCES: readonly string[] = [
  "Okay, Let's do the file one more time.",
  "Young woman, local, Has a drink at the bar, heads home around dusk.",
  "it's raining, as usual, Couple of people say a man walked out right after her.",
  "A tall guy, nobody knew him, Nobody saw him order anything, either.",
  "Another couple also saw her, a few blocks on, walking fast, but never saw that tall man.",
  "And that's it, never made it to her front door, and disappeared.",
  "And it fits the pattern reported in the nearby towns too.",
  "Almost at Port Ashford now.",
  "Let's go find out who this tall guy is.",
];
