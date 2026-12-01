/**
 * catalyst-users started from the Users panel when it is not running (`vscode-IAM-000004-UVqkd7cL`,
 * `REQ-000126-UVqkd7cL`). The extension asks only whether the identity provider's realm answers; the start is
 * catalyst's own (`catalyst identity start`, catalyst 0.127.0, `fw-IDENTITY-000018`), which logs it. Pure but for
 * running catalyst and the HTTP probe, both passed in, so it is unit-tested without a VS Code host.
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

/** What a start ended in. `needsFolder`: catalyst has no catalyst-users checkout logged; ask for one. */
export type StartOutcome =
  | { kind: "started"; message: string }
  | { kind: "needsFolder"; message: string }
  | { kind: "tooOld"; message: string }
  | { kind: "failed"; message: string };

/** The arguments of the start: `identity start`, with `--dir <folder>` when one was chosen. */
export function startArgs(folder?: string): string[] {
  return ["identity", "start", ...(folder ? ["--dir", folder] : [])];
}

/** Runs `catalyst identity start [--dir <folder>]` and says how it ended. */
export async function startProvider(run: RunCatalyst, folder?: string): Promise<StartOutcome> {
  const answer = await run(startArgs(folder));
  const said = (answer.error || answer.output).replace(/^catalyst:\s*/, "").trim();
  if (answer.ok) return { kind: "started", message: answer.output.trim() || "catalyst-users started" };
  if (answer.error.includes("invalid choice: 'start'")) {
    return {
      kind: "tooOld",
      message: "starting catalyst-users needs catalyst 0.127.0 or later (`catalyst identity start`)",
    };
  }
  if (!folder && answer.error.includes("pass --dir")) return { kind: "needsFolder", message: said };
  return { kind: "failed", message: said || "catalyst identity start failed" };
}
