/**
 * The rotation settings in VS Code (`vscode-INSPECTOR-000005-UVqkd7cL`, REQ-000144-UVqkd7cL), their pure pieces: which
 * VS Code setting is which of catalyst's keys, and what to do to keep the two in step. catalyst's values
 * (`$CATALYST_HOME/settings.toml`, read with `catalyst settings show --json`) are the truth; VS Code's settings view
 * shows and edits them. No `vscode` import (the host boundary): `vscode/rotation-settings.ts` applies the plans.
 */

import {
  parseRotationValue,
  rotationSetting,
  rotationValue,
  type MachineSettingsValues,
  type RotationKey,
  type RotationValue,
} from "catalyst-core";

/** One VS Code setting (under `catalyst.`) and the catalyst key it edits. */
export interface RotationSettingName {
  /** The setting under `catalyst.`, e.g. `rotation.logs.maxMib`. */
  setting: string;
  /** catalyst's key, e.g. `rotation.logs.max_mib`. */
  key: RotationKey;
}

/** The VS Code settings section the rotation settings are under. */
export const ROTATION_SECTION = "catalyst.rotation";

/** Every rotation setting, VS Code's name beside catalyst's key. */
export const ROTATION_SETTING_NAMES: readonly RotationSettingName[] = [
  { setting: "rotation.logs.period", key: "rotation.logs.period" },
  { setting: "rotation.logs.maxMib", key: "rotation.logs.max_mib" },
  { setting: "rotation.logs.keep", key: "rotation.logs.keep" },
  { setting: "rotation.journal.period", key: "rotation.journal.period" },
  { setting: "rotation.journal.maxMib", key: "rotation.journal.max_mib" },
];

/**
 * A VS Code setting's user value (`inspect(...).globalValue`), undefined when the person has none and VS Code shows the
 * contributed default.
 */
export type UserValue = (setting: string) => unknown;

/** Writes to VS Code's user settings: a value, or undefined to remove one (VS Code then shows the default). */
export interface PullUpdate {
  setting: string;
  value: RotationValue | undefined;
}

/**
 * What to write into VS Code's user settings so that each shows catalyst's value: nothing for one that already does.
 * A value equal to the contributed default (catalyst's default) is written as no value, keeping the person's
 * settings.json free of defaults.
 */
export function pullPlan(catalyst: MachineSettingsValues, user: UserValue): PullUpdate[] {
  return ROTATION_SETTING_NAMES.flatMap(({ setting, key }) => {
    const wanted = rotationValue(catalyst, key);
    const fallback = rotationSetting(key).default;
    const current = user(setting);
    if ((current ?? fallback) === wanted) return [];
    return [{ setting, value: wanted === fallback ? undefined : wanted }];
  });
}

/** What a change made in VS Code asks catalyst to do. */
export type PushAction =
  | { kind: "set"; setting: string; key: RotationKey; value: RotationValue }
  | { kind: "reset"; setting: string; key: RotationKey }
  | { kind: "invalid"; setting: string; key: RotationKey; value: unknown };

/**
 * What to ask catalyst after VS Code's settings changed, given the values catalyst holds (`catalyst`): `set` for a
 * user value that differs from catalyst's, `reset` for a setting with no user value while catalyst holds other than
 * its default, `invalid` for a value the key does not allow (settings.json edited by hand). A setting that already
 * shows catalyst's value asks nothing, so writing catalyst's values into VS Code never echoes back.
 */
export function pushPlan(catalyst: MachineSettingsValues, user: UserValue): PushAction[] {
  return ROTATION_SETTING_NAMES.flatMap(({ setting, key }): PushAction[] => {
    const held = rotationValue(catalyst, key);
    const current = user(setting);
    if (current === undefined) {
      return held === rotationSetting(key).default ? [] : [{ kind: "reset", setting, key }];
    }
    const value = parseRotationValue(key, current);
    if (value === undefined) return [{ kind: "invalid", setting, key, value: current }];
    return value === held ? [] : [{ kind: "set", setting, key, value }];
  });
}
