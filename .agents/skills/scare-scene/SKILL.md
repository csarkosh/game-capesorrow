---
name: scare-scene
description: Use when designing, building, tuning or judging a scare in Port Ashford — "a jump scare", "a scary scene", "a monster flash", "the creature appears over the game", "a build-up and a sudden finish", "an overlay like Alan Wake 2", a flicker, static or glitch over the picture, or a new score for `client/src/game/scare/`. Also when adding a scare to a scene other than the cold open, or retiming the cold open's.
---

# A scare scene

A scare here is the creature's own footage laid over the game's live picture: a build-up, then a sudden finish, then
black. It is not a cut to a film of a place. The game's picture stays under it (red, torn, dimmed) until the finish
takes it away.

**Read first, before designing anything:** `ARCHITECTURE.md`, "The scare" and its two subsections on the cold open's scare
and its sound; then `client/src/game/coldOpen/coldScore.ts`, `coldScare.ts`, `coldSide.ts` and `coldCatch.ts`, and
`client/src/game/scare/score.ts`.

The system is `client/src/game/scare/` (a score of timed cues, a player, DOM layers). It knows no scene. The cold open's
catch (`client/src/game/coldOpen/`) is its first and so far only use, and is the worked example throughout. Read
`ARCHITECTURE.md`, "The scare", for the full description of what is built; this file says how to use it and how to judge
the result.

## 1. What the owner wants

His words, so a new scare is not argued from scratch:

- 2026-12-01, on a first cut that showed the creature slamming into the ground in a full-frame film: "The video clip
  does not make sense." He wanted "Alan Wake 2's overlayed video. They just overlay the profile of the person or monster
  on top of the game."
- 2026-12-01, on a flat cut-out made from a silhouette: "it does not look scary." A silhouette has no inside to show. The
  figure has to be a real, close, detailed, hard-lit thing.
- 2026-12-01, on a smooth one-second version: "it's too smooth and the film is over too quick." He asked for the build-up
  of the concept reel and the sudden finish of the short.
- 2026-12-01, on the build and finish as mocked: "Perfect. This game will have more scenes like this."
- 2026-12-01, on the static: "add a white static like pattern filling the whole background so it feels more sudden."
- 2026-12-01, on judging: "The sounds are meaningless to me. I need to see it with the video to assess it correctly."
- 2026-12-02, on the ending: "After the 11 second mark when the monster disappears, I want more white noise, but in a
  trippy pattern. The final audio blast should continue through it. When the screen turns black, fade-out the audio until
  the game's title is revealed. When it's revealed, play ominous music until the scene completes." Shown two versions, he
  chose the mirrored, patterned static, also inside the finish's black, with the patterned stretch half as long and the
  title's music a loud screeching mass of strings that comes in with it; then, having heard it: the title card cut to
  black once its music goes quiet (6.3 s), the music scaled to silence, a silent black of 1 to 2 s, then the cut to what
  comes next.

So: overlay, never a place. Close and detailed, never a flat shape. Nothing eases. Picture and sound are one thing.

## 2. The grammar, measured

The two references he named are a published game's short scare and its concept reel. They were measured frame by frame
in a browser (mean light, colour and change from the previous frame for every frame; level and brightness of the sound
in tenths of a second) and looked at on contact sheets. **Only their timing and structure were studied. Nothing of
theirs (footage, sound, music, creatures) is used.** Do not copy any more of them than that.

**The build** (the reel, 14 s):
- A long still hold: the scene perfectly unchanging for about 6 s.
- Then single frames of another state cut in: one frame; 1.2 s later two single frames a frame apart; 0.8 s later a burst
  of about 8 frames with the light rising; then flickers and bursts 0.3 to 0.5 s apart, each longer and brighter, to a
  peak (the brightest frames, the largest change from the frame before).
- From the first single frame to the peak: about 4 s. Gaps shrink, bursts lengthen, peaks brighten.
- Sound: flat through the hold and the first flickers (no sound on the early single frames), then one continuous,
  accelerating swell of about 20 dB over about 3 s, steepest at the end.

**The finish** (the short, about 2 s):
- About 1 s of warnings: a bright noisy burst with the first, then single black frames 0.2 to 0.3 s apart, the game
  going on between.
- Then about 1 s, full frame, the game not seen. Never played straight: runs of 5 to 7 frames, black gaps of about 6
  frames, jumps in scale and in light, one mirrored frame, a hard cut out. Change from frame to frame is large at every
  cut (20 to 59 of 255).
- Bright static behind the figure, so the cut is a jump in light, with the figure drawn dark in it.
- Sound: a near-silent gap of about 0.3 s straight before the scare (-31 to -39 dB), then a jump of about 25 dB to a low,
  heavy sound held the whole second (loudest in the middle), then cut dead (about 20 dB down within a tenth of a second).

**The aftermath** (the cold open's own, chosen after the finish was built): the scare does not just stop.
- **A patterned stretch** after the last run: patterned static (white static mirrored four ways, shown through two turning
  line gratings, coarse to fine, flipped on some frames) for 0.9 s, its last seven frames squeezed to a line as a picture
  tube shuts; the same pattern for the six frames inside the finish that were black. The finish's sound is held through
  both: the last run's body, width and roughness carried on, the shriek's cluster an octave down falling on and on, a
  sweeping comb and the two ears beating against each other faster and faster.
- **A fade over black**: 1.6 s of black, the held sound fading about 60 dB and closing from the top (a low-pass from 12 kHz
  to 200 Hz), to nothing on the title's beat.
- **A card whose music rises in**: the title cut in at full on that beat, its music rising in over 200 ms from 26 dB down, a loud, screeching mass of high bowed
  strings over struck low strings (no tune), thinning after about five seconds; at 6.3 s the title cut to black and the
  music scaled to silence over half a second; 0.75 s of black and silence; then a cut to what comes next.

The cold open's numbers (frames are thirtieths of a second): build 107 frames (3.6 s) over the last visit's hold (4 s, from the creature's last visit to the catch); three
warning frames at -10, -6 and -3 before the sting; finish 57 frames (1.9 s): the runs and their pattern to frame 29, the
patterned stretch 30 to 56; black held from frame 57 for 1.6 s; the card 6.3 s, then 0.75 s of black.

**The ending as measured** (at the page's full volume; RMS of both ears, as its target states it): the patterned black
inside the finish -9.4 dBFS (target -9.1); the patterned stretch -10.1 (-10.0), its peak -2.5 (-2.0) and crest 7.6 dB (8.0):
its peaks ride the shaper's ceiling as the target's do (a held sound driven flat into a near square is the wrong sound, though its
level and bands match); its nine bands within 1.2 dB of the target's, its ears' correlation 0.63 (0.59); the black's quarters
-16.0, -35.3, -51.4, -68.5 (-16.4, -34.1, -50.8, -69.2); the card's
first second -13.1 (-12.3; the instrument alone -12.5, the rise of its first 200 ms taking the rest) and 1 to 4 s -12.5 (-12.8),
its bands from 250 Hz to 8 kHz within 2.1 dB, its first 5 ms peaking at -28 dBFS (the rise is the gain's: from 26 dB down to
full over 200 ms), never over -2.1.

**What its sound needs, learned on the cold open** (2026-12-02, measured at the page's full volume, the mono sum's RMS and
nine bands to 60, 120, 250, 500 Hz, 1, 2, 4, 8 and 16 kHz). A finish that was only loud and low was heard as "bland", not
"multi-dimensional", neither a jump nor disorienting. Measured against the target the owner then chose, it lacked four
things, and a scare's sound needs all four:
- **A top end.** It had next to nothing over 4 kHz (its 4 to 8 and 8 to 16 kHz bands at -50 and -80 dBFS against -27 and
  -37 in the target). A crack on the hit (a click and a wide burst, 1.5 to 16 kHz) and a rough high layer (3 to 10 kHz)
  give it; the run's bands then sit within 3 dB of the target's all the way up.
- **Change over its length.** It had the same spectrum in every 50 ms of its second. A layer that moves (an inharmonic
  cluster that wavers, is rough, and falls an octave over the last run; a high layer that flutters) gives it.
- **Stereo that is not constant.** Its ears agreed at 0.83 throughout. The target sits at 0.65: one ear hearing a layer
  0.7 ms after the other, and a swell that moves from right to left before the silence, give it (ours 0.70 to 0.75).
- **A real silence before it.** It had three one-frame holes of 33 ms at -24 dB where the target cuts everything off at
  the end of a bright swell and holds half a second (0.45 s) of silence, about 38 dB under the scene (-61 dBFS RMS), then
  the hit: the jump is out of nothing. A swell cut off is itself part of the scare: in the target it is the bright swell
  over the low one (-22.5 dBFS RMS), no riser and no loud chord in it (the chord low, 14 dB under its own level).

## 3. Building one

### The score: exact shapes

`client/src/game/scare/score.ts` defines it; `client/src/game/coldOpen/coldScore.ts` is the worked example (read it, do
not copy it whole).

```ts
type ScareScore   = { sections: ScareSection[]; calm: ScareSection[] };   // calm is a second list of sections, required
type ScareSection = { name: string; anchor: string; cues: ScareCue[]; loop?: boolean; gate?: string };
type ScareCue     = { at: number; states: ScareState[]; held?: boolean };
```

- `at` is a whole number of frames (thirtieths of a second, `SCARE_FPS`) from the section's anchor, from -300 to 3600.
  `states` has one state per frame, 1 to 1800 of them. `held: true` on the last cue only: its last state stays on screen
  from its frame on, and that frame is the section's end. Without `held` the section ends on the frame after its last state.
- **Gaps are implied.** Cues need only be in order and not overlap (`at` at least the previous cue's `at` plus its state
  count). A frame no cue covers has no look: nothing of the scare is on screen, the game's picture as it is. Never pad
  with `{}` to make a gap; `{}` is a state that means the same, and is used only inside a run.
- Sections are listed in the order their anchors come. Names are unique in a variant; each has at least one cue.
- **A loop** (`loop: true`): the section's frames from its anchor (its first cue at 0) over and over until a later anchor; it holds
  nothing and never ends of itself (`whenOver` cannot wait on it). **A gate** (`gate: "name"`): the section is drawn only while the scene
  holds that gate open (`scare.gate(name, open)`), its frames counted on all the same. The cold open's distortion is both: a loop a
  visit, drawn while the creature is in the frame.
- **Calm is a field of the score**, `calm`, a second list of sections written the same way. It must exist (a score without
  it is refused). A scene may also require that it holds the section the scene waits on, on the same anchor, as the cold
  open's own check does.

A state (every field optional; `{}` is the game's picture as it is):

| Field | Type and range | Meaning |
|---|---|---|
| `tint` | string `"#rrggbb"` | the picture turned to that colour, keeping its light (hue blend). Not with `static` or `solid` |
| `clip` | number 0 to 1 | a position in the clip, as a share of its length |
| `opacity` | number 0 to 1 | the clip's opacity. Needs `clip` |
| `bright` | number 0 to 4 | with `clip`: the clip's light times this. Without `clip`: the picture's own light raised, so 1 to 4 (under 1 is refused), and not on `black`, `solid` or `static` |
| `scale` | number 0.25 to 4 | the clip's scale. Needs `clip` |
| `dx`, `dy` | number -0.5 to 0.5 | the clip shifted, shares of the width and height. Need `clip` |
| `mirror` | boolean | the clip mirrored. Needs `clip` |
| `tear` | boolean | a few bands shifted sideways (3 or 4, from a seed of the frame). Needs `clip`, `tint` or `split` |
| `black` | boolean | black, alone: only `sound`, `duck` and `gain` may go with it |
| `solid` | boolean | the clip on black, the game not seen. No `tint` |
| `static` | number 0 to 1 | white static at that brightness, new every frame, the game not seen. No `tint`; with `clip` the clip is screened over it |
| `dark` | boolean | the clip drawn as darkness on the static. Needs `clip` and a `static` over 0 |
| `pattern` | number 0 to 1 | a position through the patterned static (`scare/pattern.ts`), drawn alone over black, the game not seen, new every frame. No `clip`, `static`, `tint`, `black`, `solid`, `tear` or `bright` with it |
| `turn` | whole number 0 to 3600 | the pattern's own frame count: it turns the gratings, sways the first's pitch and sets the flip. Needs `pattern` |
| `sound` | `{ name: string, level: number }` or a list of 1 to 4 of them | level 0 to 1; names from the scene's table |
| `duck` | number 0 to 1 | the scene's own sound held at that share for this frame only |
| `gain` | `{ name: string, level: number }` | level 0 to 1: a gain of the scene's held from this frame until a frame without it |
| `split` | number 0 to 0.05 | the game's picture split red from blue: each moved that share of the width from the green. Not with `black`, `solid`, `static` or `pattern` |
| `snow` | number 0 to 1 | white static screened over the game's picture, which is still seen, a new pattern every frame. Not with `black`, `solid`, `static` or `pattern` |
| `edge` | number 0 to 1 | the picture's edges darkened by that much. Not with `black` or `pattern` |

**How `black`, `solid` and `static` combine.** They are three ways of not seeing the game. `black` is black and nothing
else. `solid` is the clip on black. `static` is the static field with the clip screened over it (or dark on it). Use one
of them on a frame: if `static` and `solid` are both given the static field is drawn, so `solid` adds nothing. Only
`black` is refused with the others.

`checkScore(score, known?)` returns a list of faults (empty when sound); `makeScore(score, known?)` returns the resolved
score and throws, saying every fault, when there are any. `known` is `{ anchors?: string[]; sounds?: string[]; gains?:
string[] }`: with it a name the scene does not have is a fault; without a list any name is taken. The cold open passes
its three (`COLD_ANCHORS`, `COLD_SOUNDS`, `COLD_GAINS`) and adds a check that both variants wait on a finish on the sting.

From the cold open's score (the roar helper and three states, then the finish's frame -10, its patterned black, the mouth,
the patterned stretch and its held end):

```ts
const roar = (level: number) => ({ gain: { name: "roar", level } });
const HELD: ScareState = { black: true, ...roar(1) }; // the finish's level whole: the blast's fade sounds under it
const pattern = (k: number, n: number): ScareState => ({ pattern: k / (n - 1), turn: k, ...roar(1) });
const WARN: ScareState = { black: true }; // silent: it falls in the silence before the sting
{ name: "finish", anchor: "sting", cues: [
  { at: -10, states: [WARN] },
  { at: 5, states: Array.from({ length: 6 }, (_, k) => pattern(25 + k, 60)) },
  { at: 21, states: [0.76, 0.83, 0.96].map((clip): ScareState => ({ solid: true, clip, scale: 1.15, bright: 1.6, ...roar(1) })) },
  { at: 30, states: Array.from({ length: 27 }, (_, k) => pattern(k, 27)) },
  { at: 57, states: [HELD], held: true } ] }
```

The calm variant's finish is `{ name: "finish", anchor: "sting", cues: [{ at: 0, states: <15 x { solid: true, clip: 0.16,
...roar(1) }> }, { at: 15, states: [HELD], held: true }] }`. So `solid` is allowed in calm: a still of the clip on black
is calm; flicker, tint, tear, static, the pattern and warnings are not.

**What eases and what does not.** Nothing in the picture eases: every cut is a cut. The duck's 5 ms edge (`duckEdge`)
and the roar's (`roarEdge`) are a click guard on the sound only; they are not a fade anyone hears.

### The player and the layers

`player.ts` starts a section when its anchor's event comes (or ahead of it, where the scene `expect`s it), reads its
table each frame, and plays the frame's sounds in order. Under 30 frames a second it loses no frame's sound (at most the
last eight in a screen frame) and shows the skipped frame that matters more in place of the one the screen lands on
(black, then red, then a glimpse). `clock.ts` counts only time played: Escape stands it still.

`layers.ts` draws seven fixed elements. The picture's own three (the torn picture, torn or split red from blue by a compositor
filter; the static over the picture, screened; the edges) go right after the game's canvas (`createScare` hands it as `under`), with no
stacking of their own, so they lie under the HUD and its captions: a distortion never covers a caption. The other four are over the
page, above the canvas and HUD and under the pause panel and the title card (z-index 17): the tint (a hue blend), the light (a dodge),
the black, and the clip's canvas (screened, so its black is nothing). None takes a pointer or focus, and none is read by assistive
technology. On the low tier, and on any browser that is not Chromium-based (`splitsHere`), there is no split (`split: false`): the
tear, the static and the edges only. The game's picture's stream is made once, as the scene starts, and asked for frames only while a
torn or split frame lies ahead (for a gated section, from `prime`, called at the visit's coming, while its gate is open and
`GATE_GRACE`, 0.5 s, after it shuts; the scene shuts it at its finish though it never opened). A gated section's torn or split
frame draws only a picture delivered after its gate opened (the feed's `delivered`); with none yet there is no picture layer, only
the static and the edges. A section under no gate (a build, a finish) draws the picture on hand, as it always did, whatever the
count says.

### The calls

Made by `createScare(deps)` in `client/src/game/scare/scare.ts` (the scene hands `ScareDeps`: `url`, `doc`, `win`,
`score(): ResolvedScore`, `calm(): boolean`, `sounds`, `gains`, `duck(share)`, `game`):

```ts
step(engaged: boolean): void                       // once a frame; engaged = the scene is being played (the clock runs)
expect(anchor: string, ms: number): void          // the anchor's event comes in ms (milliseconds): its sections start now, ahead
anchor(anchor: string): void                       // the event comes now: those sections start exactly now; every earlier section is over
gate(name: string, open: boolean): void            // the scene's gate held open or shut, for the sections under it
whenOver(section: string, done: () => void): boolean   // done once at the section's end; false if it cannot end; one wait at a time
readout(): ScareReadout                            // { section, frame, ready, decoded, frames, pictureLit }
picture(on: boolean): MediaStream | null
dispose(): void
readonly calm: boolean | null                      // which variant, once the first section has started
```

The player (`player.ts`) takes `expect(anchor, seconds)` (seconds there) and `anchor(anchor)`, and `endOf(section)`.

**When a later section's anchor comes before an earlier section has finished,** the earlier section is over at once and
what it was showing is replaced by the later's frames. This is how the cold open's early catch works: the build waits on
`lull`, the finish on `sting`; a catch that comes before the build's 3.6 s cuts the build short with the finish.

### The clip

The game needs a file and says nothing of where it came from (that is a private matter outside this repository). What
the game needs of it:

- The figure lit grey on true black (the clip is screened, so its black is nothing: it must be true black, not a dark haze).
- 30 frames a second, and every frame a key frame, so a seek decodes one frame.
- No audio track (the game's sound is its own, synthesised).
- A size the frames can be kept at: the clip is decoded once into bitmaps, at its own size or the first of three
  quarters, two thirds, a half and so on that keeps it under 60 MB at four bytes a pixel (the cold open's 52 frames of
  1280x720 are kept at 640x360, 48 MB).
- A position in the clip is a fraction (0 to 1) of its length, so a cue is retimed without knowing the frame count.
- One file, found by an exact glob in a module of its own (`catchClipFile.ts` is the model), committed once to Git LFS.
  Where the file is absent the scene is what it was without a scare.

### The sound

Synthesised and pure, under `client/src/game/coldOpen/sound/` (`tear.ts`, `crackle.ts`, `swell.ts`, `roar.ts`, `zip.ts`,
`crack.ts`, `air.ts`, `shriek.ts` serve the scare), rendered in the scene's queue before they are wanted (a sound not ready on its beat is skipped, never rendered on
it), played by `coldSound.ts`, levelled by named numbers in `COLD_MIX` (`coldMix.ts`, dB of each sound's own samples).

- Table of sounds (`sound`): short one-shots at a state's level times the mix's (the tear, the crackle).
- Table of gains (`gain`): a level held per state (the roar). Because it is a state, retiming the picture retimes it.
- `duck`: the bus's whole scene held down for single frames, with eased edges (`duckEdge`, 5 ms) so there is no click. The
  cold open no longer ducks a frame: its silence is the scene's own, scheduled from the catch on the audio clock (from the
  swell's end to the sting, nothing may raise it: test it at 60, 30, 20 and 15 frames a second, with pauses, stalls, an
  early catch and the audio clock ahead of the scene's).
- The swell is the scene's, not a state: driven from the hold's clock (the build's anchor, `lull`) so it rises along a curve no matter the frame rate.
- **The aftermath's sound** is one rendered instrument (`blast.ts`: a join, the held stretch, the fade), started with the
  roar on the audio clock and timed from the finish's end (the sting's beat carries it, from the scare's `endsIn`), through
  the same shaper, held through pause with the roar, its fade ending on the card's beat where the finish's level is cut
  too. The card's music (`strings.ts`) is too long to render in a frame: it is the queue's last job and renders a slice a
  frame (`"again"`), plays on the page's own audio (the scene's bus has gone by then), starts on the card's first frame, is
  scaled to silence on the audio clock from the card's cut, and is stopped at once by every way out of the card.
- The finish's layers (the hit, the crack, the roar, the air, the shriek, the blast held) go through one shaper whose ceiling holds them,
  and the sting's worst case is that ceiling plus the scene under the silence: -1.24 dBFS at 48 kHz, no limiter on the
  scene's master. Leave headroom when raising anything that can sound under the silence. A hit with no finish goes through
  the same shaper.
- **The attack is the scare.** Test the first 1 and 3 ms after the hit (peak, RMS, energy over 4 kHz) against the target, and
  test that they fail without the transient layer: a whole-second table cannot see a missing click (run 1 moved 0.1 dB with
  the crack gone). Nothing may ease the finish's level up from nothing under the hit: set it whole there.
- **A silence is measured over its own stretch**, each sound by its loudest window, not averaged over its length; a sound that
  can still be ringing into it (a creak) is cut at its start with the swell's body.

### Reduced motion (required)

Every score has a `calm` variant. It is chosen by `flashChoice.calm()` (`client/src/game/flashing.ts`): the device's reduced
motion, or the checkbox on the title page. Hand that to `createScare` as `calm`, which reads it once, as the first section
starts, and let the scene's sound go by `scare.calm`, never by a reading of its own. The cold open's: no build, no static, no pattern, no tear, no warning, one still of the
clip on black for half a second on the sting, then black for 1.6 s, then the same card. The sound takes the same cut: no
swell, no crackle, no held stretch, the hit and roar `calmDrop` (6 dB) lower, then the same fade over the black, 6 dB lower;
the card's music as in the full; and none of the distortion while she looks at the creature. A new scene says what it does instead of its
flicker, and its test proves the calm score has none of: `tint`, `tear`, `static`, `pattern`, `split`, `snow`, `edge`, a warning.

### What a new scene must wire

Follow `coldScare.ts`, `coldSide.ts` and `coldCatch.ts`.

1. **A scene's anchors from its own beats.** The scene tells the scare `anchor(name)` when an event comes and
   `expect(name, ms)` when it knows one is `ms` away (the finish's warnings are frames before the sting). Name them in
   the score's `known.anchors`.
2. **Sounds, gains and duck.** The scene hands tables whose names the score may use, and its duck.
3. **A frame.** The scene calls `scare.step(engaged)` once a frame with whether the scene is being played, so the clock
   stands still in pause.
4. **The end.** `whenOver(section, done)` says a section's end once. A scene waits on one section at a time (a second
   wait throws). Time what follows (the black held, the card, the end) from there, never from a guess.
5. **Ways out.** `dispose()` on every way the scene's session ends. The scare also lets itself go on `pagehide` and on a
   hidden page once a section has begun. Let go: its layers off the page, bitmaps closed, file let go, duck given back,
   listeners off. Nothing it does may reach a later session.
6. **Pause.** Escape stands the clock, the swell's level and the roar's hold still within 100 ms; the layers keep their
   frame; both restart from where they were.
7. **The import guard.** A scare's modules are reached only through the scene, never by play's game or the title page.
   `client/test/film/streetFilm.test.ts` holds this for the cold open (the scare system names no scene; the clip's file
   is named in one module and imported by one). Extend it for a new scene's score and clip, do not weaken it.
8. **Tests.** A score test (valid; calm has none of the flicker; anchors, sounds and gains known), a scare test (the
   anchor callback order, timing from the end, every way out), a sound test (the levels and cuts per frame, the ducks,
   pause and calm), and the guard above. See `client/test/scare/` and `client/test/coldOpen/coldScore.test.ts`,
   `coldScare.test.ts`, `coldScareSound.test.ts`.
9. **The measuring hook.** `coldDebug.ts` shows the pattern: `state().scare` (section, frame on screen, `ready`,
   `decoded`, `frames`, `pictureLit`), `scare(score?)` (read the score in use, or hand a score: refused whole with
   `{ refused }` if unsound; it takes effect at the scare's first section), `mix(values?)` (the scene's mix, live), and
   `picture(on?)` (see "Judging"). Give a new scene the same, so tuning needs no rebuild.

### A moment the player controls

The cold open's hit is scripted (the catch, which comes when the last visit's hold ends). A new scene's trigger may not be: headlights reaching a rock, a
door opened. Design it so:

1. The scene picks the trigger (the event it can see) and anchors the build **forward from it**: `anchor("build")` when
   the trigger fires.
2. The scene decides the hit itself, a fixed time after the trigger (the build's length, which the score fixes), and
   calls `expect("sting", ms)` ahead of it so the finish's warning frames (its negative frames) can play, then
   `anchor("sting")` exactly on it. The cold open does this with `CATCH_STRIKE_MS` (770 ms: its swell, `CATCH_SWELL_MS`
   320 ms, then its silence, `CATCH_SILENCE_MS` 450 ms) between the catch and the sting.
3. Nothing is ever anchored backward from an event the scene cannot foresee. A score's negative frames are only for an
   anchor the scene has `expect`ed.
4. Say what the player does while it plays (the cold open holds the player still on the catch), and what the scene owes
   after the finish. The cold open ends its session; another scene must say what the player returns to (the screen it
   goes back to, the input given back, the light and sound as they were) and time that from `whenOver`'s `done`, never
   from a guess. Where the clip does not ship the scene must be what it was without a scare.

### A long sound gesture without a lull

The cold open's swell is driven from the hold's clock: seconds played since its build's anchor, which stands still in
pause. The general rule: a scene's long sound gesture (a swell, a drone's rise) is driven each frame from the time since
its build's anchor, along a curve, with the strike at the finish taking it the rest of the way whenever the finish comes.
Never from a timer of its own. Where the finish comes early, the gesture is cut with it.

### Scale: "shorter", "longer"

The cold open's baseline: the build 107 frames (3.6 s) on the `lull` anchor (the start of the last visit's hold), first red frame at 0; three warning frames at
-10, -6 and -3 before the sting; the finish 57 frames (1.9 s) from the sting (its runs to frame 29, the patterned stretch
30 to 56), black held from frame 57 for 1.6 s. A variation scales the
gaps and the runs but **keeps the shape**: a first single frame, shrinking gaps, bursts that lengthen, peaks that
brighten, then in the finish runs of at least 4 frames, black gaps, jumps in scale and light, and the cut. Do not
shorten the finish below about one second or the warnings below three. Proposed numbers go to the owner in a mock
(section 4), never in words.

### A scare inside play

The rule in `client/test/film/streetFilm.test.ts` ("play's game loads none of it", the scare reached only through the
scene) protects two things: nothing of a scare is loaded before the scene that uses it begins, and play's start is not made
heavier (no clip fetched, no instrument rendered, no layer made). It does not forbid a scare in the detective's own play.

A later scene in play loads its scare when the scene begins, by a dynamic import, and the guard test is extended for it
(play's start still reaches none of the scare's modules or the scene's clip). The `scare/` system itself names no scene.

**What belongs to the cold open today:** the instruments (`coldOpen/sound/`), the mix record (`coldMix.ts`), the bus
(`coldBus.ts`), the render queue (`coldQueue.ts`) and the hook (`coldDebug.ts`) are the cold open's. A second scene
either gets its own or, better, first moves what it shares into `client/src/game/scare/`, with the cold open changed to use
them from there, in a commit of its own that changes no behaviour.

### What to reuse

- **The clip: no.** Each scare gets its own clip of what that scene shows, in the clip's form above. The cold open's clip
  shows the cold open's creature.
- **The instruments: yes** (tear, crackle, swell, roar), by the move above; a scene with its own character adds its own
  beside them.
- **A new sound name** is added in four places: the scene's `known.sounds` (for the cold open, `COLD_SOUNDS` in
  `coldScore.ts`), the table of sounds handed to the scare (in the cold open `coldSide.ts`, `sounds: { tear, crackle }`,
  played by `coldSound.ts`), the render queue (`COLD_RENDERS` in `coldQueue.ts`) so it is ready before its beat, and the
  mix (`COLD_MIX`) for its level. A new held gain is the same with `gains`.

## 4. Judging one

The owner judges only with picture and sound together, as a recording. A page of sounds alone means nothing to him.

1. **Mock first, and free.** Lay frames of footage already in hand over a recording of the game, with the scene's own
   sound and rough stand-ins for the new cues, and send it. Crude is fine; it shows the mechanism and the timing. Nothing
   new is made until he says the shape is right.
2. **Then the real thing**, recorded from the game on a measuring machine (not this Mac: see `AGENTS.md`; load-sensitive
   work runs in the cloud or on rented rigs, and large output goes on the external disk named by `ENGINE_LAB`, never in
   the repository). The plain recorder sees only the game's canvas, and the scare is DOM over it, so the recording must
   come from the hook's `picture()`: a 30 a second stream of the game's picture with the scare's layers drawn over it as
   the screen blends them. Add the page's sound with the hook's `audio()`. Check the readout while recording:
   `pictureLit` must be true (the game's picture is in it, not black), `ready` true and `decoded` equal to `frames`.
3. **Number or letter in the picture.** Anything he must choose between carries its number or letter drawn in the frame,
   so a pick means one thing.
4. **Judge against his words**: build and finish both read in half a second; nothing eases; the figure is
   lit and close, not a flat shape; the sound is silent through the first flickers, rises as a swell, drops out for the
   warnings, jumps for the finish and is dead on the cut.
5. **Tune by number**, not by rebuild: hand a score to `scare(score)` and values to `mix(values)` on the running scene.

## 5. What goes wrong

| Symptom | Cause |
|---|---|
| The recording's scare is black, or has a black game picture | `drawImage` of the game's WebGPU canvas keeps its picture only until the task that drew it ends. The scare reads it through the canvas's own captured stream (`feed.ts`). Use the hook's `picture()` and check `pictureLit`. |
| A single-frame cue (a warning, a one-frame flicker) never shows or sounds | At under 30 frames a second a screen frame can skip a score frame. The player keeps it (shows the skipped frame that matters more, plays every passed frame's sound). A new kind of cue needs a rule there and a test at 15, 20 and a jittered 30. |
| The red tint is weak or reads grey | A hue blend keeps the picture's own saturation, so a low-saturation scene (rain at dusk) stays grey. The tint layer's `color` blend in place of `hue` is a one-word change. Judge on the real picture. |
| The tear looks like nothing | A tear that shifts only the overlay is subtle. The game's picture itself must be shifted under the tint (bands drawn back over a black sliver), which is why the game's picture is read while a torn frame is ahead. |
| Screenshots of the scare over the measuring machine's link show the plain game or black | They arrive late, after the frame has passed. Judge from the recording and the readout, not from screenshots. |
| The recording's picture hangs about once a second while the scare plays, or stops before the finish, though the game runs smoothly | Drawing on a canvas off the page is carried out only when the canvas is read. The picture reads one pixel every frame and keeps its 2D context in memory (`willReadFrequently`) for that; a recorder that draws its own canvas must do the same. |
| The recording's timings look slow | The recorder runs slow under load. Read exact timings from the score and the hook's readout, not the recording's clock. |
| A light or effect tuned from far away balloons up close | The cold open's lamp was sized to read at 250 m and washed the walls at 19 m. Judge a new light or effect at every distance it can be met at, including the nearest. |
| A sound is missing on its beat | It was not rendered yet. Rendering happens in the scene's queue ahead of time; add the new instrument to the queue and wait for it, never render on the beat. |
| The scene never ends, or ends early | `whenOver` waits on one section; it also bounds itself by the section's end plus half a second of play where frames stop coming. Check the anchor came. |

## 6. Safety and rules that bind

- **Photosensitivity.** Rapid flicker, saturated red and bright static are what photosensitivity guidance warns about. The cold
  open's distortion keeps its static and edges steady while the creature is in view, flashes bright static on single frames no more
  than twice in any second (visits 4 to 6, tested), and its gate stays open 0.4 s after the creature leaves the frame, so a figure on
  the frame's edge never flickers it.
  **The patterned static is more of it**: rapid full-frame flicker (a new pattern of bright static every frame, flipping
  between light and dark every two frames, over 0.9 s and inside the finish's black), and it is never in the calm variant.
  The calm variant is required, never optional: under reduced motion, and where the player chose it. The title page warns
  of the flashing above Play on every visit and offers the calm version (`client/src/game/flashing.ts`): keep its words true
  of what the scene does.
- **The creature is the game's own design** and must not resemble any known creature, film or series. Look at it against
  that before a clip is accepted.
- **The repository says nothing about how any footage is made.** This skill, `ARCHITECTURE.md`, code comments, commit
  messages, test names and docs call the footage "a clip", a file handed to the game. Where it comes from is private and
  outside this repository. Never add a tool, model, service, cost or method for footage anywhere here.
- **The references.** Name them only as the owner did (a published game's scare and its concept reel), as the source of
  the measured grammar, and say only that their timing and structure were studied.
- **Merges, releases and deploys only on the owner's word**, and in the order the repository's session rules give (see
  `AGENTS.md` and the `deploy-production` and `github-push` skills).
- `AGENTS.md` still binds: the sim's arithmetic rules apply to `client/src/sim/` only (a scare is not simulation), the
  gate runs in the cloud, nothing bills while idle, recordings go on the external disk.
