import { AGENT_PRESETS } from "./agent-bridge.js";

/**
 * The agents a host can offer in its selector (REQ-000141-UVqkd7cL; vscode-AGENT-000002-UVqkd7cL,
 * electron-AGENTWINDOW-000002-UVqkd7cL): what `catalyst agent status --json` reports on this machine, merged with the
 * chat agents installed in VS Code when the host is the extension. Only an agent `catalyst agent run` can drive here
 * can be picked: every call catalyst makes through an agent runs headless, never in an IDE's chat.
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
 * The agents catalyst has a run adapter for, with their command line: used only when catalyst is older than
 * REQ-000138-yCNjAMXO and reports no `runnable` (then `catalyst agent run` itself says when the CLI is missing).
 */
const ADAPTER_BINARIES: Readonly<Record<string, string>> = {
  "claude-code": "claude",
  copilot: "copilot",
  gemini: "gemini",
};

/** The VS Code preset names that are another name of a catalyst agent id. */
const PRESET_TO_AGENT: Readonly<Record<string, string>> = { claude: "claude-code" };

/** A catalyst agent id, as `catalyst agent status` names it: never an option or a path. */
const AGENT_ID = /^[A-Za-z0-9][A-Za-z0-9_.-]*$/;

/**
 * The agents of `catalyst agent status --json`, each with whether `catalyst agent run` can drive it; nothing when the
 * output is not that. A row without `runnable` (catalyst before REQ-000138-yCNjAMXO) is runnable only when catalyst
 * has a run adapter for it.
 */
export function parseAgentStatus(statusJson: string): AgentCandidate[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(statusJson);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  return parsed.flatMap((row: unknown): AgentCandidate[] => {
    if (typeof row !== "object" || row === null) return [];
    const r = row as Record<string, unknown>;
    if (typeof r.agent !== "string" || !AGENT_ID.test(r.agent)) return [];
    const reported = typeof r.runnable === "boolean";
    const binary =
      typeof r.binary === "string" ? r.binary : r.binary === null ? null : (ADAPTER_BINARIES[r.agent] ?? null);
    return [
      {
        id: r.agent,
        binary,
        runnable: reported ? (r.runnable as boolean) : r.agent in ADAPTER_BINARIES,
        installed: r.installed === true,
        foundIn: ["system"],
      },
    ];
  });
}

/**
 * Merges the agents catalyst reports with the chat agents installed in VS Code (their extension ids, matched through
 * `AGENT_PRESETS`): one entry per agent id, in catalyst's order, then the VS Code-only ones (not runnable: catalyst
 * reported nothing of them).
 */
export function detectAgents(
  system: readonly AgentCandidate[],
  vscodeExtensionIds: readonly string[] = [],
): AgentCandidate[] {
  const byId = new Map(system.map((a) => [a.id, { ...a, foundIn: [...a.foundIn] }]));
  const installed = new Set(vscodeExtensionIds.map((id) => id.toLowerCase()));
  for (const [name, preset] of Object.entries(AGENT_PRESETS)) {
    if (!installed.has(preset.extensionId.toLowerCase())) continue;
    const id = PRESET_TO_AGENT[name] ?? name;
    const known = byId.get(id);
    if (known) {
      if (!known.foundIn.includes("vscode")) known.foundIn.push("vscode");
    } else {
      byId.set(id, { id, binary: null, runnable: false, installed: false, foundIn: ["vscode"] });
    }
  }
  return [...byId.values()];
}

/** The catalyst agent id a name stands for: a VS Code preset's alias (`claude`) resolves to its agent (`claude-code`). */
export function catalystAgentId(name: string): string {
  return PRESET_TO_AGENT[name] ?? name;
}

/** The ids of the agents that can be picked: those `catalyst agent run` can drive here. */
export function runnableAgentIds(agents: readonly AgentCandidate[]): string[] {
  return agents.filter((a) => a.runnable).map((a) => a.id);
}

/** Why an agent cannot be picked, for the selector; null when it can. */
export function whyNotRunnable(agent: AgentCandidate): string | null {
  if (agent.runnable) return null;
  if (agent.binary === null) return "no command line catalyst can run";
  return `\`${agent.binary}\` is not on PATH`;
}

/** Where an agent was found, for the selector. */
export function foundInLabel(agent: AgentCandidate): string {
  return agent.foundIn.map((f) => (f === "system" ? "this machine" : "VS Code")).join(", ");
}

/**
 * How each agent's CLI starts an interactive session already given a first prompt: the words after its binary. The
 * first-time install (REQ-000141-UVqkd7cL) runs it in a terminal, since BOOTSTRAP.md needs the person for its judgment
 * calls and is no catalyst command `catalyst agent run` could carry. Only the agents catalyst has a run adapter for.
 */
const INTERACTIVE_PROMPT_ARGS: Readonly<Record<string, (prompt: string) => string[]>> = {
  "claude-code": (prompt) => [prompt],
  copilot: (prompt) => ["-i", prompt],
  gemini: (prompt) => ["-i", prompt],
};

/**
 * The argv (without the binary) that opens `agent`'s CLI interactively on `prompt`; null for an agent this does not
 * know how to start. Passed to the binary directly, never through a shell (B-01).
 */
export function interactiveAgentArgs(agent: string, prompt: string): string[] | null {
  const make = INTERACTIVE_PROMPT_ARGS[catalystAgentId(agent)] as ((prompt: string) => string[]) | undefined;
  return make ? make(prompt) : null;
}

/** The shape of a run event this module renders: `catalyst agent run --json`'s (`spec/run-event.schema.json`). */
type RenderableRunEvent =
  | { event: "start"; agent: string; command: string; arguments: string }
  | { event: "session"; model: string | null }
  | { event: "text"; text: string }
  | { event: "tool"; name: string | null; input: string }
  | { event: "tool_result"; name: string; ok: boolean }
  | {
      event: "end";
      ok: boolean;
      turns: number;
      cost_usd: number | null;
      denied: string[];
      result: string;
    };

/**
 * One run event as a line of a host's output channel (REQ-000141-UVqkd7cL): a headless run shows there what it does,
 * since no chat view shows it. `null` for an event that says nothing worth a line.
 */
export function renderRunEvent(event: RenderableRunEvent): string | null {
  switch (event.event) {
    case "start":
      return `▶ /${event.command}${event.arguments ? ` ${event.arguments}` : ""} with ${event.agent}`;
    case "session":
      return event.model ? `  model ${event.model}` : null;
    case "text":
      return event.text;
    case "tool":
      return `  ⚙ ${event.name ?? "tool"} ${event.input}`.trimEnd();
    case "tool_result":
      return event.ok ? null : `  ✗ ${event.name} failed`;
    case "end": {
      const cost = event.cost_usd === null ? "" : `, $${event.cost_usd.toFixed(4)}`;
      const denied = event.denied.length > 0 ? ` — denied: ${event.denied.join(", ")}` : "";
      const head = `${event.ok ? "✔ done" : "✘ failed"} (${event.turns} turn${event.turns === 1 ? "" : "s"}${cost})${denied}`;
      return event.ok || !event.result ? head : `${head}\n${event.result}`;
    }
  }
}
