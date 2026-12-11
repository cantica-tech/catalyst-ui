import type { ActiveAgent, AgentBinding, AgentPick } from "catalyst-core";
import { activeAgentName, agentChoices, resolveActiveAgent } from "catalyst-core";
import * as vscode from "vscode";

import { ACTIVE_AGENT_KEY, installedPresetAgents, NO_ACTIVE_AGENT_MESSAGE, readAgentPick } from "../agent-state.js";
import { resolveChatAgentDef } from "./onboarding.js";

/**
 * The window's one active agent (REQ-000139-UVqkd7cL, vscode-AGENT-000002-UVqkd7cL): the person's pick, remembered
 * per workspace, else the agent of the first deployment whose `catalyst.toml` names one, else none. Every agent
 * command of the extension takes its agent from here, so the agent the title shows is the agent that runs.
 */
export class ActiveAgentState implements vscode.Disposable {
  private readonly changed = new vscode.EventEmitter<void>();
  /** Fires when the pick, or the deployments it follows, change. */
  readonly onDidChange = this.changed.event;

  /**
   * @param memento where the pick is kept (the workspace's state).
   * @param projectRoots the deployments' project roots, in the order the tree shows them.
   */
  constructor(
    private readonly memento: vscode.Memento,
    private readonly projectRoots: () => string[],
  ) {}

  /** The pick as stored: undefined (follow the deployments), null (No agent) or a name. */
  get pick(): AgentPick {
    return readAgentPick(this.memento.get(ACTIVE_AGENT_KEY));
  }

  /** Each deployment's configured agent, in order, null where one names none. */
  private configured(): (AgentBinding | null)[] {
    return this.projectRoots().map((root) => resolveChatAgentDef(root));
  }

  /** The agent in effect now. */
  current(): ActiveAgent {
    return resolveActiveAgent(this.pick, this.configured());
  }

  /** Its name, or null for none. */
  name(): string | null {
    return activeAgentName(this.current());
  }

  /** The agents the title's picker offers: the installed preset chat agents and the deployments' own. */
  choices(): string[] {
    const installed = installedPresetAgents(vscode.extensions.all.map((ext) => ext.id));
    return agentChoices(installed, this.configured(), this.name());
  }

  /** Keep the person's pick (null: No agent). */
  async setPick(pick: string | null): Promise<void> {
    await this.memento.update(ACTIVE_AGENT_KEY, { pick });
    this.changed.fire();
  }

  /** The deployments changed: the agent they give may have too. */
  refresh(): void {
    this.changed.fire();
  }

  /** The binding to run with, or undefined after telling the person there is none. */
  require(): AgentBinding | undefined {
    const active = this.current();
    if (active.kind === "agent") return active.binding;
    void vscode.window.showErrorMessage(NO_ACTIVE_AGENT_MESSAGE);
    return undefined;
  }

  dispose(): void {
    this.changed.dispose();
  }
}
