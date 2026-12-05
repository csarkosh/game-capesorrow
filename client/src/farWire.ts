/**
 * What goes round between the page and the world's workers about the far windows (`sim/roadside/farWalk.ts`), on a channel of its own: the engine's requests and replies (`worldWork.ts`, `worldLink.ts`) are its own and are not
 * touched. The page makes a `MessageChannel` for each worker the game makes for the engine (`worldWorkers.ts`), keeps one end and posts the other to the worker as the `FarHello` (the worker's `self.onmessage` is wrapped to take it,
 * `farWorker.ts`). A table is typed arrays and numbers only (`sim/roadside/stops.ts`), so it crosses as a structured clone.
 */
import type { StopTable } from "./sim/roadside/stops.js";

/** The first message of a worker, with the worker's end of the channel in its transfer list. */
export type FarHello = { readonly farHello: 1 };

export function isFarHello(data: unknown): data is FarHello {
  return typeof data === "object" && data !== null && (data as { farHello?: unknown }).farHello === 1;
}

/** Page to worker. */
export type FarToWorker =
  /** Walk far window `w` of `seed`, hold it, and send the table back. */
  | { readonly op: "make"; readonly seed: number; readonly w: number }
  /** Hold this window from a table another thread made, without walking. */
  | { readonly op: "adopt"; readonly seed: number; readonly w: number; readonly table: StopTable; readonly lattice: Uint8Array }
  /** Let the window go (when no job of the worker's still needs it). */
  | { readonly op: "drop"; readonly seed: number; readonly w: number };

/** Worker to page. */
export type FarFromWorker =
  | { readonly op: "made"; readonly seed: number; readonly w: number; readonly table: StopTable; readonly lattice: Uint8Array; readonly ms: number }
  /** The window holds nothing (it meets the home stretch) or could not be made. */
  | { readonly op: "none"; readonly seed: number; readonly w: number };
