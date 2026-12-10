import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { actionArgs, readArgs, type ChainModel, type ChainNode, type ModuleType } from "catalyst-core";
import { describe, expect, it } from "vitest";

import {
  actionsFor,
  decide,
  menuEntries,
  type MenuContext,
  type MenuNode,
  type MenuSigner,
  type ShownAction,
} from "../menus.js";

const loc = { file: "x.md", line: 1 };
const field = (name: string, kind: string, target: string | null = null, required = false) => ({
  name,
  kind,
  required,
  target_type: target,
});
const type = (prefix: string, name: string, over: Partial<ModuleType> = {}): ModuleType => ({
  prefix,
  name,
  plural_name: `${name}s`,
  states: ["Open", "Closed"],
  initial: "Open",
  closed_states: ["Closed"],
  fields: [],
  grounding: "none",
  ...over,
});
// shaped like a software-engineering deployment, which the registry never names
const TYPES = [
  type("BUG", "Bug", {
    states: ["Open", "Under Review", "Fixed", "Closed", "WontFix"],
    closed_states: ["Closed", "WontFix"],
    grounding: "required",
    fields: [
      field("Targets", "ref-list", "rule", true),
      field("Domain", "ref", "domain", true),
      field("Assignee", "user"),
    ],
  }),
  type("REQ", "Requirement", {
    grounding: "required",
    fields: [
      field("Targets", "ref-list", "rule", true),
      field("Domain", "ref", "domain", true),
      field("Feature", "ref", "FEAT"),
    ],
  }),
  type("STEP", "Step", {
    grounding: "inherited",
    grounding_field: "Parent",
    fields: [field("Parent", "ref", "REQ|BUG", true), field("Tests", "ref-list", "TEST")],
  }),
  type("FEAT", "Feature", { fields: [field("Requirement(s)", "ref-list", "REQ")] }),
  type("RECON", "Reconciliation"),
];
const art = (id: string, typePrefix: string, status = "Open", closed = false): ChainNode =>
  ({
    id,
    kind: "artifact",
    title: id,
    location: loc,
    typePrefix,
    status,
    closed,
    links: {},
    registered: true,
    fileExists: true,
    content: `# \`${id}\`\n`,
  }) as unknown as ChainNode;
const RULE = {
  id: "br-AUTH-000001-Ab3xR9pQ",
  kind: "rule",
  title: "Login",
  location: loc,
  docPrefix: "br",
  domain: "AUTH",
  status: "✅",
  registeredInRulesIndex: true,
  description: "",
} as unknown as ChainNode;
const DOMAIN = {
  id: "AUTH",
  kind: "domain",
  code: "AUTH",
  title: "Auth",
  location: loc,
  hasDoc: true,
  description: "",
  content: "",
} as unknown as ChainNode;
const BUG = art("BUG-000001-Ab3xR9pQ", "BUG", "Under Review");
const FEAT = art("FEAT-000001-Ab3xR9pQ", "FEAT");
const nodes = [RULE, DOMAIN, BUG, FEAT, art("REQ-000001-Ab3xR9pQ", "REQ"), art("RECON-000001-Ab3xR9pQ", "RECON")];
const model = {
  nodes: new Map(nodes.map((n) => [n.id, n])),
  edges: new Map(),
  reverseEdges: new Map(),
  definitionsById: new Map(),
  types: new Map(TYPES.map((t) => [t.prefix, t])),
} as ChainModel;
const ctx: MenuContext = {
  model,
  trusted: true,
  commands: [
    { name: "create", aliases: ["create-bug", "create-step", "create-req"] },
    { name: "status", aliases: [] },
    { name: "reconcile", aliases: [] },
    { name: "share", aliases: [] },
    { name: "roadmap", aliases: ["roadmap-add"] },
    { name: "show-backlog", aliases: [] },
  ],
};
const ADMIN: MenuSigner = { username: "ada", grants: ["cmd:*"], reconciliation: "full" };
const DEV: MenuSigner = {
  username: "dev",
  grants: ["cmd:create", "cmd:status", "cmd:journal"],
  reconciliation: "propose",
};

const find = (shown: ShownAction[], label: string) => {
  const found = shown.find((a) => a.label === label);
  if (!found) throw new Error(`no "${label}" in ${shown.map((a) => a.label).join(" · ")}`);
  return found;
};
const sample = (a: ShownAction): Record<string, string> => {
  if (a.run.kind !== "write") return {};
  const v: Record<string, string> = {};
  for (const input of a.run.inputs) {
    if (input.value) v[input.key] = input.value;
    else if (input.kind === "pick") v[input.key] = input.options?.[0]?.value ?? "x";
    else if (input.key === "to") v[input.key] = "#1";
    else if (input.key === "finding") v[input.key] = "F1";
    else if (input.key === "artifact") v[input.key] = RULE.id;
    else if (input.key === "gate") v[input.key] = "auth-review";
    else if (input.key === "tier") v[input.key] = "chore";
    else v[input.key] = "Some words";
  }
  if (a.run.inputs.some((i) => i.key === "intent") && !v.intent) v.intent = "Because";
  return v;
};

describe("actionsFor (vscode-INSPECTOR-000004)", () => {
  it("derives a module type's items from what catalyst serves", () => {
    const shown = actionsFor({ kind: "entity", node: BUG }, ctx, ADMIN);
    expect(shown.filter((a) => a.label.startsWith("Move to")).map((a) => a.label)).toEqual([
      "Move to Open",
      "Move to Fixed",
      "Move to Closed",
      "Move to WontFix",
    ]);
    expect(find(shown, "Move to WontFix").detail).toBe("closes it");
    const step = find(shown, "New Step…"); // a type grounded in it, through its Parent
    expect(step.run.kind === "write" && step.run.build({ title: "Fix it", intent: "Work starts" })).toEqual({
      verb: "new",
      type: "STEP",
      title: "Fix it",
      fields: { Parent: BUG.id },
      intent: "Work starts",
      command: "/create-step",
    });
  });

  it("offers the types that cite a rule, with the rule and its domain filled in", () => {
    const shown = actionsFor({ kind: "entity", node: RULE }, ctx, ADMIN);
    const bug = find(shown, "New Bug for it…");
    expect(bug.run.kind === "write" && bug.run.build({ title: "t", intent: "i" })).toMatchObject({
      type: "BUG",
      fields: { Targets: RULE.id, Domain: "AUTH" },
      command: "/create-bug",
    });
    expect(shown.some((a) => a.label.startsWith("Move to"))).toBe(false);
    expect(find(actionsFor({ kind: "entity", node: FEAT }, ctx, ADMIN), "New Requirement for it…")).toBeTruthy();
  });

  it("asks a type's required fields, never the ones it fills", () => {
    const shown = actionsFor({ kind: "type-folder", typePrefix: "BUG" }, ctx, ADMIN);
    const create = find(shown, "New Bug…");
    expect(create.run.kind === "write" && create.run.inputs.map((i) => i.key)).toEqual([
      "title",
      "field:Targets",
      "field:Domain",
      "intent",
    ]);
    expect(actionsFor({ kind: "type-folder", typePrefix: "RECON" }, ctx, ADMIN).map((a) => a.label)).toEqual([
      "List Reconciliations",
    ]);
  });

  it("decides each action as catalyst would", () => {
    const shown = actionsFor({ kind: "deployment" }, ctx, DEV);
    expect(find(shown, "Check now").state).toBe("enabled");
    expect(find(shown, "Publish my changes…")).toMatchObject({ state: "denied" });
    expect(find(shown, "Publish my changes…").reason).toContain("cmd:share");
    expect(find(actionsFor({ kind: "deployment" }, ctx, undefined), "Publish my changes…").state).toBe("unknown");
    expect(
      find(actionsFor({ kind: "deployment" }, { ...ctx, roleCheck: "warn" }, DEV), "Publish my changes…").state,
    ).toBe("enabled");
    const recon = actionsFor({ kind: "entity", node: model.nodes.get("RECON-000001-Ab3xR9pQ")! }, ctx, {
      ...DEV,
      grants: [...DEV.grants, "cmd:reconcile"],
    });
    expect(find(recon, "Accept").state).toBe("denied"); // level propose, accept needs full
    expect(find(recon, "Close").state).toBe("enabled");
    expect(decide({ cmd: "create", also: ["create-bug"] }, { grants: ["cmd:create-bug"] })).toEqual({
      state: "enabled",
    });
  });

  it("offers only reads in an untrusted workspace", () => {
    const shown = actionsFor({ kind: "entity", node: BUG }, { ...ctx, trusted: false }, ADMIN);
    expect(shown.length).toBeGreaterThan(0);
    expect(shown.every((a) => ["read", "open", "markdown"].includes(a.run.kind))).toBe(true);
  });

  it("offers View Markdown for an item with text of its own, after Open, trusted or not (REQ-000135)", () => {
    const fileless = { ...BUG, fileExists: false } as unknown as ChainNode;
    const docless = { ...DOMAIN, hasDoc: false } as unknown as ChainNode;
    const withDoc = { ...DOMAIN, content: "# Auth\n" } as unknown as ChainNode;
    const labels = (node: ChainNode, trusted = true) =>
      actionsFor({ kind: "entity", node }, { ...ctx, trusted }, ADMIN).map((a) => a.label);
    for (const node of [BUG, RULE, withDoc]) {
      const shown = labels(node);
      expect(shown.indexOf("View Markdown")).toBe(shown.indexOf("Open") + 1);
      expect(labels(node, false)).toContain("View Markdown");
    }
    for (const node of [fileless, docless]) expect(labels(node)).not.toContain("View Markdown");
    const view = find(actionsFor({ kind: "entity", node: BUG }, ctx, DEV), "View Markdown");
    expect(view.run).toEqual({ kind: "markdown", id: BUG.id });
    expect(view.state).toBe("enabled");
  });

  it("lets only the owner decline a move a merge proposes", () => {
    const item: MenuNode = {
      kind: "attention",
      item: {
        kind: "merge-proposal",
        id: BUG.id,
        title: "merge proposes",
        entityId: BUG.id,
        evidence: { merge: "4ae95b4", to: "Fixed", owner: "ada" },
      },
    };
    expect(find(actionsFor(item, ctx, ADMIN), "Confirm: move BUG-000001-Ab3xR9pQ to Fixed").state).toBe("enabled");
    expect(find(actionsFor(item, ctx, DEV), "Decline the move…").state).toBe("denied");
    expect(find(actionsFor(item, ctx, { username: "ada", grants: [] }), "Decline the move…").state).toBe("enabled");
  });

  it("puts a module's own commands where they belong, only when the deployment has them", () => {
    expect(actionsFor({ kind: "roadmaps" }, ctx, ADMIN).map((a) => a.run.kind)).toEqual(["agent", "agent"]);
    expect(actionsFor({ kind: "roadmaps" }, { ...ctx, commands: [] }, ADMIN)).toEqual([]);
  });

  it("builds every action and read through the host's allow-lists", () => {
    const all: MenuNode[] = [
      { kind: "deployment" },
      { kind: "group", group: "needs-you" },
      { kind: "group", group: "work" },
      { kind: "group", group: "governance" },
      { kind: "group", group: "record" },
      { kind: "type-folder", typePrefix: "BUG" },
      { kind: "phase-folder", typePrefix: "BUG", phase: "not-started" },
      { kind: "rule-doc", prefix: "br" },
      { kind: "journal" },
      { kind: "backlog" },
      ...nodes.map((node) => ({ kind: "entity" as const, node })),
      ...[
        "unrecorded-commit",
        "unrecorded-change",
        "reconciliation",
        "proposal",
        "analysis",
        "approval",
        "overdue",
      ].map((kind) => ({
        kind: "attention" as const,
        item: {
          kind,
          id: kind === "unrecorded-commit" ? "abc1234" : BUG.id,
          title: kind,
          entityId: BUG.id,
          evidence: { gate: "g", path: "src/a.py" },
        },
      })),
    ];
    let count = 0;
    for (const node of all) {
      for (const a of actionsFor(node, ctx, ADMIN)) {
        count++;
        if (a.run.kind === "write")
          expect(() => actionArgs(a.run.kind === "write" && a.run.build(sample(a)))).not.toThrow();
        if (a.run.kind === "read") expect(() => readArgs(a.run.kind === "read" && a.run.read)).not.toThrow();
      }
    }
    expect(count).toBeGreaterThan(80);
  });

  it("names no module type or command (catalyst roadmap R6.7)", () => {
    const source = readFileSync(fileURLToPath(new URL("../menus.ts", import.meta.url)), "utf8");
    for (const word of ['"BUG"', '"REQ"', '"STEP"', '"TEST"', '"FEAT"', '"ADR"', "create-bug", '"KB"']) {
      expect(source).not.toContain(word);
    }
  });
});

describe("Needs you's own items (REQ-000136)", () => {
  it("offers a ready entity its closing states, and the unpublished changes Publish my changes…", () => {
    const req = art("REQ-000001-Ab3xR9pQ", "REQ");
    const withReq = { ...ctx, model: { ...model, nodes: new Map([...model.nodes, [req.id, req]]) } };
    const ready = actionsFor(
      { kind: "attention", item: { kind: "ready-to-close", id: req.id, title: "Ready", entityId: req.id } },
      withReq,
      ADMIN,
    );
    expect(ready.map((a) => a.label)).toEqual([`Open ${req.id}`, "Move to Closed"]);
    expect(find(ready, "Move to Closed").group).toBe("4_decide");
    const publish = actionsFor(
      { kind: "attention", item: { kind: "unpublished", id: "criterion", title: "3 changes", evidence: { count: 3 } } },
      ctx,
      ADMIN,
    );
    expect(publish.map((a) => a.id)).toEqual(["share-push"]);
    expect(find(actionsFor({ kind: "deployment" }, ctx, ADMIN), "Publish my changes…").group).toBe("5_share");
  });
});

describe("menuEntries (REQ-000125)", () => {
  it("puts every action at the first level, the moves and the creations in submenus", () => {
    const entries = menuEntries(actionsFor({ kind: "entity", node: BUG }, ctx, ADMIN));
    const labels = entries.map((e) => e.label);
    expect(labels).toContain("Open");
    expect(labels).toContain("Rename…");
    const move = entries.find((e) => e.label === "Move to");
    expect(move?.children?.map((c) => c.label)).toEqual([
      "Move to Open",
      "Move to Fixed",
      "Move to Closed",
      "Move to WontFix",
    ]);
    expect(move?.state).toBe("enabled");
    expect(entries.some((e) => e.key.startsWith("status:"))).toBe(false);
  });

  it("flattens a submenu of one, and greys a submenu whose every entry is refused", () => {
    const one = menuEntries(actionsFor({ kind: "entity", node: BUG }, ctx, ADMIN));
    expect(one.find((e) => e.label === "New Step…")?.key).toBe("new:STEP:for"); // one creation: no submenu
    const denied = menuEntries(actionsFor({ kind: "entity", node: BUG }, ctx, { username: "x", grants: [] }));
    const move = denied.find((e) => e.label === "Move to");
    expect(move?.state).toBe("denied");
    expect(move?.reason).toContain("cmd:status");
    expect(
      menuEntries(actionsFor({ kind: "entity", node: BUG }, ctx, undefined)).find((e) => e.label === "Move to")?.state,
    ).toBe("unknown");
  });
});
