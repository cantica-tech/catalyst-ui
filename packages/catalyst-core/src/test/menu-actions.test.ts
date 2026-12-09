import { describe, expect, it } from "vitest";

import { ActionError, actionArgs, previewArgs, readArgs } from "../actions.js";
import { unpublishedCount } from "../catalyst-source.js";

const BUG = "BUG-000042-Ab3xR9pQ";

describe("the verbs the tree's context menus add (vscode-INSPECTOR-000004, studio-SHELL-000016)", () => {
  it("creates an entity with its fields, a module's creating command and a tier", () => {
    expect(
      actionArgs({
        verb: "new",
        type: "BUG",
        title: "Login fails on Safari",
        fields: { Targets: "br-AUTH-000003-Ab3xR9pQ", Domain: "AUTH" },
        intent: "Found in testing",
        command: "/create-bug",
        tier: "fix",
      }),
    ).toEqual([
      "new",
      "BUG",
      "--title=Login fails on Safari",
      "--field=Targets=br-AUTH-000003-Ab3xR9pQ",
      "--field=Domain=AUTH",
      "--intent=Found in testing",
      "--tier=fix",
      "--command=/create-bug",
      "--json",
    ]);
  });

  it("renames, edits fields and sections, links and unlinks", () => {
    expect(actionArgs({ verb: "rename", id: BUG, title: "Safari login", intent: "Shorter" })).toEqual([
      "rename",
      BUG,
      "--title=Safari login",
      "--intent=Shorter",
      "--json",
    ]);
    expect(
      actionArgs({
        verb: "edit",
        id: BUG,
        fields: { Assignee: "alice" },
        sections: { Description: "Two lines\nof text" },
        intent: "More detail",
      }),
    ).toEqual([
      "edit",
      BUG,
      "--field=Assignee=alice",
      "--section=Description=Two lines\nof text",
      "--intent=More detail",
      "--json",
    ]);
    expect(
      actionArgs({
        verb: "unlink",
        id: "STEP-000001-Ab3xR9pQ",
        field: "Tests",
        ids: ["TEST-000002-Ab3xR9pQ"],
        intent: "x",
      }),
    ).toEqual(["unlink", "STEP-000001-Ab3xR9pQ", "Tests", "TEST-000002-Ab3xR9pQ", "--intent=x", "--json"]);
  });

  it("freezes, closes or abandons an analysis, declines a merge's move, and runs the maintenance verbs", () => {
    expect(actionArgs({ verb: "freeze", item: "BUG", intent: "keep it" })).toEqual([
      "freeze",
      "BUG",
      "--intent=keep it",
      "--json",
    ]);
    expect(actionArgs({ verb: "analysis-close", id: "ANALYSIS-000003-Ab3xR9pQ" })).toEqual([
      "analysis",
      "close",
      "ANALYSIS-000003-Ab3xR9pQ",
      "--json",
    ]);
    expect(actionArgs({ verb: "analysis-abandon", id: "ANALYSIS-000003-Ab3xR9pQ", intent: "stale" })).toEqual([
      "analysis",
      "abandon",
      "ANALYSIS-000003-Ab3xR9pQ",
      "--reason=stale",
      "--json",
    ]);
    expect(
      actionArgs({ verb: "gate-decline", merge: "4ae95b4", artifact: "REQ-000125-Ab3xR9pQ", intent: "not done" }),
    ).toEqual(["gate", "--decline", "4ae95b4", "REQ-000125-Ab3xR9pQ", "--intent=not done", "--json"]);
    expect(actionArgs({ verb: "index-regen" })).toEqual(["index", "regen"]);
    expect(actionArgs({ verb: "repair-derived" })).toEqual(["repair", "derived", "--json"]);
    expect(actionArgs({ verb: "journal-pin" })).toEqual(["journal", "pin"]);
  });

  it("refuses what could be read as an option, a second option or a bad name", () => {
    expect(() => actionArgs({ verb: "new", type: "--force", title: "x", intent: "y" })).toThrow(ActionError);
    expect(() => actionArgs({ verb: "new", type: "BUG", title: "x", intent: "y", fields: { "A=B": "c" } })).toThrow(
      ActionError,
    );
    expect(() =>
      actionArgs({ verb: "new", type: "BUG", title: "x", intent: "y", fields: { Domain: "AUTH\n--force" } }),
    ).toThrow(ActionError);
    expect(() => actionArgs({ verb: "edit", id: BUG, intent: "y" })).toThrow(/name a field or a section/);
    expect(() => actionArgs({ verb: "link", id: BUG, field: "Tests", ids: [], intent: "y" })).toThrow(ActionError);
    expect(() => actionArgs({ verb: "freeze", item: "../secrets", intent: "y" })).toThrow(ActionError);
    expect(() => actionArgs({ verb: "gate-decline", merge: "-x", artifact: BUG, intent: "y" })).toThrow(ActionError);
  });

  it("previews only the verbs catalyst can try, and adds --forewarned to them", () => {
    expect(previewArgs({ verb: "rename", id: BUG, title: "t", intent: "i" })).toEqual([
      "rename",
      BUG,
      "--title=t",
      "--intent=i",
      "--preview",
    ]);
    expect(previewArgs({ verb: "freeze", item: "BUG", intent: "i" })).toBeUndefined();
    // publishing previews with what is not yet published, read-only (REQ-000136)
    expect(previewArgs({ verb: "share-push", intent: "i" })).toEqual(["share", "status"]);
    expect(
      actionArgs({
        verb: "link",
        id: BUG,
        field: "Steps",
        ids: ["STEP-000001-Ab3xR9pQ"],
        intent: "i",
        forewarned: true,
      }).at(-1),
    ).toBe("--forewarned");
  });
});

describe("readArgs: what the tree's menus may read", () => {
  it("builds each read", () => {
    expect(readArgs({ verb: "view", id: BUG })).toEqual(["view", BUG]);
    expect(readArgs({ verb: "history", id: BUG })).toEqual(["journal", "show", `--artifact=${BUG}`, "--content"]);
    expect(readArgs({ verb: "impact", id: "AUTH", direction: "down" })).toEqual(["impact", "AUTH", "--down"]);
    expect(readArgs({ verb: "list", type: "BUG", filter: "Status=Open" })).toEqual([
      "list",
      "BUG",
      "--filter=Status=Open",
    ]);
    expect(readArgs({ verb: "journal-show", since: "2026-11-01", actor: "alice" })).toEqual([
      "journal",
      "show",
      "--since=2026-11-01",
      "--actor=alice",
    ]);
    expect(readArgs({ verb: "gate-rules" })).toEqual(["gate", "--rules"]);
    expect(readArgs({ verb: "module-available", module: "software-engineering" })).toEqual([
      "module",
      "available",
      "software-engineering",
    ]);
  });

  it("refuses an unknown read and a bad field", () => {
    expect(() => readArgs({ verb: "rm" })).toThrow(/not a read/);
    expect(() => readArgs({ verb: "view", id: "--all" })).toThrow(ActionError);
    expect(() => readArgs({ verb: "list", type: "BUG", filter: "no-equals" })).toThrow(ActionError);
  });
});

describe("unpublishedCount (REQ-000136)", () => {
  it("counts the files changed and the commits ahead, none for a criterion not shared", () => {
    const share = { driver: "git", location: "x", branch: "criterion", mode: "home" };
    expect(unpublishedCount({ ...share, dirty: ["a.md", "b.md"], ahead: 1, behind: 0 })).toBe(3);
    expect(unpublishedCount({ ...share, dirty: [], ahead: null, behind: null })).toBe(0);
    expect(unpublishedCount({ ...share, driver: "local", dirty: ["a.md"], ahead: null, behind: null })).toBe(0);
    expect(unpublishedCount(undefined)).toBe(0);
  });
});
