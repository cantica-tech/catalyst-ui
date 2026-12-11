import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { plainAgentTitle } from "catalyst-core";
import { describe, expect, it } from "vitest";

import { installedAgents, loadAgentPick, saveAgentPick } from "./agent.js";

describe("the desktop app's active agent (electron-AGENTWINDOW-000002-UVqkd7cL, REQ-000139-UVqkd7cL)", () => {
  it("offers the agents catalyst agent status reports installed", () => {
    const status = JSON.stringify([
      { agent: "claude-code", installed: true, parts: {} },
      { agent: "cursor", installed: false, parts: {} },
      { agent: "codex", installed: true, parts: {} },
      { installed: true },
    ]);
    expect(installedAgents(status)).toEqual(["claude-code", "codex"]);
    expect(installedAgents("catalyst: no such command")).toEqual([]);
    expect(installedAgents("{}")).toEqual([]);
  });

  it("keeps the pick across restarts: a name, No agent, or none kept", () => {
    const dir = mkdtempSync(join(tmpdir(), "agent-pick-"));
    const path = join(dir, "agent.json");
    expect(loadAgentPick(path)).toBeUndefined();
    saveAgentPick(path, "codex");
    expect(loadAgentPick(path)).toBe("codex");
    saveAgentPick(path, null);
    expect(loadAgentPick(path)).toBeNull();
    writeFileSync(path, "not json");
    expect(loadAgentPick(path)).toBeUndefined();
  });

  it("says the agent in the native title, in plain text", () => {
    expect(plainAgentTitle("claude-code")).toBe("Catalyst · claude-code");
    expect(plainAgentTitle(null)).toBe("Catalyst · no agent");
  });
});
