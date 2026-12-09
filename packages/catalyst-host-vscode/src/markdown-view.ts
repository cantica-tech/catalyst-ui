/**
 * The address of an item's read-only View Markdown tab (REQ-000135-UVqkd7cL), kept out of the VS Code code so it can
 * be tested without VS Code: the item's ID names the tab (`<ID>.md`, so VS Code reads it as markdown) and the
 * deployment's corpus root rides in the query, base64url-encoded so any path survives the round trip.
 */

/** The scheme of the tabs: a document a provider serves, which VS Code never lets anyone edit. */
export const MARKDOWN_SCHEME = "catalyst-markdown";

/** The path and query of `id`'s tab in the deployment at `corpusRoot`. */
export function markdownAddress(corpusRoot: string, id: string): { path: string; query: string } {
  return { path: `/${id}.md`, query: Buffer.from(corpusRoot, "utf8").toString("base64url") };
}

/** The deployment and item a tab's path and query name, or `undefined` for anything else. */
export function parseMarkdownAddress(path: string, query: string): { corpusRoot: string; id: string } | undefined {
  const m = /^\/(.+)\.md$/.exec(path);
  if (!m?.[1] || !query) return undefined;
  const corpusRoot = Buffer.from(query, "base64url").toString("utf8");
  return corpusRoot ? { corpusRoot, id: m[1] } : undefined;
}
