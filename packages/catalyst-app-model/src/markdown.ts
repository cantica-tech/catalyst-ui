import type { ChainNode } from "catalyst-core";

/**
 * The markdown an item shows in its read-only View Markdown tab (REQ-000135-UVqkd7cL): an artifact's file, a
 * domain's doc file, a rule's own text under its heading as its rule document writes it. `undefined` for what has
 * no text of its own: a table row, an artifact whose file is missing, a domain with no doc file. Pure, so every host
 * shares it.
 */
export function markdownOf(node: ChainNode): string | undefined {
  switch (node.kind) {
    case "artifact":
      return node.fileExists ? node.content : undefined;
    case "domain":
      return node.hasDoc && node.content ? node.content : undefined;
    case "rule":
      return `### \`${node.id}\` ${node.title}\n\n${node.description}\n`;
    default:
      return undefined;
  }
}
