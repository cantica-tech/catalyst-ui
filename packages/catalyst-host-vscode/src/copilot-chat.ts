import type { AgentCandidate, AgentRun, RunEnd, RunEvent } from "catalyst-core";
import { runnableAgentIds } from "catalyst-core";

/**
 * Copilot's calls inside VS Code (REQ-000145-UVqkd7cL, vscode-AGENT-000002-UVqkd7cL): the extension sends them to VS
 * Code's own Copilot Chat, in agent mode, so neither the `copilot` command line nor its sign-in is needed. Every other
 * agent, and every upgrade whatever the agent, runs headless (`catalyst agent run`). Pure, so it is tested without VS
 * Code; `vscode/open-chat.ts` opens the chat.
 */

/** The one agent whose calls go to VS Code's chat. */
export const CHAT_AGENT = "copilot";

/** Commands that run from an agent's command line only: a migration needs a certain end, which a chat never gives. */
const HEADLESS_COMMANDS: ReadonlySet<string> = new Set(["sync-framework"]);

/** Where one call runs. */
export type CallRoute = "chat" | "headless";

/** A command's name without its leading slash. */
function bareName(command: string): string {
  return command.replace(/^\//, "");
}

/** Whether `command` must run from a command line, whatever the active agent. */
export function isHeadlessOnly(command: string): boolean {
  return HEADLESS_COMMANDS.has(bareName(command));
}

/** Whether Copilot Chat is installed in this VS Code, from the agents detected. */
export function hasCopilotChat(detected: readonly AgentCandidate[]): boolean {
  return detected.some((a) => a.id === CHAT_AGENT && a.foundIn.includes("vscode"));
}

/**
 * Where `agent` runs `command`: Copilot in VS Code's chat when Copilot Chat is installed, all else from its command
 * line.
 */
export function callRoute(agent: string, command: string, detected: readonly AgentCandidate[]): CallRoute {
  return agent === CHAT_AGENT && hasCopilotChat(detected) && !isHeadlessOnly(command) ? "chat" : "headless";
}

/** The agents that can be picked in VS Code: the runnable ones, and Copilot when Copilot Chat is installed. */
export function usableAgentIds(detected: readonly AgentCandidate[]): string[] {
  const runnable = new Set(runnableAgentIds(detected));
  const chat = hasCopilotChat(detected);
  return detected.filter((a) => runnable.has(a.id) || (chat && a.id === CHAT_AGENT)).map((a) => a.id);
}

/**
 * What Copilot Chat is asked: the command's own procedure, as `catalyst agent run` gives it to a command line, read
 * from catalyst by the agent itself, in the project named (a window may hold several).
 *
 * @param catalyst catalyst's argv on this machine (catalyst-core's `catalystCommand`).
 */
export function chatPrompt(catalyst: readonly string[], project: string, command: string, args: string): string {
  const name = bareName(command);
  const given = args.trim();
  const cli = catalyst.map((word) => (/\s/.test(word) ? `"${word}"` : word)).join(" ");
  return [
    `Run the catalyst command /${name}${given ? ` ${given}` : ""} in the project ${project}.`,
    `First run \`${cli} spec ${name}\` in that folder, then follow the procedure it prints${given ? ", with the arguments above" : ""}.`,
    "Run every catalyst command from that folder.",
  ].join("\n");
}

/** What is said of a call sent to the chat: catalyst does not see how it ends. */
export function sentToChatMessage(command: string, args: string): string {
  const given = args.trim();
  return `/${bareName(command)}${given ? ` ${given}` : ""} was sent to Copilot Chat: follow it there. catalyst does not see how it ends.`;
}

/**
 * A call sent to the chat, as a run for the Studio's console: it ends once the chat has the prompt, its result saying
 * the work goes on there. It cannot be cancelled from here: the chat has its own stop button.
 */
export function chatRun(
  open: (prompt: string) => Promise<void>,
  prompt: string,
  command: string,
  args: string,
  onEvent: (event: RunEvent) => void,
): AgentRun {
  onEvent({ event: "start", agent: CHAT_AGENT, command: bareName(command), arguments: args });
  const end = (ok: boolean, result: string): RunEnd => {
    const event: RunEnd = {
      event: "end",
      ok,
      turns: 0,
      usage: { input: 0, output: 0, cache_read: 0, cache_write: 0 },
      cost_usd: null,
      duration_ms: null,
      denied: [],
      result,
    };
    onEvent(event);
    return event;
  };
  const done = open(prompt).then(
    () => {
      const sent = sentToChatMessage(command, args);
      onEvent({ event: "text", text: sent });
      return end(true, sent);
    },
    (err: unknown) => end(false, `Copilot Chat could not be opened: ${String(err)}`),
  );
  return { cancel: () => undefined, done };
}
