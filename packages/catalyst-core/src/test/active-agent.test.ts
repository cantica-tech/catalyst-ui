import { describe, expect, it } from "vitest";

import { activeAgentName, agentChoices, parseAgentPick, plainAgentTitle, resolveActiveAgent } from "../active-agent.js";
import { parseUpgradeChoices } from "../instances-protocol.js";
import type { AgentBinding } from "../types.js";

const claude: AgentBinding = { name: "claude-code", binding: "chat-participant" };
const copilot: AgentBinding = { name: "copilot", binding: "chat-participant", participant: "@workspace" };

describe("resolveActiveAgent (vscode-AGENT-000002-UVqkd7cL)", () => {
  it("follows the first project that names an agent when nothing is picked", () => {
    expect(resolveActiveAgent(undefined, [null, claude, copilot])).toEqual({
      kind: "agent",
      binding: claude,
      source: "project",
    });
  });

  it("is none when no project names one", () => {
    expect(resolveActiveAgent(undefined, [null])).toEqual({ kind: "none", source: "unconfigured" });
  });

  it("is none when the person picked No agent, whatever the projects say", () => {
    expect(resolveActiveAgent(null, [claude])).toEqual({ kind: "none", source: "picked" });
  });

  it("takes a configured binding for a picked name, else a plain participant", () => {
    expect(resolveActiveAgent("copilot", [claude, copilot])).toEqual({
      kind: "agent",
      binding: copilot,
      source: "picked",
    });
    const codex = resolveActiveAgent("codex", [claude]);
    expect(codex).toEqual({ kind: "agent", binding: { name: "codex", binding: "chat-participant" }, source: "picked" });
    expect(activeAgentName(codex)).toBe("codex");
    expect(activeAgentName(resolveActiveAgent(null, []))).toBeNull();
  });
});

describe("agentChoices / plainAgentTitle", () => {
  it("lists installed, then configured, then the active one, each once", () => {
    expect(
      agentChoices(["claude-code", "copilot"], [claude, null, { name: "codex", binding: "command" }], "gemini"),
    ).toEqual(["claude-code", "copilot", "codex", "gemini"]);
  });

  it("says the agent, or no agent, in plain text", () => {
    expect(plainAgentTitle("claude-code")).toBe("Catalyst · claude-code");
    expect(plainAgentTitle(null)).toBe("Catalyst · no agent");
  });
});

describe("parseAgentPick (B-02)", () => {
  const choices = ["claude-code", "copilot"];
  it("takes No agent and offered names only", () => {
    expect(parseAgentPick(null, choices)).toBeNull();
    expect(parseAgentPick("copilot", choices)).toBe("copilot");
    expect(parseAgentPick("codex", choices)).toBeUndefined();
    expect(parseAgentPick("--help", ["--help"])).toBeUndefined();
    expect(parseAgentPick(42, choices)).toBeUndefined();
    expect(parseAgentPick(undefined, choices)).toBeUndefined();
  });
});

describe("parseUpgradeChoices (B-02)", () => {
  const offers = [
    { key: "/p/a", name: "a", deployed: "0.132.0", versions: ["0.134.0", "0.133.0"], belowRequired: false },
    { key: "/p/b", name: "b", deployed: "0.133.0", versions: ["0.134.0"], belowRequired: false },
  ];
  it("keeps offered deployments with offered versions, each once", () => {
    expect(
      parseUpgradeChoices(
        [
          { key: "/p/a", version: "0.133.0" },
          { key: "/p/a", version: "0.134.0" },
          { key: "/p/b", version: "0.135.0" },
          { key: "/p/c", version: "0.134.0" },
          "junk",
          null,
        ],
        offers,
      ),
    ).toEqual([{ key: "/p/a", version: "0.133.0" }]);
  });

  it("is empty for anything not a list", () => {
    expect(parseUpgradeChoices({ key: "/p/a" }, offers)).toEqual([]);
  });
});
