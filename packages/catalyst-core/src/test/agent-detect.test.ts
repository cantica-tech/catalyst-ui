import { describe, expect, it } from "vitest";

import { activeAgentName, resolveActiveAgent } from "../active-agent.js";
import {
  detectAgents,
  interactiveAgentArgs,
  parseAgentStatus,
  renderRunEvent,
  runnableAgentIds,
  whyNotRunnable,
} from "../agent-detect.js";

/** `catalyst agent status --json` of a catalyst with REQ-000138-yCNjAMXO: `binary` and `runnable` per row. */
const STATUS = JSON.stringify([
  { agent: "claude-code", installed: true, parts: {}, binary: "claude", runnable: true },
  { agent: "copilot", installed: true, parts: {}, binary: "copilot", runnable: true },
  { agent: "gemini", installed: true, parts: {}, binary: "gemini", runnable: false },
  { agent: "codex", installed: true, parts: {}, binary: null, runnable: false },
  { agent: "vscode", installed: true, parts: {}, binary: null, runnable: false },
]);

describe("agent detection (REQ-000141-UVqkd7cL, TEST-000108-UVqkd7cL)", () => {
  it("reads which agents catalyst agent run can drive", () => {
    const agents = parseAgentStatus(STATUS);
    expect(runnableAgentIds(agents)).toEqual(["claude-code", "copilot"]);
    expect(agents.map((a) => [a.id, whyNotRunnable(a)])).toEqual([
      ["claude-code", null],
      ["copilot", null],
      ["gemini", "gemini is not on PATH"],
      ["codex", "no command line catalyst can run"],
      ["vscode", "no command line catalyst can run"],
    ]);
  });

  it("takes catalyst's adapter agents as runnable when an older catalyst reports no runnable", () => {
    const old = JSON.stringify([
      { agent: "claude-code", installed: true, parts: {} },
      { agent: "codex", installed: true, parts: {} },
      { agent: "gemini", installed: false, parts: {} },
    ]);
    const agents = parseAgentStatus(old);
    expect(runnableAgentIds(agents)).toEqual(["claude-code", "gemini"]);
    expect(agents.find((a) => a.id === "claude-code")?.binary).toBe("claude");
    expect(agents.find((a) => a.id === "codex")?.binary).toBeNull();
  });

  it("leaves out an agent catalyst is neither installed in nor can run (BUG-000053-UVqkd7cL)", () => {
    const status = JSON.stringify([
      { agent: "claude-code", installed: true, parts: {}, binary: "claude", runnable: true },
      { agent: "copilot", installed: false, parts: {}, binary: "copilot", runnable: true },
      { agent: "codex", installed: true, parts: {}, binary: null, runnable: false },
      { agent: "cursor", installed: false, parts: {}, binary: null, runnable: false },
    ]);
    expect(parseAgentStatus(status).map((a) => a.id)).toEqual(["claude-code", "copilot", "codex"]);
  });

  it("gives nothing for output that is not catalyst's, and drops an id that is not one", () => {
    expect(parseAgentStatus("not json")).toEqual([]);
    expect(parseAgentStatus("{}")).toEqual([]);
    expect(parseAgentStatus(JSON.stringify([{ agent: "--evil", runnable: true }]))).toEqual([]);
  });

  it("merges the chat agents installed in VS Code by their catalyst id", () => {
    const agents = detectAgents(parseAgentStatus(STATUS), ["Anthropic.claude-code", "GitHub.copilot-chat"]);
    expect(agents.find((a) => a.id === "claude-code")?.foundIn).toEqual(["system", "vscode"]);
    expect(agents.find((a) => a.id === "copilot")?.foundIn).toEqual(["system", "vscode"]);
    expect(agents.filter((a) => a.id === "claude-code")).toHaveLength(1);
    expect(agents.some((a) => a.id === "claude")).toBe(false);
  });

  it("lists a VS Code-only agent as found there but not runnable", () => {
    const agents = detectAgents([], ["anthropic.claude-code"]);
    expect(agents).toEqual([
      { id: "claude-code", binary: null, runnable: false, installed: false, foundIn: ["vscode"] },
    ]);
    expect(runnableAgentIds(agents)).toEqual([]);
  });
});

describe("the active agent is runnable or none (REQ-000141-UVqkd7cL, TEST-000109-UVqkd7cL)", () => {
  const claude = { name: "claude-code", binding: "chat-participant" as const };
  it("keeps a runnable pick, refuses one that is not, naming it", () => {
    expect(activeAgentName(resolveActiveAgent("copilot", [], ["claude-code", "copilot"]))).toBe("copilot");
    expect(resolveActiveAgent("codex", [], ["claude-code"])).toEqual({
      kind: "none",
      source: "not-runnable",
      name: "codex",
    });
  });
  it("follows the first project's agent only when it is runnable; an alias counts as its agent", () => {
    expect(activeAgentName(resolveActiveAgent(undefined, [claude], ["claude-code"]))).toBe("claude-code");
    expect(resolveActiveAgent(undefined, [claude], ["copilot"])).toMatchObject({
      kind: "none",
      source: "not-runnable",
    });
    expect(activeAgentName(resolveActiveAgent("claude", [], ["claude-code"]))).toBe("claude");
  });
});

describe("renderRunEvent", () => {
  it("writes a run's start, tools, text and end as lines", () => {
    expect(
      renderRunEvent({ event: "start", agent: "claude-code", command: "sync-framework", arguments: "0.135.0" }),
    ).toBe("▶ /sync-framework 0.135.0 with claude-code");
    expect(renderRunEvent({ event: "tool", name: "Bash", input: "catalyst check" })).toBe("  ⚙ Bash catalyst check");
    expect(renderRunEvent({ event: "tool_result", name: "Bash", ok: true })).toBeNull();
    expect(
      renderRunEvent({ event: "end", ok: false, turns: 1, cost_usd: 0.5, denied: ["Write"], result: "refused" }),
    ).toBe("✘ failed (1 turn, $0.5000) — denied: Write\nrefused");
  });
});

describe("interactiveAgentArgs (REQ-000141-UVqkd7cL)", () => {
  it("starts each adapter agent's CLI on a first prompt; nothing for another", () => {
    expect(interactiveAgentArgs("claude-code", "Load BOOTSTRAP.md")).toEqual(["Load BOOTSTRAP.md"]);
    expect(interactiveAgentArgs("claude", "go")).toEqual(["go"]);
    expect(interactiveAgentArgs("copilot", "go")).toEqual(["-i", "go"]);
    expect(interactiveAgentArgs("gemini", "go")).toEqual(["-i", "go"]);
    expect(interactiveAgentArgs("codex", "go")).toBeNull();
  });
});
