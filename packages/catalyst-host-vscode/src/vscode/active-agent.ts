import type { ActiveAgent, AgentBinding, AgentCandidate, AgentPick } from "catalyst-core";
import {
  activeAgentName,
  catalystAgentId,
  detectAgents,
  parseAgentStatus,
  resolveActiveAgent,
  runAction,
  runnableAgentIds,
} from "catalyst-core";
import { homedir } from "node:os";
import * as vscode from "vscode";

import {
  AGENT_SETTING,
  agentSettingValue,
  noAgentMessage,
  readAgentSetting,
  SELECT_AGENT_COMMAND,
} from "../agent-state.js";
import { resolveChatAgentDef } from "./onboarding.js";

/**
 * The window's one active agent (REQ-000139-UVqkd7cL, REQ-000141-UVqkd7cL, vscode-AGENT-000002-UVqkd7cL): the pick in
 * the `catalyst.agent` setting, else the agent of the first deployment whose `catalyst.toml` names one, else none —
 * and only ever an agent `catalyst agent run` can drive on this machine. Every agent call of the extension takes its
 * agent from here and runs it headless, so the agent the title shows is the agent that runs.
 */
export class ActiveAgentState implements vscode.Disposable {
  private readonly changed = new vscode.EventEmitter<void>();
  /** Fires when the pick, the agents detected, or the deployments it follows, change. */
  readonly onDidChange = this.changed.event;
  private system: AgentCandidate[] = [];
  private reading: Promise<void> | undefined;
  private readonly subscriptions: vscode.Disposable[];

  /** @param projectRoots the deployments' project roots, in the order the tree shows them. */
  constructor(private readonly projectRoots: () => string[]) {
    this.subscriptions = [
      vscode.workspace.onDidChangeConfiguration((e) => {
        if (e.affectsConfiguration(`catalyst.${AGENT_SETTING}`)) this.changed.fire();
      }),
      vscode.extensions.onDidChange(() => {
        this.changed.fire();
      }),
    ];
    void this.detect();
  }

  /**
   * Reads, again, the agents `catalyst agent status --json` reports on this machine; the VS Code ones are read live.
   * Resolves once they are known.
   */
  detect(): Promise<void> {
    this.reading = runAction(homedir(), ["agent", "status", "--json"]).then((r) => {
      this.system = r.ok ? parseAgentStatus(r.output) : [];
      this.changed.fire();
    });
    return this.reading;
  }

  /** Resolves once the agents on this machine are read (BUG-000054-UVqkd7cL: nothing shows "no agent" before). */
  ready(): Promise<void> {
    return this.reading ?? Promise.resolve();
  }

  /** The agents detected: catalyst's on this machine, merged with the chat agents installed in VS Code. */
  detected(): AgentCandidate[] {
    return detectAgents(
      this.system,
      vscode.extensions.all.map((ext) => ext.id),
    );
  }

  /** The pick as the setting holds it: undefined (follow the deployments), null (No agent) or a name. */
  get pick(): AgentPick {
    return readAgentSetting(vscode.workspace.getConfiguration("catalyst").get<string>(AGENT_SETTING));
  }

  /** Each deployment's configured agent, in order, null where one names none. */
  private configured(): (AgentBinding | null)[] {
    return this.projectRoots().map((root) => resolveChatAgentDef(root));
  }

  /** The agent in effect now: a runnable one, or none. */
  current(): ActiveAgent {
    return resolveActiveAgent(this.pick, this.configured(), runnableAgentIds(this.detected()));
  }

  /** Its name, or null for none. */
  name(): string | null {
    return activeAgentName(this.current());
  }

  /** The agents the title's picker offers: those `catalyst agent run` can drive here. */
  choices(): string[] {
    return runnableAgentIds(this.detected());
  }

  /** Keep the person's pick (null: No agent) in the user's settings; the title follows. */
  async setPick(pick: string | null): Promise<void> {
    await vscode.workspace
      .getConfiguration("catalyst")
      .update(AGENT_SETTING, agentSettingValue(pick), vscode.ConfigurationTarget.Global);
    this.changed.fire();
  }

  /** The deployments changed: the agent they give may have too. */
  refresh(): void {
    this.changed.fire();
  }

  /** The agent id to run with, after detection; undefined after telling the person why there is none. */
  async require(): Promise<string | undefined> {
    await this.reading;
    const active = this.current();
    if (active.kind === "agent") return catalystAgentId(active.binding.name);
    void vscode.window.showErrorMessage(noAgentMessage(active, this.detected()), "Select Agent").then((choice) => {
      if (choice) void vscode.commands.executeCommand(SELECT_AGENT_COMMAND);
    });
    return undefined;
  }

  /**
   * The active agent's id and command line, after detection, for a run in a terminal (the first-time install); with
   * none, or no command line known for it, the message saying why. Shows nothing itself.
   */
  async cli(): Promise<{ id: string; binary: string } | { refused: string }> {
    await this.reading;
    const active = this.current();
    if (active.kind !== "agent") return { refused: noAgentMessage(active, this.detected()) };
    const id = catalystAgentId(active.binding.name);
    const binary = this.detected().find((a) => a.id === id)?.binary;
    return binary
      ? { id, binary }
      : { refused: noAgentMessage({ kind: "none", source: "not-runnable", name: id }, this.detected()) };
  }

  dispose(): void {
    for (const s of this.subscriptions) s.dispose();
    this.changed.dispose();
  }
}
