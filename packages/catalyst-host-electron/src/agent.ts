import { existsSync, readFileSync, writeFileSync } from "node:fs";

import {
  parseAgentStatus,
  runnableAgentIds,
  type AgentCandidate,
  type AgentPick,
  type MachineSettings,
} from "catalyst-core";

/**
 * The desktop app's active agent, its pure pieces (REQ-000139-UVqkd7cL, electron-AGENTWINDOW-000002-UVqkd7cL): what
 * can be picked, and the pick kept in the app's data folder beside the tracked projects.
 */

/** The title the renderer draws: the active agent, or none, what can be picked, and every agent detected. */
export interface AgentTitleState {
  active: string | null;
  /** The agents `catalyst agent run` can drive here: the only ones a pick may name (REQ-000141-UVqkd7cL). */
  choices: string[];
  /** Every agent `catalyst agent status --json` reports, runnable or not, for the Settings panel. */
  detected: AgentCandidate[];
}

/**
 * The Settings panel's Rotation section (REQ-000144-UVqkd7cL): what catalyst holds (null when it could not say), and
 * why the last read or write failed, empty when nothing did.
 */
export interface RotationState {
  settings: MachineSettings | null;
  error: string;
}

/**
 * The agents `catalyst agent status --json` reports (REQ-000141-UVqkd7cL), and the ids of those `catalyst agent run`
 * can drive here; nothing when its output is not that.
 */
export function detectedAgents(statusJson: string): { detected: AgentCandidate[]; runnable: string[] } {
  const detected = parseAgentStatus(statusJson);
  return { detected, runnable: runnableAgentIds(detected) };
}

/** The kept pick: undefined (none kept: follow the projects), null (No agent) or a name. */
export function loadAgentPick(path: string): AgentPick {
  if (!existsSync(path)) return undefined;
  try {
    const parsed: unknown = JSON.parse(readFileSync(path, "utf8"));
    if (typeof parsed !== "object" || parsed === null || !("pick" in parsed)) return undefined;
    const { pick } = parsed;
    if (pick === null) return null;
    return typeof pick === "string" && pick.length > 0 ? pick : undefined;
  } catch {
    return undefined;
  }
}

/** Keep the pick (null: No agent). */
export function saveAgentPick(path: string, pick: string | null): void {
  writeFileSync(path, JSON.stringify({ pick }, null, 2), "utf8");
}
