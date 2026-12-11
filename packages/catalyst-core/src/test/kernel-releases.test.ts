import { describe, expect, it } from "vitest";

import { parseReleaseTags, upgradeVersions } from "../kernel-releases.js";

const LS_REMOTE = [
  "aaa\trefs/tags/0.132.0",
  "bbb\trefs/tags/0.133.0",
  "bbc\trefs/tags/0.133.0^{}",
  "ccc\trefs/tags/v0.134.0",
  "ddd\trefs/tags/0.135.0",
  "eee\trefs/tags/0.135.0-rc1",
  "fff\trefs/tags/criterion-snapshot",
  "ggg\trefs/heads/main",
  "",
].join("\n");

describe("parseReleaseTags (REQ-000139-UVqkd7cL)", () => {
  it("keeps plain X.Y.Z tags once, a leading v dropped, anything else skipped", () => {
    expect(parseReleaseTags(LS_REMOTE)).toEqual(["0.132.0", "0.133.0", "0.134.0", "0.135.0"]);
  });

  it("reads nothing from empty output", () => {
    expect(parseReleaseTags("")).toEqual([]);
  });
});

describe("upgradeVersions (vscode-ONBOARDING-000002-UVqkd7cL, B-08)", () => {
  const releases = parseReleaseTags(LS_REMOTE);

  it("lists deployed < v <= verified, newest first", () => {
    expect(upgradeVersions("0.132.0", releases, "0.134.0")).toEqual(["0.134.0", "0.133.0"]);
  });

  it("never offers a version above the verified one, nor a downgrade", () => {
    expect(upgradeVersions("0.134.0", releases, "0.134.0")).toEqual([]);
    expect(upgradeVersions("0.140.0", releases, "0.134.0")).toEqual([]);
  });

  it("compares numerically, not lexically", () => {
    expect(upgradeVersions("0.9.0", ["0.10.0", "0.9.1", "0.8.0"], "0.10.0")).toEqual(["0.10.0", "0.9.1"]);
  });

  it("offers the verified version alone when no tag could be read", () => {
    expect(upgradeVersions("0.132.0", [], "0.134.0")).toEqual(["0.134.0"]);
    expect(upgradeVersions("0.134.0", [], "0.134.0")).toEqual([]);
  });
});
