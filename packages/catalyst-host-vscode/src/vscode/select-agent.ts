import { foundInLabel, whyNotRunnable } from "catalyst-core";
import * as vscode from "vscode";

import { agentItemDescription } from "../agent-state.js";
import { callRoute, usableAgentIds } from "../copilot-chat.js";
import type { ActiveAgentState } from "./active-agent.js";

/** A quick-pick item: an agent id, or null for No agent; `why` set when it cannot be picked. */
interface AgentItem extends vscode.QuickPickItem {
  agent: string | null;
  why: string | null;
}

/**
 * **Catalyst: Select Agent** (REQ-000141-UVqkd7cL, vscode-AGENT-000002-UVqkd7cL): the agents detected — on this
 * machine by `catalyst agent status --json`, in VS Code by its installed chat extensions — read again, each with where
 * it was found and its command line (Copilot: VS Code's Copilot Chat, when installed, REQ-000145-UVqkd7cL); one that
 * cannot be used here is listed with why, and picking it only says so. A pick is written to the `catalyst.agent` setting, which the title follows.
 */
export async function pickAgentInQuickPick(state: ActiveAgentState): Promise<void> {
  await state.detect();
  const active = state.name();
  const detected = state.detected();
  const ids = new Set(usableAgentIds(detected));
  const usable = detected.filter((a) => ids.has(a.id));
  const others = detected.filter((a) => !ids.has(a.id));
  const item = (id: string, binary: string | null, where: string, why: string | null): AgentItem => ({
    label: `${id === active ? "$(check) " : ""}${id}`,
    description:
      callRoute(id, "", detected) === "chat"
        ? "$(comment-discussion) Copilot Chat in VS Code; upgrades from its command line"
        : agentItemDescription(binary, where),
    detail: why ? `Cannot run catalyst's calls here: ${why}` : undefined,
    agent: id,
    why,
  });
  const items: (AgentItem | (vscode.QuickPickItem & { kind: vscode.QuickPickItemKind }))[] = [
    ...usable.map((a) => item(a.id, a.binary, foundInLabel(a), null)),
    { label: "", kind: vscode.QuickPickItemKind.Separator },
    { label: `${active === null ? "$(check) " : ""}No agent`, agent: null, why: null },
    ...(others.length > 0
      ? [
          { label: "Detected, not runnable here", kind: vscode.QuickPickItemKind.Separator },
          ...others.map((a) => item(a.id, a.binary, foundInLabel(a), whyNotRunnable(a))),
        ]
      : []),
  ];
  const picked = (await vscode.window.showQuickPick(items, {
    title: "Catalyst: the agent every catalyst call runs with",
    placeHolder: active ? `Active: ${active}` : "No agent is active",
    matchOnDescription: true,
  })) as AgentItem | undefined;
  if (!picked || !("agent" in picked)) return;
  if (picked.why) {
    void vscode.window.showWarningMessage(
      `Catalyst: "${picked.agent ?? ""}" cannot run catalyst's calls here: ${picked.why}.`,
    );
    return;
  }
  await state.setPick(picked.agent);
}
