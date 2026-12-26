/**
 * The machine's rotation settings, their pure pieces (`core-CONTRACT-000005-UVqkd7cL`, REQ-000144-UVqkd7cL): the keys
 * `catalyst settings` takes, the values each allows, catalyst's defaults, and what `catalyst settings show --json`
 * prints. catalyst keeps them in `$CATALYST_HOME/settings.toml`; catalyst-ui never reads or writes that file, it asks
 * catalyst (`machine-settings.ts`). No Node import, so a browser bundle (the desktop app's renderer, catalyst-ui's
 * `RotationSettings`) imports it through `catalyst-core/rotation-settings`.
 */

/** How often a log or a journal shard is rotated, whatever its size; `none`: only on size. */
export const ROTATION_PERIODS = ["daily", "weekly", "monthly", "none"] as const;

/** A rotation period. */
export type RotationPeriod = (typeof ROTATION_PERIODS)[number];

/** The rotation of catalyst's command logs (`$CATALYST_HOME/projects/<part>/logs/commands.log`). */
export interface LogRotation {
  /** Rotate when this period has passed. */
  period: RotationPeriod;
  /** Rotate when the log reaches this many MiB; 0: no size limit. */
  max_mib: number;
  /** How many zipped archives to keep per log; 0: keep them all. */
  keep: number;
}

/** The rotation of a criterion's journal shards: their archives are never deleted, so it has no `keep`. */
export interface JournalRotation {
  /** Close the shard when this period has passed. */
  period: RotationPeriod;
  /** Close the shard when it reaches this many MiB; 0: no size limit. */
  max_mib: number;
}

/** The machine's settings, as catalyst holds them. */
export interface MachineSettingsValues {
  rotation: { logs: LogRotation; journal: JournalRotation };
}

/** What `catalyst settings show --json` prints. */
export interface MachineSettings {
  /** The absolute path of the settings file (`$CATALYST_HOME/settings.toml`). */
  path: string;
  /** The values in effect. */
  settings: MachineSettingsValues;
  /** catalyst's defaults, the same shape. */
  defaults: MachineSettingsValues;
}

/** A key `catalyst settings set` and `catalyst settings reset` take. */
export type RotationKey =
  | "rotation.logs.period"
  | "rotation.logs.max_mib"
  | "rotation.logs.keep"
  | "rotation.journal.period"
  | "rotation.journal.max_mib";

/** A setting's value: a period, or a whole number of zero or more. */
export type RotationValue = RotationPeriod | number;

/** One rotation setting, described for a settings screen. */
export interface RotationSettingDescriptor {
  key: RotationKey;
  /** `period`: one of `ROTATION_PERIODS`; `count`: a whole number of zero or more. */
  kind: "period" | "count";
  /** catalyst's default. */
  default: RotationValue;
  /** A short label. */
  label: string;
  /** What it does, for a help text. */
  description: string;
}

const PERIOD_HELP =
  "rotated when this period has passed or it reaches the size limit, whichever comes first; none: only on size";

/** Every rotation setting, in the order a settings screen lists them, with catalyst's defaults. */
export const ROTATION_SETTINGS: readonly RotationSettingDescriptor[] = [
  {
    key: "rotation.logs.period",
    kind: "period",
    default: "daily",
    label: "Logs: period",
    description: `How often each catalyst command log (commands.log) is rotated: ${PERIOD_HELP}. Rotating zips it into commands-<timestamp>.log.zip beside it.`,
  },
  {
    key: "rotation.logs.max_mib",
    kind: "count",
    default: 10,
    label: "Logs: size limit (MiB)",
    description:
      "The size, in MiB, at which a catalyst command log is rotated before its period ends; 0: no size limit.",
  },
  {
    key: "rotation.logs.keep",
    kind: "count",
    default: 30,
    label: "Logs: archives kept",
    description:
      "How many zipped archives of each catalyst command log are kept, the oldest deleted first; 0: keep them all.",
  },
  {
    key: "rotation.journal.period",
    kind: "period",
    default: "daily",
    label: "Journal: period",
    description: `How often a criterion's journal shard is closed: ${PERIOD_HELP}. A closed shard X.jsonl becomes X.jsonl.zip in the criterion, still read by every journal command, and is never deleted. Only deployments on kernel 0.136.0 or later write journal archives.`,
  },
  {
    key: "rotation.journal.max_mib",
    kind: "count",
    default: 10,
    label: "Journal: size limit (MiB)",
    description:
      "The size, in MiB, at which a journal shard is closed before its period ends; 0: no size limit. Only deployments on kernel 0.136.0 or later write journal archives.",
  },
];

/** Whether `value` is a key `catalyst settings` takes for rotation. */
export function isRotationKey(value: unknown): value is RotationKey {
  return typeof value === "string" && ROTATION_SETTINGS.some((s) => s.key === value);
}

/** The descriptor of a key. */
export function rotationSetting(key: RotationKey): RotationSettingDescriptor {
  const found = ROTATION_SETTINGS.find((s) => s.key === key);
  if (!found) throw new Error(`not a rotation setting: ${key}`);
  return found;
}

/**
 * `value` as `key` allows it, or undefined: a period one of `ROTATION_PERIODS`; a count a whole number of zero or
 * more (a number, or its decimal digits as text). Untrusted input (a webview's, a renderer's) goes through here
 * before catalyst runs.
 */
export function parseRotationValue(key: RotationKey, value: unknown): RotationValue | undefined {
  if (rotationSetting(key).kind === "period") {
    return typeof value === "string" && (ROTATION_PERIODS as readonly string[]).includes(value)
      ? (value as RotationPeriod)
      : undefined;
  }
  const n = typeof value === "string" && /^\d{1,9}$/.test(value) ? Number(value) : value;
  return typeof n === "number" && Number.isSafeInteger(n) && n >= 0 ? n : undefined;
}

/** A setting's value in a `MachineSettingsValues`. */
export function rotationValue(values: MachineSettingsValues, key: RotationKey): RotationValue {
  const [, section, name] = key.split(".") as ["rotation", "logs" | "journal", string];
  return (values.rotation[section] as unknown as Record<string, RotationValue>)[name];
}

/** The values in `raw`, each checked, a missing or bad one taken from `fallback`. */
function valuesFrom(raw: unknown, fallback: (key: RotationKey) => RotationValue): MachineSettingsValues {
  const rotation = (raw as { rotation?: Record<string, Record<string, unknown> | undefined> } | null)?.rotation;
  const pick = (key: RotationKey): RotationValue => {
    const [, section, name] = key.split(".");
    return parseRotationValue(key, rotation?.[section]?.[name]) ?? fallback(key);
  };
  return {
    rotation: {
      logs: {
        period: pick("rotation.logs.period") as RotationPeriod,
        max_mib: pick("rotation.logs.max_mib") as number,
        keep: pick("rotation.logs.keep") as number,
      },
      journal: {
        period: pick("rotation.journal.period") as RotationPeriod,
        max_mib: pick("rotation.journal.max_mib") as number,
      },
    },
  };
}

/**
 * What `catalyst settings show --json` printed, or null when it is not that. A value missing or out of range falls
 * back to the defaults catalyst printed, else to `ROTATION_SETTINGS`' own.
 */
export function parseMachineSettings(json: string): MachineSettings | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    return null;
  }
  const data = parsed as { path?: unknown; settings?: unknown; defaults?: unknown } | null;
  if (!data || typeof data !== "object" || typeof data.path !== "string" || !data.settings) return null;
  const defaults = valuesFrom(data.defaults, (key) => rotationSetting(key).default);
  return { path: data.path, settings: valuesFrom(data.settings, (key) => rotationValue(defaults, key)), defaults };
}
