import * as assert from "assert";

import { markdownAddress, parseMarkdownAddress } from "../markdown-view.js";
import {
  panelKeysFor,
  parseDirectoryMessage,
  parseMarkdownMessage,
  parsePanelActionMessage,
  parseWebviewMessage,
  webviewCsp,
} from "../webview-protocol.js";

describe("webview protocol (B-02, B-10, B-11)", () => {
  it("accepts only a well-formed openReference message", () => {
    assert.deepStrictEqual(parseWebviewMessage({ type: "openReference", id: "REQ-000014-UVqkd7cL" }), {
      type: "openReference",
      id: "REQ-000014-UVqkd7cL",
    });
    for (const bad of [
      null,
      "openReference",
      { type: "openReference" },
      { type: "openReference", id: 5 },
      { type: "openReference", id: "x".repeat(201) },
      { type: "openReference", id: "REQ-1\n; rm" },
      { type: "runCommand", id: "REQ-000001" },
    ]) {
      assert.strictEqual(parseWebviewMessage(bad), null, JSON.stringify(bad));
    }
  });

  it("accepts only a well-formed openDirectory message (vscode-IAM-000003)", () => {
    assert.deepStrictEqual(parseDirectoryMessage({ type: "openDirectory", kind: "group", name: "/cantica-tech/a b" }), {
      type: "openDirectory",
      kind: "group",
      name: "/cantica-tech/a b",
    });
    for (const bad of [
      null,
      { type: "openDirectory", kind: "user" },
      { type: "openDirectory", kind: "admin", name: "alice" },
      { type: "openDirectory", kind: "user", name: "" },
      { type: "openDirectory", kind: "user", name: "x".repeat(257) },
      { type: "openDirectory", kind: "user", name: "alice\n; rm" },
      { type: "openReference", kind: "user", name: "alice" },
    ]) {
      assert.strictEqual(parseDirectoryMessage(bad), null, JSON.stringify(bad));
    }
  });

  it("finds the open panels of one deployment to refresh", () => {
    const open = new Map([
      ["node:/a/.criterion:REQ-1", "/a/.criterion"],
      ["journal:/a/.criterion", "/a/.criterion"],
      ["node:/b/.criterion:REQ-1", "/b/.criterion"],
      // A Windows path holds a ':' — the owner is stored, never re-parsed from the key.
      ["node:C:\\p\\.criterion:REQ-2", "C:\\p\\.criterion"],
    ]);
    assert.deepStrictEqual(panelKeysFor(open, "/a/.criterion"), ["node:/a/.criterion:REQ-1", "journal:/a/.criterion"]);
    assert.deepStrictEqual(panelKeysFor(open, "C:\\p\\.criterion"), ["node:C:\\p\\.criterion:REQ-2"]);
  });

  it("builds a restrictive CSP", () => {
    const csp = webviewCsp("abc", "https://file+.vscode-resource.vscode-cdn.net");
    assert.ok(csp.includes("default-src 'none'"));
    assert.ok(csp.includes("script-src 'nonce-abc'"));
    assert.ok(csp.includes("base-uri 'none'"));
    assert.ok(csp.includes("form-action 'none'"));
    assert.ok(!csp.includes("unsafe-eval"));
    assert.ok(!csp.includes("unsafe-inline"));
  });

  it("accepts only a well-formed viewMarkdown message (REQ-000135)", () => {
    assert.deepStrictEqual(parseMarkdownMessage({ type: "viewMarkdown", id: "BUG-000050-UVqkd7cL" }), {
      type: "viewMarkdown",
      id: "BUG-000050-UVqkd7cL",
    });
    for (const bad of [
      null,
      { type: "viewMarkdown" },
      { type: "viewMarkdown", id: "" },
      { type: "viewMarkdown", id: "x".repeat(201) },
      { type: "viewMarkdown", id: "../../etc/passwd" },
      { type: "openReference", id: "BUG-000050-UVqkd7cL" },
    ]) {
      assert.strictEqual(parseMarkdownMessage(bad), null, JSON.stringify(bad));
    }
  });

  it("names a View Markdown tab after its item and round-trips its deployment (REQ-000135)", () => {
    for (const root of ["/home/ada/.catalyst/projects/x/criterion", "C:\\Users\\ada\\crit érion?#&"]) {
      const address = markdownAddress(root, "REQ-000135-UVqkd7cL");
      assert.strictEqual(address.path, "/REQ-000135-UVqkd7cL.md");
      assert.ok(!/[/?#&]/.test(address.query));
      assert.deepStrictEqual(parseMarkdownAddress(address.path, address.query), {
        corpusRoot: root,
        id: "REQ-000135-UVqkd7cL",
      });
    }
    assert.strictEqual(parseMarkdownAddress("/REQ-1.txt", "eA"), undefined);
    assert.strictEqual(parseMarkdownAddress("/REQ-1.md", ""), undefined);
  });

  it("accepts only a well-formed panelAction message (REQ-000136)", () => {
    for (const action of ["status", "close", "publish"] as const) {
      assert.deepStrictEqual(parsePanelActionMessage({ type: "panelAction", action, id: "REQ-000136-UVqkd7cL" }), {
        type: "panelAction",
        action,
        id: "REQ-000136-UVqkd7cL",
      });
    }
    for (const bad of [
      null,
      { type: "panelAction", id: "REQ-1" },
      { type: "panelAction", action: "delete", id: "REQ-1" },
      { type: "panelAction", action: "status", id: "" },
      { type: "panelAction", action: "status", id: "REQ-1; rm -rf" },
      { type: "viewMarkdown", action: "status", id: "REQ-1" },
    ]) {
      assert.strictEqual(parsePanelActionMessage(bad), null, JSON.stringify(bad));
    }
  });
});
