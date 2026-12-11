import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { agentMenuEntries, AgentTitle, pickFromKey } from "./AgentTitle.js";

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

describe("AgentTitle (vscode-AGENT-000002-UVqkd7cL, REQ-000139-UVqkd7cL)", () => {
  it("reads Catalyst, the agent icon, then the agent's name in italics", () => {
    act(() => {
      root.render(<AgentTitle active="claude-code" choices={["claude-code"]} onPick={() => undefined} />);
    });
    const title = container.querySelector('[role="heading"]');
    expect(title?.textContent).toBe("Catalystclaude-code");
    expect(title?.querySelector("em")?.textContent).toBe("claude-code");
    const icon = title?.querySelector("svg");
    expect(icon?.getAttribute("data-crossed")).toBe("false");
    // the icon comes before the name
    const button = title?.querySelector("button");
    expect(button?.firstElementChild?.tagName.toLowerCase()).toBe("svg");
    expect(button?.getAttribute("aria-label")).toBe("Active agent: claude-code");
  });

  it("with no agent, shows the icon crossed from top right to bottom left and no name", () => {
    act(() => {
      root.render(<AgentTitle active={null} choices={[]} onPick={() => undefined} />);
    });
    const icon = container.querySelector("svg");
    expect(icon?.getAttribute("data-crossed")).toBe("true");
    const cross = icon?.querySelector("line.agent-cross");
    expect([cross?.getAttribute("x1"), cross?.getAttribute("y1")]).toEqual(["60", "4"]); // top right
    expect([cross?.getAttribute("x2"), cross?.getAttribute("y2")]).toEqual(["4", "60"]); // bottom left
    expect(container.querySelector("em")).toBeNull();
    expect(container.querySelector("button")?.getAttribute("aria-label")).toBe("No active agent");
  });

  it("lists the agents and No agent on click, and reports the pick", () => {
    const onPick = vi.fn();
    act(() => {
      root.render(<AgentTitle active="claude-code" choices={["claude-code", "copilot"]} onPick={onPick} />);
    });
    act(() => {
      container.querySelector("button")?.click();
    });
    const items = Array.from(document.querySelectorAll('[role="menuitem"]'));
    expect(items.map((i) => i.textContent)).toEqual(["claude-codeactive", "copilot", "No agent"]);
    act(() => {
      (items[1] as HTMLElement).click();
    });
    expect(onPick).toHaveBeenCalledWith("copilot");
  });
});

describe("agentMenuEntries / pickFromKey", () => {
  it("marks the active entry and maps keys back, refusing anything else", () => {
    const entries = agentMenuEntries(null, ["codex"]);
    expect(entries.map((e) => [e.key, e.detail])).toEqual([
      ["agent:codex", undefined],
      ["none", "active"],
    ]);
    expect(pickFromKey("agent:codex", ["codex"])).toBe("codex");
    expect(pickFromKey("none", ["codex"])).toBeNull();
    expect(pickFromKey("agent:other", ["codex"])).toBeUndefined();
    expect(pickFromKey("open", ["codex"])).toBeUndefined();
  });
});
