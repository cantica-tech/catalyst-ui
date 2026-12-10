import type { MenuNode, MenuSigner } from "catalyst-app-model";

import type { InspectorTreeItem } from "./vscode/inspector.js";

/**
 * The menu node a tree item is (vscode-INSPECTOR-000004-UVqkd7cL), and the deployment it belongs to; undefined for a
 * folder with no catalyst, whose own entry offers the set-up.
 */
export function menuNodeOf(item: InspectorTreeItem): { corpusRoot: string; node: MenuNode } | undefined {
  switch (item.type) {
    case "unset-folder":
      return undefined;
    case "deployment":
      return { corpusRoot: item.corpusRoot, node: { kind: "deployment" } };
    case "group":
      return { corpusRoot: item.corpusRoot, node: { kind: "group", group: item.group.key } };
    case "attention":
      return { corpusRoot: item.corpusRoot, node: { kind: "attention", item: item.item } };
    case "type-folder":
      return { corpusRoot: item.corpusRoot, node: { kind: "type-folder", typePrefix: item.folder.typePrefix } };
    case "phase-folder":
      return {
        corpusRoot: item.corpusRoot,
        node: { kind: "phase-folder", typePrefix: item.typePrefix, phase: item.folder.phase },
      };
    case "child-group":
      return {
        corpusRoot: item.corpusRoot,
        node: { kind: "child-group", parent: item.parent, typePrefix: item.group.typePrefix },
      };
    case "node":
      return { corpusRoot: item.corpusRoot, node: { kind: "entity", node: item.node } };
    case "rule-type-section":
      return { corpusRoot: item.corpusRoot, node: { kind: "rule-doc", prefix: item.section.prefix } };
    case "domain-section":
      return { corpusRoot: item.corpusRoot, node: { kind: "domains" } };
    case "row-section":
    case "row-group":
      return { corpusRoot: item.corpusRoot, node: { kind: "roadmaps" } };
    case "journal-entry":
      return { corpusRoot: item.corpusRoot, node: { kind: "journal" } };
    case "backlog-entry":
      return { corpusRoot: item.corpusRoot, node: { kind: "backlog" } };
  }
}

/** Who signs, from `catalyst identity whoami --json`; undefined when catalyst could not say. */
export function signerOf(whoami: { ok: boolean; output: string }): MenuSigner | undefined {
  if (!whoami.ok) return undefined;
  try {
    const who = JSON.parse(whoami.output) as Record<string, unknown>;
    const text = (v: unknown) => (typeof v === "string" && v ? v : undefined);
    return {
      username: text(who.username),
      name: text(who.name),
      userid: text(who.userid),
      grants: Array.isArray(who.grants) ? who.grants.map(String) : [],
      reconciliation: text(who.reconciliation),
    };
  } catch {
    return undefined;
  }
}

/** The deployment's commands and their aliases, from `catalyst spec --json`; empty when catalyst could not say. */
export function commandsOf(spec: { ok: boolean; output: string }): { name: string; aliases: string[] }[] {
  if (!spec.ok) return [];
  try {
    const found = (JSON.parse(spec.output) as { commands?: { name?: unknown; aliases?: unknown }[] }).commands ?? [];
    return found
      .filter((c) => typeof c.name === "string")
      .map((c) => ({ name: String(c.name), aliases: Array.isArray(c.aliases) ? c.aliases.map(String) : [] }));
  } catch {
    return [];
  }
}
