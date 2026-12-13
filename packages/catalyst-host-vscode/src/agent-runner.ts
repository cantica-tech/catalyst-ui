import { renderRunEvent, type AgentRun, type RunEnd, type RunEvent } from "catalyst-core";

import { sentToChatMessage, type CallRoute } from "./copilot-chat.js";

/**
 * Every agent call of the extension (REQ-000141-UVqkd7cL, REQ-000145-UVqkd7cL, vscode-AGENT-000002-UVqkd7cL): a node's
 * command, the command picker, `/share` and the upgrade's `/sync-framework <version>` run as `catalyst agent run --json
 * --agent <active> <command> <args>` in the project's root — but Copilot's, which go to VS Code's Copilot Chat. A
 * migration runs from the agent's command line only, Copilot's too. Pure but for its dependencies, so it is tested
 * without VS Code.
 */
export interface AgentCallDeps {
  /** The active agent's id for `command`, after telling the person when none can run it. */
  agent: (command: string) => Promise<string | undefined>;
  /** Where that agent runs `command`: VS Code's Copilot Chat, or its command line. */
  route: (agent: string, command: string) => CallRoute;
  /** Sends `/command args` in `project` to Copilot Chat; rejects when the chat cannot be opened. */
  chat: (project: string, command: string, args: string) => Promise<void>;
  /** Whether the workspace is trusted: an agent changes the project, so an untrusted one runs nothing. */
  trusted: () => boolean;
  /** Starts `catalyst agent run` (catalyst-core's `startAgentRun`). */
  start: (
    project: string,
    command: string,
    args: string,
    onEvent: (event: RunEvent) => void,
    agent: string,
  ) => AgentRun;
  /** Shows a run in progress, cancellable; resolves when `work` does. */
  progress: <T>(title: string, work: (onCancel: (cancel: () => void) => void) => Promise<T>) => Promise<T>;
  /** A line of the Catalyst output channel. */
  log: (line: string) => void;
  /** Tells the person how the run ended. */
  notify: (level: "info" | "error", message: string) => void;
}

/** What a call refused in an untrusted workspace says. */
export const UNTRUSTED_MESSAGE = (command: string) =>
  `catalyst runs /${command} only in a trusted workspace — trust this workspace first.`;

/**
 * Runs `/command args` with the active agent in `project`, its events written to the output channel; resolves with
 * the run's end, or undefined when nothing ran (no agent, untrusted workspace) or the call went to Copilot Chat, whose
 * end catalyst does not see.
 */
export async function runAgentCall(
  deps: AgentCallDeps,
  project: string,
  command: string,
  args: string,
): Promise<RunEnd | undefined> {
  const name = command.replace(/^\//, "");
  if (!deps.trusted()) {
    deps.notify("error", UNTRUSTED_MESSAGE(name));
    return undefined;
  }
  const agent = await deps.agent(name);
  if (agent === undefined) return undefined;
  const shown = `/${name}${args.trim() ? ` ${args.trim()}` : ""}`;
  if (deps.route(agent, name) === "chat") {
    try {
      await deps.chat(project, name, args);
      deps.log(`${sentToChatMessage(name, args)}  (${project})`);
    } catch (err) {
      deps.log(`Copilot Chat could not be opened: ${String(err)}`);
      deps.notify("error", `Catalyst: ${shown} was not sent: Copilot Chat could not be opened.`);
    }
    return undefined;
  }
  deps.log(`catalyst agent run --agent ${agent} ${name}${args.trim() ? ` ${args.trim()}` : ""}  (${project})`);
  const end = await deps.progress(`Catalyst: ${shown} with ${agent}…`, (onCancel) => {
    const run = deps.start(
      project,
      name,
      args,
      (event) => {
        const line = renderRunEvent(event);
        if (line !== null) deps.log(line);
      },
      agent,
    );
    onCancel(() => {
      run.cancel();
    });
    return run.done;
  });
  if (end.ok) deps.notify("info", `Catalyst: ${shown} with ${agent} is done — see the Catalyst output.`);
  else deps.notify("error", `Catalyst: ${shown} with ${agent} failed — see the Catalyst output.`);
  return end;
}
