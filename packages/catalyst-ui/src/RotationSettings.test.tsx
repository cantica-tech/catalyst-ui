import type { MachineSettings } from "catalyst-core";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AgentSettings } from "./AgentSettings.js";
import { RotationSettings } from "./RotationSettings.js";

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

const settings: MachineSettings = {
  path: "/home/me/.catalyst/settings.toml",
  settings: {
    rotation: { logs: { period: "weekly", max_mib: 10, keep: 0 }, journal: { period: "daily", max_mib: 10 } },
  },
  defaults: {
    rotation: { logs: { period: "daily", max_mib: 10, keep: 30 }, journal: { period: "daily", max_mib: 10 } },
  },
};

/** A Rotation field by its id suffix: a period's select or a number's input. */
const field = (id: string): HTMLInputElement | HTMLSelectElement => {
  const found = container.querySelector<HTMLInputElement | HTMLSelectElement>(`#catalyst-rotation-${id}`);
  if (!found) throw new Error(`no field ${id}`);
  return found;
};

/** Sets a React-controlled field's value the way typing does. */
function type(input: HTMLInputElement | HTMLSelectElement, value: string): void {
  const proto = input instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, "value")?.set?.call(input, value);
  input.dispatchEvent(new Event(input instanceof HTMLSelectElement ? "change" : "input", { bubbles: true }));
}

describe("RotationSettings (REQ-000144-UVqkd7cL, TEST-000117-UVqkd7cL)", () => {
  it("shows catalyst's values, where it keeps them, and which are at their default", () => {
    act(() => {
      root.render(<RotationSettings settings={settings} error="" onSet={vi.fn()} onReset={vi.fn()} />);
    });
    expect(container.textContent).toContain("/home/me/.catalyst/settings.toml");
    expect(container.textContent).toContain("Machine-wide");
    expect(field("logs-period").value).toBe("weekly");
    expect(field("logs-max_mib").value).toBe("10");
    expect(field("logs-keep").value).toBe("0");
    expect(field("journal-period").value).toBe("daily");
    expect(container.querySelector("#catalyst-rotation-journal-keep")).toBeNull(); // journal archives are never deleted
    const defaults = Array.from(container.querySelectorAll("button")).map((b) => b.disabled);
    expect(defaults).toEqual([false, true, false, true, true]);
  });

  it("reports a period picked, a count committed, and a reset", () => {
    const onSet = vi.fn();
    const onReset = vi.fn();
    act(() => {
      root.render(<RotationSettings settings={settings} error="" onSet={onSet} onReset={onReset} />);
    });
    act(() => {
      type(field("journal-period"), "monthly");
    });
    expect(onSet).toHaveBeenLastCalledWith("rotation.journal.period", "monthly");
    const maxMib = field("logs-max_mib");
    act(() => {
      type(maxMib, "25");
    });
    act(() => {
      maxMib.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
    });
    expect(onSet).toHaveBeenLastCalledWith("rotation.logs.max_mib", 25);
    act(() => {
      container.querySelector<HTMLButtonElement>('button[aria-label^="Logs: period"]')?.click();
    });
    expect(onReset).toHaveBeenCalledWith("rotation.logs.period");
  });

  it("puts back catalyst's value for a count that is not a whole number", () => {
    const onSet = vi.fn();
    act(() => {
      root.render(<RotationSettings settings={settings} error="" onSet={onSet} onReset={vi.fn()} />);
    });
    const keep = field("logs-keep");
    act(() => {
      type(keep, "-3");
    });
    act(() => {
      keep.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    });
    expect(onSet).not.toHaveBeenCalled();
    expect(keep.value).toBe("0");
  });

  it("shows catalyst's refusal", () => {
    act(() => {
      root.render(
        <RotationSettings settings={null} error="no such command: settings" onSet={vi.fn()} onReset={vi.fn()} />,
      );
    });
    expect(container.querySelector('[role="alert"]')?.textContent).toBe("no such command: settings");
  });

  it("sits in the Settings panel, below the agents", () => {
    act(() => {
      root.render(
        <AgentSettings detected={[]} active={null} onPick={vi.fn()} onClose={vi.fn()}>
          <RotationSettings settings={settings} error="" onSet={vi.fn()} onReset={vi.fn()} />
        </AgentSettings>,
      );
    });
    expect(container.querySelector('[role="dialog"] fieldset legend')?.textContent).toBe("Rotation");
  });
});
