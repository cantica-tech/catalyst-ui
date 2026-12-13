import { whyNotRunnable, type ActiveAgent, type AgentCandidate, type AgentPick } from "catalyst-core";

import { CHAT_AGENT, hasCopilotChat, isHeadlessOnly } from "./copilot-chat.js";

/**
 * Pure pieces of the extension's active agent (REQ-000139-UVqkd7cL, REQ-000141-UVqkd7cL, vscode-AGENT-000002-UVqkd7cL),
 * kept out of the VS Code-bound state so they can be tested without VS Code.
 */

/** The setting that holds the pick, under `catalyst.`: an agent id, `none` for No agent, empty to follow the projects. */
export const AGENT_SETTING = "agent";

/** The setting's value for "No agent". */
export const NO_AGENT_SETTING = "none";

/** The command that picks the agent in a quick pick. */
export const SELECT_AGENT_COMMAND = "catalyst.selectAgent";

/** The pick as the setting holds it: `undefined` (empty or not a string: follow the projects), `null` (`none`), a name. */
export function readAgentSetting(value: unknown): AgentPick {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  if (trimmed.length === 0) return undefined;
  return trimmed === NO_AGENT_SETTING ? null : trimmed;
}

/**
 * An agent's line under its name in **Catalyst: Select Agent**: its command line after VS Code's terminal icon, then
 * where it was found. A quick pick's description renders codicons but not Markdown, so no backticks
 * (BUG-000052-UVqkd7cL).
 */
export function agentItemDescription(binary: string | null, where: string): string {
  return [binary ? `$(terminal) ${binary}` : null, where].filter(Boolean).join(" · ");
}

/** The setting's value for a pick: `none` for No agent. */
export function agentSettingValue(pick: string | null): string {
  return pick ?? NO_AGENT_SETTING;
}

/** Where the person picks the agent, named in every refusal. */
const WHERE_TO_PICK =
  "pick one with Catalyst: Select Agent, in Settings (catalyst.agent), or from the agent icon in the Instances title";

/**
 * What a call refused for want of a runnable agent says (REQ-000141-UVqkd7cL): none picked, or the one in effect cannot
 * be run by `catalyst agent run` here, and why. For a `command` that never goes to a chat, Copilot without its command
 * line is told so (REQ-000145-UVqkd7cL).
 */
export function noAgentMessage(active: ActiveAgent, detected: readonly AgentCandidate[], command?: string): string {
  if (active.kind === "none" && active.source === "not-runnable") {
    if (command !== undefined && isHeadlessOnly(command) && active.name === CHAT_AGENT && hasCopilotChat(detected)) {
      return `Catalyst: /${command} never runs in Copilot Chat, and the copilot command line is not on PATH — install it (npm install -g @github/copilot), or ${WHERE_TO_PICK}.`;
    }
    const found = detected.find((a) => a.id === active.name);
    const why = found ? whyNotRunnable(found) : "catalyst did not report it on this machine";
    return `Catalyst: the agent "${active.name}" cannot run catalyst's calls here (${why ?? "unknown"}) — ${WHERE_TO_PICK}.`;
  }
  return `Catalyst: no agent is selected — ${WHERE_TO_PICK}.`;
}
