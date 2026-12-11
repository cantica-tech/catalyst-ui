import type { AgentCandidate } from "catalyst-core";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AgentSettings } from "./AgentSettings.js";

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

const detected: AgentCandidate[] = [
  { id: "claude-code", binary: "claude", runnable: true, installed: true, foundIn: ["system", "vscode"] },
  { id: "gemini", binary: "gemini", runnable: false, installed: true, foundIn: ["system"] },
  { id: "codex", binary: null, runnable: false, installed: true, foundIn: ["system"] },
];

function radio(value: string): HTMLInputElement {
  const input = container.querySelector<HTMLInputElement>(`input[value="${value}"]`);
  if (!input) throw new Error(`no radio ${value}`);
  return input;
}

describe("AgentSettings (REQ-000141-UVqkd7cL, TEST-000110-UVqkd7cL)", () => {
  it("lists every detected agent, disabling one that cannot run and saying why", () => {
    act(() => {
      root.render(<AgentSettings detected={detected} active="claude-code" onPick={vi.fn()} onClose={vi.fn()} />);
    });
    expect(container.querySelector('[role="dialog"]')?.getAttribute("aria-modal")).toBe("true");
    expect(radio("claude-code").checked).toBe(true);
    expect(radio("claude-code").disabled).toBe(false);
    expect(radio("gemini").disabled).toBe(true);
    expect(radio("codex").disabled).toBe(true);
    const text = container.textContent;
    expect(text).toContain("this machine, VS Code");
    expect(text).toContain("`gemini` is not on PATH");
    expect(text).toContain("no command line catalyst can run");
    expect(radio("").checked).toBe(false);
  });

  it("reports a pick, and No agent as null", () => {
    const onPick = vi.fn();
    act(() => {
      root.render(<AgentSettings detected={detected} active={null} onPick={onPick} onClose={vi.fn()} />);
    });
    expect(radio("").checked).toBe(true);
    act(() => {
      radio("claude-code").click();
    });
    expect(onPick).toHaveBeenLastCalledWith("claude-code");
  });

  it("closes on Escape", () => {
    const onClose = vi.fn();
    act(() => {
      root.render(<AgentSettings detected={detected} active={null} onPick={vi.fn()} onClose={onClose} />);
    });
    act(() => {
      container
        .querySelector('[role="dialog"]')
        ?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    expect(onClose).toHaveBeenCalled();
  });
});
