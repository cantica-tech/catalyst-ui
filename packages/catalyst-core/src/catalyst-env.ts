/**
 * The environment of every process catalyst-ui starts that runs catalyst (`core-CONTRACT-000005-UVqkd7cL`,
 * REQ-000144-UVqkd7cL). catalyst logs each of its runs under `$CATALYST_HOME/projects/<part>/logs/commands.log`, the
 * part named by `CATALYST_LOG_PART` (catalyst's `fw-STRUCTURE-000040-yCNjAMXO`); catalyst-ui names itself, so its runs are
 * told apart from a person's and from an agent's. No Node import: `process.env` is only the default.
 */

/** The variable catalyst reads its log part from. */
export const LOG_PART_VARIABLE = "CATALYST_LOG_PART";

/** The part catalyst-ui's runs are logged under. */
export const LOG_PART = "catalyst-ui";

/**
 * `base` (by default this process's environment) with `CATALYST_LOG_PART=catalyst-ui`, unless `base` already names a
 * part (a non-empty value), which is kept: whoever started the host chose it. `base` itself is never changed.
 */
export function catalystEnv(base: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  return base[LOG_PART_VARIABLE] ? { ...base } : { ...base, [LOG_PART_VARIABLE]: LOG_PART };
}
