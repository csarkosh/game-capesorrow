/**
 * The people's and the parked vehicles' files, fetched ahead of whoever reads them: the network's part alone, for the session that starts on
 * the highway (`away.ts`) and, before it, the cold open, whose streets have no people (`../coldOpen/coldSide.ts` says when).
 *
 * - **Where a file is kept** is the browser's: the body is read a piece at a time and each piece let go, so no more than one is the page's. The
 *   request is the engine's own (`fetchRetried`: a plain `fetch` of the same address) in all but its priority, so the engine's loader then
 *   finds it in the game's service worker's cache, or in the browser's own, the game's files being served as never changing.
 * - **One at a time**, low, each once. Nothing is parsed or decoded here.
 * - **The one under way is never thrown away** by a hold (`hold`) or by the session that began it going (`rest`), only where nothing of it is
 *   wanted any more (`stop`). Who waits for it (`whole`) reads it when it is in, so no file is asked for twice at once.
 * - **One that brings nothing** for `STALL_MS` is given up, as a failure: the next begins, and who waits for it is told and loads it as a part does
 *   by itself. The time is from the last bytes, not from the start: a slow line that keeps delivering is never cut off.
 * - What a session's own parts have read (`ended`) is in already.
 */
export type ModelsAhead = {
  /** Asks for each that is not in, under way or asked for, in order. */
  queue(urls: readonly string[]): void;
  /** Null where the file is in; else told when its fetch is over, failed or not, which is asked for if it was not. */
  whole(url: string): Promise<void> | null;
  /** None is begun while held. */
  hold(on: boolean): void;
  /** Nothing more is begun of what was asked for. */
  rest(): void;
  /** The same, the one under way stopped and no one told. */
  stop(): void;
  /** A model's file is being loaded by a session's own part; it has been, or could not be. */
  began(): void;
  ended(url: string, ok: boolean): void;
  /** How many such loads are under way, and the files that could not be loaded. */
  loading(): number;
  missed(): readonly string[];
};

/** How long a fetch may bring nothing, its answer's first byte or the next of its body, before it is given up (ms). */
export const STALL_MS = 10_000;

/** The file at `url` read from the network to its end and let go; a rejection where it fails, brings nothing for `STALL_MS`, or `signal` stops it. */
async function fetchQuietly(url: string, signal: AbortSignal): Promise<void> {
  const stop = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  /** Something has come: the wait for the next begins. */
  const came = (): void => {
    clearTimeout(timer);
    timer = setTimeout(() => stop.abort(new Error(`${url}: nothing for ${STALL_MS} ms`)), STALL_MS);
  };
  const stopped = (): void => {
    clearTimeout(timer);
    stop.abort(signal.reason);
  };
  signal.addEventListener("abort", stopped, { once: true });
  came();
  try {
    const response = await fetch(url, { signal: stop.signal, priority: "low" });
    if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
    // Read by hand, not as a `Blob`: a body taken whole says nothing of its bytes until it ends.
    const body = response.body?.getReader();
    while (body !== undefined && !signal.aborted) {
      came();
      if ((await body.read()).done) break;
    }
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", stopped);
  }
}

export function createModelsAhead(fetchOne: (url: string, signal: AbortSignal) => Promise<void> = fetchQuietly): ModelsAhead {
  const held = new Set<string>();
  const failed = new Set<string>();
  const heard = new Map<string, (() => void)[]>();
  let line: string[] = [];
  let current: { url: string; stop: AbortController } | null = null;
  let holding = false;
  let loads = 0;

  const next = (): void => {
    if (current !== null || holding) return;
    const url = line.shift();
    if (url === undefined) return;
    const mine = { url, stop: new AbortController() };
    current = mine;
    const over = (ok: boolean): void => {
      if (current !== mine) return;
      current = null;
      if (ok) held.add(url);
      const told = heard.get(url) ?? [];
      heard.delete(url);
      for (const fn of told) fn();
      next();
    };
    fetchOne(url, mine.stop.signal).then(() => over(true), () => over(false));
  };
  const queue = (urls: readonly string[]): void => {
    for (const url of urls) if (!held.has(url) && current?.url !== url && !line.includes(url)) line.push(url);
    next();
  };

  return {
    queue,
    whole(url) {
      if (held.has(url)) return null;
      const told = new Promise<void>((resolve) => void heard.set(url, [...(heard.get(url) ?? []), resolve]));
      queue([url]);
      return told;
    },
    hold(on) {
      holding = on;
      next();
    },
    rest() {
      line = [];
    },
    stop() {
      line = [];
      heard.clear();
      holding = false;
      const was = current;
      current = null;
      was?.stop.abort();
    },
    began() {
      loads++;
    },
    ended(url, ok) {
      loads--;
      if (ok) {
        held.add(url);
        failed.delete(url);
      } else failed.add(url);
    },
    loading: () => loads,
    missed: () => [...failed],
  };
}

/** The page's one. */
export const modelsAhead: ModelsAhead = createModelsAhead();
