import * as assert from "assert";

import { CONVERT_COMMAND, devcontainerMount, environmentLabel, oldLayoutAdvice, unreachableAdvice } from "../remote.js";

describe("remote environments (REQ-000016)", () => {
  it("names the environment", () => {
    assert.strictEqual(environmentLabel(undefined), undefined);
    assert.strictEqual(environmentLabel("wsl"), "WSL");
    assert.strictEqual(environmentLabel("ssh-remote"), "SSH");
    assert.strictEqual(environmentLabel("dev-container"), "a dev container");
    assert.strictEqual(environmentLabel("codespaces"), "a codespace");
    assert.strictEqual(environmentLabel("tunnel"), "tunnel");
  });

  it("mounts the target at the same path, so the symlink resolves", () => {
    assert.strictEqual(
      devcontainerMount("/Users/ada/.claude/projects/x/.criterion"),
      '"mounts": ["source=/Users/ada/.claude/projects/x/.criterion,target=/Users/ada/.claude/projects/x/.criterion,type=bind"]',
    );
  });

  it("says what converts a catalyst.toml in the old layout", () => {
    const advice = oldLayoutAdvice("app");
    // An action keeps VS Code from cutting the message to one line; copied, not run: the project's catalyst may be too old
    assert.deepStrictEqual(advice.actions, ["copy-convert"]);
    assert.strictEqual(CONVERT_COMMAND, "catalyst migrate --apply --sections");
    assert.ok(advice.message.includes('"app"') && advice.message.includes(CONVERT_COMMAND));
  });

  it("offers the mount in a dev container, sharing everywhere", () => {
    const c = unreachableAdvice("app", "/h/.criterion", "dev-container");
    assert.deepStrictEqual(c.actions, ["copy-mount", "share"]);
    assert.ok(c.message.includes("from a dev container") && c.message.includes("/h/.criterion"));
    const w = unreachableAdvice("app", "/h/.criterion", "wsl");
    assert.deepStrictEqual(w.actions, ["share"]);
    assert.ok(w.message.includes("from WSL"));
  });

  it("readies a criterion that is not on this machine with catalyst open (REQ-000074)", () => {
    const local = unreachableAdvice("app", undefined, undefined);
    assert.deepStrictEqual(local.actions, ["open"]);
    assert.ok(local.message.includes("not on this machine") && local.message.includes("catalyst open"));
    assert.ok(!local.message.includes(".criterion"));
    const wsl = unreachableAdvice("app", undefined, "wsl");
    assert.deepStrictEqual(wsl.actions, ["open"]);
    assert.ok(wsl.message.includes("(WSL)"));
  });
});
