import { describe, expect, it } from "vitest";
import { vehiclePlugin, vehicleUniforms, type VehicleGeom } from "../../src/game/town/props/vehicleMaterial.js";

const sedan: VehicleGeom = { axles: [-1.314, 1.611], wheel: 0.33, glass: [1.0123456, 1.4], screen: { x: 0.8, y0: 1, y1: 1.4, zh: 0.7 } };
const van: VehicleGeom = { axles: [-1.79, 1.555], wheel: 0.41, glass: [1.3, 1.9], screen: { x: 1.9, y0: 1.2, y1: 1.9, zh: 0.85 } };
const ROLES = ["paint", "body", "tyre", "under", "lamp", "plate", "glass"];

describe("the vehicles' shaders", () => {
  it("are one text a role for every model, the model's own numbers being uniforms", () => {
    const code = (role: string, m: VehicleGeom): string => JSON.stringify([vehiclePlugin(role, m)?.getCustomCode?.("fragment"), vehiclePlugin(role, m)?.getCustomCode?.("vertex")]);
    for (const role of ROLES) expect(code(role, van), role).toBe(code(role, sedan));
    expect(new Set(ROLES.map((r) => code(r, sedan))).size).toBe(ROLES.length);
  });

  it("are given each model's numbers where Lite lays the fields out", () => {
    const plugin = vehiclePlugin("paint", sedan);
    const data = new Float32Array(16);
    plugin?.writeUbo?.(data, new Map([["vehG0", 0], ["vehG1", 32]]));
    expect(Array.from(data.slice(0, 4))).toEqual([-1.314, 1.611, 0.33, 1.0123].map(Math.fround));
    expect(Array.from(data.slice(8, 12))).toEqual([0.8, 1, 0.7, 0].map(Math.fround));
    expect(vehicleUniforms(van).vehG0[0]).toBe(-1.79);
  });
});
