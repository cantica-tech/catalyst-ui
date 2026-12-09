import {
  actionsFor,
  menuEntries,
  type MenuInput,
  type MenuNode,
  type MenuSigner,
  type ShownAction,
} from "catalyst-app-model";
import {
  ActionError,
  actionArgs,
  describeAction,
  previewArgs,
  readArgs,
  type ActionResult,
  type ChainModel,
  type MenuEntry,
} from "catalyst-core";
import * as vscode from "vscode";

import { refusalReason } from "../bug-status.js";
import { commandsOf, menuNodeOf, signerOf } from "../menu-node.js";
import type { InspectorTreeItem } from "./inspector.js";

/** What the Catalyst Actions… command needs from the extension. */
export interface NodeActionDeps {
  getModel(corpusRoot: string): ChainModel | undefined;
  getProjectRoot(corpusRoot: string): string | undefined;
  roleCheck(projectRoot: string): string | undefined;
  run(projectRoot: string, args: string[]): Promise<ActionResult>;
  showDetail(corpusRoot: string, id: string): void;
  /** View Markdown: the item's markdown in a read-only tab (REQ-000135-UVqkd7cL). */
  viewMarkdown(corpusRoot: string, id: string): void;
  runAgent(projectRoot: string, command: string, args: string): Promise<void>;
  refresh(corpusRoot: string): void;
  log(line: string): void;
}

const GROUP_LABELS: Record<string, string> = {
  "1_open": "Open and read",
  "2_create": "Create",
  "3_change": "Change",
  "4_decide": "Decide",
  "5_share": "Share",
  "6_framework": "Framework",
  "9_read": "More to read",
};

/**
 * Catalyst Actions… (vscode-INSPECTOR-000004-UVqkd7cL): the node's catalyst calls in a quick pick, each read run at
 * once, each action asked for, previewed (or its exact command shown) and run on the person's yes, through the
 * host's allow-lists (studio-SHELL-000016). Who signs and the deployment's commands are read from catalyst, once per
 * deployment until the tree is refreshed.
 */
export class NodeActions {
  private readonly signers = new Map<string, Promise<MenuSigner | undefined>>();
  private readonly commands = new Map<string, Promise<{ name: string; aliases: string[] }[]>>();

  constructor(private readonly deps: NodeActionDeps) {}

  /** Forget what was read of a deployment (or of all): who signs may have changed, a module may have moved. */
  forget(corpusRoot?: string): void {
    if (corpusRoot) {
      this.signers.delete(corpusRoot);
      this.commands.delete(corpusRoot);
    } else {
      this.signers.clear();
      this.commands.clear();
    }
  }

  private signer(corpusRoot: string, projectRoot: string): Promise<MenuSigner | undefined> {
    let found = this.signers.get(corpusRoot);
    if (!found) {
      found = this.deps.run(projectRoot, ["identity", "whoami", "--json"]).then(signerOf);
      this.signers.set(corpusRoot, found);
    }
    return found;
  }

  private commandsOf(corpusRoot: string, projectRoot: string): Promise<{ name: string; aliases: string[] }[]> {
    let found = this.commands.get(corpusRoot);
    if (!found) {
      found = this.deps.run(projectRoot, ["spec", "--json"]).then(commandsOf);
      this.commands.set(corpusRoot, found);
    }
    return found;
  }

  /** A node's actions, decided for the signer: undefined when it is no deployment's node, or its deployment is closed. */
  private async shownFor(
    element: unknown,
  ): Promise<{ corpusRoot: string; projectRoot: string; shown: ShownAction[]; signer?: MenuSigner } | undefined> {
    const target = element ? menuNodeOf(element as InspectorTreeItem) : undefined;
    return target ? this.decided(target.corpusRoot, target.node) : undefined;
  }

  /** A menu node's actions in a deployment, decided for the signer; undefined when the deployment is not open. */
  private async decided(
    corpusRoot: string,
    node: MenuNode,
  ): Promise<{ corpusRoot: string; projectRoot: string; shown: ShownAction[]; signer?: MenuSigner } | undefined> {
    const model = this.deps.getModel(corpusRoot);
    const projectRoot = this.deps.getProjectRoot(corpusRoot);
    if (!model || !projectRoot) return undefined;
    const [signer, commands] = await Promise.all([
      this.signer(corpusRoot, projectRoot),
      this.commandsOf(corpusRoot, projectRoot),
    ]);
    const shown = actionsFor(
      node,
      { model, trusted: vscode.workspace.isTrusted, commands, roleCheck: this.deps.roleCheck(projectRoot) },
      signer,
    );
    return { corpusRoot, projectRoot, shown, signer };
  }

  /**
   * One of a node's actions, picked and run (REQ-000136-UVqkd7cL): the detail panel's Move to… and Close it…, Needs
   * you's Publish my changes…. Only the actions `keep` keeps are offered, each decided for the signer as in the
   * context menu; a refused one says why, an untrusted workspace says it offers none.
   */
  async pick(corpusRoot: string, node: MenuNode, keep: (a: ShownAction) => boolean, title: string): Promise<void> {
    const found = await this.decided(corpusRoot, node);
    if (!found) {
      void vscode.window.showWarningMessage("Catalyst: this deployment is not open.");
      return;
    }
    const offered = found.shown.filter(keep);
    if (!offered.length) {
      void vscode.window.showInformationMessage(
        vscode.workspace.isTrusted
          ? `Catalyst: ${title}: nothing to offer here.`
          : `Catalyst: ${title}: the workspace is not trusted, so catalyst changes nothing from it. Trust the workspace first.`,
      );
      return;
    }
    const action =
      offered.length === 1
        ? offered[0]
        : (
            await vscode.window.showQuickPick(
              offered.map((a) => ({
                label: a.label,
                description: a.state === "denied" ? `not allowed: ${a.reason ?? "refused"}` : a.detail,
                action: a,
              })),
              { title: `Catalyst: ${title}` },
            )
          )?.action;
    if (!action) return;
    if (action.state === "denied") {
      void vscode.window.showWarningMessage(`Catalyst: ${action.label}: ${action.reason ?? "not allowed"}.`);
      return;
    }
    await this.perform(action, found.corpusRoot, found.projectRoot);
  }

  /** The entries of catalyst's own context menu for a node (REQ-000125-UVqkd7cL). */
  async menuFor(element: unknown): Promise<MenuEntry[]> {
    return menuEntries((await this.shownFor(element))?.shown ?? []);
  }

  /** Run the entry chosen in a node's menu: a refused one says why, anything else is asked and run as ever. */
  async choose(element: unknown, key: string): Promise<void> {
    const found = await this.shownFor(element);
    const action = found?.shown.find((a) => a.id === key);
    if (!found || !action) return;
    if (action.state === "denied") {
      void vscode.window.showWarningMessage(`Catalyst: ${action.label}: ${action.reason ?? "not allowed"}.`);
      return;
    }
    await this.perform(action, found.corpusRoot, found.projectRoot);
  }

  async open(element: unknown): Promise<void> {
    const target = element ? menuNodeOf(element as InspectorTreeItem) : undefined;
    if (!target) {
      void vscode.window.showInformationMessage("Catalyst: right-click a node of the Instances view.");
      return;
    }
    const model = this.deps.getModel(target.corpusRoot);
    const projectRoot = this.deps.getProjectRoot(target.corpusRoot);
    if (!model || !projectRoot) {
      void vscode.window.showWarningMessage("Catalyst: this deployment is not open.");
      return;
    }
    const [signer, commands] = await Promise.all([
      this.signer(target.corpusRoot, projectRoot),
      this.commandsOf(target.corpusRoot, projectRoot),
    ]);
    const shown = actionsFor(
      target.node,
      { model, trusted: vscode.workspace.isTrusted, commands, roleCheck: this.deps.roleCheck(projectRoot) },
      signer,
    );
    if (shown.length === 0) {
      void vscode.window.showInformationMessage("Catalyst: no catalyst action on this node yet.");
      return;
    }
    type Pick = vscode.QuickPickItem & { action?: ShownAction };
    const items: Pick[] = [];
    let group = "";
    for (const action of shown) {
      if (action.group !== group) {
        group = action.group;
        items.push({ label: GROUP_LABELS[group] ?? group, kind: vscode.QuickPickItemKind.Separator });
      }
      items.push({
        label: action.state === "denied" ? `$(circle-slash) ${action.label}` : action.label,
        description: action.state === "denied" ? "not allowed" : action.detail,
        detail: action.reason,
        action,
      });
    }
    const picked = await vscode.window.showQuickPick(items, {
      title: "Catalyst Actions",
      placeHolder: signer ? `Signing as ${signer.username ?? signer.name ?? "?"}` : "catalyst decides who may act",
      matchOnDescription: true,
    });
    const action = picked?.action;
    if (!action) return;
    if (action.state === "denied") {
      void vscode.window.showWarningMessage(`Catalyst: ${action.label}: ${action.reason ?? "not allowed"}.`);
      return;
    }
    await this.perform(action, target.corpusRoot, projectRoot);
  }

  private async perform(action: ShownAction, corpusRoot: string, projectRoot: string): Promise<void> {
    const run = action.run;
    if (run.kind === "open") {
      this.deps.showDetail(corpusRoot, run.id);
      return;
    }
    if (run.kind === "markdown") {
      this.deps.viewMarkdown(corpusRoot, run.id);
      return;
    }
    if (run.kind === "agent") {
      const args = await vscode.window.showInputBox({
        title: `/${run.command}`,
        prompt: "Its arguments, as typed after the slash command (empty for none)",
        ignoreFocusOut: true,
      });
      if (args === undefined) return;
      await this.deps.runAgent(projectRoot, run.command, args.trim());
      return;
    }
    if (run.kind === "read") {
      let args: string[];
      try {
        args = readArgs(run.read);
      } catch (err) {
        void vscode.window.showWarningMessage(`Catalyst: ${err instanceof Error ? err.message : String(err)}.`);
        return;
      }
      const result = await vscode.window.withProgress(
        { location: vscode.ProgressLocation.Window, title: `catalyst ${args.join(" ")}` },
        () => this.deps.run(projectRoot, args),
      );
      this.log(args, result);
      const content = [`$ ${describeAction(args)}`, "", result.output, result.error].filter((x) => x !== "").join("\n");
      const doc = await vscode.workspace.openTextDocument({ content, language: "plaintext" });
      await vscode.window.showTextDocument(doc, { preview: true });
      return;
    }
    const values: Record<string, string> = {};
    for (const input of run.inputs) {
      const value = await ask(input, action.label);
      if (value === undefined) return;
      values[input.key] = value;
    }
    let args: string[];
    let preview: string[] | undefined;
    try {
      const built = run.build(values);
      args = actionArgs(built);
      preview = previewArgs(built);
    } catch (err) {
      const why = err instanceof ActionError || err instanceof Error ? err.message : String(err);
      void vscode.window.showWarningMessage(`Catalyst: not done: ${why}.`);
      return;
    }
    let shown = describeAction(args);
    if (preview) {
      const tried = await vscode.window.withProgress(
        { location: vscode.ProgressLocation.Notification, title: `Catalyst: previewing ${action.label}…` },
        () => this.deps.run(projectRoot, preview),
      );
      this.log(preview, tried);
      if (!tried.ok) {
        void vscode.window.showWarningMessage(`Catalyst refuses: ${refusalReason(tried)}`);
        return;
      }
      shown = `${shown}\n\n${tried.output}`;
    }
    const button = run.confirm;
    const choice = await vscode.window.showWarningMessage(
      `${action.label.replace(/…$/, "")}?`,
      { modal: true, detail: shown },
      button,
    );
    if (choice !== button) return;
    const result = await vscode.window.withProgress(
      { location: vscode.ProgressLocation.Notification, title: `Catalyst: ${action.label.replace(/…$/, "")}…` },
      () => this.deps.run(projectRoot, args),
    );
    this.log(args, result);
    if (!result.ok) {
      void vscode.window.showWarningMessage(`Catalyst refuses: ${refusalReason(result)}`);
      return;
    }
    void vscode.window.showInformationMessage(`Catalyst: done — ${action.label.replace(/…$/, "")}.`);
    this.forget(corpusRoot);
    this.deps.refresh(corpusRoot);
  }

  private log(args: string[], result: ActionResult): void {
    this.deps.log(`$ ${describeAction(args)}`);
    this.deps.log([result.output, result.error].filter(Boolean).join("\n"));
  }
}

/** Ask one input: a line of text, or a pick (several, joined with commas, when it allows many). */
async function ask(input: MenuInput, title: string): Promise<string | undefined> {
  if (input.kind === "pick" && input.options?.length) {
    const items = input.options.map((o) => ({ label: o.label, description: o.description, value: o.value }));
    if (input.many) {
      const picked = await vscode.window.showQuickPick(items, { title, placeHolder: input.prompt, canPickMany: true });
      if (!picked || (input.required && picked.length === 0)) return undefined;
      return picked.map((p) => p.value).join(",");
    }
    const picked = await vscode.window.showQuickPick(items, { title, placeHolder: input.prompt });
    return picked?.value;
  }
  const value = await vscode.window.showInputBox({
    title,
    prompt: input.prompt,
    value: input.value,
    placeHolder: input.placeholder,
    ignoreFocusOut: true,
    validateInput: (v) => (input.required && !v.trim() ? "Needed" : undefined),
  });
  return value === undefined ? undefined : value.trim();
}
