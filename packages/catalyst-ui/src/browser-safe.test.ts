import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * catalyst-ui is bundled for browsers (the desktop app's renderer, the extension's webviews): from catalyst-core's
 * index, which also exports Node-only modules, it imports types only; values come from a Node-free subpath
 * (`catalyst-core/agent-labels`, `catalyst-core/graph-artifact`). A value import from the index broke the desktop
 * app's bundle once (BUG-000051-UVqkd7cL, after REQ-000141-UVqkd7cL).
 */
describe("catalyst-ui stays browser-safe", () => {
  it("imports nothing but types from catalyst-core's index", () => {
    const dir = join(__dirname);
    const offending = readdirSync(dir)
      .filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f))
      .filter((f) => /^import (?!type )[^;]*from "catalyst-core";/m.test(readFileSync(join(dir, f), "utf8")));
    expect(offending).toEqual([]);
  });
});
