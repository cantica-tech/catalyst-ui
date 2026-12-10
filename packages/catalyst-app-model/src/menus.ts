/**
 * The tree's context menus (vscode-INSPECTOR-000004-UVqkd7cL, REQ-000124-UVqkd7cL, design 27): for each node of the
 * Instances tree, the catalyst calls it offers, each a read or an action of the host's allow-list (catalyst-core
 * `readArgs`, `actionArgs`, studio-SHELL-000016), and whether the signer may run it, as catalyst decides it.
 *
 * Nothing here names a module or its types (catalyst roadmap R6.7): a module's items are derived from what catalyst
 * serves — a type's states, its grounding and its single references (`graph`), its creating command (`spec`'s
 * `create-<type>` aliases), the deployment's commands. Pure, so every host reads it and it is unit-tested alone.
 */
import type { ChainModel, ChainNode, MenuEntry, ModuleType, StudioAction, StudioRead } from "catalyst-core";

import type { AttentionItem, Phase } from "./sidebar.js";
import { parentFieldOf, typeRoles } from "./sidebar.js";
import { markdownOf } from "./markdown.js";
import { typeLabel } from "./tree.js";

/** A node of the tree, as the menus see it. */
export type MenuNode =
  | { kind: "deployment" }
  | { kind: "group"; group: "needs-you" | "work" | "governance" | "record" }
  | { kind: "attention"; item: AttentionItem }
  | { kind: "type-folder"; typePrefix: string }
  | { kind: "phase-folder"; typePrefix: string; phase: Phase }
  /** The children of one type under an entity (REQ-000137-UVqkd7cL): a folder, never an entity. */
  | { kind: "child-group"; parent: ChainNode; typePrefix: string }
  | { kind: "entity"; node: ChainNode }
  | { kind: "rule-doc"; prefix: string }
  | { kind: "domains" }
  | { kind: "roadmaps" }
  | { kind: "journal" }
  | { kind: "backlog" };

/** What the menus know of the deployment and this machine (design 27 §4). */
export interface MenuContext {
  model: ChainModel;
  /** The workspace is trusted: only then are actions offered (reads always are). */
  trusted: boolean;
  /** The deployment's §4 commands, without their `/` (`spec --json`), with their aliases. */
  commands?: { name: string; aliases: string[] }[];
  /** `catalyst.toml`'s `role_check`: `warn` makes a refusal a warning. */
  roleCheck?: string;
}

/** Who signs, as `catalyst identity whoami --json` reports them; undefined while catalyst has not said. */
export interface MenuSigner {
  username?: string;
  name?: string;
  userid?: string;
  grants: string[];
  /** `full`, `propose` or `none`. */
  reconciliation?: string;
}

/** What catalyst checks before running an action (design 27 §3.2). */
export type MenuGrant =
  { none: true } | { cmd: string; also?: string[]; level?: "propose" | "full" } | { owner: string | undefined };

/** One thing the person is asked before an action runs. */
export interface MenuInput {
  key: string;
  prompt: string;
  kind: "text" | "pick";
  /** For a pick: the choices; `many` lets several be picked (joined with commas). */
  options?: { value: string; label: string; description?: string }[];
  many?: boolean;
  required: boolean;
  placeholder?: string;
  value?: string;
}

/** What choosing a menu item does. */
export type MenuRun =
  | { kind: "open"; id: string }
  /** View Markdown: the item's text in a read-only tab (REQ-000135-UVqkd7cL). */
  | { kind: "markdown"; id: string }
  | { kind: "read"; read: StudioRead }
  | {
      kind: "write";
      inputs: MenuInput[];
      build: (values: Record<string, string>) => StudioAction;
      /** The dialog's button: "Close", "Create", "Approve"… */
      confirm: string;
    }
  | { kind: "agent"; command: string };

export type MenuGroup = "1_open" | "2_create" | "3_change" | "4_decide" | "5_share" | "6_framework" | "9_read";

export interface MenuAction {
  id: string;
  label: string;
  group: MenuGroup;
  detail?: string;
  grant: MenuGrant;
  run: MenuRun;
}

export interface ShownAction extends MenuAction {
  /** `enabled`; `denied` (catalyst would refuse, `reason` says why); `unknown` (no signer known: catalyst decides). */
  state: "enabled" | "denied" | "unknown";
  reason?: string;
}

const GROUP_ORDER: MenuGroup[] = ["1_open", "2_create", "3_change", "4_decide", "5_share", "6_framework", "9_read"];
/** Fields catalyst never lets `edit` change (catalyst design 31): ID, Name, Filename, Signed-off-by, Status. */
const PROTECTED = new Set(["id", "name", "filename", "signed-off-by", "status"]);
const PLAIN_KINDS = new Set(["text", "enum", "user", "date"]);
/** The kernel's types made by their own verbs (`analysis start`, `propose`), never by `new`. */
const NOT_BY_NEW = new Set(["ANALYSIS", "RECON"]);

// --- deciding a grant ------------------------------------------------------------------------
/**
 * Whether the signer may run an action, as catalyst decides it (kernel `permissions.refusal`, decision D5): `cmd:*`,
 * `cmd:<command>` or one of its aliases, and the reconciliation level when the command needs one; `role_check =
 * "warn"` turns a refusal into a warning. With no signer known, catalyst decides on click.
 */
export function decide(
  grant: MenuGrant,
  signer: MenuSigner | undefined,
  roleCheck?: string,
): { state: ShownAction["state"]; reason?: string } {
  if ("none" in grant) return { state: "enabled" };
  if (!signer) return { state: "unknown" };
  const who = signer.username ?? signer.name ?? "the signer";
  if ("owner" in grant) {
    const owner = grant.owner?.toLowerCase();
    const mine =
      owner !== undefined && [signer.username, signer.name, signer.userid].some((n) => n?.toLowerCase() === owner);
    const admin = signer.grants.includes("cmd:*");
    return mine || admin
      ? { state: "enabled" }
      : { state: "denied", reason: `only its owner${grant.owner ? ` (${grant.owner})` : ""} decides this` };
  }
  const held = new Set(signer.grants.filter((g) => g.startsWith("cmd:")).map((g) => g.slice(4)));
  const names = [grant.cmd, ...(grant.also ?? [])];
  const granted = held.has("*") || names.some((n) => held.has(n));
  const levels = ["none", "propose", "full"];
  const levelOk =
    !grant.level || held.has("*") || levels.indexOf(signer.reconciliation ?? "none") >= levels.indexOf(grant.level);
  if (granted && levelOk) return { state: "enabled" };
  const warn = (roleCheck ?? "").trim().toLowerCase() === "warn";
  const reason = !granted
    ? `${who} has no grant that allows /${grant.cmd} (cmd:${grant.cmd}${grant.also?.length ? `, ${grant.also.map((a) => `cmd:${a}`).join(", ")}` : ""} or cmd:*)`
    : `${who}'s reconciliation level is ${signer.reconciliation ?? "none"}; this needs ${grant.level ?? ""}`;
  return warn ? { state: "enabled", reason: `${reason}; role_check = "warn"` } : { state: "denied", reason };
}

// --- helpers from what catalyst serves --------------------------------------------------------------
const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

/** A type's creating command, when a module gives it one: the `create-<prefix|name>` alias `spec` lists. */
export function createCommand(type: ModuleType, ctx: MenuContext): string | undefined {
  const aliases = new Set((ctx.commands ?? []).flatMap((c) => [c.name, ...c.aliases]));
  const found = [`create-${type.prefix.toLowerCase()}`, `create-${slug(type.name)}`].find((a) => aliases.has(a));
  return found ? `/${found}` : undefined;
}

function hasCommand(ctx: MenuContext, name: string): boolean {
  return (ctx.commands ?? []).some((c) => c.name === name || c.aliases.includes(name));
}

function targets(field: { target_type: string | null }): string[] {
  return (field.target_type ?? "")
    .split("|")
    .map((t) => t.trim())
    .filter(Boolean);
}

function typeOf(ctx: MenuContext, node: ChainNode): ModuleType | undefined {
  return node.kind === "artifact" || node.kind === "row" ? ctx.model.types?.get(node.typePrefix) : undefined;
}

/** The choices for a reference field: the rules, the domains, or the entities of its target types. */
function choicesFor(ctx: MenuContext, target: string[]): MenuInput["options"] {
  const out: NonNullable<MenuInput["options"]> = [];
  for (const node of ctx.model.nodes.values()) {
    const fits =
      (target.includes("rule") && node.kind === "rule") ||
      (target.includes("domain") && node.kind === "domain") ||
      ((node.kind === "artifact" || node.kind === "row") && target.includes(node.typePrefix));
    if (fits)
      out.push({
        value: node.kind === "domain" ? node.code : node.id,
        label: node.kind === "domain" ? node.code : node.id,
        description: node.title,
      });
  }
  return out.sort((a, b) => a.value.localeCompare(b.value));
}

const intentInput = (value: string): MenuInput => ({
  key: "intent",
  prompt: "Why? Journaled as the change's reason.",
  kind: "text",
  required: true,
  value,
});

function inputForField(
  ctx: MenuContext,
  field: { name: string; kind: string; target_type: string | null },
  required: boolean,
): MenuInput {
  const target = targets(field);
  if (target.length > 0) {
    return {
      key: `field:${field.name}`,
      prompt: `${field.name}${field.kind === "ref-list" ? " (one or more)" : ""}`,
      kind: "pick",
      options: choicesFor(ctx, target),
      many: field.kind === "ref-list",
      required,
    };
  }
  return { key: `field:${field.name}`, prompt: field.name, kind: "text", required };
}

/** Field values from the inputs (`field:<name>` keys), with those given beforehand. */
function fieldsFrom(values: Record<string, string>, fixed: Record<string, string> = {}): Record<string, string> {
  const out: Record<string, string> = { ...fixed };
  for (const [k, v] of Object.entries(values)) if (k.startsWith("field:") && v.trim()) out[k.slice(6)] = v.trim();
  return out;
}

/** "New ‹Type›…": `catalyst new` with the type's required fields asked, those given beforehand left out. */
function newAction(
  ctx: MenuContext,
  type: ModuleType,
  fixed: Record<string, string>,
  label = `New ${type.name}…`,
  id = `new:${type.prefix}`,
): MenuAction {
  const command = createCommand(type, ctx);
  const asked = type.fields.filter((f) => f.required && !(f.name in fixed) && f.name !== "Signed-off-by");
  return {
    id,
    label,
    group: "2_create",
    detail: command ? `catalyst new ${type.prefix} --command ${command}` : `catalyst new ${type.prefix}`,
    grant: { cmd: command ? command.slice(1) : "create", also: command ? ["create"] : [] },
    run: {
      kind: "write",
      confirm: "Create",
      inputs: [
        { key: "title", prompt: `The new ${type.name}'s title`, kind: "text", required: true },
        ...asked.map((f) => inputForField(ctx, f, true)),
        intentInput(`New ${type.name.toLowerCase()}`),
      ],
      build: (v) => ({
        verb: "new",
        type: type.prefix,
        title: v.title,
        fields: fieldsFrom(v, fixed),
        intent: v.intent,
        ...(command ? { command } : {}),
      }),
    },
  };
}

// --- the menus ------------------------------------------------------------------------------------------
const read = (id: string, label: string, r: StudioRead, group: MenuGroup = "9_read"): MenuAction => ({
  id,
  label,
  group,
  grant: { none: true },
  run: { kind: "read", read: r },
});

function agentAction(ctx: MenuContext, name: string, label?: string): MenuAction[] {
  if (!hasCommand(ctx, name)) return [];
  return [
    {
      id: `agent:${name}`,
      label: label ?? `Run /${name} with my agent`,
      group: "6_framework",
      grant: { cmd: name },
      run: { kind: "agent", command: name },
    },
  ];
}

/**
 * Publish my changes…: the criterion's changes, published (`catalyst share push`), from the deployment's menu, Needs
 * you and the detail panel (REQ-000136-UVqkd7cL). The dialog shows what goes out; its yes is the assent (law L3).
 */
export function publishAction(group: MenuGroup = "5_share"): MenuAction {
  return {
    id: "share-push",
    label: "Publish my changes…",
    group,
    detail: "a pull request on git; your yes in the dialog is the assent (law L3)",
    grant: { cmd: "share" },
    run: {
      kind: "write",
      confirm: "Publish",
      inputs: [
        {
          key: "intent",
          prompt: "What the change is (commit message, pull request title)",
          kind: "text",
          required: true,
        },
      ],
      build: (v) => ({ verb: "share-push", intent: v.intent }),
    },
  };
}

function deploymentActions(ctx: MenuContext): MenuAction[] {
  return [
    read("check", "Check now", { verb: "check" }, "1_open"),
    read("inbox", "What needs me", { verb: "inbox" }, "1_open"),
    {
      id: "share-pull",
      label: "Bring in others' changes",
      group: "5_share",
      grant: { none: true },
      run: { kind: "write", confirm: "Bring in", inputs: [], build: () => ({ verb: "share-pull" }) },
    },
    publishAction(),
    read("share-status", "Sharing: status", { verb: "share-status" }, "5_share"),
    read("share-info", "Sharing: driver", { verb: "share-info" }, "5_share"),
    read("migrate", "What am I behind on", { verb: "migrate" }, "6_framework"),
    read("module-list", "Modules", { verb: "module-list" }, "6_framework"),
    read("module-verify", "Verify the modules", { verb: "module-verify" }, "6_framework"),
    read("definition-list", "Entity definitions", { verb: "definition-list" }, "6_framework"),
    read("landing-show", "Landing policy", { verb: "landing-show" }, "6_framework"),
    read("gate-rules", "Pull-request gate rules", { verb: "gate-rules" }, "6_framework"),
    read("gate-proposals", "Status moves merges propose", { verb: "gate-proposals" }, "6_framework"),
    {
      id: "index-regen",
      label: "Regenerate the indexes",
      group: "6_framework",
      grant: { none: true },
      run: { kind: "write", confirm: "Regenerate", inputs: [], build: () => ({ verb: "index-regen" }) },
    },
    {
      id: "repair-derived",
      label: "Repair back-references",
      group: "6_framework",
      grant: { cmd: "create" },
      run: { kind: "write", confirm: "Repair", inputs: [], build: () => ({ verb: "repair-derived" }) },
    },
    ...(ctx.commands ?? [])
      .filter((c) => !["create", "status", "share", "sync-framework", "reconcile", "user", "role"].includes(c.name))
      .flatMap((c) => agentAction(ctx, c.name)),
    read("report", "Usage report", { verb: "report" }),
    read("identity-whoami", "Who am I", { verb: "identity-whoami" }),
    read("identity-status", "Identity status", { verb: "identity-status" }),
    read("where", "Where is the criterion", { verb: "where" }),
    read("runtime-status", "Runtime status", { verb: "runtime-status" }),
    read("analysis-list", "Analyses", { verb: "analysis-list" }),
    read("spec-list", "The deployment's commands", { verb: "spec-list" }),
  ];
}

function groupActions(ctx: MenuContext, group: "needs-you" | "work" | "governance" | "record"): MenuAction[] {
  if (group === "needs-you") return [read("inbox", "What needs me", { verb: "inbox" }, "1_open")];
  if (group === "record") {
    return [
      read("journal-show", "Show the journal", { verb: "journal-show" }, "1_open"),
      read("journal-verify", "Verify the journal", { verb: "journal-verify" }),
    ];
  }
  if (group === "governance") return [read("definition-list", "Entity definitions", { verb: "definition-list" })];
  const types = [...(ctx.model.types?.values() ?? [])];
  const roles = typeRoles(
    types.map((t) => t.prefix),
    (p) => ctx.model.types?.get(p),
  );
  return [
    ...types
      .filter((t) => roles.get(t.prefix) === "work" && !NOT_BY_NEW.has(t.prefix))
      .map((t) => newAction(ctx, t, {})),
    read("backlog", "Show the backlog", { verb: "backlog" }, "1_open"),
  ];
}

function attentionActions(ctx: MenuContext, item: AttentionItem): MenuAction[] {
  const ev = item.evidence ?? {};
  const str = (k: string) => (typeof ev[k] === "string" ? ev[k] : undefined);
  const entity = item.entityId ? ctx.model.nodes.get(item.entityId) : undefined;
  const open: MenuAction[] = item.entityId
    ? [
        {
          id: "open",
          label: `Open ${item.entityId}`,
          group: "1_open",
          grant: { none: true },
          run: { kind: "open", id: item.entityId },
        },
      ]
    : [];
  const tierInput: MenuInput = {
    key: "tier",
    prompt: "Its tier (chore, fix, feature, …)",
    kind: "text",
    required: true,
    value: "chore",
  };
  switch (item.kind) {
    case "unrecorded-commit": {
      const commit = str("commit") ?? item.id;
      return [
        ...open,
        {
          id: "adopt",
          label: `Adopt commit ${commit.slice(0, 7)}…`,
          group: "4_decide",
          grant: { cmd: "journal", also: ["adopt"] },
          run: {
            kind: "write",
            confirm: "Adopt",
            inputs: [tierInput, intentInput("Made outside catalyst")],
            build: (v) => ({ verb: "journal-adopt", commit, tier: v.tier, intent: v.intent }),
          },
        },
      ];
    }
    case "unrecorded-change": {
      const path = str("path") ?? item.id;
      return [
        ...open,
        {
          id: "record",
          label: `Record the change to ${path}…`,
          group: "4_decide",
          grant: { cmd: "adopt" },
          run: {
            kind: "write",
            confirm: "Record",
            inputs: [tierInput, intentInput("Changed outside catalyst")],
            build: (v) => ({ verb: "journal-append", path, tier: v.tier, intent: v.intent }),
          },
        },
      ];
    }
    case "reconciliation":
    case "proposal":
      return [...open, ...reconcileActions(item.id, item.kind === "proposal")];
    case "analysis":
      return [...open, ...analysisActions(item.id)];
    case "approval": {
      const gate = str("gate");
      const id = item.entityId ?? item.id;
      return [...open, approveAction(id, gate)];
    }
    case "merge-proposal": {
      const merge = str("merge");
      const to = str("to");
      const id = item.entityId ?? item.id;
      const out = [...open];
      if (to) out.push(statusAction(id, to, `Confirm: move ${id} to ${to}`, "4_decide"));
      if (merge)
        out.push({
          id: "decline",
          label: "Decline the move…",
          group: "4_decide",
          grant: { owner: str("owner") },
          run: {
            kind: "write",
            confirm: "Decline",
            inputs: [intentInput("")],
            build: (v) => ({ verb: "gate-decline", merge, artifact: id, intent: v.intent }),
          },
        });
      return out;
    }
    case "overdue":
      return [...open, ...(entity ? stateActions(ctx, entity) : [])];
    case "ready-to-close": {
      // its closing states only (REQ-000136-UVqkd7cL)
      const closing = new Set(entity ? (typeOf(ctx, entity)?.closed_states ?? []) : []);
      const moves = entity ? stateActions(ctx, entity).filter((a) => closing.has(a.id.slice("status:".length))) : [];
      return [...open, ...moves.map((a): MenuAction => ({ ...a, group: "4_decide" }))];
    }
    case "unpublished":
      return [publishAction("4_decide")];
    default:
      return open;
  }
}

function statusAction(id: string, state: string, label: string, group: MenuGroup = "3_change"): MenuAction {
  return {
    id: `status:${state}`,
    label,
    group,
    grant: { cmd: "status" },
    run: {
      kind: "write",
      confirm: label.replace(/…$/, ""),
      inputs: [intentInput("")],
      build: (v) => ({ verb: "status-set", id, state, intent: v.intent, command: "/status" }),
    },
  };
}

function stateActions(ctx: MenuContext, node: ChainNode): MenuAction[] {
  const type = typeOf(ctx, node);
  if (!type || (node.kind !== "artifact" && node.kind !== "row")) return [];
  const closed = new Set(type.closed_states);
  return type.states
    .filter((s) => s !== node.status)
    .map((s) => ({ ...statusAction(node.id, s, `Move to ${s}`), detail: closed.has(s) ? "closes it" : undefined }));
}

function approveAction(id: string, gate?: string): MenuAction {
  return {
    id: "approve",
    label: gate ? `Approve under ${gate}` : "Approve under a gate…",
    group: "4_decide",
    detail: "never the version's author",
    grant: { cmd: "status" },
    run: {
      kind: "write",
      confirm: "Approve",
      inputs: [
        ...(gate
          ? []
          : [{ key: "gate", prompt: "The gate's id (IAM/gates.json)", kind: "text" as const, required: true }]),
        intentInput("Reviewed"),
      ],
      build: (v) => ({ verb: "approve", id, gate: gate ?? v.gate, intent: v.intent }),
    },
  };
}

function reconcileActions(caseId: string, proposal: boolean): MenuAction[] {
  const decision = (d: string, label: string, level: "propose" | "full", inputs: MenuInput[] = []): MenuAction => ({
    id: `reconcile:${d}`,
    label,
    group: "4_decide",
    grant: { cmd: "reconcile", level },
    run: {
      kind: "write",
      confirm: label.replace(/…$/, ""),
      inputs: [...inputs, intentInput("")],
      build: (v) => ({
        verb: "reconcile",
        case: caseId,
        decision: d,
        intent: v.intent,
        ...(v.text ? { text: v.text } : {}),
      }),
    },
  });
  return [
    decision("accept", proposal ? "Accept the proposal" : "Accept", "full"),
    decision("reject", "Reject", "full"),
    decision("propose", "Propose a resolution…", "propose", [
      { key: "text", prompt: "The resolution you propose", kind: "text", required: true },
    ]),
    decision("close", "Close", "propose"),
  ];
}

function analysisActions(id: string): MenuAction[] {
  return [
    read("analysis-status", "Where the analysis stands", { verb: "analysis-status", id }, "1_open"),
    {
      id: "analysis-decide",
      label: "Decide a finding…",
      group: "4_decide",
      grant: { cmd: "run-analysis" },
      run: {
        kind: "write",
        confirm: "Decide",
        inputs: [
          { key: "finding", prompt: "The finding's id (F1, …)", kind: "text", required: true },
          {
            key: "verdict",
            prompt: "Accept or reject it",
            kind: "pick",
            options: [
              { value: "accept", label: "accept" },
              { value: "reject", label: "reject" },
            ],
            required: true,
          },
          {
            key: "artifact",
            prompt: "What an accepted finding became (an ID or a domain code; empty to reject)",
            kind: "text",
            required: false,
          },
          intentInput(""),
        ],
        build: (v) => ({
          verb: "analysis-decide",
          id,
          finding: v.finding,
          verdict: v.verdict,
          intent: v.intent,
          ...(v.artifact ? { artifact: v.artifact } : {}),
        }),
      },
    },
    {
      id: "analysis-close",
      label: "Close the analysis",
      group: "4_decide",
      grant: { cmd: "run-analysis" },
      run: { kind: "write", confirm: "Close", inputs: [], build: () => ({ verb: "analysis-close", id }) },
    },
    {
      id: "analysis-abandon",
      label: "Abandon the analysis…",
      group: "4_decide",
      grant: { cmd: "run-analysis" },
      run: {
        kind: "write",
        confirm: "Abandon",
        inputs: [intentInput("")],
        build: (v) => ({ verb: "analysis-abandon", id, intent: v.intent }),
      },
    },
  ];
}

/** "New ‹Type›" items an entity, rule or row derives: types grounded in it, and types whose single reference names it. */
function derivedNewActions(ctx: MenuContext, node: ChainNode): MenuAction[] {
  const out: MenuAction[] = [];
  const mine =
    node.kind === "rule" ? "rule" : node.kind === "artifact" || node.kind === "row" ? node.typePrefix : undefined;
  if (!mine) return out;
  for (const type of ctx.model.types?.values() ?? []) {
    if (NOT_BY_NEW.has(type.prefix)) continue;
    const field = type.fields.find((f) =>
      node.kind === "rule"
        ? f.kind === "ref-list" && f.required && targets(f).includes("rule")
        : (f.kind === "ref" || f.name === type.grounding_field) && targets(f).includes(mine),
    );
    if (!field) continue;
    const fixed: Record<string, string> = { [field.name]: node.id };
    const domainField = type.fields.find((f) => targets(f).includes("domain") && f.required);
    if (node.kind === "rule" && domainField) fixed[domainField.name] = node.domain;
    const label =
      type.grounding === "inherited" && type.grounding_field === field.name
        ? `New ${type.name}…`
        : `New ${type.name} for it…`;
    out.push(newAction(ctx, type, fixed, label, `new:${type.prefix}:for`));
  }
  return out;
}

/**
 * What a group of an entity's children offers (REQ-000137-UVqkd7cL): only "New ‹Type›…", its parent field set to the
 * entity, when catalyst creates that type with `new`; nothing else applies to a folder.
 */
function childGroupActions(ctx: MenuContext, parent: ChainNode, prefix: string): MenuAction[] {
  const type = ctx.model.types?.get(prefix);
  const field = parentFieldOf(type);
  if (!type || !field || NOT_BY_NEW.has(type.prefix)) return [];
  return [newAction(ctx, type, { [field]: parent.id }, `New ${type.name}…`, `new:${type.prefix}:for`)];
}

function entityActions(ctx: MenuContext, node: ChainNode): MenuAction[] {
  const id = node.kind === "domain" ? node.code : node.id;
  const out: MenuAction[] = [
    { id: "open", label: "Open", group: "1_open", grant: { none: true }, run: { kind: "open", id: node.id } },
    ...(markdownOf(node) === undefined
      ? []
      : [
          {
            id: "markdown",
            label: "View Markdown",
            group: "1_open",
            grant: { none: true },
            run: { kind: "markdown", id: node.id },
          } satisfies MenuAction,
        ]),
    read("impact-down", "What rests on it", { verb: "impact", id, direction: "down" }, "1_open"),
    read("impact-up", "What it rests on", { verb: "impact", id, direction: "up" }, "1_open"),
  ];
  if (node.kind === "domain") return out;
  out.push(read("history", "History", { verb: "history", id }, "1_open"));
  out.push(...derivedNewActions(ctx, node));
  if (node.kind === "rule") {
    out.push(read("approvals", "Approvals", { verb: "approvals", id }), approveAction(id));
    return out;
  }
  const type = typeOf(ctx, node);
  out.push(...stateActions(ctx, node));
  if (node.kind === "artifact") {
    if (type) {
      const plain = type.fields.filter((f) => PLAIN_KINDS.has(f.kind) && !PROTECTED.has(f.name.toLowerCase()));
      if (plain.length)
        out.push({
          id: "edit-field",
          label: "Edit a field…",
          group: "3_change",
          grant: { cmd: "create" },
          run: {
            kind: "write",
            confirm: "Save",
            inputs: [
              {
                key: "field",
                prompt: "Which field",
                kind: "pick",
                options: plain.map((f) => ({ value: f.name, label: f.name, description: f.kind })),
                required: true,
              },
              { key: "value", prompt: "Its new value", kind: "text", required: true },
              intentInput(""),
            ],
            build: (v) => ({ verb: "edit", id, fields: { [v.field]: v.value }, intent: v.intent }),
          },
        });
      const refs = type.fields.filter((f) => targets(f).length > 0 && !targets(f).includes("domain"));
      for (const [verb, label] of [
        ["link", "Link…"],
        ["unlink", "Unlink…"],
      ] as const) {
        if (!refs.length) break;
        out.push({
          id: verb,
          label,
          group: "3_change",
          grant: { cmd: "create" },
          run: {
            kind: "write",
            confirm: verb === "link" ? "Link" : "Unlink",
            inputs: [
              {
                key: "field",
                prompt: "Which reference field",
                kind: "pick",
                options: refs.map((f) => ({ value: f.name, label: f.name, description: f.target_type ?? "" })),
                required: true,
              },
              {
                key: "ids",
                prompt: verb === "link" ? "The IDs to cite" : "The IDs to stop citing",
                kind: "pick",
                many: true,
                options: refs.flatMap((f) => choicesFor(ctx, targets(f)) ?? []),
                required: true,
              },
              intentInput(""),
            ],
            build: (v) => ({
              verb,
              id,
              field: v.field,
              ids: v.ids
                .split(",")
                .map((x) => x.trim())
                .filter(Boolean),
              intent: v.intent,
            }),
          },
        });
      }
    }
    out.push({
      id: "edit-section",
      label: "Edit a section…",
      group: "3_change",
      grant: { cmd: "create" },
      run: {
        kind: "write",
        confirm: "Save",
        inputs: [
          {
            key: "heading",
            prompt: "The section's heading (without ##)",
            kind: "text",
            required: true,
            placeholder: "Description",
          },
          { key: "text", prompt: "Its new text", kind: "text", required: true },
          intentInput(""),
        ],
        build: (v) => ({ verb: "edit", id, sections: { [v.heading]: v.text }, intent: v.intent }),
      },
    });
    out.push({
      id: "rename",
      label: "Rename…",
      group: "3_change",
      grant: { cmd: "create" },
      run: {
        kind: "write",
        confirm: "Rename",
        inputs: [
          { key: "title", prompt: "The new title (the ID stays)", kind: "text", required: true, value: node.title },
          intentInput(""),
        ],
        build: (v) => ({ verb: "rename", id, title: v.title, intent: v.intent }),
      },
    });
    out.push({
      id: "restore",
      label: "Restore to a version…",
      group: "3_change",
      grant: { cmd: "journal-restore", also: ["journal"] },
      run: {
        kind: "write",
        confirm: "Restore",
        inputs: [
          {
            key: "to",
            prompt: "Which version: #N (its Nth change) or a time",
            kind: "text",
            required: true,
            placeholder: "#2",
          },
          intentInput(""),
        ],
        build: (v) => ({ verb: "restore", id, to: v.to, intent: v.intent }),
      },
    });
    out.push(read("approvals", "Approvals", { verb: "approvals", id }), approveAction(id));
    out.push({
      id: "freeze",
      label: "Freeze (keep it from a sync)",
      group: "6_framework",
      grant: { cmd: "freeze" },
      run: {
        kind: "write",
        confirm: "Freeze",
        inputs: [intentInput("")],
        build: (v) => ({ verb: "freeze", item: id, intent: v.intent }),
      },
    });
    if (node.typePrefix === "RECON") out.push(...reconcileActions(id, false));
    if (node.typePrefix === "ANALYSIS") out.push(...analysisActions(id));
  }
  return out;
}

function nodeActions(node: MenuNode, ctx: MenuContext): MenuAction[] {
  switch (node.kind) {
    case "deployment":
      return deploymentActions(ctx);
    case "group":
      return groupActions(ctx, node.group);
    case "attention":
      return attentionActions(ctx, node.item);
    case "type-folder":
    case "phase-folder": {
      const type = ctx.model.types?.get(node.typePrefix);
      const list = read(
        "list",
        `List ${typeLabel(ctx.model, node.typePrefix)}`,
        { verb: "list", type: node.typePrefix },
        "1_open",
      );
      if (!type || NOT_BY_NEW.has(type.prefix) || (node.kind === "phase-folder" && node.phase === "done"))
        return [list];
      return [newAction(ctx, type, {}), list];
    }
    case "child-group":
      return childGroupActions(ctx, node.parent, node.typePrefix);
    case "entity":
      return entityActions(ctx, node.node);
    case "rule-doc":
      return [read("list-rules", "List the rules", { verb: "list", type: "rule" }, "1_open")];
    case "domains":
      return [];
    case "roadmaps":
      return [
        ...agentAction(ctx, "roadmap", "Roadmaps: add, update, merge or remove (with my agent)"),
        ...agentAction(ctx, "show-backlog"),
      ];
    case "journal":
      return [
        read("journal-show", "Show the journal", { verb: "journal-show" }, "1_open"),
        read("journal-verify", "Verify the journal", { verb: "journal-verify" }),
        read("unrecorded", "Commits the journal does not record", { verb: "unrecorded" }),
        {
          id: "journal-pin",
          label: "Pin the journal's blobs",
          group: "6_framework",
          grant: { none: true },
          run: { kind: "write", confirm: "Pin", inputs: [], build: () => ({ verb: "journal-pin" }) },
        },
      ];
    case "backlog":
      return [read("backlog", "Show the backlog", { verb: "backlog" }, "1_open"), ...agentAction(ctx, "show-backlog")];
  }
}

/**
 * The actions a node offers, each with whether the signer may run it, sorted by group then label. In an untrusted
 * workspace only reads, opening and viewing the markdown are offered.
 */
export function actionsFor(node: MenuNode, ctx: MenuContext, signer: MenuSigner | undefined): ShownAction[] {
  return nodeActions(node, ctx)
    .filter((a) => ctx.trusted || a.run.kind === "read" || a.run.kind === "open" || a.run.kind === "markdown")
    .map((a) => ({ ...a, ...decide(a.grant, signer, ctx.roleCheck) }))
    .sort((a, b) => GROUP_ORDER.indexOf(a.group) - GROUP_ORDER.indexOf(b.group));
}

/** The submenus a kind of action with several targets opens: its id's prefix, and its label. */
const SUBMENUS: { prefix: string; label: string }[] = [
  { prefix: "status:", label: "Move to" },
  { prefix: "new:", label: "New" },
  { prefix: "agent:", label: "Run with my agent" },
];

/**
 * A node's actions as catalyst's context menu draws them (REQ-000125-UVqkd7cL): at its first level, in their groups;
 * the actions of a kind with several targets (the states a move reaches, the types a "New" creates, a module's
 * commands) as a submenu, flattened when it would hold one. A submenu is enabled when one of its entries is.
 */
export function menuEntries(shown: ShownAction[]): MenuEntry[] {
  const entry = (a: ShownAction): MenuEntry => ({
    key: a.id,
    label: a.label,
    group: a.group,
    state: a.state,
    ...(a.detail ? { detail: a.detail } : {}),
    ...(a.reason ? { reason: a.reason } : {}),
  });
  const out: MenuEntry[] = [];
  const submenus = new Map<string, MenuEntry>();
  for (const a of shown) {
    const sub = SUBMENUS.find((s) => a.id.startsWith(s.prefix));
    if (!sub) {
      out.push(entry(a));
      continue;
    }
    let parent = submenus.get(sub.prefix);
    if (!parent) {
      parent = { key: `submenu:${sub.prefix}`, label: sub.label, group: a.group, state: "denied", children: [] };
      submenus.set(sub.prefix, parent);
      out.push(parent);
    }
    parent.children?.push(entry(a));
  }
  return out.map((e) => {
    if (!e.children) return e;
    if (e.children.length === 1) return e.children[0];
    const open = e.children.find((c) => c.state !== "denied");
    return open
      ? {
          ...e,
          state: open.state === "unknown" && e.children.every((c) => c.state !== "enabled") ? "unknown" : "enabled",
        }
      : { ...e, reason: e.children[0].reason };
  });
}
