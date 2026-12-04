/**
 * The voices of the cold open: her lines (`herLines.ts`) and the creature's (`creatureLines.ts`), spoken when the scene asks, each by the
 * drive in's cue player (`../driveIn/cues.ts`) on a clock of its own, so its caption stands from its first word to its last, and a pause
 * cuts it and play speaks it again from its start, as the drive in's lines are.
 *
 * - **The opening** is one file cut at its marks into four parts (`herParts`), each a line of one cue player under the one caption: a
 *   pause speaks again only the part it cut (never more than a few seconds), and its clock (`current`) is what the opening's looks and its
 *   hand-over follow (`coldSide.ts`), so they keep to her words through any pause, and through a stall, since the clock is stepped by the
 *   frame's whole time as her voice plays on. A gap of over `VOICE_GAP` with no frame is a pause nobody saw: the part is spoken again.
 * - **`say`**: a line of hers now, at the level it is given for its file's own peak and lead; a line still under way is cut first. A line
 *   whose file did not load is not spoken, and its caption still comes.
 * - **`visit`**: a visit's voices, one cue player over the two (`visitLines`): the creature's line at once, on a voice of its own (the
 *   scene's bus), and her reaction from the moment its line ends, or from `OVER_FROM` (5) on, `OVER_AT` (1 s) after the beat, over its
 *   line; each at the level it is given (`voiceLevel`, `herLevel`, `overLevels`: so that what sounds together never sums over the scene's
 *   ceiling, the creature's line brought down as she comes in over it) and under its own caption. The creature's line is played to its
 *   last sound and a short ring after it (`VOICE_RING`), faded to nothing there as it is loaded; the last's to its spoken words' end, its
 *   room's ring faded over her scream's lead, so it is gone as her first sound comes. A pause or a cut cuts both voices. With
 *   no file of the creature's in the build, hers comes at once.
 * - **`cut`**: a visit comes: whatever is under way is cut at once (`cutLine`), never spoken again, and its caption goes with it.
 * - **The files** are fetched and decoded as the side is made (`loadHerLines`, on an offline context: the session's own bus may still be
 *   locked), each a null where it did not arrive, the opening's cut into its parts and the creature's trimmed there.
 */
import { createCues, type Cues } from "../driveIn/cues.js";
import { loadLines, type Line, type ManifestEntry } from "../driveIn/lines.js";
import { CREATURE_LINES, CREATURE_MANIFEST, creatureLineUrl } from "./creatureLines.js";
import { HER_LINES, HER_MANIFEST, herLineUrl, type HerLineId } from "./herLines.js";

/**
 * Where the voices go: hers to the engine's speech (`speak`, `cutSpeech`), the creature's to a voice of its own where there is one
 * (`creature`: the scene's own bus, so the two can sound together and each be cut; none: the engine's speech too), and the HUD's caption.
 */
export type HerOut = {
  speak(buffer: AudioBuffer, level: number): void;
  cut(): void;
  caption(words: string | null): void;
  /** The creature's caption, a line of its own over hers (none: not shown). */
  captionThey?(words: string | null): void;
  creature?: { play(buffer: AudioBuffer, level: number): void; to(level: number): void; cut(): void };
};

/**
 * The voices' files: hers, one a line (a null for one that did not arrive), the opening's cut into its parts (none where it did not), and
 * the creature's, one a visit, each trimmed to its played length (none: not heard).
 */
export type HerFiles = { readonly lines: readonly (AudioBuffer | null)[]; readonly parts: readonly AudioBuffer[]; readonly creature?: readonly (AudioBuffer | null)[] };

/** How long the creature's line rings on past its last sound before it is faded to nothing, and her reaction begins (s). */
export const VOICE_RING = 0.05;

/** From which visit her reaction comes in over the creature's line, and how long after its beat (s): her panic at the end of the walk. */
export const OVER_FROM = 5;
export const OVER_AT = 1;
/** From which visit her reaction waits for the creature's spoken words to end (`voiced`), over the ring of its room: the last's. */
export const WORDS_FROM = 7;

/** The creature's line as her reaction comes in over it: its file's peak, its level, and its loudest from her start on as a share of its peak. */
export type VoiceOver = { readonly theirPeak: number; readonly theirLevel: number; readonly after: number };

/**
 * The levels a visit's two voices are spoken at (none: full): the creature's for its file's peak and lead; hers for her file's peak and
 * lead and, where she comes in over its line, that line (`over`), with the level the creature's line is brought to from then (`creature`).
 */
export type VisitLevels = {
  readonly creature?: (peak: number, lead: number) => number;
  readonly her?: (peak: number, lead: number, over: VoiceOver | null) => { readonly level: number; readonly creature?: number };
};

/** A gap between two frames longer than this is a pause nobody saw: the part under way is spoken again (s). */
export const VOICE_GAP = 1;

export type HerVoice = {
  /** Her line `id` now, at `levelFor` its file's peak and lead (none: full); the line under way cut first. */
  say(id: HerLineId, levelFor?: (peak: number, lead: number) => number): void;
  /** Visit `n`'s voices now (1 to 7): the creature's line, then her reaction as it ends; what is under way cut first. */
  visit(n: number, levels: VisitLevels): void;
  /** A visit comes: what is under way cut, and its caption gone. */
  cut(): void;
  /** A frame: its whole seconds, and whether it is played (a frame not played pauses the line, and play speaks its part again). */
  step(dt: number, playing: boolean): void;
  /** The line under way and its clock (s from its start, stepped back where a part is spoken again), or null. */
  current(): { readonly id: HerLineId; readonly time: number } | null;
  /** Whether her line `id` is in the build (its manifest's entry). */
  has(id: HerLineId): boolean;
  /** Her voice stopped, and no caption: the scene's end. */
  end(): void;
};

/** Each of her lines as the cue player takes one: from 0 on its own clock, its words its caption. */
export function herTable(manifest: readonly ManifestEntry[] = HER_MANIFEST): readonly (Line | null)[] {
  return HER_LINES.map((l, i) => {
    const m = manifest[i];
    if (m === undefined || !(m.seconds > 0)) return null;
    return { file: l.file, words: l.caption, at: 0, seconds: m.seconds, lead: m.lead, tail: m.tail };
  });
}

/**
 * The opening's line as its parts: its file from its start and from each of its marks (where "What?", "And why" and "Something's"
 * begin), each to the next, all under the one caption; its lead the first's, its tail the last's. Null where it is not in the build.
 */
export function herParts(table: readonly (Line | null)[] = herTable(), marks: readonly number[] = HER_LINES[0]?.marks ?? []): Line[] | null {
  const whole = table[0];
  if (whole === null || whole === undefined) return null;
  const starts = [0, ...marks.filter((m) => m > 0 && m < whole.seconds)];
  return starts.map((at, k) => {
    const end = starts[k + 1] ?? whole.seconds;
    return { file: whole.file, words: whole.words, at, seconds: end - at, lead: k === 0 ? whole.lead : 0, tail: k === starts.length - 1 ? whole.tail : 0 };
  });
}

/** A creature's line as played, with how long of it is faded to nothing at its end (s). */
export type CreatureLine = Line & { readonly ring: number };

/**
 * Each of the creature's lines as the cue player plays one: from 0 on its own clock, played to its last sound and `VOICE_RING` after it
 * (no tail left), its caption its words. From `WORDS_FROM` (the last), to its spoken words' end and its room's ring over her scream's lead
 * (`her`: her reaction's own lead), faded to nothing as her first sound comes.
 */
export function creatureTable(
  manifest: readonly (ManifestEntry & { readonly voiced?: number })[] = CREATURE_MANIFEST,
  her: readonly (Line | null)[] = herTable(),
): readonly (CreatureLine | null)[] {
  return CREATURE_LINES.map((l, i) => {
    const m = manifest[i];
    if (m === undefined || !(m.seconds > 0)) return null;
    const words = i + 1 >= WORDS_FROM && typeof m.voiced === "number" && m.voiced > 0;
    const end = words ? (m.voiced as number) : m.seconds - m.tail;
    const lead = her[i + 1]?.lead ?? 0;
    const ring = words && lead > 0 ? lead : VOICE_RING;
    return { file: l.file, words: l.caption, at: 0, seconds: Math.min(m.seconds, end + ring), lead: m.lead, tail: 0, ring };
  });
}

/** Where each of the creature's lines' spoken words end, seconds into its file (its manifest's `voiced`; its last sound where none). */
export function creatureVoiced(manifest: readonly (ManifestEntry & { readonly voiced?: number })[] = CREATURE_MANIFEST): readonly (number | null)[] {
  return CREATURE_LINES.map((_, i) => {
    const m = manifest[i];
    if (m === undefined || !(m.seconds > 0)) return null;
    return typeof m.voiced === "number" && m.voiced > 0 ? Math.min(m.voiced, m.seconds - m.tail) : m.seconds - m.tail;
  });
}

/**
 * Visit `n`'s voices as one cue player's lines: the creature's line at 0 and her reaction as it ends; from `OVER_FROM` on `OVER_AT`
 * after the beat, over its line; from `WORDS_FROM`, as its spoken words end (`voiced`); hers alone where its line is not in the build.
 */
export function visitLines(
  n: number,
  her: readonly (Line | null)[] = herTable(),
  creature: readonly (Line | null)[] = creatureTable(),
  voiced: readonly (number | null)[] = creatureVoiced(),
): Line[] {
  const c = creature[n - 1] ?? null;
  const h = her[n] ?? null;
  const out: Line[] = [];
  if (c !== null) out.push(c);
  if (h === null) return out;
  const k = Math.round(n);
  const at = c === null ? 0 : k >= WORDS_FROM ? Math.min(voiced[n - 1] ?? c.seconds, c.seconds) : k >= OVER_FROM ? Math.min(OVER_AT, c.seconds) : c.seconds;
  out.push({ ...h, at });
  return out;
}

/** How long visit `n`'s voices last, from its beat to the later of their ends (s). */
export function visitSeconds(n: number, her: readonly (Line | null)[] = herTable(), creature: readonly (Line | null)[] = creatureTable()): number {
  let end = 0;
  for (const l of visitLines(n, her, creature)) end = Math.max(end, l.at + l.seconds);
  return end;
}

/** A file's samples kept to `keep` (the rest nothing), its last `ring` of them faded to nothing, in place. */
export function fadeTail(data: Float32Array, keep: number, ring: number): void {
  const end = Math.max(0, Math.min(data.length, Math.round(keep)));
  const n = Math.max(1, Math.round(ring));
  for (let i = Math.max(0, end - n); i < end; i++) data[i] = (data[i] as number) * ((end - i - 1) / n);
  data.fill(0, end);
}

/** When her opening line's last word ends, seconds from its start (null where its file is not in the build). */
export function openingEnds(manifest: readonly ManifestEntry[] = HER_MANIFEST): number | null {
  const m = manifest[0];
  return m === undefined ? null : m.seconds - m.tail;
}

/** The largest magnitude of a buffer's samples. */
export function peakOf(buffer: Pick<AudioBuffer, "numberOfChannels" | "getChannelData">): number {
  let top = 0;
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const d = buffer.getChannelData(c);
    for (let i = 0; i < d.length; i++) top = Math.max(top, Math.abs(d[i] as number));
  }
  return top;
}

export function createHerVoice(
  out: HerOut,
  files: () => HerFiles,
  table: readonly (Line | null)[] = herTable(),
  parts: readonly Line[] | null = herParts(table),
  creature: readonly (Line | null)[] = creatureTable(),
  voiced: readonly (number | null)[] = creatureVoiced(),
): HerVoice {
  let cues: Cues | null = null;
  let under: HerLineId | null = null;
  let paused = false;
  const peaks = new WeakMap<AudioBuffer, number>();
  /** A buffer's loudest from `seconds` into it on, to `until` (its whole peak, kept, from 0 to its end). */
  const peakFrom = (buffer: AudioBuffer, seconds: number, until = Infinity): number => {
    if (seconds <= 0 && until === Infinity) {
      let peak = peaks.get(buffer);
      if (peak === undefined) {
        peak = peakOf(buffer);
        peaks.set(buffer, peak);
      }
      return peak;
    }
    let top = 0;
    const from = Math.max(0, Math.floor(seconds * buffer.sampleRate));
    for (let c = 0; c < buffer.numberOfChannels; c++) {
      const d = buffer.getChannelData(c);
      const to = Math.min(d.length, until === Infinity ? d.length : Math.ceil(until * buffer.sampleRate));
      for (let i = from; i < to; i++) top = Math.max(top, Math.abs(d[i] as number));
    }
    return top;
  };
  /** A buffer spoken at `levelFor` its peak and its line's lead (none: full). */
  const speakAt = (buffer: AudioBuffer, lead: number, levelFor?: (peak: number, lead: number) => number): void => {
    let level = 1;
    if (levelFor !== undefined) {
      let peak = peaks.get(buffer);
      if (peak === undefined) {
        peak = peakOf(buffer);
        peaks.set(buffer, peak);
      }
      level = levelFor(peak, lead);
    }
    out.speak(buffer, level);
  };
  /** Both voices cut: hers on the engine's speech, the creature's on its own. */
  const cutBoth = (): void => {
    out.cut();
    out.creature?.cut();
  };
  /** A visit's two captions: its lines, whether each is up, and whether the creature's line was brought down under hers. */
  let captions: { they: Line | null; her: Line | null; theyShown: boolean; herShown: boolean; ducked: boolean } | null = null;
  /**
   * A visit's captions by its clock: the creature's on its own line from its first word to its line's end, hers from her first word to
   * her last; and the creature's line given its level back once hers has ended under it.
   */
  const showCaptions = (spoken: { level: number } | null): void => {
    const c = cues;
    const k = captions;
    if (c === null || k === null) return;
    const t = c.time();
    const they = k.they !== null && t >= k.they.at + k.they.lead && t < k.they.at + k.they.seconds;
    const her = k.her !== null && t >= k.her.at + k.her.lead && t < k.her.at + k.her.seconds - k.her.tail;
    if (they !== k.theyShown) {
      k.theyShown = they;
      if (out.captionThey !== undefined) out.captionThey(they ? (k.they as Line).words : null);
    }
    if (her !== k.herShown) {
      k.herShown = her;
      out.caption(her ? (k.her as Line).words : null);
    }
    if (k.ducked && k.her !== null && t >= k.her.at + k.her.seconds && spoken !== null) {
      k.ducked = false;
      out.creature?.to(spoken.level);
    }
  };
  /** The line under way's player let go: its voice cut and its caption down. */
  const end = (): void => {
    const c = cues;
    cues = null;
    under = null;
    c?.end();
    const k = captions;
    captions = null;
    if (k !== null) {
      if (k.theyShown) out.captionThey?.(null);
      if (k.herShown) out.caption(null);
    }
  };
  /** When the visit under way's voices end, by its clock. */
  let visitEnd = 0;
  /** The creature's line's level as spoken this visit, for giving it back after her reaction. */
  let theirLevel: { level: number } | null = null;
  return {
    say(id, levelFor) {
      const i = HER_LINES.findIndex((l) => l.id === id);
      const line = table[i];
      if (line === undefined || line === null) return;
      end();
      const opening = i === 0 && parts !== null;
      const made = createCues(opening ? parts : [line], {
        speak(k) {
          const f = files();
          // The opening's part, or its whole file where it was not cut (its first part only); a line's own file.
          const buffer = opening ? (f.parts[k] ?? (k === 0 && f.parts.length === 0 ? f.lines[0] : null) ?? null) : (f.lines[i] ?? null);
          if (buffer === null) return;
          speakAt(buffer, line.lead, levelFor);
        },
        cut: cutBoth,
        // A player let go says nothing more after its own end, which takes its caption down.
        caption: (words) => out.caption(words),
      });
      cues = made;
      under = id;
      paused = false;
      made.step(0);
    },
    visit(n, levels) {
      const lines = visitLines(n, table, creature, voiced);
      if (lines.length === 0) return;
      end();
      theirLevel = null;
      const theirs = (creature[n - 1] ?? null) !== null;
      /** The creature's line as it was spoken: its file and level (for her coming in over it). */
      let spoken: { buffer: AudioBuffer; level: number } | null = null;
      // Each voice's caption on a line of its own, from its first word to its line's end, by the visit's clock (`captions`).
      const theirLine = theirs ? (lines[0] as Line) : null;
      const herLine = (theirs ? lines[1] : lines[0]) ?? null;
      captions = { they: theirLine, her: herLine, theyShown: false, herShown: false, ducked: false };
      visitEnd = 0;
      for (const l of lines) visitEnd = Math.max(visitEnd, l.at + l.seconds);
      const made = createCues(lines, {
        speak(k) {
          const f = files();
          // The creature's line first where it is in the build, then hers.
          if (theirs && k === 0) {
            const buffer = f.creature?.[n - 1] ?? null;
            if (buffer === null) return;
            const level = levels.creature?.(peakFrom(buffer, 0), (lines[0] as Line).lead) ?? 1;
            spoken = { buffer, level };
            theirLevel = spoken;
            if (out.creature !== undefined) out.creature.play(buffer, level);
            else out.speak(buffer, level);
            return;
          }
          const buffer = f.lines[n] ?? null;
          if (buffer === null) return;
          const line = lines[k] as Line;
          const first = theirs ? (lines[0] as Line) : null;
          const said = spoken as { buffer: AudioBuffer; level: number } | null;
          // Over the creature's line where hers comes before its end and it is on a voice of its own.
          const over: VoiceOver | null =
            first !== null && said !== null && line.at < first.seconds - 1e-9 && out.creature !== undefined
              ? {
                  theirPeak: peakFrom(said.buffer, 0),
                  theirLevel: said.level,
                  // What of its line still sounds from her first sound on, to its played end.
                  after: peakFrom(said.buffer, line.at + line.lead, first.seconds) / Math.max(1e-12, peakFrom(said.buffer, 0)),
                }
              : null;
          const got = levels.her?.(peakFrom(buffer, 0), line.lead, over) ?? { level: 1 };
          if (over !== null && got.creature !== undefined && got.creature !== over.theirLevel) {
            out.creature?.to(got.creature);
            if (captions !== null) captions.ducked = true;
          }
          out.speak(buffer, got.level);
        },
        cut: cutBoth,
        // The captions are the visit's own, two lines (`showCaptions`).
        caption: () => undefined,
      });
      cues = made;
      under = `v${Math.min(7, Math.max(1, Math.round(n)))}` as HerLineId;
      paused = false;
      made.step(0);
      showCaptions(spoken);
    },
    cut() {
      const c = cues;
      if (c === null) return;
      c.cutLine();
      // Its caption goes with it: the words never finished are not left over the next visit.
      end();
    },
    step(dt, playing) {
      const c = cues;
      if (c === null) return;
      if (!playing) {
        if (!paused) c.pause();
        paused = true;
        return;
      }
      if (paused || dt > VOICE_GAP) {
        // Back from a pause, or from a gap nobody saw: the part it cut is spoken again from its start.
        if (!paused) c.pause();
        paused = false;
        c.resume();
        showCaptions(theirLevel);
        return;
      }
      c.step(dt);
      showCaptions(theirLevel);
      // A visit's voices end with the later of the two (the creature's line may run on past hers); a line of hers alone with its end.
      if (captions !== null ? c.time() >= visitEnd : c.done()) end();
    },
    current: () => (cues === null || under === null ? null : { id: under, time: cues.time() }),
    has: (id) => (table[HER_LINES.findIndex((l) => l.id === id)] ?? null) !== null,
    end,
  };
}

/**
 * Her lines' files fetched and decoded on a context that needs no person's action, a null for one that did not arrive, never a throw;
 * and the opening's cut at its parts (`herParts`) on that context. Handed over as soon as hers are in; the creature's are fetched beside
 * them and put in their places in the same files as they come (a null until then).
 */
export function loadHerLines(
  signal: AbortSignal,
  table: readonly (Line | null)[] = herTable(),
  creature: readonly ((Line & { readonly ring?: number }) | null)[] = creatureTable(undefined, table),
): Promise<HerFiles> {
  const lines = table.filter((l): l is Line => l !== null);
  let ctx: OfflineAudioContext | null = null;
  const context = (): OfflineAudioContext => (ctx ??= new OfflineAudioContext(1, 1, 48_000));
  const fetcher = (urlOf: (file: string) => string | null) => async (file: string): Promise<ArrayBuffer> => {
    const url = urlOf(file);
    if (url === null) throw new Error(`${file} is not in the build`);
    const got = await fetch(url, { signal });
    if (!got.ok) throw new Error(`${file}: ${got.status}`);
    return got.arrayBuffer();
  };
  const decode = (bytes: ArrayBuffer): Promise<AudioBuffer> => context().decodeAudioData(bytes);
  // The creature's, each cut at its played length and faded there, on the same context.
  const theirs = creature.filter((l): l is Line => l !== null);
  const creatureFiles = loadLines(theirs, fetcher(creatureLineUrl), decode).then((got) => {
    let k = 0;
    return creature.map((l) => {
      if (l === null) return null;
      const whole = got[k++] ?? null;
      if (whole === null) return null;
      const keep = Math.min(whole.length, Math.round(l.seconds * whole.sampleRate));
      const cut = context().createBuffer(whole.numberOfChannels, Math.max(1, keep), whole.sampleRate);
      for (let c = 0; c < whole.numberOfChannels; c++) {
        const data = whole.getChannelData(c).slice(0, Math.max(1, keep));
        fadeTail(data, keep, (l.ring ?? VOICE_RING) * whole.sampleRate);
        cut.copyToChannel(data, c);
      }
      return cut;
    });
  });
  // The creature's come in after hers, into their places in the files handed over: her opening never waits on them.
  const theirFiles: (AudioBuffer | null)[] = creature.map(() => null);
  void creatureFiles.then(
    (got) => got.forEach((b, i) => void (theirFiles[i] = b)),
    () => undefined,
  );
  return loadLines(lines, fetcher(herLineUrl), decode).then((got) => {
    // Back in the order of her lines, a null where a line has no file.
    let k = 0;
    const all = table.map((l) => (l === null ? null : (got[k++] ?? null)));
    const whole = all[0] ?? null;
    const cut = herParts(table);
    const out: AudioBuffer[] = [];
    if (whole !== null && cut !== null) {
      for (const p of cut) {
        const from = Math.round(p.at * whole.sampleRate);
        const to = Math.min(whole.length, Math.round((p.at + p.seconds) * whole.sampleRate));
        const part = context().createBuffer(whole.numberOfChannels, Math.max(1, to - from), whole.sampleRate);
        for (let c = 0; c < whole.numberOfChannels; c++) part.copyToChannel(whole.getChannelData(c).subarray(from, to), c);
        out.push(part);
      }
    }
    return { lines: all, parts: out, creature: theirFiles };
  });
}
