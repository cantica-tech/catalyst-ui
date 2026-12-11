import * as assert from "assert";

import { agentSettingValue, noAgentMessage, readAgentSetting } from "../agent-state.js";

describe("the catalyst.agent setting (REQ-000141-UVqkd7cL, TEST-000109-UVqkd7cL)", () => {
  it("reads empty as follow the projects, none as No agent, else a name", () => {
    assert.strictEqual(readAgentSetting(""), undefined);
    assert.strictEqual(readAgentSetting(undefined), undefined);
    assert.strictEqual(readAgentSetting("none"), null);
    assert.strictEqual(readAgentSetting(" copilot "), "copilot");
    assert.strictEqual(agentSettingValue(null), "none");
    assert.strictEqual(agentSettingValue("claude-code"), "claude-code");
  });

  it("says why an agent cannot run, naming where to pick another", () => {
    const message = noAgentMessage({ kind: "none", source: "not-runnable", name: "codex" }, [
      { id: "codex", binary: null, runnable: false, installed: true, foundIn: ["system"] },
    ]);
    assert.match(message, /"codex" cannot run catalyst's calls here \(no command line catalyst can run\)/);
    assert.match(message, /Catalyst: Select Agent/);
  });
});
