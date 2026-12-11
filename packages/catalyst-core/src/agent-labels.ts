/**
 * The agent selector's pure pieces (REQ-000141-UVqkd7cL): what an agent found is, and how it is labelled. No Node
 * import, so a browser bundle (the desktop app's renderer, catalyst-ui's `AgentSettings`) imports it through
 * `catalyst-core/agent-labels` without pulling in the package's Node-only modules.
 */

/** One agent found, by its catalyst id (`claude-code`, `copilot`, …). */
export interface AgentCandidate {
  /** The id `catalyst agent run --agent` takes. */
  id: string;
  /** The command line `catalyst agent run` starts for it; null when catalyst has no run adapter for it. */
  binary: string | null;
  /** `catalyst agent run` can drive it here: a run adapter exists and its command line is on PATH. */
  runnable: boolean;
  /** catalyst is wired into it on this machine (`catalyst agent install`). */
  installed: boolean;
  /** Where it was found: `system` (catalyst agent status), `vscode` (an installed VS Code extension). */
  foundIn: ("system" | "vscode")[];
}

/**
 * Why an agent cannot be picked, for the selector; null when it can. Plain text, no Markdown: VS Code's quick pick and
 * the desktop app's settings show it as written (BUG-000052-UVqkd7cL).
 */
export function whyNotRunnable(agent: AgentCandidate): string | null {
  if (agent.runnable) return null;
  if (agent.binary === null) return "no command line catalyst can run";
  return `${agent.binary} is not on PATH`;
}

/** Where an agent was found, for the selector. */
export function foundInLabel(agent: AgentCandidate): string {
  return agent.foundIn.map((f) => (f === "system" ? "this machine" : "VS Code")).join(", ");
}
