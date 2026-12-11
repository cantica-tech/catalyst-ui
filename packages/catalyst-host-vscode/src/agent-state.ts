import { AGENT_PRESETS, type AgentPick } from "catalyst-core";

/**
 * Pure pieces of the extension's active agent (REQ-000139-UVqkd7cL, vscode-AGENT-000002-UVqkd7cL), kept out of the
 * VS Code-bound state so they can be tested without VS Code.
 */

/** The workspace-state key of the person's pick: `{ pick: name | null }`, absent while nothing was picked. */
export const ACTIVE_AGENT_KEY = "catalyst.activeAgent";

/**
 * The preset agents whose chat extension is installed here, by the extension ids found: each name once, an alias
 * (`claude`, the same extension as `claude-code`) dropped when its canonical name is listed.
 */
export function installedPresetAgents(extensionIds: readonly string[]): string[] {
  const installed = new Set(extensionIds.map((id) => id.toLowerCase()));
  const names = Object.entries(AGENT_PRESETS)
    .filter(([, preset]) => installed.has(preset.extensionId.toLowerCase()))
    .map(([name]) => name);
  return names.filter((name) => !(name === "claude" && names.includes("claude-code")));
}

/** The pick as stored: `undefined` when nothing was picked or what is stored is not a pick. */
export function readAgentPick(stored: unknown): AgentPick {
  if (typeof stored !== "object" || stored === null || !("pick" in stored)) return undefined;
  const { pick } = stored;
  if (pick === null) return null;
  return typeof pick === "string" && pick.length > 0 ? pick : undefined;
}

/** What a run refused for want of an agent says. */
export const NO_ACTIVE_AGENT_MESSAGE =
  "Catalyst: no agent is selected — pick one from the Catalyst title (the agent icon above the Instances view).";
