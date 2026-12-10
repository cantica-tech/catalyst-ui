import * as assert from "assert";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import type { ChainNode } from "catalyst-core";

import { instancesCsp, toInstancesNode } from "../instances-serialize.js";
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

  // REQ-000137-UVqkd7cL functional requirement 2: a group of an entity's children is a folder, never the entity
  it("maps a group of an entity's children to its own menu node, with the entity it is under", () => {
    const req = { id: "REQ-000001-Ab3xR9pQ", kind: "artifact", typePrefix: "REQ" } as unknown as ChainNode;
    const group = { parentId: req.id, typePrefix: "STEP", label: "Steps", count: 0, entries: [] };
    assert.deepStrictEqual(menuNodeOf({ type: "child-group", corpusRoot, parent: req, group }), {
      corpusRoot,
      node: { kind: "child-group", parent: req, typePrefix: "STEP" },
    });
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

  it("draws the Instances view as a webview, with no VS Code item menu, and ships its bundle and codicons", () => {
    const manifest = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")) as {
      contributes: {
        views: Record<string, { id: string; type?: string }[]>;
        viewsWelcome?: { view: string }[];
        menus: Record<string, { command: string; when?: string }[] | undefined>;
      };
      scripts: Record<string, string>;
    };
    const view = manifest.contributes.views.catalyst.find((v) => v.id === "catalystChainInspector");
    assert.strictEqual(view?.type, "webview");
    assert.ok(!(manifest.contributes.viewsWelcome ?? []).some((w) => w.view === "catalystChainInspector"));
    const itemMenus = manifest.contributes.menus["view/item/context"] ?? [];
    assert.ok(!itemMenus.some((m) => m.when?.includes("catalystChainInspector")));
    for (const file of ["dist/instances.js", "codicon.css", "codicon.ttf", "dist/codicons/LICENSE"]) {
      assert.ok(manifest.scripts.prebuild.includes(file), `${file} is built`);
    }
    const ignore = readFileSync(join(ROOT, ".vscodeignore"), "utf8");
    assert.ok(ignore.includes("!dist/instances.js") && ignore.includes("!dist/codicons/**"));
  });
});

describe("the extension-drawn Instances tree (REQ-000125-UVqkd7cL)", () => {
  it("turns a tree item into a row: label, description, tooltip, codicon, how it opens, whether it acts", () => {
    assert.deepStrictEqual(
      toInstancesNode(
        "a/b",
        {
          label: "Bugs (2)",
          description: "✅ check passes",
          tooltip: { value: "**Bug**" },
          iconPath: { id: "bug" },
          collapsibleState: 2,
          command: { command: "x" },
        },
        [],
        true,
      ),
      {
        id: "a/b",
        label: "Bugs (2)",
        description: "✅ check passes",
        tooltip: "**Bug**",
        icon: "bug",
        collapsible: "expanded",
        clickable: true,
        menu: true,
      },
    );
    const leaf = toInstancesNode("c", { label: { label: "Journal" }, collapsibleState: 0 }, [], false);
    assert.deepStrictEqual(leaf, { id: "c", label: "Journal", collapsible: "none", clickable: false, menu: false });
  });

  it("lets the view load its codicon font and stylesheet from the extension, and nothing else", () => {
    const csp = instancesCsp("n0nce", "vscode-resource:");
    assert.ok(csp.includes("font-src vscode-resource:"));
    assert.ok(csp.includes("style-src 'nonce-n0nce' vscode-resource:"));
    assert.ok(csp.includes("script-src 'nonce-n0nce'"));
    assert.ok(csp.startsWith("default-src 'none'"));
  });
});
