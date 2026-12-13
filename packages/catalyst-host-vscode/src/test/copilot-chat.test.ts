import * as assert from "assert";

import type { AgentCandidate, RunEvent } from "catalyst-core";

import { noAgentMessage } from "../agent-state.js";
import { callRoute, chatPrompt, chatRun, usableAgentIds } from "../copilot-chat.js";

/** An agent detected, with what a test changes of it. */
function agent(id: string, over: Partial<AgentCandidate> = {}): AgentCandidate {
  return { id, binary: id, runnable: false, installed: true, foundIn: ["system"], ...over };
}

const CHAT_ONLY = agent("copilot", { foundIn: ["system", "vscode"] });
const CLI_ONLY = agent("copilot", { runnable: true });
const CLAUDE = agent("claude-code", { runnable: true, foundIn: ["system", "vscode"] });

describe("where Copilot's calls go (REQ-000145-UVqkd7cL)", () => {
  it("is Copilot Chat whether or not the command line is installed (TEST-000118-UVqkd7cL)", () => {
    assert.strictEqual(callRoute("copilot", "share", [CHAT_ONLY]), "chat");
    assert.strictEqual(callRoute("copilot", "share", [{ ...CHAT_ONLY, runnable: true }]), "chat");
    assert.strictEqual(callRoute("copilot", "share", [CLI_ONLY]), "headless");
    assert.strictEqual(callRoute("claude-code", "share", [CLAUDE, CHAT_ONLY]), "headless");
  });

  it("is the command line for an upgrade, refused without one (TEST-000119-UVqkd7cL)", () => {
    assert.strictEqual(callRoute("copilot", "/sync-framework", [CHAT_ONLY]), "headless");
    const none = { kind: "none", source: "not-runnable", name: "copilot" } as const;
    assert.match(noAgentMessage(none, [CHAT_ONLY], "sync-framework"), /never runs in Copilot Chat.*npm install -g/);
  });

  it("offers Copilot with Copilot Chat and no command line, and no other such agent (TEST-000120-UVqkd7cL)", () => {
    const gemini = agent("gemini");
    assert.deepStrictEqual(usableAgentIds([CLAUDE, CHAT_ONLY, gemini]), ["claude-code", "copilot"]);
    assert.deepStrictEqual(usableAgentIds([CLAUDE, agent("copilot")]), ["claude-code"]);
  });

  it("asks for the command's own procedure in the project (TEST-000118-UVqkd7cL)", () => {
    const prompt = chatPrompt(["/my home/catalyst"], "/work/p", "/share", " create git@x:y.git ");
    assert.ok(prompt.startsWith("Run the catalyst command /share create git@x:y.git in the project /work/p."));
    assert.ok(prompt.includes('`"/my home/catalyst" spec share`'));
  });

  it("ends a Studio run once the chat has it, or says why not (TEST-000118-UVqkd7cL)", async () => {
    const events: RunEvent[] = [];
    const log = (e: RunEvent) => events.push(e);
    const sent = await chatRun(() => Promise.resolve(), "p", "share", "create", log).done;
    assert.strictEqual(sent.ok, true);
    assert.match(sent.result, /does not see how it ends/);
    assert.deepStrictEqual(
      events.map((e) => e.event),
      ["start", "text", "end"],
    );
    const failed = await chatRun(() => Promise.reject(new Error("off")), "p", "share", "", log).done;
    assert.strictEqual(failed.ok, false);
  });
});
