import { catalystAgentId } from "./agent-detect.js";
import type { AgentBinding } from "./types.js";

/**
 * The one agent a host runs every agent command with (REQ-000139-UVqkd7cL;
 * vscode-AGENT-000002-UVqkd7cL, electron-AGENTWINDOW-000002-UVqkd7cL): the
 * person's pick, else the first project's configured agent, else none. The
 * title shows it, and nothing runs with another.
 */

/**
 * What the person picked: `undefined` (nothing yet: follow the projects),
 * `null` ("No agent"), or an agent's name.
 */
export type AgentPick = string | null | undefined;

/** The agent in effect and where it came from, or none. */
export type ActiveAgent =
  | { kind: "agent"; binding: AgentBinding; source: "picked" | "project" }
  | { kind: "none"; source: "picked" | "unconfigured" }
  /** The agent picked, or the first project's, cannot be run here (REQ-000141-UVqkd7cL): `name` says which. */
  | { kind: "none"; source: "not-runnable"; name: string };

/**
 * The active agent: an explicit pick wins (`null` meaning none); else the first
 * of `configured` (each project's binding, in order, `null` where a project
 * names none); else none. A picked name some project configures takes that
 * project's binding (its participant or command); any other picked name is a
 * plain chat participant of that name.
 */
export function resolveActiveAgent(
  pick: AgentPick,
  configured: readonly (AgentBinding | null)[],
  runnable?: readonly string[],
): ActiveAgent {
  // REQ-000141-UVqkd7cL: with `runnable` given, only an agent `catalyst agent run` can drive here is ever active.
  const canRun = (name: string) => runnable === undefined || runnable.includes(catalystAgentId(name));
  if (pick === null) return { kind: "none", source: "picked" };
  if (pick !== undefined) {
    if (!canRun(pick)) return { kind: "none", source: "not-runnable", name: pick };
    const binding = configured.find((b) => b?.name === pick) ?? { name: pick, binding: "chat-participant" };
    return { kind: "agent", binding, source: "picked" };
  }
  const first = configured.find((b): b is AgentBinding => b !== null);
  if (!first) return { kind: "none", source: "unconfigured" };
  if (!canRun(first.name)) return { kind: "none", source: "not-runnable", name: first.name };
  return { kind: "agent", binding: first, source: "project" };
}

/** The active agent's name, or `null` when there is none. */
export function activeAgentName(active: ActiveAgent): string | null {
  return active.kind === "agent" ? active.binding.name : null;
}

/**
 * The names to offer in the picker: `available` (agents installed here) and
 * `configured` (agents the projects name), each once, in that order, the
 * active one included even when neither lists it. "No agent" is the view's own
 * entry, never one of these.
 */
export function agentChoices(
  available: readonly string[],
  configured: readonly (AgentBinding | null)[],
  active: string | null,
): string[] {
  const names = [...available, ...configured.flatMap((b) => (b ? [b.name] : [])), ...(active ? [active] : [])];
  return [...new Set(names.filter((n) => n.length > 0))];
}

/**
 * The plain-text title for a host whose own title cannot draw an icon or italics: the active agent's name, or "no agent",
 * matching the drawn title, which has no "Catalyst" before the agent either (REQ-000140-UVqkd7cL).
 */
export function plainAgentTitle(active: string | null): string {
  return active ?? "no agent";
}

const MAX_AGENT_NAME = 64;
// An agent's id: letters, digits, '-', '_', '.' and '@' (a participant), nothing else.
const AGENT_NAME = /^@?[A-Za-z0-9][A-Za-z0-9_.-]*$/;

/**
 * A pick from a view, which is untrusted (B-02): `null` for "No agent", a name
 * only when it is one of `choices`, else `undefined` (dropped).
 */
export function parseAgentPick(value: unknown, choices: readonly string[]): string | null | undefined {
  if (value === null) return null;
  if (typeof value !== "string" || value.length === 0 || value.length > MAX_AGENT_NAME) return undefined;
  if (!AGENT_NAME.test(value)) return undefined;
  return choices.includes(value) ? value : undefined;
}
