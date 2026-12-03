/**
 * What the town's people say: the game's own words, as tables to be read and changed. Nobody is voiced; a line is a caption over the head of
 * the one who says it (`hud.ts`), chosen from its table by a hash, so the same person says the same thing at the same moment on every run.
 *
 * - `MEAN`: to a driver who all but ran them down.
 * - `BUMPED`: to a detective who walked into them.
 * - `DAZZLED`, `DAZZLED_AGAIN`: to a detective who shines a torch in their face, the first time and to one who does it again within a few seconds.
 * - `GREETINGS`: to the detective, in passing, by the time of day; `GREET_ANY` at any hour.
 * - `CHATTER`: between two who stand or walk together, by the kind of place they are at. Overheard, and no part of any case. Never from
 *   inside a building to a player in the street: what the street gets of a room is its murmur, and `LIFE_CAPTIONS` says what that is.
 * - `HONKED`: to a driver who sounds the horn from close in front of the car, from the people it is pointed at.
 * - A fence felled by a car (`town/peopleFence.ts`): `FENCE_SHOCKED` from those who see it go, `FENCE_ANGRY` at the driver, `FENCE_SCARED` from those it
 *   frightens, `FENCE_GRUMBLE` from a walker whose way it blocks and who is cross with nobody they can see, and `FENCE_TERROR` from everyone about when it comes down on somebody.
 * - What one who has been pushed too far says (`town/peopleTemper.ts`): `TACKLED` as they are knocked down, `FLEEING` as they run from the
 *   detective, `STANDING` as they stand their ground, `SHOVING` as they push the detective off, `FED_UP` when they have been walked into once
 *   too often, `FRIEND_ANGRY` from the one they are with, and `STAFF_ANGRY` from whoever works there, who wants the detective out.
 * - Over the harbour's edge (`town/peopleOverboard.ts`): `OVERBOARD` as one goes over it, `IN_WATER` from the water, and `SCARED` from those
 *   who saw it, or saw someone all but run down, as they run.
 */
import type { NeedName } from "../sim/needs/needs.js";


/** The kind of place two people are talking at, which says what they talk about. */
export type Venue = "bar" | "cafe" | "restaurant" | "work" | "shop" | "street";

export const MEAN: readonly string[] = [
  "Watch it, you maniac!",
  "Are you blind?!",
  "Learn to drive!",
  "You nearly killed me!",
  "Who gave you a licence?!",
  "Slow down, you idiot!",
  "Get off the sidewalk!",
  "What is wrong with you?!",
  "I've got your plate, pal!",
  "Jerk!",
  "Eyes on the road, moron!",
  "Try that again, I dare you!",
  "You drive like you stole it!",
  "Hey! People walk here!",
  "Unbelievable. Some detective.",
];

export const BUMPED: readonly string[] = [
  "Hey! Watch where you're going.",
  "Excuse you.",
  "Do you mind?",
  "Easy, pal.",
  "Rude.",
  "Whoa. Personal space.",
  "Use your eyes, detective.",
  "Seriously?",
  "The sidewalk's wide enough for two.",
  "Not so close.",
  "Hands to yourself.",
  "Some manners, huh?",
];

/** To a detective whose torch is in their face: short, irritated, a small-town stranger's, never worse than mild. Said while they shield their eyes. */
export const DAZZLED: readonly string[] = [
  "Hey! Get that out of my face!",
  "Do you mind?",
  "Watch where you point that thing.",
  "What is wrong with you?",
  "Ow! I can't see!",
  "Turn that off!",
  "Point it somewhere else, will you?",
  "Are you serious right now?",
  "That's my eyes, pal!",
  "Real nice, detective. Real nice.",
  "Who shines a light in somebody's face?",
  "Hey, cut it out!",
];

/** To one who does it again: ruder, and out of patience. */
export const DAZZLED_AGAIN: readonly string[] = [
  "Again? Seriously?",
  "Point that somewhere else before I take it off you.",
  "You have got to be kidding me.",
  "I said turn it off!",
  "Are you doing that on purpose?!",
  "One more time and we have a problem.",
  "What part of my eyes do you not get?!",
  "Unbelievable. Do it again, I dare you.",
  "Get that thing away from me!",
  "You think that's funny, detective?",
];

/** As they are knocked down. */
export const TACKLED: readonly string[] = [
  "What the hell?!",
  "Are you out of your mind?!",
  "You could have broken my neck!",
  "What is wrong with you?!",
  "Ow! Are you insane?!",
  "Somebody saw that, right?!",
  "You ran right into me!",
  "My back! You animal!",
];

export const FLEEING: readonly string[] = [
  "Stay away from me!",
  "Somebody help!",
  "Leave me alone!",
  "Get away from me!",
  "This one's lost it!",
  "Don't touch me!",
  "I'm calling the sheriff!",
];

export const OVERBOARD: readonly string[] = [
  "Whoa, whoa, WHOA!",
  "No, no, no!",
  "Aaagh!",
  "Not the water!",
  "Help, I'm going over!",
];

export const IN_WATER: readonly string[] = [
  "Help! It's freezing!",
  "Somebody throw me something!",
  "I can't feel my legs!",
  "Get me out of here!",
  "Help!",
];

export const SCARED: readonly string[] = [
  "Oh my God!",
  "Run!",
  "That detective is crazy, get away!",
  "Somebody call the sheriff!",
  "Did you see that?!",
  "Get out of here!",
  "Move, move!",
];

export const STANDING: readonly string[] = [
  "Try that again. Go on.",
  "You want to go? Let's go.",
  "Back off. I mean it.",
  "Not one step closer.",
  "You picked the wrong person.",
  "Badge or no badge, keep your distance.",
  "I'm not going anywhere. You are.",
  "Walk away, detective.",
];

export const SHOVING: readonly string[] = [
  "Back off!",
  "Get off me!",
  "I said back off!",
  "Get away!",
  "Keep your distance!",
  "Hands off!",
];

export const FED_UP: readonly string[] = [
  "That's enough!",
  "Once more. I dare you.",
  "I'm done being polite.",
  "Do that again and see what happens.",
  "All right, that's it.",
  "What is your problem?!",
];

/** A fence has just come down in front of them: said to nobody, a small-town person taken aback. */
export const FENCE_SHOCKED: readonly string[] = [
  "Well, would you look at that.",
  "Goodness. There goes the fence.",
  "That was somebody's fence.",
  "Did that just fall over?",
  "Huh. Right on the ground.",
  "Well. That's a mess.",
  "Oh my. Just like that.",
];

/** To the driver of the car that took a fence down. */
export const FENCE_ANGRY: readonly string[] = [
  "That was somebody's fence, pal!",
  "Look what you did to that fence!",
  "Who is going to pay for that?!",
  "You took the whole fence out!",
  "Do you ever look where you're going?!",
  "I hope you've got insurance!",
  "Nice driving. Really nice.",
  "Somebody's going to want a word about that fence.",
];

/** From one a fence coming down has frightened: short, breathless. */
export const FENCE_SCARED: readonly string[] = [
  "Whoa! Was that a car?",
  "That fence nearly came down on me.",
  "I'm getting out of here.",
  "Did you see that?",
  "Not staying around for the next one.",
  "That's too close for me.",
  "Easy now, easy.",
];

/** Said at a fence in their way by a walker who is cross with nobody they can see. */
export const FENCE_GRUMBLE: readonly string[] = [
  "Somebody's knocked the fence flat. Again.",
  "Now how am I supposed to get through?",
  "Look at that. Just lying there.",
  "Typical. Nobody ever picks these up.",
  "Well, that's in the way.",
  "Somebody ought to fix that.",
];

/** From everyone about when a fence comes down on a person. */
export const FENCE_TERROR: readonly string[] = [
  "Oh my God, the fence! Somebody help!",
  "There's somebody under it! Call the sheriff!",
  "Get away from the car!",
  "It came right down on somebody!",
  "Run! Get away from here!",
  "Somebody help that person!",
  "That car is out of control!",
];

/** To a driver who sounds the horn at them from close in front of the car. */
export const HONKED: readonly string[] = [
  "Hey! Lay off the horn!",
  "My ears! Are you out of your mind?!",
  "I heard you the first time!",
  "Do you mind?!",
  "Quit leaning on that thing!",
  "Was that really necessary?!",
  "Keep your hand off the horn, pal!",
  "That's loud! What is wrong with you?!",
  "Take it easy on the horn!",
  "Honk at me again. See what happens.",
];

export const FRIEND_ANGRY: readonly string[] = [
  "Hey! What's your problem?!",
  "Leave them alone!",
  "What did you do that for?!",
  "You don't get to do that!",
  "Touch them again and you answer to me.",
  "Some detective you are.",
  "We're reporting this.",
];

export const STAFF_ANGRY: readonly string[] = [
  "Oh, wonderful. A detective. Out. Now.",
  "We reserve the right to refuse service. Consider it exercised.",
  "Great work, detective. The door is right behind you.",
  "I'd say come again, but please don't.",
  "Real professional. Now leave.",
  "You're done here. Out.",
  "Take your investigation outside. All of it.",
  "Thank you for visiting. Never do it again.",
];

/** The closed caption of a room's murmur heard from the street (`town/indoorLife.ts`), by the kind of place: what the sound is, in brackets as a caption of a sound is written. */
export const LIFE_CAPTIONS: { readonly [V in Venue]: string } = {
  bar: "[Muffled voices from the bar]",
  cafe: "[Muffled chatter from the cafe]",
  restaurant: "[Muffled conversation from inside]",
  work: "[Muffled voices from inside]",
  // (A "shop" is every other trade: a lodging house, a laundromat and an office as well as a store.)
  shop: "[Muffled voices from inside]",
  street: "[Muffled voices from inside]",
};

export const GREET_MORNING: readonly string[] = ["Morning, detective.", "Good morning, detective.", "Early start, detective?", "Morning."];
export const GREET_DAY: readonly string[] = ["Afternoon, detective.", "Good afternoon, detective.", "Detective.", "Nice day for it, detective."];
export const GREET_EVENING: readonly string[] = ["Evening, detective.", "Good evening, detective.", "Long day, detective?", "Evening."];
export const GREET_NIGHT: readonly string[] = ["Late one, detective.", "Evening, detective.", "Careful out here, detective.", "Can't sleep either, detective?"];
export const GREET_ANY: readonly string[] = ["Hey there, detective.", "Any luck with the case?", "Stay safe out there.", "Detective."];

/** The greetings for an hour of day (0 to 24): the hour's own, and the ones for any hour. */
export function greetingsAt(hour: number): readonly string[] {
  const h = ((hour % 24) + 24) % 24;
  const own = h >= 5 && h < 12 ? GREET_MORNING : h >= 12 && h < 17.5 ? GREET_DAY : h >= 17.5 && h < 22 ? GREET_EVENING : GREET_NIGHT;
  return [...own, ...own, ...GREET_ANY];
}

export const CHATTER: { readonly [V in Venue]: readonly string[] } = {
  bar: [
    "...so I told him, you want it fixed, you pay for the part.",
    "One more and then I'm really going home.",
    "They water it down. I'm telling you.",
    "Did you see who was sitting with her last night?",
    "My brother saw lights out past the point again.",
    "I'm not saying it's haunted. I'm saying I don't go there.",
    "He owes half this town money.",
    "The mill's cutting shifts again. You heard it here.",
    "You're buying. I got the last two.",
    "Nobody's caught a thing off that pier all month.",
    "She left him the truck and the dog. That's it.",
    "Same band as last Friday. Same three songs.",
  ],
  cafe: [
    "They changed the beans. Tell me they changed the beans.",
    "I was up half the night. That foghorn.",
    "Did you try the marionberry one yet?",
    "It's been raining since Tuesday. I counted.",
    "He said he'd call. He did not call.",
    "I could live on these. I basically do.",
    "My mother thinks I should move back to Spokane.",
    "Two more weeks and the tourists are gone.",
    "You hear what happened out on the county road?",
    "I've read the same page four times.",
    "They want how much for a refill now?",
    "No, you hang up first. I'm kidding. Kind of.",
  ],
  restaurant: [
    "We should have booked. I said we should have booked.",
    "Get the chowder. Trust me.",
    "Last time it was forty minutes for a table.",
    "I'm starving. Are you starving?",
    "They took the halibut off the menu. I nearly cried.",
    "Your mother's meeting us there, right?",
    "Split a dessert? Don't look at me like that.",
    "Is it me or did the prices go up again?",
    "I had the crab here once. Never again.",
    "Let's not talk about work tonight.",
    "He proposed at that table by the window.",
    "If they're full we just get pizza. Deal?",
  ],
  work: [
    "If I have to refile that form one more time...",
    "She's out till Thursday, so guess who's covering.",
    "Five more minutes. Then back in.",
    "They're moving the whole office upstairs. Again.",
    "Did you get the email? Don't answer the email.",
    "I've been on hold since nine.",
    "He takes credit for everything. Everything.",
    "Lunch at one? I can't do noon.",
    "The printer's jammed and it's somehow my fault.",
    "Two more years till I can retire. I'm counting.",
    "You hear the county's auditing us?",
    "I said I'd look into it. I am not looking into it.",
  ],
  shop: [
    "It was cheaper last week. I'm sure of it.",
    "Do we need it? No. Do I want it? Yes.",
    "They never have my size.",
    "Hold on, I forgot the list.",
    "The hardware store closes at five. We have to go.",
    "That's the third one I've seen today.",
    "I'll just look. I'm only looking.",
    "Remind me to get stamps.",
    "Is that new? That window's new.",
    "We came for one thing. One.",
    "She'd love that. It's her birthday Friday.",
    "Did you lock the car?",
  ],
  street: [
    "Looks like more rain coming in.",
    "I'll walk you as far as the corner.",
    "You see the detective's back in town?",
    "They still haven't fixed that streetlight.",
    "The ferry was late again this morning.",
    "I heard something out in the woods last night. Not an elk.",
    "Is it Thursday? It feels like a Thursday.",
    "My knees say the weather's turning.",
    "Somebody's dog has been out all week.",
    "Tide's way out today.",
    "You going to the thing on Saturday?",
    "Nothing ever happens here. That's what I like about it.",
  ],
};

/** What a townsperson says, near the detective, aloud to him or to nobody, when he is overdue for a shower (`peopleNeeds.ts`). Said in the street or in a room, in a few words. */
export const SMELL_DUE_REMARKS: readonly string[] = [
  "Someone needs a shower.",
  "He could use a shower, that one.",
  "Whew. When did he last wash?",
  "Do you smell that? It's him.",
];

/** What a townsperson says, near the detective, in place of a greeting, when he has gone far too long without a shower (`peopleNeeds.ts`). */
export const SMELL_STRONG_REMARKS: readonly string[] = [
  "Have you been sleeping in your car?",
  "Oh, that's rank. He needs a shower.",
  "Seriously, detective. A shower. Please.",
  "He smells like he's been living in a ditch.",
];

/** What a townsperson says, near the detective, when he has had four or more drinks and shows it (`peopleNeeds.ts`). */
export const DRUNK_REMARKS: readonly string[] = [
  "You've had a few.",
  "Easy there, detective.",
  "Somebody's had a few.",
  "Careful. You're swaying.",
];

/** What a townsperson says, near the detective, when he has been without food a very long time (`peopleNeeds.ts`). */
export const HUNGER_REMARKS: readonly string[] = [
  "Was that your stomach?",
  "You look like you need a meal.",
  "Go and eat something, detective.",
];

/** What a townsperson says, near the detective, when he has been without anything to drink a very long time (`peopleNeeds.ts`). */
export const THIRST_REMARKS: readonly string[] = [
  "You look parched.",
  "Get yourself a glass of water.",
  "You look like you could drink the harbour.",
];

/** What a townsperson says, near the detective, when he has been awake a very long time (`peopleNeeds.ts`). */
export const SLEEP_REMARKS: readonly string[] = [
  "You look like you haven't slept.",
  "Rough week? You look it.",
  "Get some rest, detective.",
];

/**
 * What the detective thinks to himself when a need is due and when it is strong (`sim/needs`: thirst, hunger, sleep, smell). Said to nobody: shown to the player alone as a caption in the
 * HUD's heard line (`game/needs/needsSide.ts`, `sayThought`), until his own voice is recorded for them. The detective is a relaxed, plain-spoken, good-humoured man in his mid thirties
 * from Washington State; each line is short. A line's place in its table is its stable id (`THOUGHT_IDS`), and a translation is keyed by that id, never by the English.
 * DRAFTS: the user writes and rewrites these.
 */
export const THOUGHTS: Readonly<Record<NeedName, { readonly due: readonly string[]; readonly strong: readonly string[] }>> = {
  thirst: { due: ["Could go for something to drink.", "Mouth's a little dry."], strong: ["I'm parched. Way past a glass of water.", "Okay, I really need a drink."] },
  hunger: { due: ["Starting to think about food.", "When did I last eat?"], strong: ["My stomach's running the show now.", "I need to eat something. Soon."] },
  sleep: { due: ["Getting kind of tired.", "A bed would be nice about now."], strong: ["Can barely keep my eyes open.", "I need to lie down. Right now."] },
  smell: { due: ["I could use a shower.", "These clothes have seen a few days."], strong: ["Whew. I smell like a wet dog.", "Even I can tell I need a wash."] },
};

/** The stable id of each thought line, parallel to `THOUGHTS`: `detective.needs.<need>.<due|strong>.<n>`, n from 1. */
export const THOUGHT_IDS: Readonly<Record<NeedName, { readonly due: readonly string[]; readonly strong: readonly string[] }>> = (() => {
  const ids = (need: NeedName, level: "due" | "strong"): readonly string[] => THOUGHTS[need][level].map((_, i) => `detective.needs.${need}.${level}.${i + 1}`);
  const of = (need: NeedName): { readonly due: readonly string[]; readonly strong: readonly string[] } => ({ due: ids(need, "due"), strong: ids(need, "strong") });
  return { thirst: of("thirst"), hunger: of("hunger"), sleep: of("sleep"), smell: of("smell") };
})();
