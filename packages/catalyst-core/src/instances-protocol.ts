/**
 * The Instances view drawn by a host's webview (vscode-INSPECTOR-000001, 000004; REQ-000125-UVqkd7cL): the tree as
 * plain data, catalyst's own context menu's entries, and the messages between the host and the view. Shared by the
 * host that builds them and the component (`catalyst-ui`) that draws them.
 */

/** One row of the tree, with what it holds. */
export interface InstancesNode {
  /** Stable across updates: expand state, selection and reveal key on it. */
  id: string;
  label: string;
  description?: string;
  /** Plain text or markdown, shown on hover. */
  tooltip?: string;
  /** A codicon's name (`bug`, `law`, `bell-dot`…). */
  icon?: string;
  /** How it opens first: `none` (a leaf), `collapsed` or `expanded`. */
  collapsible: "none" | "collapsed" | "expanded";
  /** A click runs something (opens the entity, the journal, the set-up…). */
  clickable: boolean;
  /** It has a context menu. */
  menu: boolean;
  children?: InstancesNode[];
}

/** One entry of catalyst's context menu: an action, or a submenu of them. */
export interface MenuEntry {
  /** What the host runs when it is chosen (an action's id); a submenu's own key is never run. */
  key: string;
  label: string;
  /** Entries of one group are drawn together, groups separated. */
  group: string;
  /** `enabled`; `denied` (catalyst would refuse: `reason`); `unknown` (catalyst decides on click). */
  state: "enabled" | "denied" | "unknown";
  detail?: string;
  reason?: string;
  children?: MenuEntry[];
}

/** What the host sends the view. */
export type InstancesHostMessage =
  | { type: "tree"; roots: InstancesNode[]; loggedIn: boolean }
  | { type: "patch"; nodes: { id: string; label: string }[] }
  | { type: "menu"; id: string; x: number; y: number; entries: MenuEntry[] }
  | { type: "reveal"; id: string; focus: boolean };

/** What the view sends the host. */
export type InstancesViewMessage =
  | { type: "ready" }
  | { type: "click"; id: string }
  | { type: "menu"; id: string; x: number; y: number }
  | { type: "choose"; id: string; key: string }
  | { type: "login" };
