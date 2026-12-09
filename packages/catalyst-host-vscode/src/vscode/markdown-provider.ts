import type { ChainModel } from "catalyst-core";
import { markdownOf } from "catalyst-app-model";
import * as vscode from "vscode";

import { MARKDOWN_SCHEME, markdownAddress, parseMarkdownAddress } from "../markdown-view.js";

/**
 * Serves an item's markdown to its View Markdown tab (REQ-000135-UVqkd7cL), from the model the extension already
 * loaded. A provider's documents are read-only, so nothing typed there reaches the criterion, whose files change only
 * through catalyst's journal (vscode-INSPECTOR-000001-UVqkd7cL).
 */
export class MarkdownProvider implements vscode.TextDocumentContentProvider {
  private readonly changed = new vscode.EventEmitter<vscode.Uri>();
  readonly onDidChange = this.changed.event;

  /** @param getModel the deployment's loaded model, by corpus root. */
  constructor(private readonly getModel: (corpusRoot: string) => ChainModel | undefined) {}

  /** The tab's address for `id` in the deployment at `corpusRoot`. */
  static uri(corpusRoot: string, id: string): vscode.Uri {
    return vscode.Uri.from({ scheme: MARKDOWN_SCHEME, ...markdownAddress(corpusRoot, id) });
  }

  provideTextDocumentContent(uri: vscode.Uri): string {
    const address = parseMarkdownAddress(uri.path, uri.query);
    const node = address ? this.getModel(address.corpusRoot)?.nodes.get(address.id) : undefined;
    if (!address || !node) return `${address?.id ?? "This item"} is no longer in the deployment.\n`;
    return markdownOf(node) ?? `${address.id} has no markdown of its own.\n`;
  }

  /** The deployment at `corpusRoot` reloaded: its open tabs show the new text. */
  refresh(corpusRoot: string): void {
    for (const doc of vscode.workspace.textDocuments) {
      if (doc.uri.scheme !== MARKDOWN_SCHEME) continue;
      if (parseMarkdownAddress(doc.uri.path, doc.uri.query)?.corpusRoot === corpusRoot) this.changed.fire(doc.uri);
    }
  }

  /** Every open tab, after every deployment reloaded. */
  refreshAll(): void {
    for (const doc of vscode.workspace.textDocuments) {
      if (doc.uri.scheme === MARKDOWN_SCHEME) this.changed.fire(doc.uri);
    }
  }

  dispose(): void {
    this.changed.dispose();
  }
}
