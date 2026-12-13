import * as assert from "assert";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

import type { AgentCandidate, AgentRun, RunEnd, RunEvent } from "catalyst-core";

import { runAgentCall, type AgentCallDeps } from "../agent-runner.js";
import { callRoute } from "../copilot-chat.js";

/** Copilot with Copilot Chat installed and no command line. */
const COPILOT_IN_VSCODE: AgentCandidate = {
  id: "copilot",
  binary: "copilot",
  runnable: false,
  installed: true,
  foundIn: ["system", "vscode"],
};

const END: RunEnd = {
  event: "end",
  ok: true,
  turns: 2,
  usage: { input: 0, output: 0, cache_read: 0, cache_write: 0 },
  cost_usd: null,
  duration_ms: null,
  denied: [],
  result: "synced",
};

function fakeDeps(agent: string | undefined, trusted = true, chatFails = false) {
  const chats: { project: string; command: string; args: string }[] = [];
  const started: { project: string; command: string; args: string; agent: string }[] = [];
  const lines: string[] = [];
  const notes: { level: string; message: string }[] = [];
  const deps: AgentCallDeps = {
    agent: () => Promise.resolve(agent),
    route: (a, command) => callRoute(a, command, [COPILOT_IN_VSCODE]),
    chat: (project, command, args) => {
      chats.push({ project, command, args });
      return chatFails ? Promise.reject(new Error("no chat")) : Promise.resolve();
    },
    trusted: () => trusted,
    start: (project, command, args, onEvent: (event: RunEvent) => void, a) => {
      started.push({ project, command, args, agent: a });
      onEvent({ event: "start", agent: a, command, arguments: args });
      onEvent({ event: "tool", name: "Bash", input: "catalyst check" });
      onEvent(END);
      const run: AgentRun = { cancel: () => undefined, done: Promise.resolve(END) };
      return run;
    },
    progress: (_title, work) => work(() => undefined),
    log: (line) => lines.push(line),
    notify: (level, message) => notes.push({ level, message }),
  };
  return { deps, started, lines, notes, chats };
}

describe("every agent call runs headless (REQ-000141-UVqkd7cL, TEST-000111-UVqkd7cL)", () => {
  it("runs the upgrade with catalyst agent run, the active agent, in the deployment's root", async () => {
    const { deps, started, lines, notes } = fakeDeps("claude-code");
    const end = await runAgentCall(deps, "/work/project", "/sync-framework", "0.135.0");
    assert.deepStrictEqual(started, [
      { project: "/work/project", command: "sync-framework", args: "0.135.0", agent: "claude-code" },
    ]);
    assert.strictEqual(end?.ok, true);
    assert.ok(lines.includes("▶ /sync-framework 0.135.0 with claude-code"));
    assert.ok(lines.includes("  ⚙ Bash catalyst check"));
    assert.strictEqual(notes.at(-1)?.level, "info");
  });

  it("runs nothing with no active agent, or in an untrusted workspace", async () => {
    const none = fakeDeps(undefined);
    assert.strictEqual(await runAgentCall(none.deps, "/p", "share", "create"), undefined);
    assert.deepStrictEqual(none.started, []);
    const untrusted = fakeDeps("claude-code", false);
    assert.strictEqual(await runAgentCall(untrusted.deps, "/p", "share", "create"), undefined);
    assert.deepStrictEqual(untrusted.started, []);
    assert.match(untrusted.notes[0].message, /trusted workspace/);
  });

  it("opens VS Code's chat in one place only, and never a language model", () => {
    const src = join(__dirname, "..", "..", "src");
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const f of readdirSync(dir)) {
        const p = join(dir, f);
        if (statSync(p).isDirectory()) {
          if (f !== "test") walk(p);
        } else if (p.endsWith(".ts")) files.push(p);
      }
    };
    walk(src);
    const offending = files.filter((f) => {
      // code only: comments may name what is gone
      const code = readFileSync(f, "utf8")
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .replace(/\/\/.*$/gm, "");
      return /resolveAndInvoke|offerModelFallback|invokeLmModel|invokeChatParticipant|workbench\.action\.chat|vscode\.lm\b/.test(
        code,
      );
    });
    assert.deepStrictEqual(
      offending.map((f) => relative(src, f)),
      [join("vscode", "open-chat.ts")],
    );
  });
});

describe("Copilot's calls go to Copilot Chat (REQ-000145-UVqkd7cL)", () => {
  it("sends a command to the chat and starts no run (TEST-000118-UVqkd7cL)", async () => {
    const { deps, started, chats, lines, notes } = fakeDeps("copilot");
    assert.strictEqual(await runAgentCall(deps, "/p", "/share", "create"), undefined);
    assert.deepStrictEqual(chats, [{ project: "/p", command: "share", args: "create" }]);
    assert.deepStrictEqual(started, []);
    assert.deepStrictEqual(notes, []);
    assert.match(lines[0], /sent to Copilot Chat/);
  });

  it("says so when the chat cannot be opened (TEST-000118-UVqkd7cL)", async () => {
    const { deps, started, notes } = fakeDeps("copilot", true, true);
    await runAgentCall(deps, "/p", "share", "create");
    assert.deepStrictEqual(started, []);
    assert.strictEqual(notes[0].level, "error");
  });

  it("never sends an upgrade to the chat (TEST-000119-UVqkd7cL)", async () => {
    const { deps, started, chats } = fakeDeps("copilot");
    await runAgentCall(deps, "/p", "/sync-framework", "0.136.0 --confirmed");
    assert.deepStrictEqual(chats, []);
    assert.strictEqual(started[0].agent, "copilot");
  });
});
