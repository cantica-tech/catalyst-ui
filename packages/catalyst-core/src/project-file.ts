import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

/**
 * The project file: the one file catalyst keeps in a project (kernel ADR-010).
 * `catalyst.toml` at the project root names the project and pins its
 * versions, never a path; deployments made before it carry `<name>.catalyst`
 * (JSON), still read. Both read into the same flat record (the legacy
 * pointer's keys), so callers never care which file a project has. A
 * `catalyst.toml` in the old layout, those keys with no section, is not read
 * (kernel fw-STRUCTURE-000042).
 */
export const PROJECT_FILE = "catalyst.toml";
const LEGACY_SUFFIX = ".catalyst";

function isFile(path: string): boolean {
  try {
    return statSync(path).isFile();
  } catch {
    return false;
  }
}

/** The project file in `directory`: `catalyst.toml`, else a legacy `<name>.catalyst`; `null` if none. */
export function findProjectFile(directory: string): string | null {
  if (!existsSync(directory)) return null;
  const toml = join(directory, PROJECT_FILE);
  if (isFile(toml)) return toml;
  let names: string[];
  try {
    names = readdirSync(directory);
  } catch {
    return null;
  }
  const legacy = names.filter((n) => n.endsWith(LEGACY_SUFFIX) && isFile(join(directory, n))).sort()[0];
  return legacy ? join(directory, legacy) : null;
}

/** Whether `directory` holds a project file. */
export function hasProjectFile(directory: string): boolean {
  return findProjectFile(directory) !== null;
}

/**
 * Where each field is in `catalyst.toml`, by section and name there:
 * catalyst's own table (`FORMAT.md` §1).
 */
const SECTIONS: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  project: {
    name: "project_name",
    workspace: "workspace",
    created: "created",
    created_by: "created_by",
    updated: "updated",
  },
  catalyst: { kernel: "kernel_version", module: "module", agent: "agent" },
  criterion: {
    url: "catalyst_repo_url",
    branch: "criterion_branch",
    provider: "criterion_provider",
    provider_api: "criterion_provider_api",
    share: "share",
    server: "share_url",
  },
  product: { provider: "product_provider", provider_api: "product_provider_api" },
  journal: { since: "journal_since", strict: "strict_journal" },
  policy: { enforcement: "governance", role_check: "role_check", analysis_passes: "analysis_passes" },
  serve: { embed_origins: "embed_origins" },
};

/** The section every `catalyst.toml` has, unless it is in the old layout. */
const LAYOUT_SECTION = "project";

/** The keys that were at the top level in the old layout. */
const OLD_KEYS: ReadonlySet<string> = new Set(Object.values(SECTIONS).flatMap((names) => Object.values(names)));

/** A TOML value on one line: a string, or what JSON writes the same way. Throws on anything else. */
function parseValue(text: string): unknown {
  const literal = /^'([^']*)'\s*(?:#.*)?$/.exec(text);
  if (literal) return literal[1];
  const basic = /^("(?:[^"\\]|\\.)*")\s*(?:#.*)?$/.exec(text);
  // basic strings, true/false, numbers and arrays are valid JSON as catalyst writes them
  return JSON.parse(basic ? basic[1] : text.replace(/\s+#[^"]*$/, "").trim());
}

/**
 * `catalyst.toml`'s fields under their flat keys, from its sections. Comments
 * and blank lines are ignored, and so is what a section holds that is not
 * known here. `null` when it cannot be read: a line outside a section that is
 * no `key = value`, or the old layout.
 */
export function parseProjectToml(text: string): Record<string, unknown> | null {
  const parsed = parseToml(text);
  return parsed && !parsed.old ? parsed.fields : null;
}

/** `parseProjectToml`'s work, and whether the file is in the old layout, whole or in part, as catalyst tells it. */
function parseToml(text: string): { fields: Record<string, unknown>; old: boolean } | null {
  const top: Record<string, unknown> = {};
  const inSections: Record<string, unknown> = {};
  let section: string | null = null;
  let sectioned = false;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    if (line.startsWith("[")) {
      if (!line.includes("]")) {
        if (section === null) return null;
        continue;
      }
      // a nested table or an array of tables is none of the sections known here
      section = /^\[\s*([A-Za-z0-9_-]+)\s*\]\s*(?:#.*)?$/.exec(line)?.[1] ?? "";
      sectioned ||= section === LAYOUT_SECTION;
      continue;
    }
    const m = /^([A-Za-z0-9_-]+)\s*=\s*(.+)$/.exec(line);
    if (section === null) {
      if (!m) return null;
      try {
        top[m[1]] = parseValue(m[2]);
      } catch {
        return null;
      }
      continue;
    }
    const names = Object.hasOwn(SECTIONS, section) ? SECTIONS[section] : {};
    if (!m || !Object.hasOwn(names, m[1])) continue;
    try {
      const value = parseValue(m[2]);
      // the origins are a list in the file, a comma-separated string in the record
      inSections[names[m[1]]] = m[1] === "embed_origins" && Array.isArray(value) ? value.join(", ") : value;
    } catch {
      // unreadable here: the field is absent, the others still read
    }
  }
  const old = Object.keys(top).some((key) => OLD_KEYS.has(key)) || (!sectioned && typeof top.name === "string");
  return { fields: { ...top, ...inSections }, old };
}

/** Whether `directory`'s `catalyst.toml` is in the old layout, which only catalyst's migration reads. */
export function inOldLayout(directory: string): boolean {
  const path = findProjectFile(directory);
  if (!path?.endsWith(PROJECT_FILE)) return false;
  try {
    return parseToml(readFileSync(path, "utf8"))?.old ?? false;
  } catch {
    return false;
  }
}

/** The project file's fields at `directory`; `null` when there is none or it cannot be parsed. */
export function readProjectFile(directory: string): Record<string, unknown> | null {
  const path = findProjectFile(directory);
  if (!path) return null;
  try {
    const text = readFileSync(path, "utf8");
    const data: unknown = path.endsWith(PROJECT_FILE) ? parseProjectToml(text) : JSON.parse(text);
    return typeof data === "object" && data !== null ? (data as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** catalyst's own space: `$CATALYST_HOME`, else `~/.catalyst`. */
export function catalystHome(): string {
  const override = process.env.CATALYST_HOME;
  return override?.trim() ? override : join(homedir(), ".catalyst");
}

/** A project's criterion in the home store: `<catalystHome>/projects/<name>/criterion`. */
export function homeCriterion(name: string): string {
  return join(catalystHome(), "projects", name, "criterion");
}

/** The project name a project file declares (`project_name`, else `name`). */
export function projectName(data: Record<string, unknown> | null): string | null {
  const name = data?.project_name ?? data?.name;
  return typeof name === "string" && name ? name : null;
}
