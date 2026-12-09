import type { ChainNode, ReferenceInfo } from "catalyst-core";

import { renderMarkdown } from "./markdown.js";
import { REFERENCE_CLASS, hoverText, linkifyReferences } from "./references.js";

export interface NodeDetailProps {
  node: ChainNode;
  upstream: ChainNode[];
  downstream: ChainNode[];
  /** The entities the content cites: linked, with a hover (REQ-000014-UVqkd7cL). */
  references?: Record<string, ReferenceInfo>;
  /**
   * Show View Markdown, for a host that opens the item's markdown read-only (REQ-000135-UVqkd7cL). The button only
   * carries the item's ID (`markdownTarget`): the host reads the click, so the view stays host-agnostic.
   */
  markdownButton?: boolean;
  /** Show Move to… beside the status, for a host that moves it (REQ-000136-UVqkd7cL). */
  statusButton?: boolean;
  /** Why the item is ready to close, for a host that offers its closing states (REQ-000136-UVqkd7cL). */
  readyToClose?: string;
  /** The criterion's changes not yet published, for a host that offers Publish my changes… (REQ-000136-UVqkd7cL). */
  unpublished?: number;
}

/**
 * What a panel button asks its host (REQ-000136-UVqkd7cL): `status`, move the item's status; `close`, move it to one
 * of its closing states; `publish`, publish the criterion's changes. The button carries the action and the item's ID
 * (`panelActionTarget`); the host decides and asks, so the view stays host-agnostic and read-only.
 */
export type PanelAction = "status" | "close" | "publish";

/** The attributes that mark a panel action's button. */
export const ACTION_ATTRIBUTE = "data-catalyst-action";
export const ACTION_ID_ATTRIBUTE = "data-catalyst-id";

/** The panel action a click landed on, or `undefined` for any other click. */
export function panelActionTarget(target: EventTarget | null): { action: PanelAction; id: string } | undefined {
  if (!(target instanceof Element)) return undefined;
  const button = target.closest(`[${ACTION_ATTRIBUTE}]`);
  const action = button?.getAttribute(ACTION_ATTRIBUTE);
  const id = button?.getAttribute(ACTION_ID_ATTRIBUTE);
  if ((action !== "status" && action !== "close" && action !== "publish") || !id) return undefined;
  return { action, id };
}

/** A small button that asks the host for a panel action. */
function ActionButton({ action, id, label }: { action: PanelAction; id: string; label: string }) {
  return (
    <button type="button" {...{ [ACTION_ATTRIBUTE]: action, [ACTION_ID_ATTRIBUTE]: id }} style={{ marginLeft: 8 }}>
      {label}
    </button>
  );
}

/** The attribute that marks View Markdown's button with the item's ID. */
export const MARKDOWN_ATTRIBUTE = "data-catalyst-markdown";

/** The item whose View Markdown a click landed on, or `undefined` for any other click. */
export function markdownTarget(target: EventTarget | null): string | undefined {
  if (!(target instanceof Element)) return undefined;
  return target.closest(`[${MARKDOWN_ATTRIBUTE}]`)?.getAttribute(MARKDOWN_ATTRIBUTE) ?? undefined;
}

function statusOf(node: ChainNode): string | undefined {
  return "status" in node ? node.status : undefined;
}

function descriptionOf(node: ChainNode): string | undefined {
  return "description" in node && node.description ? node.description : undefined;
}

/**
 * The fullest text available for this node: the backing .md file's
 * complete raw content (every field and section, not just the one
 * heading `description` extracts) for a kind with a file on disk;
 * falls back to `description` for a kind with no separate file of its
 * own (a rule's body *is* its full text; a table row has no backing
 * file at all) or an index-only artifact with nothing to read.
 */
function fullContentOf(node: ChainNode): string | undefined {
  if ("content" in node && node.content) return node.content;
  return descriptionOf(node);
}

function NodeList({
  title,
  nodes,
  references,
}: {
  title: string;
  nodes: ChainNode[];
  references?: Record<string, ReferenceInfo>;
}) {
  return (
    <section>
      <h2>{title}</h2>
      {nodes.length === 0 ? (
        <p>None.</p>
      ) : (
        <ul>
          {nodes.map((n) => (
            <li key={n.id}>
              <code>
                <a
                  href="#"
                  className={REFERENCE_CLASS}
                  data-ref={n.id}
                  title={references?.[n.id] ? hoverText(references[n.id]) : n.title}
                >
                  {n.id}
                </a>
              </code>{" "}
              — {n.title}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function SignedOffByDetails({ node }: { node: ChainNode }) {
  if (node.kind === "row") return null;
  if ("signedOffBy" in node && node.signedOffBy) {
    const clean = node.signedOffBy.replace(/^_+|_+$/g, "");
    if (!clean) return null;
    return (
      <p>
        Signed off by: <em>{clean}</em>
      </p>
    );
  }
  return null;
}

/** A row of a table file (a roadmap's item, say): its table and its cells, as written. */
function RowDetails({ node }: { node: ChainNode }) {
  if (node.kind !== "row") return null;
  const clean = node.signedOffBy ? node.signedOffBy.replace(/^_+|_+$/g, "") : "";
  const cells = Object.entries(node.fields).filter(([name, value]) => value && name !== "Signed-off-by");
  return (
    <section>
      <h2>{node.table}</h2>
      {node.tableRetired ? <p>(retired)</p> : null}
      {cells.length > 0 ? (
        <dl>
          {cells.map(([name, value]) => (
            <div key={name}>
              <dt>{name}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      {clean ? (
        <p>
          Signed off by: <em>{clean}</em>
        </p>
      ) : null}
    </section>
  );
}

/**
 * Renders the node's full backing document as actual formatted HTML
 * (headings, lists, tables, bold/italic, code blocks) rather than raw
 * markdown syntax or a single flattened line — the whole point of
 * surfacing the file's complete content instead of a hand-picked field
 * is that it has to read as a normal document, not markup soup. Corpus
 * text comes from whatever repository was cloned, so it is rendered
 * through `renderMarkdown` (raw HTML escaped, unsafe URLs dropped), with
 * the host's CSP as a second layer.
 */
function DetailsSection({ node, references }: { node: ChainNode; references?: Record<string, ReferenceInfo> }) {
  const content = fullContentOf(node);
  if (!content) return null;
  const html = linkifyReferences(renderMarkdown(content), references);
  return (
    <section>
      <h2>Details</h2>
      <div dangerouslySetInnerHTML={{ __html: html }} />
    </section>
  );
}

/**
 * The chain inspector's node-detail view — presentational only, no
 * VS Code or Electron API awareness, so it mounts unchanged inside
 * either host's webview (the roadmap's "one protocol, three packages"
 * decision).
 */
export function NodeDetail({
  node,
  upstream,
  downstream,
  references,
  markdownButton,
  statusButton,
  readyToClose,
  unpublished,
}: NodeDetailProps) {
  const status = statusOf(node);
  return (
    <div>
      <h1>
        <code>{node.id}</code>
        {markdownButton ? (
          <button type="button" {...{ [MARKDOWN_ATTRIBUTE]: node.id }} style={{ marginLeft: 12, fontSize: "0.5em" }}>
            View Markdown
          </button>
        ) : null}
      </h1>
      <p>
        {node.kind} — {node.title}
      </p>
      {status ? (
        <p>
          Status: {status}
          {statusButton ? <ActionButton action="status" id={node.id} label="Move to…" /> : null}
        </p>
      ) : null}
      {readyToClose ? (
        <p>
          Ready to close: {readyToClose}.
          <ActionButton action="close" id={node.id} label="Close it…" />
        </p>
      ) : null}
      {unpublished ? (
        <p>
          {unpublished} change{unpublished === 1 ? "" : "s"} not published.
          <ActionButton action="publish" id={node.id} label="Publish my changes…" />
        </p>
      ) : null}
      <SignedOffByDetails node={node} />
      <RowDetails node={node} />
      <DetailsSection node={node} references={references} />
      <NodeList title="Justified by (upstream)" nodes={upstream} references={references} />
      <NodeList title="Produces (downstream)" nodes={downstream} references={references} />
    </div>
  );
}
