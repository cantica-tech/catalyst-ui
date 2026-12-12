import { describe, expect, it, vi } from "vitest";

import type { ActionResult } from "../actions.js";
import { readMachineSettings, resetMachineSetting, setMachineSetting, type RunSettings } from "../machine-settings.js";
import {
  isRotationKey,
  parseMachineSettings,
  parseRotationValue,
  ROTATION_SETTINGS,
  rotationValue,
} from "../rotation-settings.js";

const values = {
  rotation: { logs: { period: "weekly", max_mib: 25, keep: 0 }, journal: { period: "monthly", max_mib: 0 } },
};
const defaults = {
  rotation: { logs: { period: "daily", max_mib: 10, keep: 30 }, journal: { period: "daily", max_mib: 10 } },
};
const shown = JSON.stringify({ path: "/home/me/.catalyst/settings.toml", settings: values, defaults });

/** A mocked catalyst: answers with `result`, recording each call's arguments. */
function mockRun(result: Partial<ActionResult> = {}) {
  return vi.fn<Parameters<RunSettings>, ReturnType<RunSettings>>(() =>
    Promise.resolve({ ok: true, output: "", error: "", ...result }),
  );
}

describe("the rotation settings' pure pieces (core-CONTRACT-000005-UVqkd7cL, TEST-000115-UVqkd7cL)", () => {
  it("lists the five keys catalyst takes, with catalyst's defaults", () => {
    expect(ROTATION_SETTINGS.map((s) => [s.key, s.default])).toEqual([
      ["rotation.logs.period", "daily"],
      ["rotation.logs.max_mib", 10],
      ["rotation.logs.keep", 30],
      ["rotation.journal.period", "daily"],
      ["rotation.journal.max_mib", 10],
    ]);
    expect(isRotationKey("rotation.journal.keep")).toBe(false); // journal archives are never deleted
    expect(isRotationKey(42)).toBe(false);
  });

  it("accepts a period of the four, and a whole number of zero or more", () => {
    expect(parseRotationValue("rotation.logs.period", "weekly")).toBe("weekly");
    expect(parseRotationValue("rotation.journal.period", "none")).toBe("none");
    expect(parseRotationValue("rotation.logs.period", "hourly")).toBeUndefined();
    expect(parseRotationValue("rotation.logs.max_mib", 25)).toBe(25);
    expect(parseRotationValue("rotation.logs.keep", "0")).toBe(0);
    expect(parseRotationValue("rotation.logs.keep", -1)).toBeUndefined();
    expect(parseRotationValue("rotation.logs.keep", 1.5)).toBeUndefined();
    expect(parseRotationValue("rotation.logs.keep", "1 --yes")).toBeUndefined();
    expect(parseRotationValue("rotation.journal.max_mib", "daily")).toBeUndefined();
  });

  it("parses settings show --json, falling back to the defaults for a bad value", () => {
    const parsed = parseMachineSettings(shown);
    expect(parsed?.path).toBe("/home/me/.catalyst/settings.toml");
    expect(parsed?.settings).toEqual(values);
    expect(parsed?.defaults).toEqual(defaults);
    expect(rotationValue(values as never, "rotation.logs.keep")).toBe(0);
    const bad = parseMachineSettings(
      JSON.stringify({ path: "/p", settings: { rotation: { logs: { period: "hourly" } } }, defaults }),
    );
    expect(bad?.settings.rotation.logs.period).toBe("daily");
    expect(bad?.settings.rotation.journal.max_mib).toBe(10);
    expect(parseMachineSettings("not json")).toBeNull();
    expect(parseMachineSettings(JSON.stringify({ settings: values }))).toBeNull();
  });
});

describe("the settings client (core-CONTRACT-000005-UVqkd7cL, TEST-000115-UVqkd7cL)", () => {
  it("reads with catalyst settings show --json", async () => {
    const run = mockRun({ output: shown });
    const answer = await readMachineSettings(run);
    expect(run).toHaveBeenCalledWith(["settings", "show", "--json"]);
    expect(answer).toEqual({ ok: true, value: parseMachineSettings(shown) });
  });

  it("says why when catalyst cannot show them", async () => {
    expect(await readMachineSettings(mockRun({ ok: false, error: "no such command: settings" }))).toEqual({
      ok: false,
      error: "no such command: settings",
    });
    expect((await readMachineSettings(mockRun({ output: "{}" }))).ok).toBe(false);
  });

  it("writes with catalyst settings set <key> <value>", async () => {
    const run = mockRun();
    expect(await setMachineSetting("rotation.logs.period", "weekly", run)).toEqual({ ok: true });
    expect(await setMachineSetting("rotation.logs.max_mib", 25, run)).toEqual({ ok: true });
    expect(await setMachineSetting("rotation.logs.keep", "0", run)).toEqual({ ok: true });
    expect(run.mock.calls.map(([args]) => args)).toEqual([
      ["settings", "set", "rotation.logs.period", "weekly"],
      ["settings", "set", "rotation.logs.max_mib", "25"],
      ["settings", "set", "rotation.logs.keep", "0"],
    ]);
  });

  it("resets with catalyst settings reset <key>", async () => {
    const run = mockRun();
    expect(await resetMachineSetting("rotation.journal.period", run)).toEqual({ ok: true });
    expect(run).toHaveBeenCalledWith(["settings", "reset", "rotation.journal.period"]);
  });

  it("reports catalyst's refusal", async () => {
    const run = mockRun({ ok: false, error: "rotation.logs.max_mib: must be an integer >= 0" });
    expect(await setMachineSetting("rotation.logs.max_mib", 3, run)).toEqual({
      ok: false,
      error: "rotation.logs.max_mib: must be an integer >= 0",
    });
  });

  it("refuses an unknown key or a bad value without running catalyst", async () => {
    const run = mockRun();
    expect((await setMachineSetting("rotation.journal.keep", 3, run)).ok).toBe(false);
    expect((await setMachineSetting("rotation.logs.period", "hourly", run)).ok).toBe(false);
    expect((await setMachineSetting("rotation.logs.keep", -2, run)).ok).toBe(false);
    expect((await resetMachineSetting("--help", run)).ok).toBe(false);
    expect(run).not.toHaveBeenCalled();
  });
});
