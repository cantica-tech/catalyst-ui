import * as assert from "assert";

import { installedPresetAgents, readAgentPick } from "../agent-state.js";

describe("the extension's active agent (vscode-AGENT-000002-UVqkd7cL, REQ-000139-UVqkd7cL)", () => {
  it("offers the preset agents whose chat extension is installed, the claude alias dropped", () => {
    assert.deepStrictEqual(installedPresetAgents(["anthropic.claude-code", "GitHub.copilot-chat", "other.ext"]), [
      "copilot",
      "claude-code",
    ]);
    assert.deepStrictEqual(installedPresetAgents(["other.ext"]), []);
  });

  it("reads the stored pick: a name, No agent, or nothing picked", () => {
    assert.strictEqual(readAgentPick({ pick: "codex" }), "codex");
    assert.strictEqual(readAgentPick({ pick: null }), null);
    assert.strictEqual(readAgentPick(undefined), undefined);
    assert.strictEqual(readAgentPick({ pick: 3 }), undefined);
    assert.strictEqual(readAgentPick("codex"), undefined);
  });
});
