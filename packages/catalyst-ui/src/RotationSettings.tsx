import {
  ROTATION_PERIODS,
  ROTATION_SETTINGS,
  rotationValue,
  type MachineSettings,
  type RotationKey,
  type RotationSettingDescriptor,
  type RotationValue,
} from "catalyst-core/rotation-settings";
import { useEffect, useState, type ReactElement } from "react";

/**
 * The Settings panel's Rotation section (REQ-000144-UVqkd7cL, electron-DESKTOP-000004-UVqkd7cL): the rotation of
 * catalyst's command logs and of the journal's shards, as catalyst holds them (`catalyst settings show --json`), each
 * editable: a period from a list, a count in a number field (committed when it loses focus or on Enter), and a
 * Default button. Host-agnostic: it reports a change or a reset; the host writes it through catalyst and passes the
 * values catalyst then holds.
 */
export interface RotationSettingsProps {
  /** What catalyst holds; null while it is read, or when it could not be. */
  settings: MachineSettings | null;
  /** Why the last read or write failed, catalyst's own words; empty when nothing did. */
  error: string;
  /** A value picked for a key: the host runs `catalyst settings set <key> <value>`. */
  onSet: (key: RotationKey, value: RotationValue) => void;
  /** Default pressed for a key: the host runs `catalyst settings reset <key>`. */
  onReset: (key: RotationKey) => void;
}

export const ROTATION_SETTINGS_CLASS = "catalyst-rotation-settings";

/** The section's look, inside the Settings panel's dialog. */
export const ROTATION_SETTINGS_STYLES = `
.${ROTATION_SETTINGS_CLASS} { margin: 12px 0 0; padding: 10px 0 0; border: none; border-top: 1px solid rgba(127, 127, 127, 0.3); }
.${ROTATION_SETTINGS_CLASS} legend { font-weight: 600; padding: 0; }
.${ROTATION_SETTINGS_CLASS} li label { flex: 1; }
.${ROTATION_SETTINGS_CLASS} input[type="number"] { width: 6em; }
.${ROTATION_SETTINGS_CLASS} .where { opacity: 0.75; font-size: 0.92em; }
`;

const inputId = (key: RotationKey) => `catalyst-${key.replace(/\./g, "-")}`;

/** A count's field: the person's text until it is committed, then what catalyst holds. */
function CountField({
  descriptor,
  value,
  onSet,
}: {
  descriptor: RotationSettingDescriptor;
  value: number;
  onSet: (key: RotationKey, value: RotationValue) => void;
}): ReactElement {
  const [text, setText] = useState(String(value));
  useEffect(() => {
    setText(String(value));
  }, [value]);
  const commit = () => {
    if (!/^\d+$/.test(text)) {
      setText(String(value)); // not a whole number of zero or more: put back what catalyst holds
      return;
    }
    if (Number(text) !== value) onSet(descriptor.key, Number(text));
  };
  return (
    <input
      id={inputId(descriptor.key)}
      type="number"
      min={0}
      step={1}
      value={text}
      title={descriptor.description}
      onChange={(e) => {
        setText(e.target.value);
      }}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") commit();
      }}
    />
  );
}

export function RotationSettings({ settings, error, onSet, onReset }: RotationSettingsProps): ReactElement {
  return (
    <fieldset className={ROTATION_SETTINGS_CLASS}>
      <legend>Rotation</legend>
      <p>
        When catalyst rotates its command logs and closes a journal shard: when the period has passed or the size limit
        is reached, whichever comes first (journal archives only on kernel 0.136.0 or later). Machine-wide
        {settings ? (
          <>
            , kept by catalyst in <code>{settings.path}</code>
          </>
        ) : null}
        .
      </p>
      {settings ? (
        <ul>
          {ROTATION_SETTINGS.map((d) => {
            const value = rotationValue(settings.settings, d.key);
            const isDefault = value === rotationValue(settings.defaults, d.key);
            return (
              <li key={d.key}>
                <label htmlFor={inputId(d.key)} title={d.description}>
                  {d.label}
                </label>
                {d.kind === "period" ? (
                  <select
                    id={inputId(d.key)}
                    value={String(value)}
                    title={d.description}
                    onChange={(e) => {
                      onSet(d.key, e.target.value as RotationValue);
                    }}
                  >
                    {ROTATION_PERIODS.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                ) : (
                  <CountField descriptor={d} value={value as number} onSet={onSet} />
                )}
                <button
                  type="button"
                  disabled={isDefault}
                  aria-label={`${d.label}: back to the default`}
                  onClick={() => {
                    onReset(d.key);
                  }}
                >
                  Default
                </button>
              </li>
            );
          })}
        </ul>
      ) : error ? null : (
        <p className="where">Reading catalyst&apos;s settings…</p>
      )}
      {error ? (
        <p className="warning" role="alert">
          {error}
        </p>
      ) : null}
    </fieldset>
  );
}
