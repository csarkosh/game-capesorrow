/**
 * Port Ashford's entry: the engine's shipped files and its terrain
 * register, then the engine's shell of the page starts with Port Ashford
 * as one definition (`page.ts`). Last, what a device kept under the
 * game's former address is forgotten (`formerPath.ts`).
 */
import "./assets.js";
import "./terrain.js";
import { startShell } from "@csarkosh/engine/shell";
import { forgetFormerPaths } from "./formerPath.js";
import { PORTASHTON_PAGE } from "./page.js";

startShell(PORTASHTON_PAGE);
void forgetFormerPaths({ origin: location.origin, caches: globalThis.caches, workers: navigator.serviceWorker });
