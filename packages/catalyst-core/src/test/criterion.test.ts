import { describe, expect, it } from "vitest";

import { branchSafeName, criterionRepoName, isCriterionLinked, suggestCriterionBranch } from "../criterion.js";

describe("branchSafeName", () => {
  it("lowercases and hyphenates a display name", () => {
    expect(branchSafeName("Olivier Steck")).toBe("olivier-steck");
  });

  it("collapses a run of non-alphanumeric characters to a single hyphen", () => {
    expect(branchSafeName("Jean--Pierre  O'Neil")).toBe("jean-pierre-o-neil");
  });

  it("trims leading and trailing hyphens", () => {
    expect(branchSafeName("--Ada--")).toBe("ada");
  });

  it("leaves an already branch-safe name unchanged", () => {
    expect(branchSafeName("ada-lovelace")).toBe("ada-lovelace");
  });

  it("handles a purely numeric or alphanumeric name", () => {
    expect(branchSafeName("Agent007")).toBe("agent007");
  });
});

describe("suggestCriterionBranch", () => {
  it("appends .criterion to the branch-safe name", () => {
    expect(suggestCriterionBranch("Olivier Steck")).toBe("olivier-steck.criterion");
  });
});

describe("isCriterionLinked", () => {
  it("goes by the URL, whatever repoed says", () => {
    const url = "git@example.com:org/app-criterion.git";
    expect(isCriterionLinked({ project_name: "app", catalyst_repo_url: url })).toBe(true);
    expect(isCriterionLinked({ project_name: "app", catalyst_repo_url: url, repoed: false })).toBe(true);
    expect(isCriterionLinked({ project_name: "app", repoed: true })).toBe(false);
    expect(isCriterionLinked(null)).toBe(false);
  });
});

describe("criterionRepoName", () => {
  it.each([
    ["git@example.com:org/app-criterion.git", "app-criterion"],
    ["git@example.com:app-criterion.git", "app-criterion"],
    ["https://example.com/org/app-criterion/", "app-criterion"],
    ["/srv/git/app-criterion.git", "app-criterion"],
  ])("takes it from %s", (url, name) => {
    expect(criterionRepoName({ project_name: "app", catalyst_repo_url: url })).toBe(name);
  });

  it("prefers an older file's catalyst_repo, and is empty without either", () => {
    expect(criterionRepoName({ project_name: "app", catalyst_repo: "named", catalyst_repo_url: "x/y.git" })).toBe(
      "named",
    );
    expect(criterionRepoName({ project_name: "app" })).toBe("");
    expect(criterionRepoName(null)).toBe("");
  });
});
