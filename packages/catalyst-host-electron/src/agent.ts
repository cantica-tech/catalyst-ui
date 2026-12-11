import { existsSync, readFileSync, writeFileSync } from "node:fs";

import type { AgentPick, AgentStatusJson } from "catalyst-core";

/**
 * The desktop app's active agent, its pure pieces (REQ-000139-UVqkd7cL, electron-AGENTWINDOW-000002-UVqkd7cL): what
 * can be picked, and the pick kept in the app's data folder beside the tracked projects.
 */

/** The title the renderer draws: the active agent, or none, and what can be picked. */
export interface AgentTitleState {
  active: string | null;
  choices: string[];
}

/** The agents `catalyst agent status --json` reports installed, by name; nothing when its output is not that. */
export function installedAgents(statusJson: string): string[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(statusJson);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  return (parsed as Partial<AgentStatusJson[number]>[]).flatMap((a) =>
    a.installed === true && typeof a.agent === "string" && a.agent.length > 0 ? [a.agent] : [],
  );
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
