import type { InstancesNode } from "catalyst-core";
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactElement } from "react";

/**
 * The Instances tree drawn by the extension (vscode-INSPECTOR-000001-UVqkd7cL, REQ-000125-UVqkd7cL): every row with
 * its codicon, label, description and tooltip, opened and closed by its twistie, a click, or the arrow keys. A click
 * or Enter runs the row's command; a right-click, the context-menu key or Shift+F10 asks for the row's menu at the row.
 * With no one logged in it shows only why, and the login. Host-agnostic: it reports clicks and menu requests.
 */
export interface InstancesTreeProps {
  roots: InstancesNode[];
  /** Whether anything may be shown: someone is logged in, or a single-user project is open. */
  loggedIn: boolean;
  /** The multi-user projects left out until someone logs in, named below the tree with the login. */
  hidden?: string[];
  /** Rows opened or closed by the person, kept across updates (the view's saved state). */
  expanded: Record<string, boolean>;
  onExpand: (id: string, open: boolean) => void;
  selected?: string;
  /**
   * How many times the host has revealed the selected row (the search, a detail panel coming to the front): each
   * new count scrolls it into view once, even when it was already selected (BUG-000050-UVqkd7cL).
   */
  revealed?: number;
  onSelect: (id: string) => void;
  onClick: (id: string) => void;
  onMenu: (id: string, x: number, y: number) => void;
  onLogin: () => void;
}

export const INSTANCES_TREE_CLASS = "catalyst-instances-tree";

export const INSTANCES_TREE_STYLES = `
.${INSTANCES_TREE_CLASS} { outline: none; user-select: none; font-size: var(--vscode-font-size, 13px); }
.${INSTANCES_TREE_CLASS} [role="treeitem"] {
  display: flex;
  align-items: center;
  height: 22px;
  line-height: 22px;
  white-space: nowrap;
  cursor: pointer;
  color: var(--vscode-foreground);
}
.${INSTANCES_TREE_CLASS} [role="treeitem"]:hover { background: var(--vscode-list-hoverBackground); }
.${INSTANCES_TREE_CLASS} [role="treeitem"][aria-selected="true"] {
  background: var(--vscode-list-inactiveSelectionBackground);
}
.${INSTANCES_TREE_CLASS}:focus-within [role="treeitem"][aria-selected="true"] {
  background: var(--vscode-list-activeSelectionBackground);
  color: var(--vscode-list-activeSelectionForeground);
  outline: 1px solid var(--vscode-list-focusOutline, transparent);
  outline-offset: -1px;
}
.${INSTANCES_TREE_CLASS} .twistie { width: 16px; flex: none; text-align: center; opacity: 0.8; }
.${INSTANCES_TREE_CLASS} .icon { width: 16px; flex: none; margin-right: 6px; }
.${INSTANCES_TREE_CLASS} .label { overflow: hidden; text-overflow: ellipsis; }
.${INSTANCES_TREE_CLASS} .description { margin-left: 8px; opacity: 0.7; font-size: 0.92em; overflow: hidden; text-overflow: ellipsis; }
.${INSTANCES_TREE_CLASS} .welcome { padding: 8px 20px; line-height: 1.5; }
.${INSTANCES_TREE_CLASS} .welcome button {
  margin-top: 8px;
  width: 100%;
  padding: 4px;
  border: none;
  color: var(--vscode-button-foreground);
  background: var(--vscode-button-background);
  cursor: pointer;
}
`;

/** Whether a row is open: what the person chose, else how it opens first. */
export function isOpen(node: InstancesNode, expanded: Record<string, boolean>): boolean {
  if (node.collapsible === "none" || !node.children?.length) return false;
  return expanded[node.id] ?? node.collapsible === "expanded";
}

/** The rows shown, in order, each with its depth and parent: the children of open rows only. */
export function visibleRows(
  roots: InstancesNode[],
  expanded: Record<string, boolean>,
): { node: InstancesNode; depth: number; parent?: string }[] {
  const out: { node: InstancesNode; depth: number; parent?: string }[] = [];
  const walk = (nodes: InstancesNode[], depth: number, parent?: string) => {
    for (const node of nodes) {
      out.push({ node, depth, parent });
      if (isOpen(node, expanded)) walk(node.children ?? [], depth + 1, node.id);
    }
  };
  walk(roots, 0);
  return out;
}

/** The ids of the rows above `id`, nearest last: opening them all shows it. */
export function ancestorsOf(roots: InstancesNode[], id: string): string[] | undefined {
  const find = (nodes: InstancesNode[], path: string[]): string[] | undefined => {
    for (const node of nodes) {
      if (node.id === id) return path;
      const found = find(node.children ?? [], [...path, node.id]);
      if (found) return found;
    }
    return undefined;
  };
  return find(roots, []);
}

export function InstancesTree(props: InstancesTreeProps): ReactElement {
  const { roots, loggedIn, hidden = [], expanded, selected, revealed = 0 } = props;
  const rows = useMemo(() => visibleRows(roots, expanded), [roots, expanded]);
  const ref = useRef<HTMLDivElement>(null);
  const [focused, setFocused] = useState(false);
  // The selection and reveal already scrolled to: new rows (a refresh, a bug's hourglass turning) never scroll the
  // tree back while the person scrolls it (BUG-000050-UVqkd7cL).
  const scrolledTo = useRef<string | undefined>(undefined);

  useEffect(() => {
    if (!selected) return;
    const target = `${selected}\0${String(revealed)}`;
    if (scrolledTo.current === target) return;
    const row = ref.current?.querySelector(`[data-id="${CSS.escape(selected)}"]`);
    if (!row) return; // a revealed row whose rows above open in a later render: scrolled to once it is drawn
    row.scrollIntoView({ block: "nearest" });
    scrolledTo.current = target;
  }, [selected, revealed, rows]);

  if (!loggedIn) {
    return (
      <div className={INSTANCES_TREE_CLASS}>
        <div className="welcome">
          No one is logged in to catalyst-users, so no instance is shown: the Instances view shows only what the person
          logged in can see.
          <button type="button" onClick={props.onLogin}>
            Log In to catalyst-users
          </button>
        </div>
      </div>
    );
  }

  const index = rows.findIndex((r) => r.node.id === selected);
  const menuAt = (id: string) => {
    const box = ref.current?.querySelector(`[data-id="${CSS.escape(id)}"]`)?.getBoundingClientRect();
    props.onMenu(id, box ? box.left + 24 : 24, box ? box.bottom : 24);
  };
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const row = rows.at(index);
    if (e.key === "ArrowDown") props.onSelect(rows.at(Math.min(rows.length - 1, index + 1))?.node.id ?? "");
    else if (e.key === "ArrowUp") props.onSelect(rows.at(Math.max(0, index - 1))?.node.id ?? "");
    else if (e.key === "ArrowRight" && row) {
      if (row.node.children?.length && !isOpen(row.node, expanded)) props.onExpand(row.node.id, true);
      else if (row.node.children?.length) props.onSelect(row.node.children[0].id);
    } else if (e.key === "ArrowLeft" && row) {
      if (isOpen(row.node, expanded)) props.onExpand(row.node.id, false);
      else if (row.parent) props.onSelect(row.parent);
    } else if (e.key === "Enter" && row) {
      if (row.node.clickable) props.onClick(row.node.id);
      else if (row.node.children?.length) props.onExpand(row.node.id, !isOpen(row.node, expanded));
    } else if ((e.key === "ContextMenu" || (e.key === "F10" && e.shiftKey)) && row?.node.menu) menuAt(row.node.id);
    else return;
    e.preventDefault();
  };

  return (
    <>
      <div
        ref={ref}
        className={INSTANCES_TREE_CLASS}
        role="tree"
        tabIndex={0}
        aria-label="Instances"
        onKeyDown={onKeyDown}
        onFocus={() => {
          setFocused(true);
          const first = rows.at(0);
          if (!selected && first) props.onSelect(first.node.id);
        }}
        onBlur={() => {
          setFocused(false);
        }}
        data-focused={focused ? "true" : undefined}
      >
        {rows.map(({ node, depth }) => {
          const open = isOpen(node, expanded);
          const parent = Boolean(node.children?.length);
          return (
            <div
              key={node.id}
              data-id={node.id}
              role="treeitem"
              aria-level={depth + 1}
              aria-expanded={parent ? open : undefined}
              aria-selected={node.id === selected}
              title={node.tooltip}
              style={{ paddingLeft: depth * 8 + 4 }}
              onClick={() => {
                props.onSelect(node.id);
                if (node.clickable) props.onClick(node.id);
                else if (parent) props.onExpand(node.id, !open);
              }}
              onContextMenu={(e) => {
                e.preventDefault();
                props.onSelect(node.id);
                if (node.menu) props.onMenu(node.id, e.clientX, e.clientY);
              }}
            >
              <span
                className={`twistie codicon ${parent ? (open ? "codicon-chevron-down" : "codicon-chevron-right") : ""}`}
                onClick={(e) => {
                  if (!parent) return;
                  e.stopPropagation();
                  props.onExpand(node.id, !open);
                }}
              />
              <span className={`icon codicon ${node.icon ? `codicon-${node.icon}` : ""}`} />
              <span className="label">{node.label}</span>
              {node.description ? <span className="description">{node.description}</span> : null}
            </div>
          );
        })}
      </div>
      {hidden.length ? (
        <div className={INSTANCES_TREE_CLASS}>
          <div className="welcome">
            Not shown until you log in to catalyst-users: {hidden.join(", ")}.
            <button type="button" onClick={props.onLogin}>
              Log In to catalyst-users
            </button>
          </div>
        </div>
      ) : null}
    </>
  );
}
