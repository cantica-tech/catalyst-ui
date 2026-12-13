import type { AgentBinding } from "catalyst-core";
import {
  defaultChatAgent,
  interactiveAgentArgs,
  IGNORE_FILE,
  kernelSyncTarget,
  meetsRequiredKernelVersion,
  parseChatAgents,
  readDeployedKernelVersion,
} from "catalyst-core";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import * as vscode from "vscode";
import type { ActiveAgentState } from "./active-agent.js";
import {
  IGNORED_FOLDERS_SETTING,
  ONBOARDING_DISMISSED_PREFIX,
  SELECT_KERNEL_VERSION_COMMAND,
  SYNC_OFFER_DISMISSED_PREFIX,
} from "../constants.js";
import type { DeploymentTarget } from "./deployments.js";
import { openCopilotChat } from "./open-chat.js";
import { buildInstantiationPrompt, findSiblingFrameworkRepo } from "../framework-discovery.js";
import type { SyncOffer } from "../sync-offer.js";

/** Whether `folder`'s set-up entry was hidden ("Hide here", remembered per folder). */
export function installOfferHidden(context: vscode.ExtensionContext, folder: vscode.WorkspaceFolder): boolean {
  return context.workspaceState.get<boolean>(ONBOARDING_DISMISSED_PREFIX + folder.uri.fsPath) === true;
}

/**
 * A workspace folder with no `catalyst.toml` is an entry of the Instances
 * view rather than a notification (REQ-000069-UVqkd7cL); selecting it runs
 * this. A project already shared has its `catalyst.toml` committed, so a
 * clone of it is never here: its criterion, when missing on this machine,
 * is readied by `catalyst open` (`remote.ts`, REQ-000074-UVqkd7cL). What is
 * left is a first-time install (`offerAgentDrivenInstantiation`, which
 * needs a reasoning agent for BOOTSTRAP.md's judgment calls). Resolves
 * `true` when the folder's entry should go.
 */
export async function offerToInstall(
  context: vscode.ExtensionContext,
  folder: vscode.WorkspaceFolder,
  agent: ActiveAgentState,
): Promise<boolean> {
  const choice = await vscode.window.showQuickPick(
    [
      { label: "Set up catalyst…", action: "set-up" as const },
      {
        label: "Never offer here",
        detail: "Writes an empty .catalystignore: every catalyst host and agent leaves this folder alone.",
        action: "never" as const,
      },
      {
        label: "Not in this workspace",
        detail: "Adds the folder to catalyst.ignoredFolders, for you, in this workspace.",
        action: "workspace" as const,
      },
      { label: "Hide here", detail: "Removes this entry from the Instances view.", action: "hide" as const },
    ],
    { placeHolder: `No catalyst deployment found in "${folder.name}".` },
  );

  if (choice?.action === "hide") {
    await context.workspaceState.update(ONBOARDING_DISMISSED_PREFIX + folder.uri.fsPath, true);
    return true;
  }
  if (choice?.action === "never") {
    // The kernel's own opt-out (fw-STRUCTURE-000017): every catalyst host
    // and agent leaves this folder alone, for everyone (REQ-000015-UVqkd7cL).
    writeFileSync(
      join(folder.uri.fsPath, IGNORE_FILE),
      "# This directory is not governed by catalyst (an empty .catalystignore opts it out).\n",
    );
    void vscode.window.showInformationMessage(
      `Wrote ${IGNORE_FILE} in "${folder.name}": catalyst leaves it alone. Commit it to share that choice.`,
    );
    return true;
  }
  if (choice?.action === "workspace") {
    // Personal, this workspace only: catalyst.ignoredFolders.
    const config = vscode.workspace.getConfiguration("catalyst", folder.uri);
    const ignored = config.get<string[]>(IGNORED_FOLDERS_SETTING, []);
    await config.update(IGNORED_FOLDERS_SETTING, [...ignored, folder.uri.fsPath], vscode.ConfigurationTarget.Workspace);
    return true;
  }
  if (choice?.action !== "set-up") return false;

  const pick = await vscode.window.showQuickPick(
    [
      {
        label: "Load a specific kernel version in memory",
        detail:
          "Select a specific Catalyst kernel version to load into extension memory and activate a matching UI module.",
        action: "version" as const,
      },
      {
        label: "Create a brand new deployment",
        detail: "First-time instantiation — needs a reasoning agent to follow BOOTSTRAP.md.",
        action: "create" as const,
      },
    ],
    { placeHolder: `How should catalyst be set up for "${folder.name}"?` },
  );
  if (!pick) return false;

  if (pick.action === "version") {
    await vscode.commands.executeCommand(SELECT_KERNEL_VERSION_COMMAND);
  } else {
    await offerAgentDrivenInstantiation(folder, agent);
  }
  return false;
}

/**
 * A brand-new deployment still needs a reasoning agent: BOOTSTRAP.md's install procedure has judgment calls
 * (retrofit vs. greenfield, bootstrapping rules from existing code evidence) that are not mechanically scriptable, and
 * the person answers them. It is no catalyst command `catalyst agent run` could carry, so it runs the active agent's
 * own command line, interactively, in a terminal of the editor area (REQ-000141-UVqkd7cL) — Copilot alone gets the
 * prompt in VS Code's Copilot Chat (REQ-000145-UVqkd7cL):
 * the agent's binary started directly with the prompt as its argument (no shell, B-01), in the folder being set up.
 * With no runnable active agent, or one whose CLI it does not know how to start, the prompt is copied to the
 * clipboard instead, saying why.
 */
export async function offerAgentDrivenInstantiation(
  folder: vscode.WorkspaceFolder,
  agent: ActiveAgentState,
): Promise<void> {
  // Workspace Trust (REQ-000015-UVqkd7cL): installing changes the project.
  if (!vscode.workspace.isTrusted) {
    void vscode.window.showWarningMessage(
      "catalyst is set up only in a trusted workspace — trust this workspace first.",
    );
    return;
  }
  const frameworkPath =
    findSiblingFrameworkRepo(folder.uri.fsPath) ??
    vscode.workspace.getConfiguration("catalyst").get<string>("frameworkPath");

  if (!frameworkPath) {
    const pick = await vscode.window.showWarningMessage(
      "Couldn't find the catalyst framework repo. Set catalyst.frameworkPath in Settings, or clone it as a sibling of this project.",
      "Open Settings",
    );
    if (pick === "Open Settings") {
      void vscode.commands.executeCommand("workbench.action.openSettings", "catalyst.frameworkPath");
    }
    return;
  }

  const instruction = buildInstantiationPrompt(frameworkPath, folder.uri.fsPath);
  const cli = await agent.interactive();
  if ("chat" in cli) {
    try {
      await openCopilotChat(instruction);
    } catch {
      await vscode.env.clipboard.writeText(instruction);
      void vscode.window.showInformationMessage(
        "Catalyst: Copilot Chat could not be opened. The set-up prompt is copied to the clipboard instead: paste it into your agent.",
      );
    }
    return;
  }
  const args = "refused" in cli ? null : interactiveAgentArgs(cli.id, instruction);
  if ("refused" in cli || args === null) {
    await vscode.env.clipboard.writeText(instruction);
    const why =
      "refused" in cli ? cli.refused : `Catalyst: no way to start ${cli.id}'s command line on a prompt is known.`;
    void vscode.window.showInformationMessage(
      `${why} The set-up prompt is copied to the clipboard instead: paste it into your agent.`,
    );
    return;
  }

  const terminal = vscode.window.createTerminal({
    name: `catalyst set-up: ${folder.name} (${cli.id})`,
    shellPath: cli.binary,
    shellArgs: args,
    cwd: folder.uri.fsPath,
    iconPath: new vscode.ThemeIcon("sparkle"),
    location: vscode.TerminalLocation.Editor,
  });
  terminal.show();
}

/** The chat-agent binding to target for a project root: its first configured `chatAgents` entry, or the zero-config default derived from the plain `agent` field. */
export function resolveChatAgentDef(projectRoot: string): AgentBinding | null {
  const chatAgents = parseChatAgents(projectRoot);
  return chatAgents[0] ?? defaultChatAgent(projectRoot);
}

/**
 * A resolved deployment behind the highest catalyst kernel version
 * this extension build has been verified against gets an actionable
 * offer, drawn as a modal of the Instances view listing the versions to
 * pick (REQ-000139-UVqkd7cL): nothing runs until the
 * user explicitly presses "Upgrade" — `/sync-framework` mutates real
 * deployment files, so this must never fire silently. The dismiss key
 * includes the target version, so a future bump of
 * `VERIFIED_KERNEL_VERSION` (catalyst-core `kernel-version.ts`) re-prompts even if an earlier
 * offer was dismissed.
 *
 * One notification path covers both thresholds on the same scale —
 * never two separate popups for what's really one situation. Below
 * `REQUIRED_KERNEL_VERSION` (`catalyst-core`'s declared floor, a
 * version specifier the same way a `uv.lock`'s `requires-python` states
 * one) the wording says so explicitly, since parsing may actually be
 * wrong, not just missing newer sections; between the required floor
 * and the verified version the wording stays the softer
 * "supports syncing to" — a deployment there parses correctly today,
 * syncing just gets it the newer entity types.
 */
export interface PendingSync extends SyncOffer {
  path: string;
  dismissKey: string;
}

/** `target`'s sync offer, when it is behind and has not dismissed this version (B-08: never a downgrade). */
export function pendingSyncFor(
  context: vscode.ExtensionContext,
  target: DeploymentTarget,
  corpusRoot: string,
): PendingSync | undefined {
  const deployed = readDeployedKernelVersion(corpusRoot);
  const syncTarget = kernelSyncTarget(deployed);
  if (!deployed || !syncTarget) return undefined;
  const dismissKey = `${SYNC_OFFER_DISMISSED_PREFIX}${target.path}:${syncTarget}`;
  if (context.workspaceState.get<boolean>(dismissKey)) return undefined;
  return {
    name: target.name,
    path: target.path,
    deployed,
    target: syncTarget,
    belowRequired: !meetsRequiredKernelVersion(deployed),
    dismissKey,
  };
}
