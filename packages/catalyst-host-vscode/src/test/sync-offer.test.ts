import * as assert from "assert";

import { syncOfferMessage, upgradeArguments, upgradeOffersFor } from "../sync-offer.js";

describe("the sync offers share one notification (REQ-000069-UVqkd7cL)", () => {
  it("reads as before for one instance", () => {
    assert.strictEqual(
      syncOfferMessage([{ name: "a", deployed: "0.100.0", target: "0.117.0", belowRequired: false }], "0.54.0"),
      '"a" is on catalyst 0.100.0; this extension supports syncing to 0.117.0.',
    );
    assert.ok(
      syncOfferMessage([{ name: "a", deployed: "0.50.0", target: "0.117.0", belowRequired: true }], "0.54.0").includes(
        "below the 0.54.0 this extension requires",
      ),
    );
  });

  it("names every instance in one message, calling out those below the required version", () => {
    assert.strictEqual(
      syncOfferMessage(
        [
          { name: "a", deployed: "0.100.0", target: "0.117.0", belowRequired: false },
          { name: "b", deployed: "0.50.0", target: "0.117.0", belowRequired: true },
        ],
        "0.54.0",
      ),
      '2 catalyst instances can sync: "a" (0.100.0 → 0.117.0), "b" (0.50.0 → 0.117.0). "b" is below the 0.54.0 this extension requires — some entities may not parse correctly.',
    );
  });
});

describe("the upgrade modal's offers (REQ-000139-UVqkd7cL)", () => {
  const pending = [
    { path: "/p/a", name: "a", deployed: "0.132.0", target: "0.134.0", belowRequired: false },
    { path: "/p/b", name: "b", deployed: "0.50.0", target: "0.134.0", belowRequired: true },
    { path: "/p/c", name: "c", deployed: "0.134.0", target: "0.134.0", belowRequired: false },
  ];

  it("lists each deployment's versions, newest first, never above the verified one", () => {
    assert.deepStrictEqual(upgradeOffersFor(pending, ["0.133.0", "0.134.0", "0.135.0", "0.40.0"], "0.134.0"), [
      { key: "/p/a", name: "a", deployed: "0.132.0", versions: ["0.134.0", "0.133.0"], belowRequired: false },
      { key: "/p/b", name: "b", deployed: "0.50.0", versions: ["0.134.0", "0.133.0"], belowRequired: true },
    ]);
  });

  it("offers the verified version alone when the tags could not be read", () => {
    assert.deepStrictEqual(
      upgradeOffersFor(pending.slice(0, 1), [], "0.134.0").map((o) => o.versions),
      [["0.134.0"]],
    );
  });
});

describe("the Upgrade confirms the sync it starts (REQ-000143-UVqkd7cL, TEST-000113-UVqkd7cL)", () => {
  it("sends the chosen version with --confirmed", () => {
    assert.strictEqual(upgradeArguments("0.135.1"), "0.135.1 --confirmed");
  });
});
