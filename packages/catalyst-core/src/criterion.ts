import type { CatalystPointer } from "./types.js";

/**
 * Pure helpers for the shared-criterion mechanism (`Rules-of-Rules.md`
 * §13) — no `vscode` import, shared by every host. The canonical branch
 * is always literally `criterion`; every other contributor pushes to
 * their own `<branch-safe-name>.criterion`.
 */

/**
 * A person's identity, reduced to a valid git ref component: lowercase,
 * every run of characters that isn't `[a-z0-9]` collapsed to a single
 * `-`, leading/trailing `-` trimmed. Deterministic and applied uniformly
 * — never skipped because a name already looks git-safe.
 */
export function branchSafeName(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** Whether a project file links its criterion to a repository: it gives the repository's URL. `repoed` said it too, and is no longer written. */
export function isCriterionLinked(pointer: CatalystPointer | null): boolean {
  return Boolean(pointer?.catalyst_repo_url);
}

/** The criterion repository's name: an older file's `catalyst_repo`, else the last part of its URL without `.git`; `""` when neither is there. */
export function criterionRepoName(pointer: CatalystPointer | null): string {
  if (pointer?.catalyst_repo) return pointer.catalyst_repo;
  const path = (pointer?.catalyst_repo_url ?? "").replace(/\/+$/, "").replace(/\.git$/, "");
  return path.split(/[/:]/).pop() ?? "";
}

/** The suggested default push branch for a contributor's display name — `<branch-safe-name>.criterion`. `criterion` itself is the other valid choice (single-maintainer mode), not derived here. */
export function suggestCriterionBranch(displayName: string): string {
  return `${branchSafeName(displayName)}.criterion`;
}
