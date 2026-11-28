import * as assert from "assert";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import type { ChainNode } from "catalyst-core";

import { commandsOf, menuNodeOf, signerOf } from "../menu-node.js";
import type { InspectorTreeItem } from "../vscode/inspector.js";

/** Catalyst Actions… on every Instances node (vscode-INSPECTOR-000004-UVqkd7cL, REQ-000124-UVqkd7cL). */

const ROOT = join(__dirname, "..", "..");
const corpusRoot = "/p/.criterion";

describe("Catalyst Actions… (vscode-INSPECTOR-000004-UVqkd7cL)", () => {
  it("maps every tree node to its menu node, and leaves a folder with no catalyst out", () => {
    const node = { id: "BUG-000001-Ab3xR9pQ", kind: "artifact" } as unknown as ChainNode;
    const cases: [InspectorTreeItem, string | undefined][] = [
      [{ type: "unset-folder", folderUri: "file:///x", folderName: "x" }, undefined],
      [{ type: "deployment", corpusRoot, folderName: "p" }, "deployment"],
      [{ type: "group", corpusRoot, group: { key: "work" } }, "group"],
      [{ type: "node", corpusRoot, node }, "entity"],
      [{ type: "journal-entry", corpusRoot }, "journal"],
      [{ type: "backlog-entry", corpusRoot }, "backlog"],
      [{ type: "domain-section", corpusRoot, nodes: [] }, "domains"],
    ];
    for (const [item, kind] of cases) assert.strictEqual(menuNodeOf(item)?.node.kind, kind, item.type);
    assert.strictEqual(menuNodeOf({ type: "deployment", corpusRoot, folderName: "p" })?.corpusRoot, corpusRoot);
  });

  it("reads who signs and the deployment's commands from catalyst's JSON, and nothing from a failure", () => {
    assert.deepStrictEqual(
      signerOf({
        ok: true,
        output: JSON.stringify({
          username: "ada",
          name: "Ada",
          userid: "Ab3xR9pQ",
          grants: ["cmd:*"],
          reconciliation: "full",
        }),
      }),
      { username: "ada", name: "Ada", userid: "Ab3xR9pQ", grants: ["cmd:*"], reconciliation: "full" },
    );
    assert.strictEqual(signerOf({ ok: false, output: "" }), undefined);
    assert.strictEqual(signerOf({ ok: true, output: "not json" }), undefined);
    assert.deepStrictEqual(
      commandsOf({
        ok: true,
        output: JSON.stringify({ commands: [{ name: "create", aliases: ["create-bug"] }, { usage: "x" }] }),
      }),
      [{ name: "create", aliases: ["create-bug"] }],
    );
    assert.deepStrictEqual(commandsOf({ ok: false, output: "" }), []);
  });

  it("is in every node's context menu, first, and out of the command palette", () => {
    const manifest = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")) as {
      contributes: { menus: Record<string, { command: string; when?: string; group?: string }[]> };
    };
    const entry = manifest.contributes.menus["view/item/context"].find((m) => m.command === "catalyst.node.actions");
    assert.ok(entry);
    assert.strictEqual(entry.group, "catalyst@0");
    const re = /viewItem =~ \/(.+)\/$/.exec(entry.when ?? "")?.[1];
    assert.ok(re, "the entry matches context values with a regular expression");
    const matches = (value: string) => new RegExp(re).test(value);
    assert.ok(matches("catalystEntity.bug.open.allowed"));
    assert.ok(matches("catalystNode.deployment"));
    assert.ok(!matches("catalystNodeX"));
    const palette = manifest.contributes.menus.commandPalette.find((m) => m.command === "catalyst.node.actions");
    assert.strictEqual(palette?.when, "false");
  });
});
