import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { plainAgentTitle } from "catalyst-core";
import { describe, expect, it } from "vitest";

import { detectedAgents, loadAgentPick, saveAgentPick } from "./agent.js";

describe("the desktop app's active agent (electron-AGENTWINDOW-000002-UVqkd7cL, REQ-000139-UVqkd7cL)", () => {
  it("offers only the agents catalyst agent run can drive here (REQ-000141-UVqkd7cL, TEST-000110-UVqkd7cL)", () => {
    const status = JSON.stringify([
      { agent: "claude-code", installed: true, parts: {}, binary: "claude", runnable: true },
      { agent: "gemini", installed: true, parts: {}, binary: "gemini", runnable: false },
      { agent: "codex", installed: true, parts: {}, binary: null, runnable: false },
      { installed: true },
    ]);
    const { detected, runnable } = detectedAgents(status);
    expect(runnable).toEqual(["claude-code"]);
    expect(detected.map((a) => a.id)).toEqual(["claude-code", "gemini", "codex"]);
    expect(detectedAgents("catalyst: no such command")).toEqual({ detected: [], runnable: [] });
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
    expect(plainAgentTitle("claude-code")).toBe("claude-code");
    expect(plainAgentTitle(null)).toBe("no agent");
  });
});
