import * as vscode from "vscode";

/** VS Code's command that opens its Chat view on a prompt. */
const OPEN_CHAT_COMMAND = "workbench.action.chat.open";

/**
 * Opens VS Code's Copilot Chat in agent mode and submits `prompt` (REQ-000145-UVqkd7cL). The one place the extension
 * opens a chat: only Copilot's calls come here, never an upgrade (`callRoute`). Rejects when VS Code has no chat.
 */
export async function openCopilotChat(prompt: string): Promise<void> {
  await vscode.commands.executeCommand(OPEN_CHAT_COMMAND, { mode: "agent", query: prompt, isPartialQuery: false });
}
