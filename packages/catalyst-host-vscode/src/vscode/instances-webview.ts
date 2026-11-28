import type { InstancesHostMessage, InstancesNode, InstancesViewMessage } from "catalyst-core";
import { randomBytes } from "node:crypto";
import * as vscode from "vscode";

import { toInstancesNode } from "../instances-serialize.js";
import { instancesCsp } from "../instances-serialize.js";
import type { ChainInspectorProvider, InspectorTreeItem } from "./inspector.js";
import type { NodeActions } from "./node-actions.js";

/**
 * The Instances view drawn by the extension (vscode-INSPECTOR-000001, 000004; REQ-000125-UVqkd7cL): the tree the
 * provider computes, sent to catalyst-ui's `InstancesTree` in a webview, and catalyst's own context menu at the row
 * right-clicked. A click runs the row's command; a menu's choice runs through Catalyst's actions (`NodeActions`).
 */
export class InstancesWebview implements vscode.WebviewViewProvider {
  private view: vscode.WebviewView | undefined;
  /** The provider's items by the id the webview knows them by, from the last tree sent. */
  private items = new Map<string, InspectorTreeItem>();
  private ids = new Map<InspectorTreeItem, string>();
  private scheduled: ReturnType<typeof setTimeout> | undefined;
  private readonly visibility = new vscode.EventEmitter<boolean>();
  /** Fires when the view is shown or hidden. */
  readonly onDidChangeVisibility = this.visibility.event;

  constructor(
    private readonly provider: ChainInspectorProvider,
    private readonly actions: NodeActions,
    private readonly extensionUri: vscode.Uri,
    private readonly loginCommand: string,
  ) {
    provider.onDidChangeTreeData((changed) => {
      if (changed?.length) this.patch(changed);
      else this.schedule();
    });
  }

  get visible(): boolean {
    return this.view?.visible ?? false;
  }

  resolveWebviewView(view: vscode.WebviewView): void {
    this.view = view;
    const dist = vscode.Uri.joinPath(this.extensionUri, "dist");
    view.webview.options = { enableScripts: true, localResourceRoots: [dist] };
    const nonce = randomBytes(16).toString("hex");
    const script = view.webview.asWebviewUri(vscode.Uri.joinPath(dist, "instances.js"));
    const codicons = view.webview.asWebviewUri(vscode.Uri.joinPath(dist, "codicons", "codicon.css"));
    view.webview.html = `<!DOCTYPE html>
<html>
<head>
<meta charset="UTF-8" />
<meta http-equiv="Content-Security-Policy" content="${instancesCsp(nonce, view.webview.cspSource)}" />
<link rel="stylesheet" nonce="${nonce}" href="${codicons.toString()}" />
</head>
<body>
<div id="root"></div>
<script nonce="${nonce}" src="${script.toString()}"></script>
</body>
</html>`;
    view.webview.onDidReceiveMessage((m: InstancesViewMessage) => {
      void this.receive(m);
    });
    view.onDidChangeVisibility(() => {
      this.visibility.fire(view.visible);
      if (view.visible) this.schedule();
    });
    view.onDidDispose(() => {
      this.view = undefined;
      this.visibility.fire(false);
    });
    this.visibility.fire(view.visible);
  }

  /** Select a row (the search, tracking the entity in the tree), opening the rows above it. */
  reveal(item: InspectorTreeItem, focus: boolean): void {
    this.send(); // the ids of the current tree
    const id = this.ids.get(item) ?? this.idOf(item);
    if (id) this.post({ type: "reveal", id, focus });
  }

  private idOf(item: InspectorTreeItem): string | undefined {
    return this.provider.getTreeItem(item).id;
  }

  private post(message: InstancesHostMessage): void {
    void this.view?.webview.postMessage(message);
  }

  private schedule(): void {
    if (this.scheduled) return;
    this.scheduled = setTimeout(() => {
      this.scheduled = undefined;
      this.send();
    }, 50);
  }

  /** The whole tree, walked through the provider as VS Code walked it, sent to the view. */
  private send(): void {
    if (!this.view) return;
    const items = new Map<string, InspectorTreeItem>();
    const ids = new Map<InspectorTreeItem, string>();
    const walk = (elements: InspectorTreeItem[]): InstancesNode[] =>
      elements.map((element) => {
        const children = this.provider.getChildren(element);
        const item = this.provider.getTreeItem(element);
        const id = item.id ?? `${element.type}:${String(items.size)}`;
        items.set(id, element);
        ids.set(element, id);
        return toInstancesNode(id, item, walk(children), element.type !== "unset-folder");
      });
    const roots = walk(this.provider.getChildren());
    this.items = items;
    this.ids = ids;
    this.post({ type: "tree", roots, loggedIn: this.provider.showsInstances });
  }

  /** Only some rows changed (a bug's hourglass turning): their labels alone. */
  private patch(changed: InspectorTreeItem[]): void {
    const nodes = changed.flatMap((element) => {
      const id = this.ids.get(element);
      if (!id) return [];
      const label = this.provider.getTreeItem(element).label;
      return [{ id, label: typeof label === "string" ? label : (label?.label ?? "") }];
    });
    if (nodes.length) this.post({ type: "patch", nodes });
  }

  private async receive(m: InstancesViewMessage): Promise<void> {
    if (m.type === "ready") {
      this.send();
      return;
    }
    if (m.type === "login") {
      await vscode.commands.executeCommand(this.loginCommand);
      return;
    }
    const element = this.items.get(m.id);
    if (!element) return;
    if (m.type === "click") {
      const command = this.provider.getTreeItem(element).command;
      if (command) await vscode.commands.executeCommand(command.command, ...((command.arguments ?? []) as unknown[]));
      return;
    }
    if (m.type === "menu") {
      const entries = await this.actions.menuFor(element);
      this.post({ type: "menu", id: m.id, x: m.x, y: m.y, entries });
      return;
    }
    await this.actions.choose(element, m.key);
  }
}
