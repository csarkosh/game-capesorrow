/**
 * The cold open's town light as the town's part takes it (`coldLight.ts` re-exports it; `coldWorld.ts` reads it for the windows her first
 * look may find, so it stands apart from both): the title's red (`TITLE_WINDOWS`) with the storefronts dark (`shops` 0), every other night
 * light out (`others` 0), a third of the windows lit in play kept red (`litSteps` 10 of their 30 on-steps) and a third of the never-lit ones
 * the title lights (`darkWindows`). Each town's own keep (`sceneRedFor` in `coldWorld.ts`) replaces the last two: every red window about
 * the opening kept, the rest thinned to a third overall.
 */
import type { WindowLight } from "../town/townMaterial.js";
import { TITLE_WINDOWS } from "../../titleLook.js";

export const COLD_WINDOWS: WindowLight = { ...TITLE_WINDOWS, others: 0, shops: 0, litSteps: 10, darkWindows: (TITLE_WINDOWS.darkWindows ?? 0) / 3 };
