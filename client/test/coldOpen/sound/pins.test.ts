import { describe, expect, it } from "vitest";
import { renderBreath } from "../../../src/game/coldOpen/sound/breath.js";
import { creakNearness, renderCreak } from "../../../src/game/coldOpen/sound/creak.js";
import type { Stereo } from "../../../src/game/coldOpen/sound/dsp.js";
import { streetEcho, streetEchoIR } from "../../../src/game/coldOpen/sound/echo.js";
import { renderGutter } from "../../../src/game/coldOpen/sound/gutter.js";
import { renderHit, renderRiser } from "../../../src/game/coldOpen/sound/sting.js";
import { renderStep } from "../../../src/game/coldOpen/sound/steps.js";
import { hashOf } from "./measure.js";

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
};

/** The samples' SHA-256 (left then right, as float32 bytes), by rate. Re-pin only on purpose, when a sound is meant to change. */
const PINNED: Record<number, Record<string, string>> = {
  48_000: {
    step: "1a696c6fc6dd72dde39e3c228804de57dbb5d234ae41894c124829916e80e155",
    echo: "dc95d0e9c41a1bcbb5184c15c3ba41a25aebd93eaca97cd88327a2b488539a44",
    echoIR: "33c59e4e9eb07b1d0b2821bd3ba95897508926ac96ab5d7f6717290cfdfc0026",
    breathSettled: "0e7c918606818328e7e9c56a19baaea737f0c9fb727abd572a741fc573b1312b",
    breathFrightened: "fafed3a97224bcc7e0c01fcc7c0b6cc675eb2a869661e4ac2c3d4879866fbd67",
    creak: "2ed01cb006ee898bee112fc8c5a8d220df4ca821edec369d12c4275d3bd8571f",
    gutter: "d00c3fa71346810589ecdffb56c908a8738223d7bd87d24099f67253f636e317",
    riser: "6ba400faf1bff845f5603ce513f940c6e0d21c0e71deac4925253d80c291dce3",
    hit: "6389b9e8e772d3c237f8dcf1621cd2373d668c098f450d01d919e7635a21882c",
  },
  44_100: {
    step: "6d2ca69e496d256af74d971400c2178c31e9dbb4e6832423690de3c38192c65a",
    echo: "aeeb392060227b2b4fe940d9758c6792007eb8814e4f51ac7c269ae37a384916",
    echoIR: "fc0098e57540c6f0802bc6589bcb3810c6095e304eaf97c219c141b68792db9c",
    breathSettled: "0dc147f3dc3a5b7b0f3f89eeb910294d1f08a878f4fddc71ffed08b28e72ee22",
    breathFrightened: "b934f8bd7dcc5c6d9e378ff90ece80e310d67ee056b69d042184ae831715eecd",
    creak: "a0a803e1c96f7365c67b18eda0543219fc792259a488f32b2b38775e60e0b8da",
    gutter: "a43b2e0a224834207d182e3e37897c50deddf6b2958b812239ab096670d34978",
    riser: "64b40ac6e2173fb3ac98be790ab0818845c7dee5d4364416c23fad9ee78dcec5",
    hit: "c7799fe97883837abaf41fcc10b1421ef32933f28752a5720c6ea4d5ae21c0e2",
  },
};

describe("the scene's sounds as heard", () => {
  it("have not changed by a single sample, at 48 kHz and at 44.1 kHz", () => {
    for (const rate of [48_000, 44_100]) {
      for (const name of Object.keys(RENDERS).sort()) expect(hashOf(RENDERS[name]!(rate)), `${name} ${rate}`).toBe(PINNED[rate]![name]);
    }
  });
});
