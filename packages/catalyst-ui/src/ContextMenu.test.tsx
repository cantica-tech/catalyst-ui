import type { InstancesNode, MenuEntry } from "catalyst-core";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ContextMenu, placeMenu } from "./ContextMenu.js";
import { ancestorsOf, InstancesTree, visibleRows } from "./InstancesTree.js";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;
beforeEach(() => {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => {
    root.unmount();
  });
  container.remove();
});

const ENTRIES: MenuEntry[] = [
  { key: "open", label: "Open", group: "1_open", state: "enabled" },
  {
    key: "submenu:status:",
    label: "Move to",
    group: "3_change",
    state: "enabled",
    children: [
      { key: "status:Fixed", label: "Move to Fixed", group: "3_change", state: "enabled" },
      { key: "status:Closed", label: "Move to Closed", group: "3_change", state: "enabled" },
    ],
  },
  { key: "rename", label: "Rename…", group: "3_change", state: "enabled" },
  {
    key: "share-push",
    label: "Publish my changes…",
    group: "5_share",
    state: "denied",
    reason: "no grant allows /share",
  },
];
/** The one element `selector` finds; the test fails when there is none. */
function one(selector: string): HTMLElement {
  const found = document.querySelector<HTMLElement>(selector);
  if (!found) throw new Error(`no ${selector}`);
  return found;
}
const items = () => Array.from(document.querySelectorAll<HTMLElement>('[role="menuitem"]'));
const press = (key: string, target: Element = document.activeElement ?? document.body) => {
  act(() => {
    target.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
  });
};

describe("ContextMenu (REQ-000125)", () => {
  it("shows every entry at its first level, groups separated, a refused one greyed with its reason", () => {
    act(() => {
      root.render(<ContextMenu entries={ENTRIES} x={10} y={20} onChoose={vi.fn()} onClose={vi.fn()} />);
    });
    expect(items().map((i) => i.dataset.key)).toEqual(["open", "submenu:status:", "rename", "share-push"]);
    expect(document.querySelectorAll('[role="separator"]').length).toBe(2);
    const denied = items()[3];
    expect(denied.getAttribute("aria-disabled")).toBe("true");
    expect(denied.textContent).toContain("no grant allows /share");
  });

  it("opens a submenu and chooses in it; never chooses a refused entry", () => {
    const onChoose = vi.fn();
    act(() => {
      root.render(<ContextMenu entries={ENTRIES} x={10} y={20} onChoose={onChoose} onClose={vi.fn()} />);
    });
    act(() => {
      items()[3].click();
    });
    expect(onChoose).not.toHaveBeenCalled();
    act(() => {
      items()[1].click();
    });
    const sub = items().filter((i) => i.dataset.key?.startsWith("status:"));
    expect(sub.map((i) => i.textContent)).toEqual(["Move to Fixed", "Move to Closed"]);
    act(() => {
      sub[1].click();
    });
    expect(onChoose).toHaveBeenCalledWith("status:Closed");
  });

  it("moves with the arrow keys, chooses with Enter, closes with Escape and a click outside", () => {
    const onChoose = vi.fn();
    const onClose = vi.fn();
    act(() => {
      root.render(<ContextMenu entries={ENTRIES} x={10} y={20} onChoose={onChoose} onClose={onClose} />);
    });
    const menu = one('[role="menu"]');
    press("ArrowDown", menu);
    press("ArrowDown", menu);
    press("Enter", menu);
    expect(onChoose).toHaveBeenCalledWith("rename");
    press("Escape", menu);
    expect(onClose).toHaveBeenCalledTimes(1);
    act(() => {
      document.body.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    });
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it("stays inside the window", () => {
    expect(placeMenu(780, 590, { width: 200, height: 300 }, { width: 800, height: 600 })).toEqual({
      left: 596,
      top: 296,
    });
    expect(placeMenu(10, 10, { width: 200, height: 300 }, { width: 800, height: 600 })).toEqual({ left: 10, top: 10 });
  });
});

const TREE: InstancesNode[] = [
  {
    id: "d",
    label: "catalyst-ui",
    collapsible: "expanded",
    clickable: false,
    menu: true,
    children: [
      {
        id: "d/bugs",
        label: "Bugs (1)",
        icon: "bug",
        collapsible: "collapsed",
        clickable: false,
        menu: true,
        children: [{ id: "d/bugs/1", label: "BUG-1", collapsible: "none", clickable: true, menu: true }],
      },
    ],
  },
];

describe("InstancesTree (REQ-000125)", () => {
  it("lists open rows only, and finds a row's ancestors", () => {
    expect(visibleRows(TREE, {}).map((r) => r.node.id)).toEqual(["d", "d/bugs"]);
    expect(visibleRows(TREE, { "d/bugs": true }).map((r) => r.node.id)).toEqual(["d", "d/bugs", "d/bugs/1"]);
    expect(ancestorsOf(TREE, "d/bugs/1")).toEqual(["d", "d/bugs"]);
  });

  it("asks for a row's menu at the right-click, runs a click, and opens a folder", () => {
    const onMenu = vi.fn();
    const onClick = vi.fn();
    const onExpand = vi.fn();
    act(() => {
      root.render(
        <InstancesTree
          roots={TREE}
          loggedIn
          expanded={{ "d/bugs": true }}
          onExpand={onExpand}
          onSelect={vi.fn()}
          onClick={onClick}
          onMenu={onMenu}
          onLogin={vi.fn()}
        />,
      );
    });
    const row = one('[data-id="d/bugs/1"]');
    act(() => {
      row.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, clientX: 40, clientY: 66 }));
    });
    expect(onMenu).toHaveBeenCalledWith("d/bugs/1", 40, 66);
    act(() => {
      row.click();
    });
    expect(onClick).toHaveBeenCalledWith("d/bugs/1");
    act(() => {
      one('[data-id="d/bugs"]').click();
    });
    expect(onExpand).toHaveBeenCalledWith("d/bugs", false);
  });

  it("scrolls to a row when it is selected or revealed, never when the rows are only rebuilt (BUG-000050)", () => {
    const scrolled: (string | undefined)[] = [];
    const scroll = vi.fn(function (this: HTMLElement) {
      scrolled.push(this.dataset.id);
    });
    const proto = Element.prototype as { scrollIntoView?: unknown }; // jsdom draws nothing, so it scrolls nothing
    const original = proto.scrollIntoView;
    proto.scrollIntoView = scroll;
    vi.stubGlobal("CSS", { escape: (id: string) => id }); // jsdom has no CSS.escape; these ids need none
    const draw = (roots: InstancesNode[], expanded: Record<string, boolean>, selected?: string, revealed?: number) => {
      act(() => {
        root.render(
          <InstancesTree
            roots={roots}
            loggedIn
            expanded={expanded}
            onExpand={vi.fn()}
            selected={selected}
            revealed={revealed}
            onSelect={vi.fn()}
            onClick={vi.fn()}
            onMenu={vi.fn()}
            onLogin={vi.fn()}
          />,
        );
      });
    };
    const scrolledTo = () => scrolled;
    try {
      // revealed before its folder is open: scrolled to once the folder opens and the row is drawn
      draw(TREE, {}, "d/bugs/1", 1);
      expect(scroll).not.toHaveBeenCalled();
      draw(TREE, { "d/bugs": true }, "d/bugs/1", 1);
      expect(scrolledTo()).toEqual(["d/bugs/1"]);
      // a refresh and an hourglass patch rebuild the rows: the person's scrolling is left alone
      draw(structuredClone(TREE), { "d/bugs": true }, "d/bugs/1", 1);
      const turn = (nodes: InstancesNode[]): InstancesNode[] =>
        nodes.map((n) => ({
          ...n,
          label: n.id === "d/bugs/1" ? "BUG-1 ⏳" : n.label,
          ...(n.children ? { children: turn(n.children) } : {}),
        }));
      const patched = turn(TREE);
      draw(patched, { "d/bugs": true }, "d/bugs/1", 1);
      expect(scroll).toHaveBeenCalledTimes(1);
      // another selection scrolls; revealing the selected row again scrolls to it again
      draw(patched, { "d/bugs": true }, "d/bugs", 1);
      draw(patched, { "d/bugs": true }, "d/bugs", 2);
      expect(scrolledTo()).toEqual(["d/bugs/1", "d/bugs", "d/bugs"]);
    } finally {
      proto.scrollIntoView = original;
      vi.unstubAllGlobals();
    }
  });

  it("shows only why and the login while no one is logged in", () => {
    const onLogin = vi.fn();
    act(() => {
      root.render(
        <InstancesTree
          roots={TREE}
          loggedIn={false}
          expanded={{}}
          onExpand={vi.fn()}
          onSelect={vi.fn()}
          onClick={vi.fn()}
          onMenu={vi.fn()}
          onLogin={onLogin}
        />,
      );
    });
    expect(document.querySelector('[role="treeitem"]')).toBeNull();
    act(() => {
      one("button").click();
    });
    expect(onLogin).toHaveBeenCalled();
  });

  it("shows the single-user projects, and the login for the others, while no one is logged in (BUG-000088-UVqkd7cL)", () => {
    const onLogin = vi.fn();
    act(() => {
      root.render(
        <InstancesTree
          roots={TREE}
          loggedIn
          hidden={["shop", "billing"]}
          expanded={{}}
          onExpand={vi.fn()}
          onSelect={vi.fn()}
          onClick={vi.fn()}
          onMenu={vi.fn()}
          onLogin={onLogin}
        />,
      );
    });
    expect(document.querySelector('[role="treeitem"]')).not.toBeNull();
    expect(one(".welcome").textContent).toContain("shop, billing");
    act(() => {
      one(".welcome button").click();
    });
    expect(onLogin).toHaveBeenCalled();
  });
});
