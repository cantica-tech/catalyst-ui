import { homedir } from "node:os";

import { runAction, type ActionResult } from "./actions.js";
import { isRotationKey, parseMachineSettings, parseRotationValue, type MachineSettings } from "./rotation-settings.js";

/**
 * The machine settings client every host shares (`core-CONTRACT-000005-UVqkd7cL`, REQ-000144-UVqkd7cL): reads with
 * `catalyst settings show --json`, writes with `catalyst settings set <key> <value>` and `catalyst settings reset
 * <key>`. catalyst owns `$CATALYST_HOME/settings.toml`; nothing here touches it. A key or value is checked before
 * catalyst runs, so a host may pass what an untrusted page sent.
 */

/** Runs `catalyst <args>`; the default runs it from the home directory, the settings being the machine's. */
export type RunSettings = (args: string[]) => Promise<ActionResult>;

const runFromHome: RunSettings = (args) => runAction(homedir(), args);

/** The settings, or why catalyst could not give them. */
export type SettingsAnswer = { ok: true; value: MachineSettings } | { ok: false; error: string };

/** A write's outcome: done, or catalyst's reason (or ours, for a key or value refused before it ran). */
export type SettingsWrite = { ok: true } | { ok: false; error: string };

/** The machine's settings: `catalyst settings show --json`. */
export async function readMachineSettings(run: RunSettings = runFromHome): Promise<SettingsAnswer> {
  const result = await run(["settings", "show", "--json"]);
  if (!result.ok) return { ok: false, error: result.error || "catalyst settings show failed" };
  const value = parseMachineSettings(result.output);
  return value
    ? { ok: true, value }
    : { ok: false, error: "catalyst settings show --json printed no settings: is catalyst recent enough?" };
}

/** `catalyst settings set <key> <value>`; an unknown key or a value the key does not allow is refused here. */
export async function setMachineSetting(
  key: unknown,
  value: unknown,
  run: RunSettings = runFromHome,
): Promise<SettingsWrite> {
  if (!isRotationKey(key)) return { ok: false, error: `not a setting: ${String(key)}` };
  const checked = parseRotationValue(key, value);
  if (checked === undefined) return { ok: false, error: `not a value ${key} allows: ${String(value)}` };
  return written(await run(["settings", "set", key, String(checked)]), `catalyst settings set ${key} failed`);
}

/** `catalyst settings reset <key>`: back to catalyst's default. */
export async function resetMachineSetting(key: unknown, run: RunSettings = runFromHome): Promise<SettingsWrite> {
  if (!isRotationKey(key)) return { ok: false, error: `not a setting: ${String(key)}` };
  return written(await run(["settings", "reset", key]), `catalyst settings reset ${key} failed`);
}

function written(result: ActionResult, fallback: string): SettingsWrite {
  return result.ok ? { ok: true } : { ok: false, error: result.error || fallback };
}
