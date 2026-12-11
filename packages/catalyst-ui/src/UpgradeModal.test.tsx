import type { UpgradeOffer } from "catalyst-core";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { upgradeChoices, UpgradeModal } from "./UpgradeModal.js";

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

const OFFERS: UpgradeOffer[] = [
  { key: "/p/a", name: "alpha", deployed: "0.132.0", versions: ["0.134.0", "0.133.0"], belowRequired: false },
  { key: "/p/b", name: "beta", deployed: "0.50.0", versions: ["0.134.0"], belowRequired: true },
];

function render(agent: string | null, onUpgrade = vi.fn(), onDismiss = vi.fn(), tagsRead = true) {
  act(() => {
    root.render(
      <UpgradeModal
        offers={OFFERS}
        agent={agent}
        required="0.54.0"
        tagsRead={tagsRead}
        onUpgrade={onUpgrade}
        onDismiss={onDismiss}
      />,
    );
  });
  return { onUpgrade, onDismiss };
}

function button(label: string): HTMLButtonElement {
  const found = Array.from(container.querySelectorAll("button")).find((b) => b.textContent === label);
  if (!found) throw new Error(`no ${label} button`);
  return found;
}

describe("UpgradeModal (vscode-ONBOARDING-000002-UVqkd7cL, REQ-000139-UVqkd7cL)", () => {
  it("is a modal dialog listing each deployment's versions, newest first and preselected", () => {
    render("claude-code");
    const dialog = container.querySelector('[role="dialog"]');
    expect(dialog?.getAttribute("aria-modal")).toBe("true");
    const selects = Array.from(container.querySelectorAll("select"));
    expect(selects.map((s) => Array.from(s.options).map((o) => o.value))).toEqual([
      ["0.134.0", "0.133.0"],
      ["0.134.0"],
    ]);
    expect(selects.map((s) => s.value)).toEqual(["0.134.0", "0.134.0"]);
    expect(container.textContent).toContain('"beta" is below the 0.54.0');
    expect(container.querySelector(".agent em")?.textContent).toBe("claude-code");
  });

  it("sends the checked deployments with the versions picked", () => {
    const { onUpgrade } = render("claude-code");
    const [first] = Array.from(container.querySelectorAll("select"));
    act(() => {
      first.value = "0.133.0";
      first.dispatchEvent(new Event("change", { bubbles: true }));
    });
    act(() => {
      (container.querySelectorAll('input[type="checkbox"]')[1] as HTMLInputElement).click();
    });
    act(() => {
      button("Upgrade").click();
    });
    expect(onUpgrade).toHaveBeenCalledWith([{ key: "/p/a", version: "0.133.0" }]);
  });

  it("cannot upgrade with no agent, and says to pick one", () => {
    const { onUpgrade } = render(null);
    expect(button("Upgrade").disabled).toBe(true);
    expect(container.textContent).toContain("No agent is selected");
    expect(container.textContent).toContain("Catalyst: Select Agent"); // BUG-000054-UVqkd7cL
    expect(container.querySelector(".agent svg")?.getAttribute("data-crossed")).toBe("true");
    act(() => {
      button("Upgrade").click();
    });
    expect(onUpgrade).not.toHaveBeenCalled();
  });

  it("closes for now on Not now or Escape, for good on Don't ask again", () => {
    const { onDismiss } = render("claude-code");
    act(() => {
      button("Not now").click();
    });
    act(() => {
      button("Don't ask again").click();
    });
    act(() => {
      container
        .querySelector('[role="dialog"]')
        ?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    expect(onDismiss.mock.calls).toEqual([[false], [true], [false]]);
  });

  it("says when the releases could not be read", () => {
    render("claude-code", vi.fn(), vi.fn(), false);
    expect(container.textContent).toContain("releases could not be read");
  });
});

describe("upgradeChoices", () => {
  it("defaults to every deployment at its newest version", () => {
    expect(upgradeChoices(OFFERS, {}, {})).toEqual([
      { key: "/p/a", version: "0.134.0" },
      { key: "/p/b", version: "0.134.0" },
    ]);
  });
});
