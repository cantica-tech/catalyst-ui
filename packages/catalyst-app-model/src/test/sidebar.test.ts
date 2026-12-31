/** Tests of the Instances sidebar's model (`REQ-000123-UVqkd7cL`). */
import { describe, expect, it } from "vitest";

import type { ChainModel, ChainNode, ModuleType } from "catalyst-core";

import {
  buildSidebar,
  childrenByParent,
  childTypesOf,
  healthLine,
  parentFieldOf,
  phaseOf,
  readyToClose,
  typeRoles,
  type EntityEntry,
  type Sidebar,
} from "../sidebar.js";

type Field = ModuleType["fields"][number];

function ref(name: string, target: string, kind = "ref"): Field {
  return { name, kind, required: false, target_type: target };
}

function type(
  prefix: string,
  plural: string,
  grounding: string,
  fields: Field[] = [],
  groundingField: string | null = null,
): ModuleType {
  return {
    prefix,
    name: plural.slice(0, -1),
    plural_name: plural,
    states: ["new", "doing", "done", "dropped"],
    initial: "new",
    closed_states: ["done", "dropped"],
    fields,
    grounding,
    grounding_field: groundingField,
  };
}

/** A software-engineering-like module, as catalyst declares it. */
const TYPES: ModuleType[] = [
  type("REQ", "Requirements", "required", [
    ref("Targets", "rule", "ref-list"),
    ref("Feature", "FEAT"),
    ref("Steps", "STEP", "ref-list"),
  ]),
  type("BUG", "Bugs", "required", [ref("Targets", "rule", "ref-list"), ref("Steps", "STEP", "ref-list")]),
  type("STEP", "Steps", "inherited", [ref("Parent", "REQ|BUG")], "Parent"),
  type("FEAT", "Features", "none", [ref("Requirement(s)", "REQ", "ref-list")]),
  type("ADR", "Decisions", "none", [ref("Rules", "rule", "ref-list")]),
  type("ANALYSIS", "Analyses", "none"),
];

function art(id: string, status: string, links: Record<string, string[]> = {}, closed = false): ChainNode {
  return {
    id,
    kind: "artifact",
    typePrefix: id.split("-")[0],
    title: id,
    location: { file: "f.md", line: 1 },
    references: [],
    status,
    closed,
    links,
    registered: true,
    fileExists: true,
    description: "",
    content: "",
  };
}

function rule(id: string, docPrefix: string): ChainNode {
  return {
    id,
    kind: "rule",
    title: id,
    location: { file: "f.md", line: 1 },
    references: [],
    docPrefix,
    domain: "X",
    status: "",
    registeredInRulesIndex: true,
    description: "",
  };
}

function modelOf(nodes: ChainNode[], types: ModuleType[] = TYPES): ChainModel {
  return {
    nodes: new Map(nodes.map((n) => [n.id, n])),
    edges: new Map(),
    reverseEdges: new Map(),
    definitionsById: new Map(),
    types: new Map(types.map((t) => [t.prefix, t])),
  };
}

const typeOf = (p: string) => TYPES.find((t) => t.prefix === p);

describe("phaseOf", () => {
  it("reads the status mark: under way, not started, done or dropped", () => {
    const req = typeOf("REQ");
    expect(phaseOf(art("REQ-000001", "doing"), req)).toBe("under-way");
    expect(phaseOf(art("REQ-000002", "new"), req)).toBe("not-started");
    expect(phaseOf(art("REQ-000003", ""), req)).toBe("not-started");
    expect(phaseOf(art("REQ-000004", "done", {}, true), req)).toBe("done");
    expect(phaseOf(art("REQ-000005", "dropped", {}, true), req)).toBe("done");
  });
});

describe("typeRoles", () => {
  it("makes grounded types work, what work rests on work, rule-citing types governance, the rest records", () => {
    const roles = typeRoles(TYPES.map((t) => t.prefix).concat("NOTE"), typeOf);
    expect(Object.fromEntries(roles)).toEqual({
      REQ: "work",
      BUG: "work",
      STEP: "work",
      FEAT: "work",
      ADR: "governance",
      ANALYSIS: "record",
      NOTE: "record",
    });
  });
});

describe("childrenByParent", () => {
  it("lists an inherited-grounding entity under the entity its grounding field names", () => {
    const model = modelOf([
      art("REQ-000001", "doing"),
      art("STEP-000002", "new", { Parent: ["REQ-000001"] }),
      art("STEP-000001", "new", { Parent: ["REQ-000001"] }),
      art("STEP-000003", "new", { Parent: ["REQ-000404"] }),
    ]);
    const byParent = childrenByParent(model);
    expect([...byParent.keys()]).toEqual(["REQ-000001"]);
    expect(byParent.get("REQ-000001")?.map((n) => n.id)).toEqual(["STEP-000001", "STEP-000002"]);
  });
});

describe("buildSidebar", () => {
  const model = modelOf([
    art("FEAT-000001", "doing"),
    art("REQ-000001", "done", {}, true),
    art("REQ-000002", "doing"),
    art("REQ-000003", "done", {}, true),
    art("REQ-000004", "new"),
    art("STEP-000001", "done", { Parent: ["REQ-000002"] }, true),
    art("STEP-000002", "doing", { Parent: ["REQ-000002"] }),
    art("BUG-000001", "doing"),
    art("ADR-000001", "new"),
    rule("ui-X-000001", "ui"),
    rule("rr-X-000001", "rr"),
  ]);

  it("groups the types into work, governance and records, in reading order", () => {
    const s = buildSidebar(model);
    expect(s.work.types.map((f) => f.typePrefix)).toEqual(["BUG", "FEAT", "REQ"]);
    expect(s.governance.types.map((f) => f.typePrefix)).toEqual(["ADR"]);
    expect(s.record.types.map((f) => f.typePrefix)).toEqual(["ANALYSIS"]);
  });

  it("lists every entity once: a step under its requirement, its type with no folder when all are", () => {
    const s = buildSidebar(model);
    const req = s.work.types.find((f) => f.typePrefix === "REQ");
    const underWay = req?.phases.find((p) => p.phase === "under-way");
    expect(underWay?.entries.map((e) => [e.node.id, e.children.map((c) => c.node.id)])).toEqual([
      ["REQ-000002", ["STEP-000001", "STEP-000002"]],
    ]);
    expect(s.work.types.some((f) => f.typePrefix === "STEP")).toBe(false);
    const all = [...s.work.types, ...s.governance.types, ...s.record.types].flatMap((f) =>
      f.phases.flatMap((p) => p.entries.flatMap((e) => [e.node.id, ...e.children.map((c) => c.node.id)])),
    );
    expect(all.sort()).toEqual(
      [...model.nodes.values()]
        .filter((n) => n.kind === "artifact")
        .map((n) => n.id)
        .sort(),
    );
  });

  it("keeps an orphan step in its own type's folder", () => {
    const s = buildSidebar(modelOf([art("STEP-000009", "doing", { Parent: ["REQ-000404"] })]));
    expect(s.work.types.find((f) => f.typePrefix === "STEP")?.count).toBe(1);
  });

  it("lists the phases under way, not started, then done, done newest first, and only those holding any", () => {
    const req = buildSidebar(model).work.types.find((f) => f.typePrefix === "REQ");
    expect(req?.count).toBe(4);
    expect(req?.phases.map((p) => [p.phase, p.entries.map((e) => e.node.id)])).toEqual([
      ["under-way", ["REQ-000002"]],
      ["not-started", ["REQ-000004"]],
      ["done", ["REQ-000003", "REQ-000001"]],
    ]);
    expect(
      buildSidebar(model)
        .work.types.find((f) => f.typePrefix === "BUG")
        ?.phases.map((p) => p.phase),
    ).toEqual(["under-way"]);
  });

  it("lists the rule documents under governance, Rules of Rules first", () => {
    const s = buildSidebar(model);
    expect(s.governance.rules.map((r) => r.label)).toEqual(["Rules of Rules", "UI Rules"]);
  });

  it("lists the inbox's items as references to the entities they are about", () => {
    const s = buildSidebar(model, {
      items: [
        { kind: "reconciliation", id: "RECON-000001", title: "a case", evidence: { entity: "REQ-000002" } },
        { kind: "approval", id: "REQ-000004", title: "an approval" },
        { kind: "unrecorded-commit", id: "abc1234", title: "a commit" },
      ],
    });
    expect(s.needsYou).toEqual([
      {
        kind: "reconciliation",
        id: "RECON-000001",
        title: "a case",
        entityId: "REQ-000002",
        evidence: { entity: "REQ-000002" },
      },
      { kind: "approval", id: "REQ-000004", title: "an approval", entityId: "REQ-000004" },
      { kind: "unrecorded-commit", id: "abc1234", title: "a commit" },
    ]);
    expect(buildSidebar(model).needsYou).toEqual([]);
  });
});

describe("readyToClose (REQ-000136)", () => {
  const step = (id: string, parent: string, closed: boolean) =>
    art(id, closed ? "done" : "planned", { Parent: [parent] }, closed);

  it("offers an open entity whose children are all closed, and says why", () => {
    const model = modelOf([
      art("REQ-000001", "Active"),
      step("STEP-000001", "REQ-000001", true),
      step("STEP-000002", "REQ-000001", true),
      art("REQ-000002", "Active"),
      step("STEP-000003", "REQ-000002", true),
      step("STEP-000004", "REQ-000002", false),
      art("REQ-000003", "Active"),
      art("REQ-000004", "Completed", {}, true),
      step("STEP-000005", "REQ-000004", true),
      art("BUG-000001", "Fixed"),
      step("STEP-000006", "BUG-000001", true),
    ]);
    const ready = readyToClose(model);
    expect([...ready.keys()].sort()).toEqual(["BUG-000001", "REQ-000001"]);
    expect(ready.get("REQ-000001")).toBe("all its 2 steps are closed");
    expect(ready.get("BUG-000001")).toMatch(/^its one .+ is closed$/);
  });

  it("lists what is ready to close and what is not yet published in Needs you", () => {
    const model = modelOf([art("REQ-000001", "Active"), step("STEP-000001", "REQ-000001", true)]);
    const { needsYou } = buildSidebar(model, { items: [] }, { unpublished: 3 });
    expect(needsYou).toEqual([
      {
        kind: "ready-to-close",
        id: "REQ-000001",
        title: expect.stringMatching(/^Ready to close: /),
        entityId: "REQ-000001",
      },
      { kind: "unpublished", id: "criterion", title: "3 changes not published", evidence: { count: 3 } },
    ]);
    expect(buildSidebar(model, { items: [] }, { unpublished: 0 }).needsYou.map((i) => i.kind)).toEqual([
      "ready-to-close",
    ]);
  });
});

/** BUG-000112-UVqkd7cL: a type kept in use until it is retired is not work to finish; no module type is named. */
describe("a type that is kept, not completed (BUG-000112)", () => {
  const kept = (initial: string, states: string[]): ModuleType => ({
    ...type("GUARD", "Guards", "required"),
    states,
    initial,
    closed_states: ["Retired"],
  });
  const GUARD = kept("Active", ["Active", "Retired"]);
  const NOTE = type("NOTE", "Notes", "inherited", [ref("Guard", "GUARD")], "Guard");
  const model = modelOf(
    [art("GUARD-000001", "Active"), art("NOTE-000001", "done", { Guard: ["GUARD-000001"] }, true)],
    [GUARD, NOTE],
  );

  it("is never ready to close, though all that is under it is closed", () => {
    expect(readyToClose(model).size).toBe(0);
    expect(buildSidebar(model, { items: [] }, { unpublished: 0 }).needsYou).toEqual([]);
  });

  it("is under way in an initial state that says it is active", () => {
    expect(phaseOf(art("GUARD-000001", "Active"), GUARD)).toBe("under-way");
    expect(phaseOf(art("GUARD-000002", "Retired", {}, true), GUARD)).toBe("done");
  });

  it("is not started in an initial state that says otherwise", () => {
    const proposed = kept("Proposed", ["Proposed", "Active", "Retired"]);
    expect(phaseOf(art("GUARD-000001", "Proposed"), proposed)).toBe("not-started");
    expect(phaseOf(art("GUARD-000002", "Active"), proposed)).toBe("under-way");
  });

  it("leaves a type with one open state that can be completed as it was", () => {
    const chore: ModuleType = {
      ...GUARD,
      states: ["Open", "Completed"],
      initial: "Open",
      closed_states: ["Completed"],
    };
    expect(phaseOf(art("GUARD-000001", "Open"), chore)).toBe("not-started");
    const completable = modelOf(
      [art("GUARD-000001", "Open"), art("NOTE-000001", "done", { Guard: ["GUARD-000001"] }, true)],
      [chore, NOTE],
    );
    expect([...readyToClose(completable).keys()]).toEqual(["GUARD-000001"]);
  });
});

describe("healthLine", () => {
  it("says what the check reports and the kernel", () => {
    expect(healthLine({ errorCount: 2, warningCount: 1 }, "0.125.1")).toBe(
      "❌ 2 errors · ⚠️ 1 warning · kernel 0.125.1",
    );
    expect(healthLine({ errorCount: 0, warningCount: 0 }, null)).toBe("✅ check passes");
    expect(healthLine(undefined, "0.125.1")).toBe("kernel 0.125.1");
    expect(healthLine()).toBe("");
  });
});

/** REQ-000136-UVqkd7cL functional requirement 2, an offer to complete (rr-SE-006): no module type is named. */
describe("REQ-000136 functional requirement 2: an offer to complete", () => {
  const TYPES2: ModuleType[] = [
    type("WIDGET", "Widgets", "required"),
    type("PART", "Parts", "inherited", [ref("Whole", "WIDGET")], "Whole"),
  ];
  const whole = (id: string) => ({ Whole: [id] });

  it("follows any module's grounding and closed states, naming no type", () => {
    const model = modelOf(
      [
        art("WIDGET-000001", "doing"),
        art("PART-000001", "done", whole("WIDGET-000001"), true),
        art("PART-000002", "dropped", whole("WIDGET-000001"), true),
        art("WIDGET-000002", "doing"),
        art("PART-000003", "doing", whole("WIDGET-000002")),
        art("WIDGET-000003", "doing"),
      ],
      TYPES2,
    );
    const ready = readyToClose(model);
    expect([...ready.keys()]).toEqual(["WIDGET-000001"]);
    expect(ready.get("WIDGET-000001")).toBe("all its 2 parts are closed");
    expect(buildSidebar(model, { items: [] }, { unpublished: 0 }).needsYou.map((i) => [i.kind, i.id])).toEqual([
      ["ready-to-close", "WIDGET-000001"],
    ]);
  });

  it("leaves Needs you once a child reopens or the item itself closes", () => {
    const reopened = modelOf(
      [art("WIDGET-000001", "doing"), art("PART-000001", "doing", whole("WIDGET-000001"))],
      TYPES2,
    );
    expect(readyToClose(reopened).size).toBe(0);
    const closed = modelOf(
      [art("WIDGET-000001", "done", {}, true), art("PART-000001", "done", whole("WIDGET-000001"), true)],
      TYPES2,
    );
    expect(readyToClose(closed).size).toBe(0);
    expect(buildSidebar(closed, { items: [] }, { unpublished: 0 }).needsYou).toEqual([]);
  });
});

/**
 * REQ-000137-UVqkd7cL, functional requirement by functional requirement (rr-SE-006): a module shaped like
 * software-engineering 5.0.0, whose functional requirements inherit their grounding from a requirement and whose tests
 * name their functional requirements in a `parent_field` (kernel 0.134.0). Nothing here is read by a type's name.
 */
const SE5: ModuleType[] = [
  type("REQ", "Requirements", "required", [ref("Targets", "rule", "ref-list")]),
  type("BUG", "Bugs", "required", [ref("Targets", "rule", "ref-list")]),
  type("FR", "Functional requirements", "inherited", [ref("Requirement", "REQ")], "Requirement"),
  type("STEP", "Steps", "inherited", [ref("Parent", "REQ|BUG")], "Parent"),
  {
    ...type("TEST", "Tests", "required", [
      ref("Targets", "rule", "ref-list"),
      ref("Functional requirements", "FR", "ref-list"),
    ]),
    parent_field: "Functional requirements",
  },
];
const req = (id: string) => ({ Requirement: [id] });
const parent = (id: string) => ({ Parent: [id] });
const frs = (...ids: string[]) => ({ "Functional requirements": ids });

/** Every entity node a sidebar's type folders hold, nested ones included, by ID. */
function allNodeIds(s: Sidebar): string[] {
  const walk = (e: EntityEntry): string[] => [e.node.id, ...e.children.flatMap(walk)];
  return [...s.work.types, ...s.governance.types, ...s.record.types].flatMap((f) =>
    f.phases.flatMap((p) => p.entries.flatMap(walk)),
  );
}

/** The entry of an entity, wherever the sidebar lists it. */
function entryIn(s: Sidebar, id: string): EntityEntry | undefined {
  const walk = (entries: EntityEntry[]): EntityEntry | undefined => {
    for (const e of entries) {
      if (e.node.id === id) return e;
      const found = walk(e.children);
      if (found) return found;
    }
    return undefined;
  };
  return walk(s.work.types.flatMap((f) => f.phases.flatMap((p) => p.entries)));
}

describe("REQ-000137 functional requirement 1: an entity is listed under the entity its parent field names", () => {
  it("lists a test under the functional requirement its parent field names", () => {
    const model = modelOf(
      [
        art("REQ-000001", "doing"),
        art("FR-000001", "doing", req("REQ-000001")),
        art("TEST-000001", "new", frs("FR-000001")),
      ],
      SE5,
    );
    expect(
      childrenByParent(model)
        .get("FR-000001")
        ?.map((n) => n.id),
    ).toEqual(["TEST-000001"]);
    const s = buildSidebar(model);
    expect(entryIn(s, "FR-000001")?.children.map((e) => e.node.id)).toEqual(["TEST-000001"]);
  });

  it("lists a test naming several functional requirements under the first the model has, and nowhere else", () => {
    const model = modelOf(
      [
        art("REQ-000001", "doing"),
        art("FR-000001", "doing", req("REQ-000001")),
        art("FR-000002", "doing", req("REQ-000001")),
        art("TEST-000001", "new", frs("FR-000002", "FR-000001")),
        art("TEST-000002", "new", frs("FR-000404", "FR-000001")),
      ],
      SE5,
    );
    const byParent = childrenByParent(model);
    expect(byParent.get("FR-000002")?.map((n) => n.id)).toEqual(["TEST-000001"]);
    expect(byParent.get("FR-000001")?.map((n) => n.id)).toEqual(["TEST-000002"]);
    const ids = allNodeIds(buildSidebar(model));
    expect(ids.filter((id) => id === "TEST-000001")).toHaveLength(1);
    expect(ids.filter((id) => id === "TEST-000002")).toHaveLength(1);
  });

  it("gives a type all of whose entities are so listed no folder", () => {
    const model = modelOf(
      [
        art("REQ-000001", "doing"),
        art("FR-000001", "doing", req("REQ-000001")),
        art("TEST-000001", "new", frs("FR-000001")),
      ],
      SE5,
    );
    const shown = buildSidebar(model).work.types.map((f) => f.typePrefix);
    expect(shown).toContain("REQ");
    expect(shown).not.toContain("FR");
    expect(shown).not.toContain("TEST");
  });

  it("keeps a test listing no functional requirement, or only missing ones, in its type's folder", () => {
    const model = modelOf(
      [
        art("REQ-000001", "doing"),
        art("FR-000001", "doing", req("REQ-000001")),
        art("TEST-000001", "new", frs("FR-000001")),
        art("TEST-000002", "new"),
        art("TEST-000003", "new", frs("FR-000404")),
      ],
      SE5,
    );
    const tests = buildSidebar(model).work.types.find((f) => f.typePrefix === "TEST");
    expect(tests?.count).toBe(2);
    expect(tests?.phases.flatMap((p) => p.entries.map((e) => e.node.id))).toEqual(["TEST-000002", "TEST-000003"]);
  });

  it("behaves as before with a kernel that serves no parent_field", () => {
    const older = SE5.map((t) => {
      if (t.prefix !== "TEST") return t;
      const { parent_field: _dropped, ...rest } = t;
      return rest;
    });
    const model = modelOf(
      [
        art("REQ-000001", "doing"),
        art("FR-000001", "doing", req("REQ-000001")),
        art("TEST-000001", "new", frs("FR-000001")),
      ],
      older,
    );
    expect(childrenByParent(model).has("FR-000001")).toBe(false);
    const s = buildSidebar(model);
    expect(s.work.types.find((f) => f.typePrefix === "TEST")?.count).toBe(1);
    expect(entryIn(s, "FR-000001")?.children).toEqual([]);
  });

  it("keeps an inherited type under its grounding field, whatever parent field it also declares", () => {
    expect(parentFieldOf(SE5.find((t) => t.prefix === "STEP"))).toBe("Parent");
    expect(parentFieldOf({ ...SE5.find((t) => t.prefix === "FR")!, parent_field: "Other" })).toBe("Requirement");
    expect(parentFieldOf(SE5.find((t) => t.prefix === "TEST"))).toBe("Functional requirements");
    expect(parentFieldOf(SE5.find((t) => t.prefix === "REQ"))).toBeUndefined();
  });
});

describe("REQ-000137 functional requirement 2: an entity's children are grouped by type", () => {
  const model = modelOf(
    [
      art("REQ-000001", "doing"),
      art("FR-000002", "doing", req("REQ-000001")),
      art("FR-000001", "doing", req("REQ-000001")),
      art("STEP-000001", "doing", parent("REQ-000001")),
      art("STEP-000002", "new", parent("REQ-000001")),
      art("TEST-000002", "new", frs("FR-000001")),
      art("TEST-000001", "new", frs("FR-000001")),
      art("TEST-000003", "new", frs("FR-000002")),
      art("REQ-000002", "doing"),
      art("STEP-000003", "doing", parent("REQ-000002")),
      art("BUG-000001", "doing"),
      art("STEP-000004", "doing", parent("BUG-000001")),
    ],
    SE5,
  );
  const s = buildSidebar(model);

  it("groups a requirement's functional requirements and steps, each with its plural name and count", () => {
    const groups = entryIn(s, "REQ-000001")?.groups ?? [];
    expect(groups.map((g) => [g.typePrefix, g.label, g.count, g.parentId])).toEqual([
      ["FR", "Functional requirements", 2, "REQ-000001"],
      ["STEP", "Steps", 2, "REQ-000001"],
    ]);
    expect(groups.map((g) => g.entries.map((e) => e.node.id))).toEqual([
      ["FR-000001", "FR-000002"],
      ["STEP-000001", "STEP-000002"],
    ]);
    // every child, group after group
    expect(entryIn(s, "REQ-000001")?.children.map((e) => e.node.id)).toEqual([
      "FR-000001",
      "FR-000002",
      "STEP-000001",
      "STEP-000002",
    ]);
  });

  it("lists a functional requirement's tests directly under it: its type holds children of one type only", () => {
    const fr = entryIn(s, "FR-000001");
    expect(fr?.groups).toEqual([]);
    expect(fr?.children.map((e) => e.node.id)).toEqual(["TEST-000001", "TEST-000002"]);
  });

  it("gives a requirement with only steps its Steps group, and lists a bug's steps directly", () => {
    expect(entryIn(s, "REQ-000002")?.groups.map((g) => [g.label, g.count])).toEqual([["Steps", 1]]);
    const bug = entryIn(s, "BUG-000001");
    expect(bug?.groups).toEqual([]);
    expect(bug?.children.map((e) => e.node.id)).toEqual(["STEP-000004"]);
  });

  it("finds the types an entity can hold from the declarations alone, splitting a target on |", () => {
    expect(childTypesOf(model, "REQ")).toEqual(["FR", "STEP"]);
    expect(childTypesOf(model, "BUG")).toEqual(["STEP"]);
    expect(childTypesOf(model, "FR")).toEqual(["TEST"]);
    expect(childTypesOf(model, "TEST")).toEqual([]);
  });

  it("lists the groups in reading order, not by name", () => {
    // Audits rest on Steps (a single reference), so they read after them though their name sorts first
    const withAudits = [
      ...SE5,
      type("AUDIT", "Audits", "inherited", [ref("Requirement", "REQ"), ref("Step", "STEP")], "Requirement"),
    ];
    const m = modelOf(
      [
        art("REQ-000001", "doing"),
        art("AUDIT-000001", "new", { Requirement: ["REQ-000001"], Step: ["STEP-000001"] }),
        art("STEP-000001", "doing", parent("REQ-000001")),
        art("FR-000001", "doing", req("REQ-000001")),
      ],
      withAudits,
    );
    expect(childTypesOf(m, "REQ")).toEqual(["FR", "STEP", "AUDIT"]);
    expect(entryIn(buildSidebar(m), "REQ-000001")?.groups.map((g) => g.label)).toEqual([
      "Functional requirements",
      "Steps",
      "Audits",
    ]);
  });

  it("keeps each entity at exactly one node", () => {
    const ids = allNodeIds(s);
    expect(ids.length).toBe(new Set(ids).size);
    expect(new Set(ids)).toEqual(new Set([...model.nodes.keys()]));
  });

  it("still reads every child, whatever its group, to say an entity is ready to close", () => {
    const closing = (frClosed: boolean, stepClosed: boolean) =>
      modelOf(
        [
          art("REQ-000001", "doing"),
          art("FR-000001", frClosed ? "done" : "doing", req("REQ-000001"), frClosed),
          art("STEP-000001", stepClosed ? "done" : "doing", parent("REQ-000001"), stepClosed),
        ],
        SE5,
      );
    expect(readyToClose(closing(true, false)).has("REQ-000001")).toBe(false);
    expect(readyToClose(closing(false, true)).has("REQ-000001")).toBe(false);
    expect(readyToClose(closing(true, true)).get("REQ-000001")).toBe("all its 2 children are closed");
  });
});
