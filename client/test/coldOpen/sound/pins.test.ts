import { describe, expect, it } from "vitest";
import { renderBreath } from "../../../src/game/coldOpen/sound/breath.js";
import { creakNearness, renderCreak } from "../../../src/game/coldOpen/sound/creak.js";
import type { Stereo } from "../../../src/game/coldOpen/sound/dsp.js";
import { streetEcho, streetEchoIR } from "../../../src/game/coldOpen/sound/echo.js";
import { renderGutter } from "../../../src/game/coldOpen/sound/gutter.js";
import { renderHit, renderRiser } from "../../../src/game/coldOpen/sound/sting.js";
import { renderStep } from "../../../src/game/coldOpen/sound/steps.js";
import { renderTear } from "../../../src/game/coldOpen/sound/tear.js";
import { renderSwell } from "../../../src/game/coldOpen/sound/swell.js";
import { renderCrackle } from "../../../src/game/coldOpen/sound/crackle.js";
import { renderRoar } from "../../../src/game/coldOpen/sound/roar.js";
import { renderZip } from "../../../src/game/coldOpen/sound/zip.js";
import { renderCrack } from "../../../src/game/coldOpen/sound/crack.js";
import { renderAir } from "../../../src/game/coldOpen/sound/air.js";
import { renderShriek } from "../../../src/game/coldOpen/sound/shriek.js";
import { renderBlast } from "../../../src/game/coldOpen/sound/blast.js";
import { renderStrings } from "../../../src/game/coldOpen/sound/strings.js";
import { renderHitF, renderHitFSwell } from "../../../src/game/coldOpen/sound/hitF.js";
import { renderHitG } from "../../../src/game/coldOpen/sound/hitG.js";
import { VISITS as TIMETABLE } from "../../../src/game/coldOpen/visits.js";
import { SNAP_VARIANTS, renderSnap } from "../../../src/game/coldOpen/sound/snap.js";
import { pinsOf } from "../fingerprint.js";

/** One render of each instrument, for one variant and the default seed. */
const RENDERS: Record<string, (rate: number) => Stereo> = {
  step: (r) => renderStep({ variant: 5, foot: "right", weight: 1 }, r),
  echo: (r) => streetEcho(renderStep({ variant: 1, foot: "left", weight: 0 }, r)),
  echoIR: (r) => streetEchoIR(r),
  breathSettled: (r) => renderBreath("settled", r),
  breathFrightened: (r) => renderBreath("frightened", r),
  creak: (r) => renderCreak({ variant: 3, nearness: creakNearness(60) }, r),
  gutter: (r) => renderGutter(r),
  riser: (r) => renderRiser(r),
  hit: (r) => renderHit(r),
  tear: (r) => renderTear(r),
  swell: (r) => renderSwell(r),
  crackle: (r) => renderCrackle(r),
  roar: (r) => renderRoar(r),
  zip: (r) => renderZip(r),
  crack: (r) => renderCrack(r),
  air: (r) => renderAir(r),
  shriek: (r) => renderShriek(r),
  blast: (r) => renderBlast(r),
  strings: (r) => renderStrings(r),
  ...Object.fromEntries(
    [1, 2, 3, 4, 5, 6, 7].flatMap((v) => [
      [`hitF${v}`, (r: number) => renderHitF(v, r)],
      [`hitFSwell${v}`, (r: number) => renderHitFSwell(v, TIMETABLE[v - 1]!.turn, r)],
      [`hitG${v}`, (r: number) => renderHitG(v, r)],
    ]),
  ),
  ...Object.fromEntries(Array.from({ length: SNAP_VARIANTS }, (_, v) => [`snap${v}`, (r: number) => renderSnap(v, r)])),
};

describe("the scene's sounds as heard", () => {
  // Fingerprints (length, peak, RMS and 64 window RMSs a channel; see ../fingerprint.ts), not hashes: the arithmetic rounds differently on
  // another machine. Re-pin only on purpose, when a sound is meant to change: UPDATE_SOUND_PINS=1 npx vitest run test/coldOpen/sound/pins.test.ts
  it("have not changed beyond rounding, at 48 kHz and at 44.1 kHz", () => {
    const pins = pinsOf("scene.json");
    const problems: string[] = [];
    for (const rate of [48_000, 44_100]) {
      for (const name of Object.keys(RENDERS).sort()) problems.push(...pins.check(`${name} ${rate}`, RENDERS[name]!(rate)));
    }
    expect(problems).toEqual([]);
  });
});
