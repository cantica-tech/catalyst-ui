/**
 * catalyst-users started and stopped from the Users panel's power switch (`vscode-IAM-000004-UVqkd7cL`,
 * `REQ-000126-UVqkd7cL`, `REQ-000138-UVqkd7cL`). The extension asks only whether the identity provider's realm
 * answers; the start and the stop are catalyst's own (`catalyst identity start`, catalyst 0.127.0, and `catalyst
 * identity stop`, catalyst 0.135.0, `fw-IDENTITY-000018`), which log them. Pure but for running catalyst and the HTTP
 * probe, both passed in, so it is unit-tested without a VS Code host.
 */

import type { ActionResult } from "catalyst-core";

/** The realm catalyst-users' own compose.yaml serves: the issuer when no project names one. */
export const DEFAULT_ISSUER = "http://localhost:8080/realms/catalyst";
/** How often the realm is asked whether it answers. */
export const PROBE_INTERVAL_MS = 30_000;
/** How long one probe waits for the realm. */
export const PROBE_TIMEOUT_MS = 3_000;

/** Runs `catalyst <args>` (from wherever the caller chose) and says what it printed. */
export type RunCatalyst = (args: string[]) => Promise<ActionResult>;
/** Whether `url` answers 200 within the timeout. */
export type Probe = (url: string) => Promise<boolean>;

/** `GET url`, true on a 2xx answer; false when it fails, refuses or times out. */
export const httpProbe: Probe = async (url) => {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(PROBE_TIMEOUT_MS) });
    return response.ok;
  } catch {
    return false;
  }
};

/**
 * The provider's issuer, as `catalyst identity status --json` gives it for a project (`run` runs from its root);
 * the default issuer when there is no project, catalyst fails, or its answer names none.
 */
export async function providerIssuer(run: RunCatalyst | undefined): Promise<string> {
  if (!run) return DEFAULT_ISSUER;
  const answer = await run(["identity", "status", "--json"]);
  if (!answer.ok) return DEFAULT_ISSUER;
  try {
    const data = JSON.parse(answer.output) as { issuer?: unknown; provider?: unknown };
    if (data.provider === "keycloak" && typeof data.issuer === "string" && data.issuer.trim()) {
      return data.issuer.trim();
    }
  } catch {
    // not JSON: an older catalyst, or a failure printed on stdout
  }
  return DEFAULT_ISSUER;
}

/**
 * catalyst-users' state as the power switch shows it (the context key `catalyst.users.service`): `starting` or
 * `stopping` while the extension runs a start or a stop, `running` while the realm answers, `failed` when the last
 * start or stop the extension ran failed and the realm does not answer, else `off`.
 */
export type ServiceState = "off" | "starting" | "stopping" | "running" | "failed";

/** What the extension is running on catalyst-users right now, if anything. */
export type ServiceRun = "starting" | "stopping" | undefined;

/**
 * The state the switch shows: a run in progress wins, then whether the realm answers (`answers`; undefined before the
 * first probe, read as not answering), then whether the last start or stop failed (`lastFailed`).
 */
export function serviceState(answers: boolean | undefined, running: ServiceRun, lastFailed: boolean): ServiceState {
  if (running) return running;
  if (answers) return "running";
  return lastFailed ? "failed" : "off";
}

/** What a start or a stop ended in. `needsFolder`: catalyst has no catalyst-users checkout logged; ask for one. */
export type RunOutcome =
  | { kind: "done"; message: string }
  | { kind: "needsFolder"; message: string }
  | { kind: "tooOld"; message: string }
  | { kind: "failed"; message: string };
/** What a start ended in (`done`: started). */
export type StartOutcome = RunOutcome;
/** What a stop ended in (`done`: stopped). */
export type StopOutcome = RunOutcome;

/** The arguments of the start: `identity start`, with `--dir <folder>` when one was chosen. */
export function startArgs(folder?: string): string[] {
  return ["identity", "start", ...(folder ? ["--dir", folder] : [])];
}

/** The arguments of the stop: `identity stop`, with `--dir <folder>` when one was chosen. */
export function stopArgs(folder?: string): string[] {
  return ["identity", "stop", ...(folder ? ["--dir", folder] : [])];
}

/** Runs `catalyst identity <verb> [--dir <folder>]` and says how it ended; `since` is the catalyst that has `verb`. */
async function runService(
  run: RunCatalyst,
  verb: "start" | "stop",
  since: string,
  folder: string | undefined,
): Promise<RunOutcome> {
  const answer = await run(verb === "start" ? startArgs(folder) : stopArgs(folder));
  const said = (answer.error || answer.output).replace(/^catalyst:\s*/, "").trim();
  if (answer.ok) {
    return {
      kind: "done",
      message: answer.output.trim() || `catalyst-users ${verb === "start" ? "started" : "stopped"}`,
    };
  }
  if (answer.error.includes(`invalid choice: '${verb}'`)) {
    return {
      kind: "tooOld",
      message: `${verb === "start" ? "starting" : "stopping"} catalyst-users needs catalyst ${since} or later (\`catalyst identity ${verb}\`)`,
    };
  }
  if (!folder && answer.error.includes("pass --dir")) return { kind: "needsFolder", message: said };
  return { kind: "failed", message: said || `catalyst identity ${verb} failed` };
}

/** Runs `catalyst identity start [--dir <folder>]` and says how it ended. */
export function startProvider(run: RunCatalyst, folder?: string): Promise<StartOutcome> {
  return runService(run, "start", "0.127.0", folder);
}

/** Runs `catalyst identity stop [--dir <folder>]` and says how it ended (`REQ-000138-UVqkd7cL`). */
export function stopProvider(run: RunCatalyst, folder?: string): Promise<StopOutcome> {
  return runService(run, "stop", "0.135.0", folder);
}
