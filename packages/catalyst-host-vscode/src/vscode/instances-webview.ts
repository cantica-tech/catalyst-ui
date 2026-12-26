import type {
  InstancesHostMessage,
  InstancesNode,
  InstancesViewMessage,
  UpgradeChoice,
  UpgradeOffer,
} from "catalyst-core";
import { parseAgentPick, parseUpgradeChoices } from "catalyst-core";
import { randomBytes } from "node:crypto";
import * as vscode from "vscode";

import { toInstancesNode } from "../instances-serialize.js";
import { instancesCsp } from "../instances-serialize.js";
import { needsYouBadge } from "../needs-you-badge.js";
import type { ChainInspectorProvider, InspectorTreeItem } from "./inspector.js";
import type { NodeActions } from "./node-actions.js";

/** The agent title's state, as the view draws it. */
export interface AgentTitleState {
  active: string | null;
  choices: string[];
}

/** An upgrade offer waiting for the view (REQ-000139-UVqkd7cL). */
export interface PendingUpgrade {
  offers: UpgradeOffer[];
  required: string;
  tagsRead: boolean;
}

/** What the view's title and upgrade modal ask the host to do (REQ-000139-UVqkd7cL). */
export interface InstancesAgentHandlers {
  pickAgent: (agent: string | null) => Promise<void>;
  upgrade: (choices: UpgradeChoice[]) => Promise<void>;
  dismissUpgrade: (offers: UpgradeOffer[], forever: boolean) => Promise<void>;
}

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
  /** The title's agent, sent again whenever the view is (re)drawn. */
  private agent: AgentTitleState = { active: null, choices: [] };
  /** The upgrade offered and not yet answered: shown on every redraw until it is. */
  private upgrade: PendingUpgrade | undefined;
  /** Fires when the view is shown or hidden. */
  readonly onDidChangeVisibility = this.visibility.event;

  constructor(
    private readonly provider: ChainInspectorProvider,
    private readonly actions: NodeActions,
    private readonly extensionUri: vscode.Uri,
    private readonly loginCommand: string,
    private readonly handlers?: InstancesAgentHandlers,
  ) {
    provider.onDidChangeTreeData((changed) => {
      if (changed?.length) this.patch(changed);
      else {
        this.showBadge();
        this.schedule();
      }
    });
  }

  /**
   * The Catalyst icon's badge: how many items need the person (vscode-INSPECTOR-000006-UVqkd7cL). Set on the view,
   * which VS Code draws on the activity-bar icon; it follows the tree whether or not the view is open.
   */
  private showBadge(): void {
    const badge = needsYouBadge(this.provider.needsYouCount());
    if (this.view) {
      this.view.badge = badge;
      if (this.badgeStandIn) this.badgeStandIn.badge = undefined; // one view carries it, never two
    } else if (this.badgeStandIn) {
      this.badgeStandIn.badge = badge;
    }
  }

  /** A view of the same container that exists from activation: it carries the badge while this view is not drawn. */
  private badgeStandIn: { badge?: vscode.ViewBadge | undefined } | undefined;

  /** Let `standIn` carry the badge until this view is drawn (VS Code resolves a webview view only once it is shown). */
  setBadgeStandIn(standIn: { badge?: vscode.ViewBadge | undefined }): void {
    this.badgeStandIn = standIn;
    this.showBadge();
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
      this.showBadge(); // back on the stand-in
    });
    this.visibility.fire(view.visible);
    this.showBadge();
  }

  /**
   * Show the active agent in the title strip ("Catalyst [icon] *name*") and, in plain text, as the view's description
   * (vscode-AGENT-000002-UVqkd7cL).
   */
  showAgent(state: AgentTitleState): void {
    this.agent = state;
    if (this.view) this.view.description = state.active ?? "no agent";
    this.post({ type: "agent", active: state.active, choices: state.choices });
    if (this.upgrade) this.postUpgrade(this.upgrade);
  }

  /** Offer the upgrade in the view's modal, now or as soon as the view is drawn (vscode-ONBOARDING-000002-UVqkd7cL). */
  offerUpgrade(upgrade: PendingUpgrade): void {
    this.upgrade = upgrade.offers.length ? upgrade : undefined;
    if (this.upgrade) this.postUpgrade(this.upgrade);
  }

  private postUpgrade(upgrade: PendingUpgrade): void {
    this.post({ type: "upgrade", agent: this.agent.active, ...upgrade });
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
    const hidden = this.provider.hiddenDeployments();
    this.post({ type: "tree", roots, loggedIn: this.provider.showsInstances, ...(hidden.length ? { hidden } : {}) });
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
      this.showAgent(this.agent);
      return;
    }
    if (m.type === "pickAgent") {
      const pick = parseAgentPick((m as { agent?: unknown }).agent, this.agent.choices);
      if (pick !== undefined) await this.handlers?.pickAgent(pick);
      return;
    }
    if (m.type === "upgrade") {
      const offered = this.upgrade;
      if (!offered) return;
      const choices = parseUpgradeChoices((m as { choices?: unknown }).choices, offered.offers);
      this.upgrade = undefined;
      if (choices.length) await this.handlers?.upgrade(choices);
      return;
    }
    if (m.type === "upgradeDismiss") {
      const offered = this.upgrade;
      this.upgrade = undefined;
      if (offered) await this.handlers?.dismissUpgrade(offered.offers, (m as { forever?: unknown }).forever === true);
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
