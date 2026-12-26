import * as assert from "assert";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";

import { singleUserPermission } from "../bug-status.js";
import { USERS_HIDDEN_CONTEXT } from "../constants.js";
import { NOT_LOGGED_IN } from "../instance-search.js";
import { readSingleUser, singleUserOf, Visibility } from "../instances-visibility.js";

/** The extension's manifest, read from the package root (tests run from dist/test). */
const manifest = JSON.parse(readFileSync(join(__dirname, "..", "..", "package.json"), "utf8")) as {
  contributes: {
    viewsWelcome?: { view: string; contents: string; when?: string }[];
    views: Record<string, { id: string; when?: string }[]>;
  };
};

/** A single-user criterion's pointer, as `catalyst identity single` writes it. */
const SINGLE = JSON.stringify({ provider: "jōshi", mode: "duke", signer: { username: "ada", name: "Ada Lovelace" } });
const MULTI = JSON.stringify({ provider: "keycloak", issuer: "http://localhost:8080/realms/catalyst" });

describe("a multi-user project is shown only while someone is logged in (BUG-000049-UhmQ897l)", () => {
  it("shows it while someone is logged in, not otherwise", () => {
    const seen = new Visibility();
    seen.set("/shop", undefined);
    assert.deepStrictEqual([seen.shows("/shop"), seen.showsInstances, seen.showsUsers], [false, false, true]);
    seen.loggedIn = true;
    assert.deepStrictEqual([seen.shows("/shop"), seen.showsInstances, seen.showsUsers], [true, true, true]);
  });

  it("offers the login in the empty view itself, drawn by the extension (REQ-000125-UVqkd7cL)", () => {
    // a webview view shows no welcome content: catalyst-ui's InstancesTree draws why and the login (its own test)
    const welcome = manifest.contributes.viewsWelcome?.find((w) => w.view === "catalystChainInspector");
    assert.strictEqual(welcome, undefined);
  });

  it("tells the search and a document's opener to log in", () => {
    assert.match(NOT_LOGGED_IN, /no one is logged in to catalyst-users/);
  });
});

describe("a single-user project needs no login (BUG-000088-UVqkd7cL)", () => {
  it("is shown with no one logged in, and hides the Users panel when every open project is single-user", () => {
    const seen = new Visibility();
    assert.strictEqual(seen.showsUsers, true); // no project open: nothing says single-user
    seen.set("/mine", "Ada Lovelace");
    assert.deepStrictEqual([seen.shows("/mine"), seen.showsInstances, seen.showsUsers], [true, true, false]);
    assert.strictEqual(seen.personOf("/mine"), "Ada Lovelace");
  });

  it("beside a multi-user one: only that one waits for the login, and the Users panel stays", () => {
    const seen = new Visibility();
    seen.set("/mine", "Ada Lovelace");
    seen.set("/shop", undefined);
    assert.deepStrictEqual([seen.shows("/mine"), seen.shows("/shop"), seen.showsUsers], [true, false, true]);
    assert.strictEqual(seen.shows("catalyst-users person"), false); // a directory document belongs to no project
    seen.delete("/shop");
    assert.strictEqual(seen.showsUsers, false);
  });

  it("follows a change of mode while the project is open", () => {
    const seen = new Visibility();
    assert.strictEqual(seen.set("/mine", "Ada Lovelace"), true);
    assert.strictEqual(seen.set("/mine", "Ada Lovelace"), false);
    assert.strictEqual(seen.set("/mine", undefined), true);
    assert.deepStrictEqual([seen.shows("/mine"), seen.showsUsers], [false, true]);
  });

  it("reads the mode from the criterion's identity pointer; anything else is multi-user", () => {
    assert.strictEqual(singleUserOf(SINGLE), "Ada Lovelace");
    assert.strictEqual(singleUserOf(SINGLE.normalize("NFD")), "Ada Lovelace");
    assert.strictEqual(singleUserOf('{"provider": "jōshi"}'), "jōshi");
    for (const other of [MULTI, "{}", "null", "not json"]) assert.strictEqual(singleUserOf(other), undefined);
    const root = mkdtempSync(join(tmpdir(), "catalyst-mode-"));
    try {
      assert.strictEqual(readSingleUser(root), undefined);
      mkdirSync(join(root, "IAM"));
      writeFileSync(join(root, "IAM", "identity.json"), SINGLE);
      assert.strictEqual(readSingleUser(root), "Ada Lovelace");
    } finally {
      rmSync(root, { recursive: true });
    }
  });

  it("denies the signing actions when catalyst cannot verify its person here, with its reason", () => {
    const refused = { state: "unknown", reason: "bound to another machine: catalyst identity rebind" } as const;
    assert.deepStrictEqual(singleUserPermission(refused, "Ada Lovelace"), {
      state: "denied",
      signer: "Ada Lovelace",
      reason: refused.reason,
    });
    const allowed = { state: "allowed", signer: "ada" } as const;
    assert.strictEqual(singleUserPermission(allowed, "Ada Lovelace"), allowed);
  });

  it("hides the Users panel by the context key the extension sets", () => {
    const users = manifest.contributes.views.catalyst.find((view) => view.id === "catalystUsers");
    assert.strictEqual(users?.when, `!${USERS_HIDDEN_CONTEXT}`);
  });
});
