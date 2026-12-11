import type { MenuEntry } from "catalyst-core";
import { useRef, useState, type ReactElement } from "react";

import { AgentIcon } from "./AgentIcon.js";
import { ContextMenu } from "./ContextMenu.js";

/**
 * The title "Catalyst [agent icon] *agent name*" (REQ-000139-UVqkd7cL; vscode-AGENT-000002-UVqkd7cL,
 * electron-AGENTWINDOW-000002-UVqkd7cL): the active agent's name in italics after its icon, or "Catalyst" and the icon
 * crossed from top right to bottom left when no agent is used or selected. The icon and the name are one button that
 * lists the agents to pick, and "No agent". Host-agnostic: it reports the pick, a name or `null`.
 */
export interface AgentTitleProps {
  /** The active agent's name, or null for none. */
  active: string | null;
  /** The agents the person may pick ("No agent" is always added). */
  choices: string[];
  /** A pick: a name of `choices`, or null for "No agent". Absent: the title only shows. */
  onPick?: (agent: string | null) => void;
}

export const AGENT_TITLE_CLASS = "catalyst-agent-title";

/** The key of the "No agent" entry; an agent's key is its name prefixed with `agent:`. */
export const NO_AGENT_KEY = "none";

/** The title's look: VS Code's side-bar title colours, with fallbacks for other hosts. */
export const AGENT_TITLE_STYLES = `
.${AGENT_TITLE_CLASS} {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 4px 12px;
  font-size: 12px;
  font-weight: 600;
  color: var(--vscode-sideBarTitle-foreground, var(--vscode-foreground, inherit));
  --catalyst-title-background: var(--vscode-sideBar-background, #1e1e1e);
}
.${AGENT_TITLE_CLASS} button {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 1px 4px;
  border: 1px solid transparent;
  border-radius: 3px;
  background: none;
  color: inherit;
  font: inherit;
  cursor: pointer;
}
.${AGENT_TITLE_CLASS} button:hover { background: var(--vscode-toolbar-hoverBackground, rgba(127, 127, 127, 0.2)); }
.${AGENT_TITLE_CLASS} button:focus-visible { outline: 1px solid var(--vscode-focusBorder, #007fd4); }
.${AGENT_TITLE_CLASS} em { font-style: italic; font-weight: 400; }
`;

/** The picker's entries: each agent, then "No agent"; the active one says so. */
export function agentMenuEntries(active: string | null, choices: string[]): MenuEntry[] {
  return [
    ...choices.map((name): MenuEntry => ({
      key: `agent:${name}`,
      label: name,
      group: "1_agents",
      state: "enabled",
      ...(name === active ? { detail: "active" } : {}),
    })),
    {
      key: NO_AGENT_KEY,
      label: "No agent",
      group: "2_none",
      state: "enabled",
      ...(active === null ? { detail: "active" } : {}),
    },
  ];
}

/** What a picker key means: an agent's name, null for "No agent", undefined for anything else. */
export function pickFromKey(key: string, choices: string[]): string | null | undefined {
  if (key === NO_AGENT_KEY) return null;
  if (!key.startsWith("agent:")) return undefined;
  const name = key.slice("agent:".length);
  return choices.includes(name) ? name : undefined;
}

export function AgentTitle({ active, choices, onPick }: AgentTitleProps): ReactElement {
  const [menu, setMenu] = useState<{ x: number; y: number } | undefined>();
  const button = useRef<HTMLButtonElement>(null);
  const label = active ? `Active agent: ${active}` : "No active agent";
  const badge = (
    <>
      <AgentIcon size={14} crossed={active === null} />
      {active ? <em>{active}</em> : null}
    </>
  );
  return (
    <div className={AGENT_TITLE_CLASS} role="heading" aria-level={1}>
      <span>Catalyst</span>
      {onPick ? (
        <button
          ref={button}
          type="button"
          aria-label={label}
          aria-haspopup="menu"
          aria-expanded={menu !== undefined}
          title={`${label} — click to pick another`}
          onClick={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            setMenu(menu ? undefined : { x: r.left, y: r.bottom });
          }}
        >
          {badge}
        </button>
      ) : (
        <span aria-label={label} title={label} style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
          {badge}
        </span>
      )}
      {menu && onPick ? (
        <ContextMenu
          entries={agentMenuEntries(active, choices)}
          x={menu.x}
          y={menu.y}
          onChoose={(key) => {
            setMenu(undefined);
            const pick = pickFromKey(key, choices);
            if (pick !== undefined) onPick(pick);
          }}
          onClose={() => {
            setMenu(undefined);
            button.current?.focus();
          }}
        />
      ) : null}
    </div>
  );
}
