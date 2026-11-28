import type { InstancesNode } from "catalyst-core";

/**
 * A tree item as the Instances provider builds it, in the few fields the webview draws (REQ-000125-UVqkd7cL): read
 * structurally, so this module never imports VS Code and the conversion is tested alone.
 */
export interface ItemLike {
  label?: string | { label: string };
  description?: string | boolean;
  tooltip?: string | { value: string };
  iconPath?: unknown;
  /** VS Code's `TreeItemCollapsibleState`: 0 none, 1 collapsed, 2 expanded. */
  collapsibleState?: number;
  command?: unknown;
  contextValue?: string;
}

/** The codicon a tree item shows: its `ThemeIcon`'s id. */
export function iconOf(iconPath: unknown): string | undefined {
  if (iconPath && typeof iconPath === "object" && "id" in iconPath && typeof iconPath.id === "string")
    return iconPath.id;
  return undefined;
}

/** One row of the webview's tree, from the provider's item and the row's children already converted. */
export function toInstancesNode(id: string, item: ItemLike, children: InstancesNode[], menu: boolean): InstancesNode {
  const label = typeof item.label === "string" ? item.label : (item.label?.label ?? "");
  const tooltip = typeof item.tooltip === "string" ? item.tooltip : item.tooltip?.value;
  const icon = iconOf(item.iconPath);
  const state = item.collapsibleState ?? 0;
  return {
    id,
    label,
    ...(typeof item.description === "string" && item.description ? { description: item.description } : {}),
    ...(tooltip ? { tooltip } : {}),
    ...(icon ? { icon } : {}),
    collapsible: state === 2 ? "expanded" : state === 1 ? "collapsed" : "none",
    clickable: item.command !== undefined,
    menu,
    ...(children.length ? { children } : {}),
  };
}

/** The webview's content security policy: its own script and styles, and the codicon font from the extension. */
export function instancesCsp(nonce: string, cspSource: string): string {
  return [
    "default-src 'none'",
    `style-src 'nonce-${nonce}' ${cspSource}`,
    `font-src ${cspSource}`,
    `script-src 'nonce-${nonce}'`,
    `img-src ${cspSource} data:`,
    "base-uri 'none'",
    "form-action 'none'",
  ].join("; ");
}
