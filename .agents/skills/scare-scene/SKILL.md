---
name: scare-scene
description: Use when designing, building, tuning or judging a scare in Port Ashton — "a jump scare", "a scary scene", "a monster flash", "the creature appears over the game", "a build-up and a sudden finish", "an overlay like Alan Wake 2", a flicker, static or glitch over the picture, or a new score for `client/src/game/scare/`. Also when adding a scare to a scene other than the cold open, or retiming the cold open's.
---

# A scare scene

A scare here is the creature's own footage laid over the game's live picture: a build-up, then a sudden finish, then
black. It is not a cut to a film of a place. The game's picture stays under it (red, torn, dimmed) until the finish
takes it away.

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

The cold open's numbers (frames are thirtieths of a second): build 107 frames (3.6 s) over the director's lull; three
warning frames at -10, -6 and -3 before the sting; finish 30 frames; black held from frame 30.

## 3. Building one

### The score

`client/src/game/scare/score.ts` defines it; `client/src/game/coldOpen/coldScore.ts` is the worked example (read it, do
not copy it whole). A score is plain data:

- `sections`: each has a `name`, an `anchor` (an event of the scene, by name) and `cues`. List sections in the order
  their anchors come. When a later anchor's event comes, every earlier section is over; on a shared frame the later
  section's state shows.
- A cue: `at` (frames from the anchor, negative where the scene knows the anchor ahead, from -300 to 3600), `states` (one
  per frame, at most 1800), and `held` on the last cue only (its last state stays from its frame; that frame is the
  section's end). Cues are in order and never overlap.
- A state is the picture for one frame. `{}` is the game's picture as it is. Fields:
  - `tint` (`#rrggbb`): the picture turned to that colour, keeping its light (a hue blend).
  - `clip` (0 to 1, a position in the clip) with `opacity`, `bright` (0 to 4), `scale` (0.25 to 4), `dx`, `dy` (shares of
    the picture, -0.5 to 0.5) and `mirror`. These belong to the clip: a state with no `clip` may not carry them (`bright` alone is the picture's).
  - `bright` with no clip: the picture's own light raised (1 or more).
  - `tear`: a few bands shifted sideways, in the game's picture and the clip's. A tear needs a clip or a tint to tear.
  - `black`: black alone, nothing else on the state.
  - `solid`: the clip on black, the game not seen.
  - `static` (0 to 1) with `dark`: a full-frame white television static, new every frame, the game not seen. The clip is
    screened over it, or with `dark` drawn as darkness on it (the lit figure a dark one in the bright field).
  - `sound`: a name and a level (0 to 1), or a list of up to 4, from the scene's table.
  - `duck` (0 to 1): the scene's own sound held at that share for the frame.
  - `gain`: a name and a level held from the frame until a frame without it (a cut that must hold at any frame rate).
- `calm`: required. A score without it is refused. See "Reduced motion".
- `checkScore` and `makeScore` validate once and refuse the whole score with a line for each fault. The anchors, sounds
  and gains a scene has are passed in `known`, so a typo is a fault, not a silence.

Writing one: put the build's first states on the hue-tinted picture (single red frames, then the clip screened over a red
frame, then torn). Keep the picture untouched between. Put the finish on the sting's anchor with the warnings at negative
frames. Mark every frame that makes a sound; give the swell's and the roar's levels by the clock and the state, not by a
second timer.

### The player and the layers

`player.ts` starts a section when its anchor's event comes (or ahead of it, where the scene `expect`s it), reads its
table each frame, and plays the frame's sounds in order. Under 30 frames a second it loses no frame's sound (at most the
last eight in a screen frame) and shows the skipped frame that matters more in place of the one the screen lands on
(black, then red, then a glimpse). `clock.ts` counts only time played: Escape stands it still.

`layers.ts` draws five fixed elements over the page, above the canvas and HUD and under the pause panel and the title
card (z-index 17): the torn picture, the tint (a hue blend), the light (a dodge), the black, and the clip's canvas
(screened, so its black is nothing). None takes a pointer or focus, and none is read by assistive technology.

### The clip

The game needs a file and says nothing of where it came from (that is a private matter outside this repository; the
owner's private film repository holds the method). What the game needs of it:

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

Synthesised and pure, under `client/src/game/coldOpen/sound/` (`tear.ts`, `crackle.ts`, `swell.ts`, `roar.ts` serve the
scare), rendered in the scene's queue before they are wanted (a sound not ready on its beat is skipped, never rendered on
it), played by `coldSound.ts`, levelled by named numbers in `COLD_MIX` (`coldMix.ts`, dB of each sound's own samples).

- Table of sounds (`sound`): short one-shots at a state's level times the mix's (the tear, the crackle).
- Table of gains (`gain`): a level held per state (the roar). Because it is a state, retiming the picture retimes it.
- `duck`: the bus's whole scene held down for single frames, with eased edges (`duckEdge`, 5 ms) so there is no click.
- The swell is the scene's, not a state: driven from the lull's clock so it rises along a curve no matter the frame rate.
- Measure the loudest moment on the master: the hit and the roar together peak near -0.4 dBFS and no limiter guards the
  scene's master. Leave headroom when raising any of them.

### Reduced motion (required)

Every score has a `calm` variant. The cold open's: no build, no static, no tear, no warning, one still of the clip on
black for half a second on the sting, then black. The sound takes the same cut: no swell, no crackle, no gap, the hit and
roar `calmDrop` (6 dB) lower. A new scene says what it does instead of its flicker, and its test proves the calm score has
none of: `tint`, `tear`, `static`, a warning.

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
| The recording's timings look slow | The recorder runs slow under load. Read exact timings from the score and the hook's readout, not the recording's clock. |
| A light or effect tuned from far away balloons up close | The cold open's lamp was sized to read at 250 m and washed the walls at 19 m. Judge a new light or effect at every distance it can be met at, including the nearest. |
| A sound is missing on its beat | It was not rendered yet. Rendering happens in the scene's queue ahead of time; add the new instrument to the queue and wait for it, never render on the beat. |
| The scene never ends, or ends early | `whenOver` waits on one section; it also bounds itself by the section's end plus half a second of play where frames stop coming. Check the anchor came. |

## 6. Safety and rules that bind

- **Photosensitivity.** Rapid flicker, saturated red and bright static are what photosensitivity guidance warns about.
  The calm variant under reduced motion is required, never optional. Whether to show a flashing-images warning before a
  first Play is the owner's decision: ask him when he has seen the real thing; do not add or skip one.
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
