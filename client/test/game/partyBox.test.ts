import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { LANDING_STYLE } from "../../src/game/landing.js";

/** The first rule that begins with `selector`. */
const rule = (selector: string): string => {
  const at = LANDING_STYLE.indexOf(selector);
  return at < 0 ? "" : LANDING_STYLE.slice(at, LANDING_STYLE.indexOf("}", at));
};

describe("the party box on the title page alone", () => {
  it("is small and soft in the bottom right corner, at every width", () => {
    const box = rule("body .roster {");
    expect(box).toContain("right: 0.75rem; left: auto; bottom: 0.75rem;");
    expect(box).toContain("border: none;");
    expect(box).toContain("backdrop-filter: none");
  });

  it("has Invite as underlined words with no slab, over the engine's own button", () => {
    const invite = rule("body .roster button.create,");
    expect(invite).toContain("background: none; border-color: transparent;");
    expect(invite).toContain("text-decoration: underline;");
    // The engine's class for it, which these rules lean on.
    expect(readFileSync(fileURLToPath(new URL("../../../node_modules/@csarkosh/engine/src/game/roster.ts", import.meta.url)), "utf8")).toContain('invite.className = "create";');
  });
});
