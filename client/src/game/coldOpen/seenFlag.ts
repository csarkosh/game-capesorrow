/**
 * Whether this device has seen the cold open: a key in the page's storage under the game's prefix (`capesorrow.coldOpen.seen`), written when the
 * catch begins (`coldCatch.ts`), so a player who quits mid-scene sees it again. Where there is no storage, or it throws (a private window, blocked
 * site data), the flag is kept in memory for the page's life, so the scene does not play at every Play.
 */
import { gameIdentity } from "@csarkosh/engine/identity";

/** The key's name after the game's prefix. */
export const SEEN_NAME = "coldOpen.seen";

/** The key in the page's storage. */
export function seenKey(prefix: string = gameIdentity().storage): string {
  return `${prefix}.${SEEN_NAME}`;
}

export type SeenFlag = {
  seen(): boolean;
  /** The cold open has been seen: later Plays go straight to the detective. */
  mark(): void;
  /** Not seen: the next Play plays it. */
  clear(): void;
};

/** The flag in `storage` (null: none) under `key`, which is the game's own (`seenKey`) unless given: read when the storage is first touched, once the shell has set the game's identity. */
export function createSeenFlag(storage: Pick<Storage, "getItem" | "setItem" | "removeItem"> | null, key?: string): SeenFlag {
  // The page's own memory of it, which a storage that cannot be read or written leaves as the answer.
  let held = false;
  const keyOf = (): string => key ?? seenKey();
  const read = (): boolean => {
    if (held) return true;
    try {
      return storage !== null && storage.getItem(keyOf()) === "1";
    } catch {
      return false;
    }
  };
  return {
    seen: read,
    mark() {
      held = true;
      try {
        storage?.setItem(keyOf(), "1");
      } catch {
        // Kept in memory alone.
      }
    },
    clear() {
      held = false;
      try {
        storage?.removeItem(keyOf());
      } catch {
        // Nothing kept to clear.
      }
    },
  };
}
