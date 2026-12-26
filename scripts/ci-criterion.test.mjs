// The step of .github/workflows/ci.yml that finds the criterion to clone: its inline Python, run on a catalyst.toml
// in each layout (REQ-000147-UVqkd7cL).
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const workflow = readFileSync(join(here, "..", ".github", "workflows", "ci.yml"), "utf8");
const URL = "git@example.com:org/app-criterion.git";
// tomllib comes with Python 3.11, which the workflow sets up for that step
const skip = spawnSync("python3", ["-c", "import tomllib"]).status !== 0 && "no python3 with tomllib";

/** What the step prints for `toml`: the project's name, the criterion's URL and its branch. */
function found(toml) {
  const snippet = /read -r name url branch < <\(python3 -c '\n([\s\S]*?)'\)\n/.exec(workflow)?.[1];
  assert.ok(snippet, "the step's inline Python is in ci.yml");
  const directory = mkdtempSync(join(tmpdir(), "ci-criterion-"));
  try {
    writeFileSync(join(directory, "catalyst.toml"), toml);
    const code = snippet.replace(/^ {10}/gm, "");
    return execFileSync("python3", ["-c", code], { cwd: directory, encoding: "utf8" }).trim().split(" ");
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

test("the criterion is the same from both layouts", { skip }, () => {
  const expected = ["app", URL, "shared"];
  assert.deepEqual(
    found(`project_name = "app"\ncatalyst_repo_url = "${URL}"\ncriterion_branch = "shared"\n`),
    expected,
  );
  assert.deepEqual(found(`[project]\nname = "app"\n[criterion]\nurl = "${URL}"\nbranch = "shared"\n`), expected);
});

test("without a branch, it is criterion", { skip }, () => {
  const expected = ["app", URL, "criterion"];
  assert.deepEqual(found(`project_name = "app"\ncatalyst_repo_url = "${URL}"\n`), expected);
  assert.deepEqual(found(`[project]\nname = "app"\n[criterion]\nurl = "${URL}"\n`), expected);
});
