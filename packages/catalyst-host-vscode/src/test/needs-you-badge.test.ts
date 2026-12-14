import * as assert from "assert";

import { needsYouBadge } from "../needs-you-badge.js";

/** TEST-000121-UVqkd7cL: the Catalyst icon's badge (vscode-INSPECTOR-000006-UVqkd7cL, FR-000119-UVqkd7cL). */
describe("needsYouBadge", () => {
  it("gives no badge when nothing needs you", () => {
    assert.strictEqual(needsYouBadge(0), undefined);
  });

  it("says one item in the singular", () => {
    assert.deepStrictEqual(needsYouBadge(1), { value: 1, tooltip: "1 item needs you" });
  });

  it("says several items in the plural", () => {
    assert.deepStrictEqual(needsYouBadge(3), { value: 3, tooltip: "3 items need you" });
  });
});
