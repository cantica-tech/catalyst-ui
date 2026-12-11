import * as assert from "assert";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

import type { AgentRun, RunEnd, RunEvent } from "catalyst-core";

import { runAgentCall, type AgentCallDeps } from "../agent-runner.js";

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

function fakeDeps(agent: string | undefined, trusted = true) {
  const started: { project: string; command: string; args: string; agent: string }[] = [];
  const lines: string[] = [];
  const notes: { level: string; message: string }[] = [];
  const deps: AgentCallDeps = {
    agent: () => Promise.resolve(agent),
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
  return { deps, started, lines, notes };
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

  it("leaves no path to VS Code's Chat view or a language model", () => {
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
    assert.deepStrictEqual(offending, []);
  });
});
