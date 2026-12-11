import type { DetectedAgent } from "catalyst-core";
import * as vscode from "vscode";

interface ChatParticipantContribution {
  name: string;
  commands?: { name: string }[];
}

/** An extension's `contributes.chatParticipants`, as its package.json (untyped by VS Code) declares them. */
function chatParticipantsOf(ext: vscode.Extension<unknown>): ChatParticipantContribution[] | undefined {
  const manifest = ext.packageJSON as
    { contributes?: { chatParticipants?: ChatParticipantContribution[] } } | undefined;
  return manifest?.contributes?.chatParticipants;
}

/**
 * Both a chat participant's name and its declared slash commands are
 * static data in its own manifest (`contributes.chatParticipants[]` and
 * its nested `commands[]`) — readable via `vscode.extensions.all` with no
 * activation required. Run fresh on each resolution attempt (cheap — a
 * manifest read, not activation) rather than caching at extension
 * startup, so a newly installed/enabled extension is picked up without a
 * Catalyst reload.
 */
export function scanAvailableAgents(): DetectedAgent[] {
  return vscode.extensions.all.flatMap((ext): DetectedAgent[] => {
    const participants = chatParticipantsOf(ext);
    if (!participants) return [];
    return participants.map((p) => ({
      extensionId: ext.id,
      participant: `@${p.name}`,
      commands: (p.commands ?? []).map((c) => c.name),
      active: ext.isActive,
    }));
  });
}

/**
 * Drives the Chat view — used only by the first-time install (`offerAgentDrivenInstantiation`), whose BOOTSTRAP.md
 * prompt is no catalyst command `catalyst agent run` could carry. catalyst's own calls never come here: they run
 * headless (REQ-000141-UVqkd7cL, `agent-runner.ts`).
 *
 * Drives the Chat view; auth is entirely the target extension's problem. Fire-and-forget — there's no structured return value. */
export async function invokeChatParticipant(participant: string, slashCommand: string, args: string): Promise<void> {
  const query = [participant, slashCommand, args.trim()].filter((part) => part.length > 0).join(" ");
  await vscode.commands.executeCommand("workbench.action.chat.open", {
    query,
    isPartialQuery: false,
  });
}
