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
  /** `loggedIn`: whether anything may be shown; `hidden`: the multi-user projects left out until someone logs in. */
  | { type: "tree"; roots: InstancesNode[]; loggedIn: boolean; hidden?: string[] }
  | { type: "patch"; nodes: { id: string; label: string }[] }
  | { type: "menu"; id: string; x: number; y: number; entries: MenuEntry[] }
  | { type: "reveal"; id: string; focus: boolean }
  | { type: "agent"; active: string | null; choices: string[] }
  | {
      type: "upgrade";
      offers: UpgradeOffer[];
      /** The agent the upgrade will run with; none disables it. */
      agent: string | null;
      /** The kernel this UI requires; below it, entities may not parse. */
      required: string;
      /** False when the release tags could not be read: the verified version alone is listed. */
      tagsRead: boolean;
    };

/** What the view sends the host. */
export type InstancesViewMessage =
  | { type: "ready" }
  | { type: "click"; id: string }
  | { type: "menu"; id: string; x: number; y: number }
  | { type: "choose"; id: string; key: string }
  | { type: "login" }
  /** A pick in the title's agent list: a name, or null for "No agent". */
  | { type: "pickAgent"; agent: string | null }
  /** Upgrade pressed: each checked deployment and the version picked for it. */
  | { type: "upgrade"; choices: UpgradeChoice[] }
  /** The upgrade modal closed without upgrading; `forever` is "Don't ask again". */
  | { type: "upgradeDismiss"; forever: boolean };

/**
 * One deployment the upgrade modal offers (REQ-000139-UVqkd7cL,
 * vscode-ONBOARDING-000002-UVqkd7cL): its versions newest first, never above
 * the verified kernel.
 */
export interface UpgradeOffer {
  /** Identifies the deployment to the host (its project root). */
  key: string;
  name: string;
  deployed: string;
  versions: string[];
  /** Below the version this UI requires: some entities may not parse correctly. */
  belowRequired: boolean;
}

/** A deployment to upgrade and the version picked for it. */
export interface UpgradeChoice {
  key: string;
  version: string;
}

/**
 * The upgrade choices a view sent, which are untrusted (B-02): only a
 * deployment that was offered, with a version offered for it, each once;
 * anything else is dropped. Empty when nothing valid remains.
 */
export function parseUpgradeChoices(value: unknown, offers: readonly UpgradeOffer[]): UpgradeChoice[] {
  if (!Array.isArray(value)) return [];
  const byKey = new Map(offers.map((o) => [o.key, o]));
  const chosen = new Map<string, string>();
  for (const item of value as unknown[]) {
    if (typeof item !== "object" || item === null) continue;
    const { key, version } = item as { key?: unknown; version?: unknown };
    if (typeof key !== "string" || typeof version !== "string") continue;
    const offer = byKey.get(key);
    if (!offer?.versions.includes(version) || chosen.has(key)) continue;
    chosen.set(key, version);
  }
  return [...chosen].map(([key, version]) => ({ key, version }));
}
