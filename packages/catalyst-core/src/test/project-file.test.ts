import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { resolveAgentLaunch } from "../agent-launch.js";
import { hasCatalystPointer, readCatalystPointer, resolveCorpusRoot, workingCopyState } from "../discover.js";
import {
  findProjectFile,
  hasProjectFile,
  homeCriterion,
  inOldLayout,
  parseProjectToml,
  readProjectFile,
} from "../project-file.js";
import { hasPointer } from "../workspace.js";

let scratch: string;
let savedHome: string | undefined;

beforeEach(() => {
  scratch = mkdtempSync(join(tmpdir(), "project-file-"));
  savedHome = process.env.CATALYST_HOME;
  process.env.CATALYST_HOME = join(scratch, "catalyst-home");
});

afterEach(() => {
  if (savedHome === undefined) delete process.env.CATALYST_HOME;
  else process.env.CATALYST_HOME = savedHome;
  rmSync(scratch, { recursive: true, force: true });
});

/** A file in the old layout, which is not read. */
const OLD = `# catalyst project file: names this project's criterion. Never a path.
project_name = "app"
kernel_version = "0.48.0"
repoed = true
catalyst_repo_url = "git@example.com:org/app-criterion.git"
`;

/** Every field of a project file, as it is read. */
const FIELDS = {
  format: "1.0-rc",
  project_name: "app",
  workspace: "fleet",
  created: "2026-01-02",
  created_by: "Ada Lovelace",
  updated: "2026-03-04",
  kernel_version: "0.139.0",
  module: "software-engineering",
  agent: "claude-code",
  catalyst_repo_url: "git@example.com:org/app-criterion.git",
  criterion_branch: "shared",
  criterion_provider: "github",
  criterion_provider_api: "https://api.example.com",
  share: "serve",
  share_url: "https://serve.example.com",
  product_provider: "gitlab",
  product_provider_api: "https://gitlab.example.com/api",
  journal_since: "abc123",
  strict_journal: true,
  governance: "warn",
  role_check: "warn",
  analysis_passes: 2,
  embed_origins: "https://a.example, https://b.example",
};

/** The file those fields are read from. */
const SECTIONED = `# catalyst project file
format = "1.0-rc"

[project]
name = "app"
workspace = "fleet"
created = "2026-01-02"
created_by = "Ada Lovelace"
updated = "2026-03-04"

[catalyst]
kernel = "0.139.0"
module = "software-engineering"
agent = "claude-code"

[criterion] # where it is shared
url = "git@example.com:org/app-criterion.git"
branch = "shared"
provider = "github"
provider_api = "https://api.example.com"
share = "serve"
server = "https://serve.example.com"

[product]
provider = "gitlab"
provider_api = "https://gitlab.example.com/api"

[journal]
since = "abc123"
strict = true

[policy]
enforcement = "warn"
role_check = "warn"
analysis_passes = 2

[serve]
embed_origins = ["https://a.example", "https://b.example"]
`;

describe("the project file", () => {
  it("reads every field from its section", () => {
    expect(Object.keys(FIELDS)).toHaveLength(23);
    expect(parseProjectToml(SECTIONED)).toEqual(FIELDS);
    expect(parseProjectToml(SECTIONED.replaceAll("\n", "\r\n"))).toEqual(FIELDS);
    expect(parseProjectToml("not a key and a value\n")).toBeNull();
    expect(parseProjectToml("[project\n")).toBeNull();
  });

  it("does not read the old layout, and says a project has it", () => {
    const project = join(scratch, "p");
    mkdirSync(join(project, ".criterion"), { recursive: true });
    mkdirSync(homeCriterion("app"), { recursive: true });
    const mixed = `agent = "codex"\n[project]\nname = "app"\n`; // one key left at the top
    for (const text of [OLD, `name = "app"\n`, `project_name = "app"\n[criterion]\nurl = "x"\n`, mixed]) {
      writeFileSync(join(project, "catalyst.toml"), text);
      expect(parseProjectToml(text)).toBeNull();
      expect(inOldLayout(project)).toBe(true);
      expect(readCatalystPointer(project)).toBeNull();
      expect(resolveCorpusRoot(project)).toBeNull(); // not even the legacy .criterion beside it
      expect(workingCopyState(project)).toEqual({ state: "old-layout" });
      expect(hasPointer(project) && hasCatalystPointer(project)).toBe(true); // so never offered an install
    }
    writeFileSync(join(project, "catalyst.toml"), SECTIONED);
    expect(inOldLayout(project)).toBe(false);
    expect(workingCopyState(project).state).toBe("reachable");
    expect(inOldLayout(join(scratch, "none"))).toBe(false);
  });

  it("ignores the sections and keys it does not know", () => {
    const unknown = `
[parts.api]
path = "services/api"
name = "not the project"

[[extra]]
name = "nor this"

[toString]
since = 2026-01-02
list = [
  "a",
]
`;
    const motto = SECTIONED.replace("[project]\n", '[project]\nmotto = 2026-01-02\nconstructor = "x"\n');
    expect(parseProjectToml(motto + unknown)).toEqual(FIELDS);
  });

  it("reads a hand-written comment or literal string", () => {
    const text = `[project]\nname = "a#b" # the "real" name\n[catalyst]\nagent = 'codex' # ours\n`;
    expect(parseProjectToml(text)).toEqual({ project_name: "a#b", agent: "codex" });
  });

  it("finds a project's pointer, agent and criterion", () => {
    const project = join(scratch, "p");
    mkdirSync(project);
    writeFileSync(join(project, "catalyst.toml"), SECTIONED);
    mkdirSync(homeCriterion("app"), { recursive: true });
    expect(resolveCorpusRoot(project)).toBe(homeCriterion("app"));
    expect(readCatalystPointer(project)?.kernel_version).toBe("0.139.0");
    expect(resolveAgentLaunch(project)).toMatchObject({ ok: true, agentId: "claude-code" });
  });

  it("prefers catalyst.toml over a legacy pointer, and reads either", () => {
    const project = join(scratch, "p");
    mkdirSync(project);
    writeFileSync(join(project, "app.catalyst"), JSON.stringify({ project_name: "old" }));
    expect(readProjectFile(project)?.project_name).toBe("old");
    writeFileSync(join(project, "catalyst.toml"), SECTIONED);
    expect(findProjectFile(project)?.endsWith("catalyst.toml")).toBe(true);
    expect(readCatalystPointer(project)?.project_name).toBe("app");
    expect(hasProjectFile(project) && hasPointer(project)).toBe(true);
  });

  it("resolves the home store before a legacy .criterion", () => {
    const project = join(scratch, "p");
    mkdirSync(join(project, ".criterion"), { recursive: true });
    writeFileSync(join(project, "catalyst.toml"), SECTIONED);
    expect(resolveCorpusRoot(project)).toBe(join(project, ".criterion"));
    mkdirSync(homeCriterion("app"), { recursive: true });
    expect(resolveCorpusRoot(project)).toBe(homeCriterion("app"));
    expect(homeCriterion("app")).toBe(join(scratch, "catalyst-home", "projects", "app", "criterion"));
  });
});
