import { describe, it } from "vitest";
import * as assert from "assert";

import { breadthFirst, childId, itemKey } from "../tree-ids.js";

describe("tree identities (REQ-000017)", () => {
  it("keys items structurally", () => {
    assert.strictEqual(itemKey({ type: "node", node: { id: "REQ-000001-Ab3xR9pQ" } }, "x"), "node:REQ-000001-Ab3xR9pQ");
    assert.strictEqual(itemKey({ type: "deployment", corpusRoot: "/a/.criterion" }, "a"), "deployment:/a/.criterion");
    // the sidebar's items keep their identity when their counts change (REQ-000123-UVqkd7cL)
    assert.strictEqual(
      itemKey({ type: "attention", item: { kind: "reconciliation", id: "RECON-000001" } }, "x"),
      "attention:reconciliation:RECON-000001",
    );
    assert.strictEqual(
      itemKey({ type: "type-folder", folder: { typePrefix: "REQ", label: "Requirements" } }, "Requirements (3)"),
      "type-folder:REQ",
    );
    assert.strictEqual(
      itemKey({ type: "phase-folder", folder: { phase: "done", label: "Done" } }, "✅ Done (2)"),
      "phase-folder:done",
    );
    assert.strictEqual(itemKey({ type: "group", group: { key: "work" } }, "Work"), "group:work");
    assert.strictEqual(
      itemKey({ type: "section", section: { kind: "requirement", nodes: [] } }, "Requirements (3)"),
      "section:requirement",
    );
    assert.strictEqual(itemKey({ type: "separator" }, "———"), "separator:———");
  });

  // REQ-000137-UVqkd7cL functional requirement 2: a group of an entity's children has its own stable identity
  it("keys a group of children by its type, whatever its count, under its entity's own id", () => {
    const group = (count: number) => ({
      type: "child-group",
      group: { parentId: "REQ-000001", typePrefix: "STEP", label: "Steps", count, entries: [] },
    });
    assert.strictEqual(itemKey(group(2), "Steps (2)"), "child-group:STEP");
    assert.strictEqual(itemKey(group(3), "Steps (3)"), itemKey(group(2), "Steps (2)"));
    const under = (entityId: string) => childId(entityId, itemKey(group(2), "Steps (2)"), new Map());
    assert.strictEqual(under("/d/node:REQ-000001"), "/d/node:REQ-000001/child-group:STEP");
    assert.notStrictEqual(under("/d/node:REQ-000001"), under("/d/node:REQ-000002"));
    const taken = new Map<string, number>();
    const fr = childId("/r", itemKey({ type: "child-group", group: { typePrefix: "FR" } }, "x"), taken);
    const step = childId("/r", itemKey(group(1), "Steps (1)"), taken);
    assert.notStrictEqual(fr, step);
  });

  it("makes sibling ids unique", () => {
    const taken = new Map<string, number>();
    assert.strictEqual(childId("/root", "separator:-", taken), "/root/separator:-");
    assert.strictEqual(childId("/root", "separator:-", taken), "/root/separator:-#1");
    assert.strictEqual(childId("/root", "node:A", taken), "/root/node:A");
  });

  it("finds the shallowest match, bounded", () => {
    interface T {
      name: string;
      kids?: T[];
    }
    const deep: T = { name: "target" };
    const tree: T[] = [
      { name: "a", kids: [{ name: "b", kids: [deep] }] },
      { name: "c", kids: [{ name: "target" }] },
    ];
    const found = breadthFirst(
      tree,
      (t) => t.kids ?? [],
      (t) => t.name === "target",
    );
    assert.ok(found && found !== deep); // c's child (depth 1) before b's child (depth 2)
    assert.strictEqual(
      breadthFirst(
        tree,
        (t) => t.kids ?? [],
        (t) => t.name === "target",
        2,
      ),
      undefined,
    );
    assert.strictEqual(
      breadthFirst(
        tree,
        (t) => t.kids ?? [],
        () => false,
      ),
      undefined,
    );
  });
});
