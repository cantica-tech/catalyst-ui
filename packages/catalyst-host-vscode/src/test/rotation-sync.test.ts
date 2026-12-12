import * as assert from "assert";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { ROTATION_SETTINGS, rotationSetting, type MachineSettingsValues } from "catalyst-core";

import { pullPlan, pushPlan, ROTATION_SETTING_NAMES } from "../rotation-sync.js";

/** The Rotation settings (vscode-INSPECTOR-000005-UVqkd7cL, REQ-000144-UVqkd7cL, TEST-000116-UVqkd7cL). */

interface Property {
  type: string;
  enum?: string[];
  default: unknown;
  minimum?: number;
  scope?: string;
  markdownDescription?: string;
}
interface Manifest {
  contributes: { configuration: { title: string; properties: Record<string, Property> }[] };
}

const manifest = JSON.parse(readFileSync(join(__dirname, "..", "..", "package.json"), "utf8")) as Manifest;
const rotation = manifest.contributes.configuration.find((group) => group.title === "Rotation");

const defaults: MachineSettingsValues = {
  rotation: { logs: { period: "daily", max_mib: 10, keep: 30 }, journal: { period: "daily", max_mib: 10 } },
};
const changed: MachineSettingsValues = {
  rotation: { logs: { period: "weekly", max_mib: 25, keep: 0 }, journal: { period: "daily", max_mib: 10 } },
};
const user =
  (values: Record<string, unknown>) =>
  (setting: string): unknown =>
    values[setting];

describe("the Rotation settings group (TEST-000116-UVqkd7cL)", () => {
  it("contributes one machine-scoped setting per catalyst key, with catalyst's default", () => {
    assert.ok(rotation, "a Rotation group");
    assert.deepStrictEqual(
      Object.keys(rotation.properties),
      ROTATION_SETTING_NAMES.map((n) => `catalyst.${n.setting}`),
    );
    assert.strictEqual(ROTATION_SETTING_NAMES.length, ROTATION_SETTINGS.length);
    for (const { setting, key } of ROTATION_SETTING_NAMES) {
      const property: Property = rotation.properties[`catalyst.${setting}`];
      const descriptor = rotationSetting(key);
      assert.strictEqual(property.default, descriptor.default, setting);
      assert.strictEqual(property.scope, "machine", setting);
      assert.match(property.markdownDescription ?? "", /Machine-wide.*settings\.toml/, setting);
      if (descriptor.kind === "period") {
        assert.deepStrictEqual(property.enum, ["daily", "weekly", "monthly", "none"], setting);
      } else {
        assert.strictEqual(property.type, "integer", setting);
        assert.strictEqual(property.minimum, 0, setting);
      }
    }
  });
});

describe("pullPlan: catalyst's values into VS Code (TEST-000116-UVqkd7cL)", () => {
  it("writes nothing when VS Code already shows catalyst's values", () => {
    assert.deepStrictEqual(pullPlan(defaults, user({})), []);
    assert.deepStrictEqual(
      pullPlan(
        changed,
        user({ "rotation.logs.period": "weekly", "rotation.logs.maxMib": 25, "rotation.logs.keep": 0 }),
      ),
      [],
    );
  });

  it("writes the values that differ, and removes a user value catalyst holds at its default", () => {
    assert.deepStrictEqual(pullPlan(changed, user({ "rotation.journal.period": "monthly" })), [
      { setting: "rotation.logs.period", value: "weekly" },
      { setting: "rotation.logs.maxMib", value: 25 },
      { setting: "rotation.logs.keep", value: 0 },
      { setting: "rotation.journal.period", value: undefined },
    ]);
  });
});

describe("pushPlan: a change in VS Code through catalyst (TEST-000116-UVqkd7cL)", () => {
  it("asks nothing when the settings show catalyst's values (no echo of a pull)", () => {
    assert.deepStrictEqual(pushPlan(defaults, user({})), []);
    assert.deepStrictEqual(
      pushPlan(
        changed,
        user({ "rotation.logs.period": "weekly", "rotation.logs.maxMib": 25, "rotation.logs.keep": 0 }),
      ),
      [],
    );
  });

  it("sets a changed value, under catalyst's key", () => {
    assert.deepStrictEqual(
      pushPlan(defaults, user({ "rotation.logs.maxMib": 25, "rotation.journal.period": "none" })),
      [
        { kind: "set", setting: "rotation.logs.maxMib", key: "rotation.logs.max_mib", value: 25 },
        { kind: "set", setting: "rotation.journal.period", key: "rotation.journal.period", value: "none" },
      ],
    );
  });

  it("resets a setting reset in VS Code while catalyst holds another value", () => {
    assert.deepStrictEqual(pushPlan(changed, user({ "rotation.logs.period": "weekly", "rotation.logs.maxMib": 25 })), [
      { kind: "reset", setting: "rotation.logs.keep", key: "rotation.logs.keep" },
    ]);
  });

  it("flags a value the key does not allow, without setting it", () => {
    assert.deepStrictEqual(pushPlan(defaults, user({ "rotation.logs.period": "hourly", "rotation.logs.keep": -1 })), [
      { kind: "invalid", setting: "rotation.logs.period", key: "rotation.logs.period", value: "hourly" },
      { kind: "invalid", setting: "rotation.logs.keep", key: "rotation.logs.keep", value: -1 },
    ]);
  });
});
