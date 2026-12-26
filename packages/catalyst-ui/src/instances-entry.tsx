import type { InstancesHostMessage, InstancesNode, InstancesViewMessage, MenuEntry, UpgradeOffer } from "catalyst-core";
import { useCallback, useEffect, useState, type ReactElement } from "react";
import { createRoot } from "react-dom/client";

import { AgentTitle, AGENT_TITLE_STYLES } from "./AgentTitle.js";
import { ContextMenu, CONTEXT_MENU_STYLES } from "./ContextMenu.js";
import { ancestorsOf, InstancesTree, INSTANCES_TREE_STYLES } from "./InstancesTree.js";
import { UpgradeModal, UPGRADE_MODAL_STYLES } from "./UpgradeModal.js";

/**
 * The Instances view's webview (REQ-000125-UVqkd7cL): the tree the host sends, catalyst's own context menu at the row
 * right-clicked, and the person's open rows kept in the view's saved state across reloads. Above it, the title
 * "[agent icon] *agent*" with its picker; over it, the upgrade modal when the host offers one
 * (REQ-000139-UVqkd7cL).
 */
declare function acquireVsCodeApi(): {
  postMessage(message: InstancesViewMessage): void;
  getState(): unknown;
  setState(state: unknown): void;
};

const host = typeof acquireVsCodeApi === "function" ? acquireVsCodeApi() : undefined;
const saved = (host?.getState() ?? {}) as { expanded?: Record<string, boolean> };

/** Replace the labels the host patched (a bug's hourglass turning), leaving the rest as it is. */
function patched(nodes: InstancesNode[], labels: Map<string, string>): InstancesNode[] {
  return nodes.map((n) => {
    const label = labels.get(n.id);
    const children = n.children ? patched(n.children, labels) : undefined;
    return label === undefined && children === n.children ? n : { ...n, ...(label ? { label } : {}), children };
  });
}

function App(): ReactElement {
  const [roots, setRoots] = useState<InstancesNode[]>([]);
  const [loggedIn, setLoggedIn] = useState(true);
  const [hidden, setHidden] = useState<string[]>([]);
  const [expanded, setExpanded] = useState<Record<string, boolean>>(saved.expanded ?? {});
  const [selected, setSelected] = useState<string | undefined>();
  // Counts the host's reveals, so revealing the row already selected scrolls to it again (BUG-000050-UVqkd7cL).
  const [revealed, setRevealed] = useState(0);
  const [menu, setMenu] = useState<{ id: string; x: number; y: number; entries: MenuEntry[] } | undefined>();
  const [agent, setAgent] = useState<{ active: string | null; choices: string[] }>({ active: null, choices: [] });
  const [upgrade, setUpgrade] = useState<
    { offers: UpgradeOffer[]; agent: string | null; required: string; tagsRead: boolean } | undefined
  >();

  const expand = useCallback((id: string, open: boolean) => {
    setExpanded((before) => {
      const next = { ...before, [id]: open };
      host?.setState({ expanded: next });
      return next;
    });
  }, []);

  useEffect(() => {
    const onMessage = (event: MessageEvent<InstancesHostMessage>) => {
      const m = event.data;
      if (m.type === "tree") {
        setRoots(m.roots);
        setLoggedIn(m.loggedIn);
        setHidden(m.hidden ?? []);
      } else if (m.type === "patch") {
        setRoots((before) => patched(before, new Map(m.nodes.map((n) => [n.id, n.label]))));
      } else if (m.type === "menu") {
        setMenu({ id: m.id, x: m.x, y: m.y, entries: m.entries });
      } else if (m.type === "agent") {
        setAgent({ active: m.active, choices: m.choices });
        setUpgrade((u) => (u ? { ...u, agent: m.active } : u));
      } else if (m.type === "upgrade") {
        setUpgrade(
          m.offers.length
            ? { offers: m.offers, agent: m.agent, required: m.required, tagsRead: m.tagsRead }
            : undefined,
        );
      } else {
        setRoots((current) => {
          for (const id of ancestorsOf(current, m.id) ?? []) expand(id, true);
          return current;
        });
        setSelected(m.id);
        setRevealed((n) => n + 1);
        if (m.focus) document.querySelector<HTMLElement>('[role="tree"]')?.focus();
      }
    };
    window.addEventListener("message", onMessage);
    host?.postMessage({ type: "ready" });
    return () => {
      window.removeEventListener("message", onMessage);
    };
  }, [expand]);

  return (
    <>
      <AgentTitle
        active={agent.active}
        choices={agent.choices}
        onPick={(picked) => {
          host?.postMessage({ type: "pickAgent", agent: picked });
        }}
      />
      <InstancesTree
        roots={roots}
        loggedIn={loggedIn}
        hidden={hidden}
        expanded={expanded}
        onExpand={expand}
        selected={selected}
        revealed={revealed}
        onSelect={setSelected}
        onClick={(id) => {
          host?.postMessage({ type: "click", id });
        }}
        onMenu={(id, x, y) => {
          setMenu(undefined);
          host?.postMessage({ type: "menu", id, x, y });
        }}
        onLogin={() => {
          host?.postMessage({ type: "login" });
        }}
      />
      {menu ? (
        <ContextMenu
          entries={menu.entries}
          x={menu.x}
          y={menu.y}
          onChoose={(key) => {
            const id = menu.id;
            setMenu(undefined);
            host?.postMessage({ type: "choose", id, key });
          }}
          onClose={() => {
            setMenu(undefined);
            document.querySelector<HTMLElement>('[role="tree"]')?.focus();
          }}
        />
      ) : null}
      {upgrade ? (
        <UpgradeModal
          offers={upgrade.offers}
          agent={upgrade.agent}
          required={upgrade.required}
          tagsRead={upgrade.tagsRead}
          onUpgrade={(choices) => {
            setUpgrade(undefined);
            host?.postMessage({ type: "upgrade", choices });
          }}
          onDismiss={(forever) => {
            setUpgrade(undefined);
            host?.postMessage({ type: "upgradeDismiss", forever });
          }}
        />
      ) : null}
    </>
  );
}

/** The view's styles, under the page's nonce (its content security policy allows no other style). */
const style = document.createElement("style");
style.nonce = (document.currentScript as HTMLScriptElement | null)?.nonce ?? "";
style.textContent = `
body { margin: 0; padding: 0; color: var(--vscode-foreground); font-family: var(--vscode-font-family, sans-serif); }
${AGENT_TITLE_STYLES}${INSTANCES_TREE_STYLES}${CONTEXT_MENU_STYLES}${UPGRADE_MODAL_STYLES}`;
document.head.appendChild(style);

const container = document.getElementById("root");
if (container) createRoot(container).render(<App />);
