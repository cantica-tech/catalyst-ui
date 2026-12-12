import { spawn } from "node:child_process";

import { catalystEnv } from "./catalyst-env.js";
import { catalystCommand } from "./catalyst-source.js";

/**
 * What the Studio may ask its host to do (studio-SHELL-000016, owner
 * decision W1): a catalyst verb from this allow-list, each argument a named
 * field. The host checks every field, builds the argument list itself and
 * runs it with no shell; catalyst journals the change as for any command.
 */
export type StudioAction =
  | {
      verb: "status-set";
      id: string;
      state: string;
      intent: string;
      tier?: string;
      /** The slash command the change runs for, journaled (`/status`). */
      command?: string;
      forewarned?: boolean;
    }
  | { verb: "journal-adopt"; commit: string; intent: string; tier: string; target?: string }
  | { verb: "journal-append"; path: string; intent: string; tier: string; target?: string; artifact?: string }
  | { verb: "reconcile"; case: string; decision: string; intent: string; text?: string; forewarned?: boolean }
  | { verb: "restore"; id: string; to: string; intent: string; tier?: string; forewarned?: boolean }
  | { verb: "approve"; id: string; gate: string; intent: string; forewarned?: boolean }
  | { verb: "analysis-decide"; id: string; finding: string; verdict: string; intent: string; artifact?: string }
  | { verb: "user-add"; name: string; role: string; intent: string; git_username?: string }
  | { verb: "user-remove"; name: string; intent: string }
  | { verb: "user-assign-role"; name: string; role: string; intent: string }
  | { verb: "share-pull" }
  | { verb: "share-push"; intent: string }
  // the tree's context menus (vscode-INSPECTOR-000004-UVqkd7cL, REQ-000124-UVqkd7cL)
  | {
      verb: "new";
      /** The entity type: its prefix, name or folder. */
      type: string;
      title: string;
      /** Field values by field name; a reference field takes comma-separated IDs. */
      fields?: Record<string, string>;
      intent: string;
      tier?: string;
      /** A module's creating command (`/create-bug`) for a type only it creates. */
      command?: string;
      forewarned?: boolean;
    }
  | { verb: "rename"; id: string; title: string; intent: string; forewarned?: boolean }
  | {
      verb: "edit";
      id: string;
      /** Plain fields by name (never ID, Name, Filename, Signed-off-by, Status: catalyst refuses them). */
      fields?: Record<string, string>;
      /** Section texts by heading. */
      sections?: Record<string, string>;
      intent: string;
      forewarned?: boolean;
    }
  | { verb: "link" | "unlink"; id: string; field: string; ids: string[]; intent: string; forewarned?: boolean }
  | { verb: "freeze" | "unfreeze"; item: string; intent: string }
  | { verb: "analysis-close"; id: string }
  | { verb: "analysis-abandon"; id: string; intent: string }
  | { verb: "gate-decline"; merge: string; artifact: string; intent: string }
  | { verb: "index-regen" }
  | { verb: "repair-derived" }
  | { verb: "journal-pin" };

export class ActionError extends Error {}

const ENTITY = /^[A-Za-z][A-Za-z0-9.]*(-[A-Za-z0-9.]+)+$/;
const STATE = /^[A-Za-z][A-Za-z0-9 _-]{0,40}$/;
const COMMIT = /^[0-9a-f]{7,40}$/;
const TIER = /^[a-z][a-z-]{0,20}$/;
/** A slash command's name, as catalyst journals it (`/status`). */
const SLASH_COMMAND = /^\/[a-z][a-z0-9-]{0,40}$/;
/** A gate's id in `IAM/gates.json` (catalyst >= 0.80.0). */
const GATE = /^[a-z][a-z0-9-]{0,40}$/;
const DECISIONS = ["accept", "accept-with-edits", "reject", "propose", "close"];
/** A reconciled finding's id in an analysis (`F1`), and what it may become: an entity or rule ID, or a domain code. */
const FINDING = /^[A-Za-z][A-Za-z0-9_.]{0,40}$/;
const DOMAIN = /^[A-Z][A-Z0-9]*(\.[A-Z][A-Z0-9]*)?$/;
/** A user's or a role's name as IAM holds it: 1 to 80 printable characters, never read as an option. */
const isName = (v: string) =>
  v.length > 0 &&
  v.length <= 80 &&
  !v.startsWith("-") &&
  Array.from(v, (c) => c.charCodeAt(0)).every((code) => code >= 0x20);
const GIT_USERNAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,38}$/;
/** An entity type as `catalyst new` takes it: a prefix (`BUG`), a name or a folder. */
const TYPE = /^[A-Za-z][A-Za-z0-9 _-]{0,40}$/;
/** A field's or a section's name: letters, digits, spaces and a little punctuation; never `=` (it ends the name). */
const FIELD_NAME = /^[A-Za-z][A-Za-z0-9 _()/'-]{0,60}$/;
/** What `freeze` takes: an entity ID, an entity type, a template name or a working-copy path. */
const FREEZABLE = /^[A-Za-z][A-Za-z0-9 ._/-]{0,200}$/;
/** A version of an entity: its Nth change (`#3`) or an ISO time (`2026-10-16T08:00:00Z`). */
const VERSION = /^(#[1-9][0-9]{0,5}|\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2})?Z?)?)$/;

function field(value: unknown, name: string, check: (v: string) => boolean, why: string): string {
  if (typeof value !== "string" || !check(value.trim())) throw new ActionError(`${name}: ${why}`);
  return value.trim();
}

function words(value: unknown, name: string, max: number): string {
  return field(
    value,
    name,
    (v) => v.length > 0 && v.length <= max && !v.includes("\0"),
    `say it in 1 to ${String(max)} characters`,
  );
}

function entity(value: unknown, name: string): string {
  return field(value, name, (v) => ENTITY.test(v), "not an entity ID");
}

function name(value: unknown, what: string): string {
  return field(value, what, isName, "a name of 1 to 80 characters");
}

function optional(value: unknown, make: (v: unknown) => string, flag: string): string[] {
  return value === undefined || value === "" ? [] : [`${flag}=${make(value)}`];
}

/** A project-relative path: no absolute path, no `..`, nothing that reads as an option. */
function projectPath(value: unknown): string {
  return field(
    value,
    "path",
    (v) =>
      v.length > 0 &&
      v.length <= 300 &&
      !v.startsWith("/") &&
      !v.startsWith("-") &&
      !/^[A-Za-z]:/.test(v) &&
      !v.includes("\0") &&
      !v.split(/[\\/]/).includes(".."),
    "a path inside the project",
  );
}

/**
 * The argument list for `catalyst`, from an action; an `ActionError` names
 * the first field that is not acceptable. Options are given as `--name=value`,
 * so no value can be read as another option; positional values never start
 * with `-`.
 */
/** The actions catalyst's writing verbs make, which take `--forewarned` (catalyst >= 0.112.0, its design 31). */
const FOREWARNABLE = new Set([
  "status-set",
  "reconcile",
  "restore",
  "approve",
  "new",
  "rename",
  "edit",
  "link",
  "unlink",
]);

/**
 * The action's arguments; with `forewarned`, a writing verb's `--forewarned` (studio-SHELL-000029): catalyst tries
 * the change first and records in its journal entry what it would add to `check`.
 */
export function actionArgs(action: unknown): string[] {
  const args = verbArgs(action);
  const a = action as Record<string, unknown>;
  return a.forewarned === true && FOREWARNABLE.has(String(a.verb)) ? [...args, "--forewarned"] : args;
}

function verbArgs(action: unknown): string[] {
  if (!action || typeof action !== "object") throw new ActionError("not an action");
  const a = action as Record<string, unknown>;
  const intent = () => `--intent=${words(a.intent, "intent", 500)}`;
  const tier = (v: unknown) => field(v, "tier", (t) => TIER.test(t), "not a tier");
  switch (a.verb) {
    case "status-set":
      return [
        "status",
        "set",
        entity(a.id, "id"),
        field(a.state, "state", (v) => STATE.test(v), "not a state"),
        intent(),
        ...optional(a.tier, tier, "--tier"),
        ...optional(
          a.command,
          (v) => field(v, "command", (c) => SLASH_COMMAND.test(c), "not a slash command"),
          "--command",
        ),
        "--json",
      ];
    case "journal-adopt":
      return [
        "journal",
        "adopt",
        field(a.commit, "commit", (v) => COMMIT.test(v), "not a commit"),
        intent(),
        `--tier=${tier(a.tier)}`,
        ...optional(a.target, (v) => entity(v, "target"), "--target"),
        "--json",
      ];
    case "journal-append": {
      const path = projectPath(a.path);
      return [
        "journal",
        "append",
        "--command=/adopt",
        "--action=update",
        `--artifact=${a.artifact ? words(a.artifact, "artifact", 120) : path}`,
        `--file=${path}`,
        intent(),
        `--tier=${tier(a.tier)}`,
        ...optional(a.target, (v) => entity(v, "target"), "--target"),
        "--json",
      ];
    }
    case "reconcile": {
      const decision = field(a.decision, "decision", (v) => DECISIONS.includes(v), `one of ${DECISIONS.join(", ")}`);
      if (decision === "propose" && !a.text) throw new ActionError("text: a proposal says what it proposes");
      return [
        "reconcile",
        entity(a.case, "case"),
        decision,
        intent(),
        ...optional(a.text, (v) => words(v, "text", 2000), "--text"),
      ];
    }
    case "restore":
      return [
        "restore",
        entity(a.id, "id"),
        `--to=${field(a.to, "to", (v) => VERSION.test(v), "a change (#N) or a time")}`,
        intent(),
        ...optional(a.tier, tier, "--tier"),
        "--json",
      ];
    case "approve":
      return [
        "approve",
        entity(a.id, "id"),
        `--gate=${field(a.gate, "gate", (v) => GATE.test(v), "not a gate's id")}`,
        intent(),
        "--json",
      ];
    case "analysis-decide": {
      // one person's decision on one reconciled finding (law L4); catalyst
      // refuses an accepted finding whose artifact does not exist
      const verdict = field(a.verdict, "verdict", (v) => v === "accept" || v === "reject", "accept or reject");
      if (verdict === "accept" && !a.artifact)
        throw new ActionError("artifact: an accepted finding names what it became");
      return [
        "analysis",
        "decide",
        entity(a.id, "id"),
        field(a.finding, "finding", (v) => FINDING.test(v), "not a finding's id"),
        verdict,
        ...optional(
          a.artifact,
          (v) => field(v, "artifact", (x) => ENTITY.test(x) || DOMAIN.test(x), "not an ID or a domain code"),
          "--artifact",
        ),
        `--reason=${words(a.intent, "reason", 500)}`,
      ];
    }
    case "user-add":
      return [
        "user",
        "add",
        name(a.name, "name"),
        name(a.role, "role"),
        ...optional(
          a.git_username,
          (v) => field(v, "git_username", (x) => GIT_USERNAME.test(x), "not a git username"),
          "--git-username",
        ),
        intent(),
        "--json",
      ];
    case "user-remove":
      return ["user", "remove", name(a.name, "name"), intent(), "--json"];
    case "user-assign-role":
      return ["user", "assign-role", name(a.name, "name"), name(a.role, "role"), intent(), "--json"];
    case "share-pull":
      return ["share", "pull"];
    case "share-push":
      // the host's dialog, showing this command, is the person's yes (law L3)
      return ["share", "push", `--message=${words(a.intent, "message", 500)}`, "--yes", "--json"];
    case "new": {
      const fields = namedValues(a.fields, "field", 500);
      return [
        "new",
        field(a.type, "type", (v) => TYPE.test(v), "not an entity type"),
        `--title=${words(a.title, "title", 200)}`,
        ...fields.map(([k, v]) => `--field=${k}=${v}`),
        intent(),
        ...optional(a.tier, tier, "--tier"),
        ...optional(
          a.command,
          (v) => field(v, "command", (c) => SLASH_COMMAND.test(c), "not a slash command"),
          "--command",
        ),
        "--json",
      ];
    }
    case "rename":
      return ["rename", entity(a.id, "id"), `--title=${words(a.title, "title", 200)}`, intent(), "--json"];
    case "edit": {
      const fields = namedValues(a.fields, "field", 500);
      const sections = namedValues(a.sections, "section", 20000, true);
      if (fields.length + sections.length === 0) throw new ActionError("edit: name a field or a section to change");
      return [
        "edit",
        entity(a.id, "id"),
        ...fields.map(([k, v]) => `--field=${k}=${v}`),
        ...sections.map(([k, v]) => `--section=${k}=${v}`),
        intent(),
        "--json",
      ];
    }
    case "link":
    case "unlink": {
      const ids = Array.isArray(a.ids) ? a.ids.map((id) => entity(id, "ids")) : [];
      if (ids.length === 0) throw new ActionError("ids: name at least one ID");
      return [
        a.verb,
        entity(a.id, "id"),
        field(a.field, "field", (v) => FIELD_NAME.test(v), "not a field's name"),
        ...ids,
        intent(),
        "--json",
      ];
    }
    case "freeze":
    case "unfreeze":
      return [
        a.verb,
        field(a.item, "item", (v) => FREEZABLE.test(v) && !v.split("/").includes(".."), "not an ID, type or path"),
        intent(),
        "--json",
      ];
    case "analysis-close":
      return ["analysis", "close", entity(a.id, "id"), "--json"];
    case "analysis-abandon":
      return ["analysis", "abandon", entity(a.id, "id"), `--reason=${words(a.intent, "reason", 500)}`, "--json"];
    case "gate-decline":
      return [
        "gate",
        "--decline",
        field(a.merge, "merge", (v) => COMMIT.test(v), "not a commit"),
        entity(a.artifact, "artifact"),
        intent(),
        "--json",
      ];
    case "index-regen":
      return ["index", "regen"];
    case "repair-derived":
      return ["repair", "derived", "--json"];
    case "journal-pin":
      return ["journal", "pin"];
    default:
      throw new ActionError("not an action the Studio may ask for");
  }
}

/** Name/value pairs (fields, sections): each name checked, each value one line (a section may hold several). */
function namedValues(value: unknown, what: string, max: number, multiline = false): [string, string][] {
  if (value === undefined) return [];
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new ActionError(`${what}s: not a set of names`);
  return Object.entries(value as Record<string, unknown>).map(([k, v]) => {
    const key = field(k, what, (n) => FIELD_NAME.test(n), "not a name");
    const text = field(
      v,
      `${what} ${key}`,
      (t) => t.length <= max && !t.includes("\0") && (multiline || !/[\r\n]/.test(t)),
      multiline ? `at most ${String(max)} characters` : `one line of at most ${String(max)} characters`,
    );
    return [key, text];
  });
}

/** The verbs whose change catalyst can try first with `--preview` (its design 27/31); the others show their command. */
export const PREVIEWABLE = new Set([
  "status-set",
  "reconcile",
  "restore",
  "approve",
  "new",
  "rename",
  "edit",
  "link",
  "unlink",
]);

/** A previewable action's preview: its arguments with `--preview`, without `--json`; undefined for another verb. */
export function previewArgs(action: unknown): string[] | undefined {
  const verb = (action as { verb?: unknown } | undefined)?.verb;
  // publishing previews with what is not yet published: `share push` without --yes stops at its own preview (exit 3)
  if (verb === "share-push") return ["share", "status"];
  if (typeof verb !== "string" || !PREVIEWABLE.has(verb)) return undefined;
  return [...verbArgs(action).filter((x) => x !== "--json"), "--preview"];
}

/**
 * What the tree's context menus may read (vscode-INSPECTOR-000004-UVqkd7cL): a read-only catalyst verb, each field
 * checked as an action's is. Nothing a read runs changes the criterion or the project.
 */
export type StudioRead =
  | { verb: "view" | "approvals" | "history" | "analysis-status"; id: string }
  | { verb: "impact"; id: string; direction?: "up" | "down" }
  | { verb: "list"; type: string; filter?: string }
  | { verb: "journal-show"; since?: string; actor?: string; rule?: string }
  | { verb: "module-available"; module: string }
  | {
      verb:
        | "check"
        | "inbox"
        | "backlog"
        | "report"
        | "journal-verify"
        | "unrecorded"
        | "gate-rules"
        | "gate-proposals"
        | "landing-show"
        | "module-list"
        | "module-verify"
        | "definition-list"
        | "identity-status"
        | "identity-whoami"
        | "share-info"
        | "share-status"
        | "migrate"
        | "where"
        | "runtime-status"
        | "analysis-list"
        | "spec-list";
    };

const FIXED_READS: Record<string, string[]> = {
  check: ["check"],
  inbox: ["inbox"],
  backlog: ["backlog"],
  report: ["report"],
  "journal-verify": ["journal", "verify"],
  unrecorded: ["unrecorded"],
  "gate-rules": ["gate", "--rules"],
  "gate-proposals": ["gate", "--proposals"],
  "landing-show": ["landing", "show"],
  "module-list": ["module", "list"],
  "module-verify": ["module", "verify"],
  "definition-list": ["definition", "list"],
  "identity-status": ["identity", "status"],
  "identity-whoami": ["identity", "whoami"],
  "share-info": ["share", "info"],
  "share-status": ["share", "status"],
  migrate: ["migrate"],
  where: ["where"],
  "runtime-status": ["runtime", "status"],
  "analysis-list": ["analysis", "list"],
  "spec-list": ["spec"],
};

const MODULE_ID = /^[a-z][a-z0-9-]{0,60}$/;
const FILTER = /^[A-Za-z][A-Za-z0-9 _-]{0,40}=[^\0\r\n]{0,200}$/;
const DATE = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2})?Z?)?$/;

/** The arguments of a read; an `ActionError` names the first field that is not acceptable. */
export function readArgs(read: unknown): string[] {
  if (!read || typeof read !== "object") throw new ActionError("not a read");
  const r = read as Record<string, unknown>;
  const verb = String(r.verb);
  if (verb in FIXED_READS) return [...FIXED_READS[verb]];
  switch (verb) {
    case "view":
    case "approvals":
      return [verb, entity(r.id, "id")];
    case "history":
      return ["journal", "show", `--artifact=${entity(r.id, "id")}`, "--content"];
    case "analysis-status":
      return ["analysis", "status", entity(r.id, "id")];
    case "impact": {
      const way = r.direction === "up" ? ["--up"] : r.direction === "down" ? ["--down"] : [];
      return ["impact", field(r.id, "id", (v) => ENTITY.test(v) || DOMAIN.test(v), "not an ID or a domain"), ...way];
    }
    case "list":
      return [
        "list",
        field(r.type, "type", (v) => TYPE.test(v), "not a type"),
        ...optional(r.filter, (v) => field(v, "filter", (f) => FILTER.test(f), "KEY=VALUE"), "--filter"),
      ];
    case "journal-show":
      return [
        "journal",
        "show",
        ...optional(r.since, (v) => field(v, "since", (d) => DATE.test(d), "a date"), "--since"),
        ...optional(r.actor, (v) => name(v, "actor"), "--actor"),
        ...optional(r.rule, (v) => entity(v, "rule"), "--rule"),
      ];
    case "module-available":
      return ["module", "available", field(r.module, "module", (v) => MODULE_ID.test(v), "not a module id")];
    default:
      throw new ActionError("not a read the tree may ask for");
  }
}

/**
 * The same action tried first (studio-SHELL-000020, catalyst >= 0.82.0):
 * `catalyst try --json <the action's arguments>`, made on a scratch copy of
 * the criterion, so nothing the person owns changes.
 */
export function tryArgs(action: unknown): string[] {
  return ["try", "--json", ...verbArgs(action)]; // never `--forewarned`: a try is not made
}

/** The command as the person reads it in the host's dialog. */
export function describeAction(args: string[]): string {
  return ["catalyst", ...args.map((x) => (/^[\w./:=@-]+$/.test(x) ? x : JSON.stringify(x)))].join(" ");
}

export interface ActionResult {
  ok: boolean;
  /** What catalyst printed: its JSON when the verb gives one, else its text. */
  output: string;
  error: string;
}

/** Run `catalyst <args>` from the project's root, with no shell, logged as catalyst-ui's (`catalystEnv`). */
export function runAction(project: string, args: string[], catalyst = catalystCommand()): Promise<ActionResult> {
  const [cmd, ...pre] = catalyst;
  return new Promise((resolve) => {
    const child = spawn(cmd, [...pre, ...args], {
      cwd: project,
      stdio: ["ignore", "pipe", "pipe"],
      env: catalystEnv(),
    });
    let output = "";
    let error = "";
    child.stdout.on("data", (c: Buffer) => (output += c.toString()));
    child.stderr.on("data", (c: Buffer) => (error += c.toString()));
    child.on("error", (e) => {
      resolve({ ok: false, output, error: `catalyst could not start: ${e.message}` });
    });
    child.on("close", (code) => {
      resolve({ ok: code === 0, output: output.trim(), error: error.trim() });
    });
  });
}
