import type { MenuEntry } from "catalyst-core";
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactElement } from "react";

/**
 * catalyst's own context menu (vscode-INSPECTOR-000004-UVqkd7cL, REQ-000125-UVqkd7cL): opened at a point (the clicked
 * row), kept inside the window, every entry at its first level in its group, a kind with several targets as a submenu
 * that opens on hover or the right arrow. An entry catalyst would refuse is greyed out, its reason on hover and below
 * its label; it is never chosen. Escape, a click outside, or choosing closes it. Host-agnostic: it only reports the
 * key of the entry chosen.
 */
export interface ContextMenuProps {
  entries: MenuEntry[];
  x: number;
  y: number;
  onChoose: (key: string) => void;
  onClose: () => void;
}

export const CONTEXT_MENU_CLASS = "catalyst-context-menu";

/** The menu's look, from VS Code's own menu colours, so it reads as a menu in every theme. */
export const CONTEXT_MENU_STYLES = `
.${CONTEXT_MENU_CLASS} {
  position: fixed;
  z-index: 1000;
  min-width: 220px;
  max-width: 420px;
  max-height: calc(100vh - 8px);
  overflow-y: auto;
  padding: 4px 0;
  background: var(--vscode-menu-background, #252526);
  color: var(--vscode-menu-foreground, #cccccc);
  border: 1px solid var(--vscode-menu-border, var(--vscode-widget-border, #454545));
  border-radius: 5px;
  box-shadow: 0 2px 8px var(--vscode-widget-shadow, rgba(0, 0, 0, 0.36));
  font-size: var(--vscode-font-size, 13px);
  outline: none;
}
.${CONTEXT_MENU_CLASS} [role="menuitem"] {
  display: flex;
  align-items: baseline;
  gap: 12px;
  padding: 3px 24px 3px 20px;
  cursor: default;
  white-space: nowrap;
  position: relative;
}
.${CONTEXT_MENU_CLASS} [role="menuitem"][data-active="true"] {
  background: var(--vscode-menu-selectionBackground, #04395e);
  color: var(--vscode-menu-selectionForeground, #ffffff);
}
.${CONTEXT_MENU_CLASS} [role="menuitem"][aria-disabled="true"] { opacity: 0.5; }
.${CONTEXT_MENU_CLASS} .why { display: block; font-size: 0.85em; opacity: 0.85; white-space: normal; }
.${CONTEXT_MENU_CLASS} .detail { margin-left: auto; opacity: 0.7; font-size: 0.9em; }
.${CONTEXT_MENU_CLASS} .arrow { position: absolute; right: 8px; }
.${CONTEXT_MENU_CLASS} [role="separator"] {
  height: 1px;
  margin: 4px 0;
  background: var(--vscode-menu-separatorBackground, #454545);
}
`;

/** Where the menu goes: at the point, moved left or up so it stays inside the window. */
export function placeMenu(
  x: number,
  y: number,
  size: { width: number; height: number },
  view: { width: number; height: number },
): { left: number; top: number } {
  const left = Math.max(4, Math.min(x, view.width - size.width - 4));
  const top = Math.max(4, Math.min(y, view.height - size.height - 4));
  return { left, top };
}

export function ContextMenu({ entries, x, y, onChoose, onClose }: ContextMenuProps): ReactElement {
  const ref = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState({ left: x, top: y });
  const [active, setActive] = useState(() => entries.findIndex((e) => e.state !== "denied"));
  const [open, setOpen] = useState<{ index: number; x: number; y: number } | undefined>();

  useLayoutEffect(() => {
    const box = ref.current?.getBoundingClientRect();
    if (box) setPlace(placeMenu(x, y, box, { width: window.innerWidth, height: window.innerHeight }));
    ref.current?.focus();
  }, [x, y]);

  useEffect(() => {
    // a click in a submenu is inside one of the menus: only a click outside every menu closes
    const away = (e: MouseEvent) => {
      const target = e.target;
      const inside =
        target instanceof Node &&
        Array.from(document.querySelectorAll(`.${CONTEXT_MENU_CLASS}`)).some((menu) => menu.contains(target));
      if (!inside) onClose();
    };
    const blur = () => {
      onClose();
    };
    document.addEventListener("mousedown", away);
    window.addEventListener("blur", blur);
    return () => {
      document.removeEventListener("mousedown", away);
      window.removeEventListener("blur", blur);
    };
  }, [onClose]);

  const openSubmenu = (index: number) => {
    const row = ref.current?.querySelectorAll<HTMLElement>('[role="menuitem"]')[index];
    const box = row?.getBoundingClientRect();
    setOpen(box ? { index, x: box.right - 2, y: box.top - 4 } : { index, x: place.left + 220, y: place.top });
  };

  const choose = (index: number) => {
    const entry = entries.at(index);
    if (!entry || entry.state === "denied") return;
    if (entry.children) {
      openSubmenu(index);
      return;
    }
    onChoose(entry.key);
  };

  const move = (step: number) => {
    if (entries.length === 0) return;
    let next = active;
    let tries = entries.length;
    while (tries-- > 0) {
      next = (next + step + entries.length) % entries.length;
      if (entries[next].state !== "denied") break;
    }
    setActive(next);
    setOpen(undefined);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (open) return; // the submenu handles its own keys
    if (e.key === "ArrowDown") move(1);
    else if (e.key === "ArrowUp") move(-1);
    else if (e.key === "Enter" || e.key === " ") choose(active);
    else if (e.key === "ArrowRight" && entries.at(active)?.children) openSubmenu(active);
    else if (e.key === "Escape" || e.key === "ArrowLeft") onClose();
    else return;
    e.preventDefault();
    e.stopPropagation();
  };

  const rows: ReactElement[] = [];
  entries.forEach((entry, index) => {
    if (index > 0 && entries[index - 1].group !== entry.group) {
      rows.push(<div key={`sep-${String(index)}`} role="separator" />);
    }
    const denied = entry.state === "denied";
    rows.push(
      <div
        key={entry.key}
        role="menuitem"
        aria-disabled={denied ? "true" : undefined}
        aria-haspopup={entry.children ? "menu" : undefined}
        data-key={entry.key}
        data-active={index === active ? "true" : undefined}
        title={entry.reason ?? entry.detail}
        onMouseEnter={() => {
          setActive(index);
          if (entry.children && !denied) openSubmenu(index);
          else setOpen(undefined);
        }}
        onClick={() => {
          choose(index);
        }}
      >
        <span>
          {entry.label}
          {denied && entry.reason ? <span className="why">{entry.reason}</span> : null}
        </span>
        {!denied && entry.detail && !entry.children ? <span className="detail">{entry.detail}</span> : null}
        {entry.children ? <span className="arrow">›</span> : null}
      </div>,
    );
  });

  const submenu = open ? entries[open.index] : undefined;
  return (
    <>
      <div
        ref={ref}
        className={CONTEXT_MENU_CLASS}
        role="menu"
        tabIndex={-1}
        style={{ left: place.left, top: place.top }}
        onKeyDown={onKeyDown}
        onContextMenu={(e) => {
          e.preventDefault();
        }}
      >
        {rows}
      </div>
      {submenu?.children && open ? (
        <ContextMenu
          entries={submenu.children}
          x={open.x}
          y={open.y}
          onChoose={onChoose}
          onClose={() => {
            setOpen(undefined);
            ref.current?.focus();
          }}
        />
      ) : null}
    </>
  );
}
