import { type ChildProcess, spawn, spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, join } from "node:path";
import { createInterface } from "node:readline";

import { catalystEnv } from "./catalyst-env.js";
import { rolesFrom, usersFrom } from "./iam.js";
import { buildShortFormIndex, resolveIdReference } from "./ids.js";
import { sectionLines } from "./markdown.js";
import type {
  ChainModel,
  ChainNode,
  IssueKind,
  ModuleType,
  SourceLocation,
  ValidationIssue,
  ValidationReport,
  WatchUpdate,
  EntityDefinition,
} from "./types.js";
import { coerceJournal } from "./journal.js";
import type { CheckJson, GraphJson, InboxJson, RunEventJson, ShareStatusJson } from "./spec.js";
import type { Since } from "./since.js";
import { fieldsOf, isRow } from "./graph-artifact.js";

/**
 * The chain model and its validation, read through catalyst (REQ-000019)
 * instead of this package's parser: `catalyst serve --local` answers
 * `graph` and `check` for the project, and its `events` say when to read
 * again. The hosts keep consuming `ChainModel` and `ValidationReport`;
 * `watchProject` falls back to the old watcher when catalyst cannot serve
 * (missing, or a kernel before `graph` and `serve --local`).
 */

/** A running watch: `refresh` reads again at once, `close` stops it. */
export interface WatcherHandle {
  close(): Promise<void>;
  refresh(): void;
}

/** The catalyst release this package reads through: `graph` and `serve --local` arrived in 0.54.0. */
export const CATALYST_SERVE_FLOOR = "0.54.0";

/** What `catalyst graph --json` prints (`spec/graph.schema.json`). */
export type CatalystGraph = GraphJson;

/** What `catalyst check --json` prints (`spec/check.schema.json`); `findings` since catalyst 0.78.0. */
export type CatalystCheck = Since<CheckJson, "findings">;

const RETIRED_HEADER_RE = /^\*\*Retired:\*\*/m;

function readText(path: string): string {
  try {
    return readFileSync(path, "utf8");
  } catch {
    return "";
  }
}

function plain(value: unknown): string {
  return typeof value === "string" ? value.replace(/`/g, "").trim() : "";
}

function adder(map: Map<string, Set<string>>, key: string, value: string): void {
  const set = map.get(key);
  if (set) set.add(value);
  else map.set(key, new Set([value]));
}

/** `value`, unless it is missing or empty (catalyst writes "" for a field it found blank). */
const or = (value: string | undefined, fallback: string): string =>
  value !== undefined && value !== "" ? value : fallback;

/** A heading rule's own text: its line to the next heading of the same or a higher level. */
function ruleSection(text: string, line: number): string {
  const lines = text.split("\n");
  const start = Math.max(line - 1, 0);
  const level = /^(#+)/.exec(lines[start] ?? "")?.[1].length ?? 0;
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i++) {
    const depth = /^(#+) /.exec(lines[i])?.[1].length ?? 0;
    if (depth > 0 && depth <= level) {
      end = i;
      break;
    }
  }
  return lines.slice(start, end).join("\n");
}

/** `catalyst graph` as the hosts' `ChainModel`: rules, domains and the module's artifacts as its types describe them, edges from field links, mentions and each rule's domain. */
export function modelFromGraph(graph: CatalystGraph, criterionRoot: string): ChainModel {
  const nodes = new Map<string, ChainNode>();
  const definitionsById = new Map<string, SourceLocation[]>();
  const add = (node: ChainNode) => {
    definitionsById.set(node.id, [...(definitionsById.get(node.id) ?? []), node.location]);
    if (!nodes.has(node.id)) nodes.set(node.id, node);
  };
  const at = (file: string, line = 1): SourceLocation => ({ file: join(criterionRoot, file), line });

  for (const d of graph.domains) {
    const content = d.file ? readText(join(criterionRoot, d.file)) : "";
    add({
      id: d.code,
      kind: "domain",
      title: or(d.title, d.code),
      name: d.code,
      location: at(d.file ?? "rules/domains/domains.md"),
      references: [],
      code: d.code,
      hasDoc: d.file !== null,
      description: d.title,
      content,
    });
  }

  for (const r of graph.rules) {
    const text = readText(join(criterionRoot, r.file));
    add({
      id: r.id,
      kind: "rule",
      title: or(r.title, r.id),
      name: or(r.title, r.id),
      location: at(r.file, r.line),
      references: r.mentions,
      docPrefix: r.id.split("-")[0],
      domain: r.domain ?? "",
      // A rule with no status line reads as working, as this package always showed it.
      status: or(r.status ?? undefined, r.retired ? "🗑 retired" : "✅ working"),
      registeredInRulesIndex: true,
      description: basename(r.file).startsWith(r.id) ? text : ruleSection(text, r.line),
    });
  }

  const types = new Map<string, ModuleType>(
    Object.entries(graph.types).map(([prefix, t]) => [
      prefix,
      {
        prefix,
        name: t.name,
        plural_name: t.plural_name,
        states: t.states,
        initial: t.initial,
        closed_states: t.closed_states,
        fields: t.fields,
        grounding: t.grounding,
        grounding_field: t.grounding_field,
        // kernel 0.134.0 (REQ-000137-UVqkd7cL); an older kernel sends none
        ...(t.parent_field !== undefined ? { parent_field: t.parent_field } : {}),
      },
    ]),
  );
  for (const a of graph.artifacts) {
    const fields = fieldsOf(a);
    const links: Record<string, string[]> = a.links;
    const status = plain(fields.Status);
    const closed = (types.get(a.type)?.closed_states ?? []).includes(status);
    const signedText = plain(fields["Signed-off-by"]);
    const signed = signedText ? signedText : undefined;
    if (isRow(a)) {
      const file = join(criterionRoot, a.file);
      const title = or(plain(fields.Title), a.id);
      add({
        id: a.id,
        kind: "row",
        typePrefix: a.type,
        title,
        name: title,
        location: at(a.file, a.line || 1),
        references: a.mentions,
        table: basename(a.file, ".md"),
        tableRetired: RETIRED_HEADER_RE.test(readText(file)),
        status,
        closed,
        fields: Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, plain(v)])),
        links,
        signedOffBy: signed ?? "",
        description: plain(fields.Description),
      });
      continue;
    }
    const content = readText(join(criterionRoot, a.file));
    const description = (heading: string) => sectionLines(content, heading).join(" ");
    add({
      id: a.id,
      kind: "artifact",
      typePrefix: a.type,
      title: or(a.title, a.id),
      name: or(a.title, a.id),
      location: at(a.file),
      references: a.mentions,
      status,
      closed,
      links,
      signedOffBy: signed,
      registered: true,
      fileExists: true,
      description: or(description("Description"), description("Summary")),
      content,
    });
  }

  const edges = new Map<string, Set<string>>();
  const reverseEdges = new Map<string, Set<string>>();
  const short = buildShortFormIndex(nodes.keys());
  const link = (from: string, ref: string) => {
    const to = resolveIdReference(nodes, ref, short);
    if (!to || to === from) return;
    adder(edges, from, to);
    adder(reverseEdges, to, from);
  };
  for (const r of graph.rules) {
    if (r.domain) link(r.id, r.domain);
    for (const m of r.mentions) link(r.id, m);
  }
  for (const a of graph.artifacts) {
    for (const cited of Object.values(a.links)) for (const ref of cited) link(a.id, ref);
    for (const m of a.mentions) link(a.id, m);
  }
  return { nodes, edges, reverseEdges, definitionsById, types };
}

const KINDS: Record<string, IssueKind> = {
  "dangling-ref": "dangling-reference",
  ungrounded: "orphaned-artifact",
  "duplicate-id": "id-reuse",
};

/**
 * `catalyst check` as the hosts' `ValidationReport`: every error and
 * warning, located at the file it names and, when one node is defined in
 * that file, naming it (so "Propose fix" can target it).
 */
export function reportFromCheck(check: CatalystCheck, criterionRoot: string, model: ChainModel): ValidationReport {
  const byFile = new Map<string, string | null>();
  for (const node of model.nodes.values()) {
    const file = node.location.file;
    byFile.set(file, byFile.has(file) ? null : node.id); // a file of many nodes names none
  }
  const issue = (message: string, severity: "error" | "warning"): ValidationIssue => {
    const code = /^\S+\s+([a-z][a-z-]*):/.exec(message)?.[1] ?? "";
    const path = /(?:^|\s)\.criterion\/([^\s:]+\.(?:md|json|ya?ml|txt|jsonl))(?::(\d+))?/.exec(message);
    const file = path ? join(criterionRoot, path[1]) : undefined;
    return {
      kind: KINDS[code] ?? "catalyst",
      severity,
      nodeId: file ? (byFile.get(file) ?? undefined) : undefined,
      message,
      location: file && path ? { file, line: path[2] ? Number(path[2]) : 1 } : undefined,
    };
  };
  const issues = [...check.errors.map((m) => issue(m, "error")), ...check.warnings.map((m) => issue(m, "warning"))];
  return {
    issues,
    nodeCount: model.nodes.size,
    errorCount: check.errors.length,
    warningCount: check.warnings.length,
    durationMs: 0,
  };
}

/**
 * The `catalyst` command: `$CATALYST_BIN` (words), else catalyst's own
 * launcher (`$CATALYST_HOME/bin/catalyst`, by default under `~/.catalyst`;
 * an editor's environment often lacks the shell's PATH), else `catalyst` on
 * PATH; with no catalyst on PATH, the desktop app's bundled copy
 * (`CATALYST_BUNDLED_PYZ`) run by a Python 3.13 or later, which `probe` checks.
 */
export function catalystCommand(probe?: PythonProbe): string[] {
  const bin = process.env.CATALYST_BIN;
  if (bin) return bin.split(" ").filter(Boolean);
  const home = process.env.CATALYST_HOME ?? join(homedir(), ".catalyst");
  const launcher = join(home, "bin", process.platform === "win32" ? "catalyst.cmd" : "catalyst");
  if (existsSync(launcher)) return [launcher];
  const bundled = process.env.CATALYST_BUNDLED_PYZ;
  if (bundled && existsSync(bundled) && !onPath("catalyst")) {
    // the desktop app's own copy (R6.20), run by this machine's Python, only when no catalyst is installed
    const python = pythonCommand(process.env, process.platform, probe);
    if (python) return [...python, bundled];
  }
  return ["catalyst"];
}

/** Whether `name` is an executable on `PATH` (with `PATHEXT` on Windows). */
export function onPath(name: string, env: NodeJS.ProcessEnv = process.env, platform = process.platform): boolean {
  const exts = platform === "win32" ? (env.PATHEXT ?? ".EXE;.CMD;.BAT").split(";").filter(Boolean) : [""];
  const dirs = (env.PATH ?? env.Path ?? "").split(platform === "win32" ? ";" : ":").filter(Boolean);
  return dirs.some((dir) => exts.some((ext) => existsSync(join(dir, name + ext))));
}

/** Whether a Python command is 3.13 or later, which catalyst needs. */
export type PythonProbe = (command: string[]) => boolean;

const probePython: PythonProbe = (command) => {
  const [cmd, ...pre] = command;
  const out = spawnSync(cmd, [...pre, "-c", "import sys; sys.exit(0 if sys.version_info >= (3, 13) else 1)"], {
    timeout: 5000,
    shell: false,
  });
  return out.status === 0;
};

/**
 * The Python that runs catalyst's `.pyz` (3.13 or later): the first of
 * `python3.13`, `python3.14`, `python3.15`, `python3`, `python` and Windows'
 * `py -3` on `PATH` that is recent enough; null when there is none (macOS's
 * own `python3` is 3.9).
 */
export function pythonCommand(
  env: NodeJS.ProcessEnv = process.env,
  platform = process.platform,
  probe: PythonProbe = probePython,
): string[] | null {
  const candidates = [["python3.13"], ["python3.14"], ["python3.15"], ["python3"], ["python"]];
  if (platform === "win32") candidates.push(["py", "-3"]);
  return candidates.find((c) => onPath(c[0], env, platform) && probe(c)) ?? null;
}

export interface CatalystServer {
  url: string;
  token: string;
  child: ChildProcess;
  /** With `staticDir`: the page's URL, the token in its fragment. */
  page?: string;
}

/** The servers `startLocalServe` started that still run, one still starting included. */
const localServes = new Set<ChildProcess>();

/**
 * Stop every server `startLocalServe` started that still runs, one still
 * starting included: for a host that quits, since a child process does not
 * end with its parent (BUG-000110-UVqkd7cL).
 */
export function stopLocalServes(): void {
  for (const child of localServes) child.kill();
}

/**
 * Start `catalyst serve --local` for `project` and read the URL and token it
 * prints. With `staticDir`, the server also serves that directory's page
 * (`--static`, catalyst >= 0.64.0) and says where it is.
 */
export function startLocalServe(
  project: string,
  command = catalystCommand(),
  timeoutMs = 15000,
  staticDir?: string,
): Promise<CatalystServer> {
  return new Promise((resolve, reject) => {
    const [cmd, ...pre] = command;
    const args = [...pre, "serve", "--local", "--project", project, ...(staticDir ? ["--static", staticDir] : [])];
    const child = spawn(cmd, args, {
      stdio: ["ignore", "pipe", "pipe"],
      env: catalystEnv(),
    });
    localServes.add(child);
    // "close", not "exit": the exit listeners are removed once the server answers
    child.on("close", () => localServes.delete(child));
    let stderr = "";
    child.stderr.on("data", (chunk: Buffer) => {
      stderr += chunk.toString();
    });
    const fail = (why: string) => {
      clearTimeout(timer);
      child.kill();
      reject(new Error(`catalyst serve --local: ${why}${stderr ? `: ${stderr.trim()}` : ""}`));
    };
    const timer = setTimeout(() => {
      fail("no answer");
    }, timeoutMs);
    child.on("error", (e) => {
      fail(e.message);
    });
    child.on("exit", (code) => {
      fail(`exited with ${String(code)}`);
    });
    createInterface({ input: child.stdout }).once("line", (line) => {
      clearTimeout(timer);
      child.removeAllListeners("exit");
      try {
        const hello = JSON.parse(line) as { url: string; token: string; page?: string };
        resolve({ url: hello.url, token: hello.token, child, ...(hello.page ? { page: hello.page } : {}) });
      } catch {
        fail(`printed no address (${line.slice(0, 80)})`);
      }
    });
  });
}

/** The served definitions, each with a slug and a description; anything else gives none. */
export function definitionsFrom(served: unknown): EntityDefinition[] {
  const list = (served as { definitions?: unknown } | null)?.definitions;
  if (!Array.isArray(list)) return [];
  return list.flatMap((d) => {
    const r = d as Partial<EntityDefinition> | null;
    return r && typeof r.slug === "string" && typeof r.description === "string" && r.description
      ? [{ slug: r.slug, version: typeof r.version === "string" ? r.version : null, description: r.description }]
      : [];
  });
}

/** Whether a served answer has an inbox's shape: its items, each with a kind, an id and a title. */
function isInbox(value: unknown): value is InboxJson {
  if (typeof value !== "object" || value === null) return false;
  const items = (value as { items?: unknown }).items;
  return (
    Array.isArray(items) &&
    items.every(
      (i) =>
        typeof i === "object" &&
        i !== null &&
        typeof (i as { kind?: unknown }).kind === "string" &&
        typeof (i as { id?: unknown }).id === "string" &&
        typeof (i as { title?: unknown }).title === "string",
    )
  );
}

/** Whether a served answer has a share status's shape: its driver and the files not yet published. */
function isShare(value: unknown): value is ShareStatusJson {
  if (typeof value !== "object" || value === null) return false;
  const v = value as { driver?: unknown; dirty?: unknown; ahead?: unknown };
  return (
    typeof v.driver === "string" &&
    Array.isArray(v.dirty) &&
    v.dirty.every((d) => typeof d === "string") &&
    (v.ahead === null || v.ahead === undefined || typeof v.ahead === "number")
  );
}

/** How many changes of a share status are not yet published: the files changed and the commits ahead. */
export function unpublishedCount(share: ShareStatusJson | undefined): number {
  if (!share || share.driver === "local") return 0;
  return share.dirty.length + (share.ahead ?? 0);
}

async function getJson(server: CatalystServer, path: string, signal?: AbortSignal): Promise<unknown> {
  const res = await fetch(`${server.url}/v1${path}`, { headers: { Authorization: `Bearer ${server.token}` }, signal });
  if (!res.ok) throw new Error(`catalyst serve ${path}: ${res.status}`);
  return res.json();
}

/** Read the model and report once (also what `watchCatalyst` delivers). */
export async function readThroughCatalyst(
  server: CatalystServer,
  criterionRoot: string,
  signal?: AbortSignal,
): Promise<WatchUpdate> {
  const [graph, check, journal, users, roles, definitions, inbox, share] = await Promise.all([
    getJson(server, "/graph", signal),
    getJson(server, "/check", signal),
    getJson(server, "/journal", signal),
    getJson(server, "/list?type=users", signal),
    getJson(server, "/list?type=role", signal),
    getJson(server, "/definitions", signal).catch(() => ({ definitions: [] })), // a catalyst before 0.88.0 has none
    getJson(server, "/inbox", signal).catch(() => undefined), // the sidebar's Needs you; none when not served
    getJson(server, "/share", signal).catch(() => undefined), // what is not yet published; local mode only
  ]);
  const model = modelFromGraph(graph as CatalystGraph, criterionRoot);
  return {
    model,
    report: reportFromCheck(check as CatalystCheck, criterionRoot, model),
    journal: coerceJournal(journal),
    users: usersFrom(users),
    roles: rolesFrom(roles),
    definitions: definitionsFrom(definitions),
    ...(isInbox(inbox) ? { inbox } : {}),
    ...(isShare(share) ? { share } : {}),
  };
}

/**
 * Follow a project through `catalyst serve --local`: an update on start and
 * after each change catalyst reports. Rejects when catalyst cannot serve.
 */
export async function watchCatalyst(
  project: string,
  criterionRoot: string,
  onUpdate: (update: WatchUpdate) => void,
  command = catalystCommand(),
): Promise<WatcherHandle> {
  const server = await startLocalServe(project, command);
  const abort = new AbortController();
  // `again`: a change landed while reading; read once more when done.
  const state = { running: false, again: false };
  const changedMeanwhile = () => state.again; // read after the await, where it may have been set
  const update = async () => {
    if (state.running) {
      state.again = true;
      return;
    }
    state.running = true;
    try {
      do {
        state.again = false;
        onUpdate(await readThroughCatalyst(server, criterionRoot, abort.signal));
      } while (changedMeanwhile() && !abort.signal.aborted);
    } catch {
      // the next event retries; a closed watcher stops here
    } finally {
      state.running = false;
    }
  };
  const follow = async () => {
    try {
      const res = await fetch(`${server.url}/v1/events`, {
        headers: { Authorization: `Bearer ${server.token}` },
        signal: abort.signal,
      });
      if (!res.body) return;
      const decoder = new TextDecoder();
      let buffer = "";
      for await (const chunk of res.body) {
        buffer += decoder.decode(chunk as Uint8Array, { stream: true });
        let nl: number;
        while ((nl = buffer.indexOf("\n")) >= 0) {
          const line = buffer.slice(0, nl);
          buffer = buffer.slice(nl + 1);
          if (line.startsWith("data:")) void update();
        }
      }
    } catch {
      // closed, or the server stopped
    }
  };
  void follow();
  return {
    close() {
      abort.abort();
      server.child.kill();
      return Promise.resolve();
    },
    refresh() {
      void update();
    },
  };
}

/**
 * The hosts' watcher: the project through catalyst. When catalyst cannot
 * serve it (not installed, or older than `CATALYST_SERVE_FLOOR`),
 * `onUnavailable` says why and how to fix it, and `refresh` tries again.
 * Returns at once; `log` says what runs.
 */
export function watchProject(
  project: string,
  criterionRoot: string,
  onUpdate: (update: WatchUpdate) => void,
  log: (message: string) => void = () => undefined,
  onUnavailable: (reason: string) => void = () => undefined,
): WatcherHandle {
  let inner: WatcherHandle | undefined;
  let starting = false;
  let closed = false;
  const start = () => {
    if (starting || closed) return;
    starting = true;
    const begun = existsSync(project)
      ? watchCatalyst(project, criterionRoot, onUpdate)
      : Promise.reject(new Error(`${project} does not exist`));
    begun.then(
      (handle) => {
        starting = false;
        if (closed) void handle.close();
        else {
          inner = handle;
          log(`reading ${criterionRoot} through catalyst serve`);
        }
      },
      (err: unknown) => {
        starting = false;
        if (closed) return;
        const reason =
          `catalyst cannot serve ${project}: ${err instanceof Error ? err.message : String(err)}. ` +
          `It needs catalyst ${CATALYST_SERVE_FLOOR} or later: run \`catalyst open\` in the project, then refresh.`;
        log(reason);
        onUnavailable(reason);
      },
    );
  };
  start();
  return {
    async close() {
      closed = true;
      await inner?.close();
    },
    refresh() {
      if (inner) inner.refresh();
      else start();
    },
  };
}

/** One event of `catalyst agent run --json` (catalyst >= 0.76.0, `spec/run-event.schema.json`). */
export type RunEvent = RunEventJson;

/** The event a run ends with: how it went, its turns, tokens and cost. */
export type RunEnd = Extract<RunEvent, { event: "end" }>;

export interface AgentRun {
  /** Stops the run (the agent's process tree is catalyst's to end). */
  cancel(): void;
  /** Resolves with the run's `end` event (one is made up when catalyst gives none). */
  done: Promise<RunEnd>;
}

/** A catalyst command name, as §4 names it: never an option or a path. */
export const COMMAND_NAME = /^[a-z][a-z0-9-]*$/;

/** An agent's id, as `catalyst agent status` names it: never an option or a path. */
const AGENT_ID = /^[A-Za-z0-9][A-Za-z0-9_.-]*$/;

/**
 * Run `catalyst agent run --json <command> <arguments>` from `project` and
 * call `onEvent` with each event as it arrives. The arguments are one
 * string, as typed after the slash command; catalyst joins its words again.
 * With `agent`, the run uses that agent (`--agent`, REQ-000139-UVqkd7cL: the
 * host's active agent), not the one `catalyst open --agent` recorded.
 */
export function startAgentRun(
  project: string,
  command: string,
  args: string,
  onEvent: (event: RunEvent) => void,
  catalyst = catalystCommand(),
  agent?: string,
): AgentRun {
  if (!COMMAND_NAME.test(command)) throw new Error(`not a catalyst command: ${command}`);
  if (agent !== undefined && !AGENT_ID.test(agent)) throw new Error(`not an agent: ${agent}`);
  const [cmd, ...pre] = catalyst;
  const words = args.split(/\s+/).filter(Boolean);
  const chosen = agent === undefined ? [] : ["--agent", agent];
  const child = spawn(cmd, [...pre, "agent", "run", "--json", ...chosen, command, ...words], {
    cwd: project,
    stdio: ["ignore", "pipe", "pipe"],
    env: catalystEnv(),
  });
  let stderr = "";
  child.stderr.on("data", (chunk: Buffer) => {
    stderr += chunk.toString();
  });
  let end: RunEnd | null = null;
  createInterface({ input: child.stdout }).on("line", (line) => {
    let event: RunEvent;
    try {
      event = JSON.parse(line) as RunEvent;
    } catch {
      return; // not an event: catalyst prints only JSON lines with --json
    }
    if (event.event === "end") end = event;
    onEvent(event);
  });
  const done = new Promise<RunEnd>((resolve) => {
    const finish = (why: string) => {
      if (!end) {
        end = {
          event: "end",
          ok: false,
          turns: 0,
          usage: { input: 0, output: 0, cache_read: 0, cache_write: 0 },
          cost_usd: null,
          duration_ms: null,
          denied: [],
          result: (stderr.trim() || why).slice(0, 2000),
        };
        onEvent(end);
      }
      resolve(end);
    };
    child.on("error", (e) => {
      finish(`catalyst could not start: ${e.message}`);
    });
    child.on("close", (code, signal) => {
      finish(signal ? `stopped (${signal})` : `catalyst exited ${String(code)} without a result`);
    });
  });
  return {
    cancel: () => {
      child.kill();
    },
    done,
  };
}
