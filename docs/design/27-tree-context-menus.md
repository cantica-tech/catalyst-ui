# 27 — Context menus for every tree node, mapped to the catalyst CLI

**Status:** built in part, in 0.82.0 and 0.83.0 (REQ-000124, REQ-000125): the registry (§3.1), the grants (§3.2) and the menus of
the Instances view, drawn by the extension at the clicked row instead of through VS Code's own menus (§3.3). Not
built: tags (§5.12, §7.1) and the other gaps of §7, which need kernel verbs; the Users tree's menu (§5.11); the menus
in the Studio and the desktop app (§3.4). **Date:** 2026-11-28. **Kernel:** 0.125.1 (`development` branch, with the
single-user mode of REQ-000128).
**Source of the commands:** the catalyst-docs cheat sheet,
[`31-cli-cheat-sheet.md`](../../../catalyst-docs/docs/guide/manual/31-cli-cheat-sheet.md), Parts 2 and 4.

Each node of the Instances and Users trees gets a context menu whose items are catalyst CLI calls. Two filters
decide what a person sees:

1. **The person's rights:** the grants catalyst-users gives the signer (`cmd:<command>`, `reconcile:<level>`),
   as `catalyst identity whoami --json` reports them. In a single-user criterion the signer is the jōshi (or
   duke, or duchess), who holds every grant.
2. **The local situation:** whether the criterion is single-user or multi-user, who signs on this machine, how
   it is shared, whether it is behind on its kernel, and whether the workspace is trusted.

Two things run through every section:

- **Kernel items and module items.** The CLI verbs are all the kernel's. Many menu items, though, exist only
  because a module declares them: its types and their states (`BUG`, `REQ`, `KB`…), its creating commands
  (`/create-bug`…), its slash commands (`/roadmap`, `/show-backlog`, `/kb-import`…) and the grants they need.
  catalyst-ui names no module (catalyst roadmap R6.7, law L9), so those items are _derived_ from what the
  deployment serves, never written into the UI ([§3.5](#35-kernel-items-and-module-items)). Every item in the
  reference tables says where it comes from (the **Origin** column).
- **Tags.** Every node that holds an actual object (an entity, a rule, a domain, a roadmap row) can be tagged
  from its menu, with an existing tag or a new one ([§5.12](#512-tags-on-every-object-node)). catalyst has no
  tags today, so the kernel model and verbs are proposed in [§7.1](#71-tags-the-proposed-kernel-model).

The document is written to be implemented directly. [§3](#3-the-model-to-implement) is the data model,
[§4](#4-context-keys-the-local-situation) the context keys, [§5](#5-the-menus-node-by-node) the menus node by
node, [§6](#6-worked-examples) worked examples, and [§8](#8-reference-each-node-type-its-commands-and-the-roles-that-may-use-them)
the reference: one table per node type, every command with the roles that may use it.

## Contents

1. [How a click becomes a CLI call](#1-how-a-click-becomes-a-cli-call)
2. [The trees and their node types](#2-the-trees-and-their-node-types)
3. [The model to implement](#3-the-model-to-implement)
4. [Context keys: the local situation](#4-context-keys-the-local-situation)
5. [The menus, node by node](#5-the-menus-node-by-node)
6. [Worked examples](#6-worked-examples)
7. [Gaps: what has no CLI verb yet](#7-gaps-what-has-no-cli-verb-yet), and
   [tags: the proposed kernel model](#71-tags-the-proposed-kernel-model)
8. [Reference: each node type, its commands, and the roles that may use them](#8-reference-each-node-type-its-commands-and-the-roles-that-may-use-them)

---

## 1. How a click becomes a CLI call

```mermaid
flowchart TD
    A["Right-click on a tree node"] --> B["Node type + node facts<br/>type, state, closed, kind"]
    B --> C["Menu registry<br/>catalyst-app-model/menus.ts"]
    C --> D{"Local situation<br/>§4 context keys"}
    D -->|"not applicable here"| X["Hidden"]
    D -->|"applicable"| E{"Signer's grants<br/>identity whoami --json"}
    E -->|"granted, or role_check = warn"| F["Shown, enabled"]
    E -->|"refused"| G["Shown as '… (not allowed)'<br/>explains why on click"]
    E -->|"unknown: no verified signer"| F2["Shown, enabled<br/>catalyst decides on click"]
    F --> H["Ask the inputs<br/>title, fields, intent"]
    F2 --> H
    H --> I{"Kind of action"}
    I -->|"read"| R["Run, show the result"]
    I -->|"write"| P["Run with --preview<br/>show the try report"]
    P -->|"person confirms"| W["Run for real<br/>same argv, no --preview"]
    I -->|"publish, exit 3"| Q["Run without --yes<br/>show what it would publish"]
    Q -->|"person agrees"| Y["Run again with --yes"]
    W --> Z["Refresh the tree<br/>serve --local events"]
    Y --> Z
    R --> Z
```

Rules that hold for every item:

- **One action is one CLI call.** Its argv is built from the node and the inputs: `catalyst <verb> <args>`,
  run through the extension's existing `runAction(projectRoot, argv)` from the project root. A composed action
  (several calls) is the exception and is marked in [§7](#7-gaps-what-has-no-cli-verb-yet).
- **Never `--as`.** catalyst signs as the verified identity. The UI never names a signer.
- **Every write asks for an intent** (`--intent`, journaled), pre-filled with a sensible default the person can
  edit.
- **Writes are previewed** (`--preview`, which is `catalyst try`) when the change touches an entity linked to
  others, or when the signer is an admin (design 31's forewarning). The person then confirms. The real call
  adds `--forewarned` when the preview reported new `check` findings.
- **Publishing commands exit `3`** until the person agrees (law L3). The UI shows the preview text and re-runs
  with `--yes` only after an explicit "Publish".
- **Refusals are shown, never hidden.** catalyst's stderr reason goes into a notification, and the tree is
  refreshed.

## 2. The trees and their node types

The Instances tree follows REQ-000123's grouped sidebar (`catalyst-app-model/src/sidebar.ts`,
`catalyst-host-vscode/src/vscode/inspector.ts`). The Users tree is `users-view.ts`.

```mermaid
mindmap
  root((Instances))
    Unset folder
    Deployment
      Needs you
        attention item ×8 kinds
      Work
        Roadmaps
          roadmap group
            roadmap row
        Type folder: Features, Requirements, Bugs, Steps, Tests, House-keeping
          Phase folder: Under way, Not started, Done
            Entity
              Nested entity: Steps under their REQ or BUG
        Backlog
      Governance
        Rule document section
          Rule
        Domains
          Domain
        Type folder: Decisions, Workflows
      Record
        Journal
        Type folder: Reconciliations, Analyses, Knowledge bases
```

```mermaid
mindmap
  root((Users))
    Users section
      user
    Roles section
      role
    Groups section
      group
```

| Node type (`InspectorTreeItem.type`)                  | What it is                                          | Menu ID prefix                                             |
| ----------------------------------------------------- | --------------------------------------------------- | ---------------------------------------------------------- |
| `unset-folder`                                        | A workspace folder with no `catalyst.toml`          | `folder`                                                   |
| `deployment`                                          | One deployment (its health line in the description) | `deployment`                                               |
| `group` (`needs-you`, `work`, `governance`, `record`) | The four question groups                            | `group.<key>`                                              |
| `attention` (by inbox `kind`)                         | One thing waiting for a person                      | `attention.<kind>`                                         |
| `row-section`, `row-group`, row `node`                | Roadmaps, a roadmap's group, a roadmap row          | `roadmap`, `roadmap-group`, `roadmap-row`                  |
| `type-folder`                                         | One entity type's folder                            | `type-folder`                                              |
| `phase-folder`                                        | Under way / Not started / Done inside a type        | `phase-folder`                                             |
| `node` (artifact)                                     | One entity, nested or not                           | `entity.<slug>`                                            |
| `rule-type-section`, `node` (rule)                    | A rule document, one rule                           | `rule-doc`, `rule`                                         |
| `domain-section`, `node` (domain)                     | Domains, one domain                                 | `domains`, `domain`                                        |
| `journal-entry`                                       | The journal                                         | `journal`                                                  |
| `backlog-entry`                                       | The backlog                                         | `backlog`                                                  |
| Users: `section`, `user`, `role`, `group`             | The catalyst-users directory                        | `users.section`, `users.user`, `users.role`, `users.group` |

## 3. The model to implement

### 3.1 One registry, pure, in `catalyst-app-model`

A new `packages/catalyst-app-model/src/menus.ts`, pure and unit-tested, read by every host: VS Code, the Studio
and Electron.

```ts
/** What a menu item runs: one catalyst CLI call, built from the node and the person's inputs. */
export interface MenuAction {
  id: string; // "entity.status-set", "type-folder.new", "attention.approval.approve"
  label: (n: MenuNode) => string; // "Close bug", "New Requirement…", "Move to ▸ Fixed"
  group: "1_open" | "2_create" | "3_change" | "4_decide" | "5_share" | "6_framework" | "9_read";
  nodes: NodeKind[]; // which node types carry it
  applies?: (n: MenuNode, ctx: LocalContext) => boolean; // facts and local situation (§4)
  grant: Grant; // §3.2: what catalyst checks
  inputs?: InputSpec[]; // title, field picks, intent, a file…
  argv: (n: MenuNode, input: Record<string, string>) => string[]; // without "catalyst"
  kind: "read" | "write" | "publish" | "machine"; // §1: how it is confirmed
  preview?: boolean; // run --preview first (default: true for "write")
}

export type Grant =
  | { none: true } // read-only, or not a §4 command (anyone)
  | { cmd: string; also?: string[] } // cmd:<cmd> or cmd:* (or an alias)
  | { cmd: "reconcile"; level: "propose" | "full" } // plus the reconciliation level
  | { admin: true } // cmd:* (Admin, Criterion Admin, jōshi)
  | { joshi: true } // the single-user criterion's jōshi only
  | { owner: true } // the artifact's Assignee, else its signer
  | { gateRole: true; cmd: "status" }; // cmd:status plus the gate's role (jōshi: always)

export function actionsFor(node: MenuNode, ctx: LocalContext, who: Signer): ShownAction[];
// ShownAction = { action, state: "enabled" | "denied" | "unknown", reason?: string }
```

`actionsFor` is the only function hosts call. It filters by `nodes`, then `applies`, then `grant` against
`who`, and returns them sorted by `group`, then by label.

### 3.2 Deciding a grant (mirrors catalyst, never replaces it)

```mermaid
flowchart LR
    G["Grant"] --> N{"none?"}
    N -->|"yes"| OK["enabled"]
    N -->|"no"| S{"single-user and<br/>signer is the jōshi?"}
    S -->|"yes"| OK
    S -->|"no"| A{"cmd:* held?"}
    A -->|"yes"| OK
    A -->|"no"| C{"cmd:&lt;cmd&gt; or an alias held?"}
    C -->|"yes"| L{"reconcile level<br/>needed and held?"}
    L -->|"yes or not needed"| OK
    L -->|"no"| D["denied, with the reason"]
    C -->|"no"| W{"role_check = warn?"}
    W -->|"yes"| OK2["enabled, warned"]
    W -->|"no"| D
```

The UI's decision only shapes the menu. catalyst still checks every call, and its refusal is what the person
sees if the two ever disagree. This is the same contract as today's Close Bug / Reopen Bug
(`bug-status.ts`, `statusPermission`), generalized to every grant.

### 3.3 Mapping to VS Code menus fast

VS Code context menus are declared statically in `package.json`, and their labels cannot change per node. Two
layers:

1. **Static entries, generated.** Each registry action with a fixed label gets a command
   `catalyst.menu.<id>`, plus its `.denied` twin (the existing pattern). A build script,
   `scripts/gen-menus.ts`, writes `contributes.commands` and `contributes.menus["view/item/context"]` from the
   registry. The existing `test/package-menus.test.ts` grows a check that `package.json` matches the registry.
2. **One dynamic entry on every node: "Catalyst actions…"** opens a quick pick of `actionsFor(node)`, with
   dynamic labels ("Move to ▸ Under Review", one per state), denied items shown with their reason, and inputs
   asked in sequence. This alone delivers the whole feature. The static entries are the shortcuts.

Each node's `contextValue` carries the tokens its `when` clauses match with `=~`:

```text
catalyst node:entity type:bug state:open phase:under-way cap:create cap:status cap:journal use:multi use:git use:signed
```

```jsonc
// generated into package.json
{
  "command": "catalyst.menu.entity.close",
  "when": "view == catalystChainInspector && viewItem =~ /\\bnode:entity\\b/ && viewItem =~ /\\bstate:open\\b/ && viewItem =~ /\\bcap:status\\b/ && isWorkspaceTrusted",
  "group": "3_change@1",
}
```

`cap:<cmd>` tokens come from the signer's grants (`cmd:*` gives every token, and so does the jōshi). `use:`
tokens come from §4. Today's `catalystEntity.bug.open.allowed` values become the token form above. Close Bug and
Reopen Bug become two registry actions.

### 3.4 The Studio and Electron

They render `actionsFor` as a real context menu (React), with dynamic labels and no generation step. The CLI
call goes through the host's existing action bridge, so all three hosts run the same argv.

### 3.5 Kernel items and module items

A deployment's menus are the kernel's items plus what its installed modules add. Installing, upgrading or
removing a module changes the menus with no catalyst-ui release.

| Origin                           | What it is                                                                            | Example                                                                                                        | Where the registry gets it                                                                                                                                                               |
| -------------------------------- | ------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **K** kernel                     | A kernel verb with a kernel grant, on a kernel node                                   | `check`, `share push`, `journal adopt`, `approve`, a rule's or domain's items, `RECON`, `WORKFLOW`, `ANALYSIS` | Written in the registry                                                                                                                                                                  |
| **K/M** kernel verb, module data | A kernel verb applied to a module's type, or checked against a module's command grant | `new BUG --command /create-bug`, "Move to ▸ Fixed", "New step" on a `REQ`                                      | Derived from `catalyst graph --json` (types, states, closed states, guards, transitions, grounding, reference fields) and `catalyst spec --json` (the `create-<type>` parts and aliases) |
| **M** module command             | A module's own slash command with no CLI verb of its own, run through the agent       | `/roadmap`, `/show-backlog` (software-engineering), `/kb-import`, `/kb-classify`, `/kb-build` (knowledge-base) | `catalyst spec --json` (commands, summaries, usage); run as `agent run <command> …`                                                                                                      |
| **K+** proposed kernel verb      | Not in catalyst yet                                                                   | `tag add`, `rule new`, `domain new`                                                                            | [§7](#7-gaps-what-has-no-cli-verb-yet)                                                                                                                                                   |

How the registry derives module items, with no type named:

- **"New ‹child type›" on an entity:** a type whose `grounding` is `inherited` through a `grounding_field` that
  targets this type. For software-engineering that is `STEP` (`Parent` → `REQ|BUG`), giving "New step".
- **"New ‹type› for it":** a type with a reference field that targets this type. `TEST`'s `Targets` gives
  "New test" on a rule; `REQ`'s `Feature` gives "Start work: new requirement" on a feature.
- **Quick state items:** "Move to ▸ ‹state›" for every state but the current one, and the closed states
  (`closed_states`) promoted to the top of the menu ("Close", "Won't fix").
- **`--command` for a created type:** the `create-<type>` alias `spec --json` lists for it. A type with no part
  uses the general `create`.
- **Grants:** a module's commands are §4 commands like the kernel's. Their grants come from catalyst-users, as
  the module's `roles` added them (`catalyst role document`). The registry reads grants, never role names.
- **Where a module command appears:** on the deployment's "Run with my agent ▸ ‹module› ▸ /‹command›"
  submenu always, and on a node only when the module says so. Today nothing says so: a module could declare it
  (an optional `menus:` in `module.yaml`, served by `spec --json`, see [§7](#7-gaps-what-has-no-cli-verb-yet)).
  Until then the placements in §5 for `/roadmap`, `/show-backlog` and `/kb-*` are a small, explicit table in
  the host keyed by command name, inert when the command is absent.

Module versions also matter: `catalyst module list --json` gives each installed module and its version, so an
item a module added in a given version is offered only when that version is installed (read from `spec`, not
assumed).

## 4. Context keys: the local situation

Read once per deployment and on each `serve --local` event, cached like today's permission reads.

| Key (`use:` token)   | Values                                                      | Read from                                             | What it switches                                                                                          |
| -------------------- | ----------------------------------------------------------- | ----------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `mode`               | `single`, `multi`                                           | `catalyst identity status --json` (`provider: jōshi`) | Single-user menus: `identity multi`, `rebind`, title change; hides `members`, serve sharing, login/logout |
| `signer`             | `person`, `system`, `joshi-here`, `joshi-elsewhere`, `none` | `identity status`, `identity whoami`                  | `none` or `joshi-elsewhere`: every write disabled ("sign in" or "Rebind to this machine" offered instead) |
| `share`              | `local`, `git`, `serve`                                     | `catalyst share info --json`                          | `share create` only when `local`; `members` only when `serve`; `pull` and `push` only when shared         |
| `ahead` / `behind`   | counts                                                      | `share status --json`                                 | Badge on "Publish" and "Bring in"                                                                         |
| `behind-kernel`      | yes, no                                                     | `catalyst open --json` (to-do)                        | "Upgrade catalyst…" (`sync plan`)                                                                         |
| `legacy`             | yes, no                                                     | `catalyst migrate --json` (`layout`)                  | "Move to catalyst's home" (`migrate --apply`)                                                             |
| `gates`              | yes, no; per entity, covered or not                         | `approvals <id> --json`                               | Approve and Approvals items                                                                               |
| `governing-workflow` | per type                                                    | `graph` / `list WORKFLOW`                             | Which "Move to" states are offered                                                                        |
| `agent`              | the recorded agent, or none                                 | `catalyst open --json`                                | "Run with my agent…" items (`agent run`)                                                                  |
| `trusted`            | `isWorkspaceTrusted`                                        | VS Code                                               | Every write and machine action needs a trusted workspace                                                  |
| `role-check`         | `enforce`, `warn`                                           | `catalyst.toml`                                       | Denied items become enabled with a warning                                                                |

```mermaid
flowchart TD
    S["Deployment opened"] --> M{"mode"}
    M -->|"single"| J{"signer"}
    J -->|"joshi-here"| JA["All writes enabled<br/>+ identity multi, rebind, title"]
    J -->|"joshi-elsewhere"| JB["Writes disabled<br/>'Rebind to this machine…' offered"]
    M -->|"multi"| P{"signer"}
    P -->|"person"| PA["Writes filtered by grants"]
    P -->|"system"| PB["Writes filtered by the system account's grants<br/>'Sign in as yourself' offered"]
    P -->|"none"| PC["Read-only menus<br/>'Sign in…' offered"]
```

## 5. The menus, node by node

Notation: `→` is the argv after `catalyst`; `‹…›` is an input asked from the person; `{id}` is the node's ID.
Every write also takes `--intent ‹why›` (not repeated below).

### 5.1 Unset folder

| Item                                                   | →                                                                                     |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------- |
| Install catalyst here…                                 | `init --name ‹name› --module ‹module› --rule-doc ‹file:prefix› --agent ‹agent›`       |
| Install catalyst for just me (duke / duchess / jōshi)… | `init --name ‹name› --module ‹module› --mode ‹duke\|duchess\|jōshi›`                  |
| Join an existing shared criterion…                     | `share join ‹url›` (when `catalyst.toml` exists but the criterion is missing: `open`) |

### 5.2 Deployment

```text
catalyst-ui   ✅ check passes · kernel 0.125.1
├─ Check now                              check --json
├─ What needs me                          inbox --json
├─ ──────────
├─ Publish my changes… (3 ahead)          share push -m ‹message›  → preview, then --yes
├─ Bring in others' changes (2 behind)    share pull
├─ Share this criterion…                  share create ‹url› [--protect]   (share = local)
├─ ──────────
├─ Upgrade catalyst…                      sync plan --kernel ‹…› → sync apply
├─ Modules ▸ List · Newer releases · Upgrade… · Verify
├─ Migrations ▸ What am I behind on · Apply mechanical steps · Decline a template…
├─ ──────────
├─ Reports ▸ Usage report · Audit pack (HTML)… · README badge…
├─ Gates ▸ Rules in force · Proposed status moves · Make the gate required…
├─ Landing ▸ Show policy · Choose policy…
├─ ──────────
├─ Identity ▸ Status · Who am I · Sign in / Sign out
│            ▸ Make single-user (duke / duchess / jōshi)…     (multi, admin)
│            ▸ Move to multi-user…  · Rebind to this machine… (single, jōshi)
├─ Run with my agent ▸ /check-rules · /show-backlog · …   (agent run ‹command›)
├─ Analyse code…                          analysis start ‹paths› --mode ‹…› --passes ‹1|2›
├─ Maintenance ▸ Regenerate indexes · Repair back-references · Pin journal blobs · Install commit hook…
└─ Open Studio · Where is the criterion · Runtime status
```

### 5.3 Groups

| Group      | Items                                                                                                       | →                                                                         |
| ---------- | ----------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| Needs you  | Refresh · Show as list                                                                                      | `inbox --json`                                                            |
| Work       | New ‹work type›… (submenu of every work type) · Show backlog · Roadmaps ▸ Add… / Update… / Merge… / Remove… | `new ‹TYPE› …` · `backlog` · `agent run roadmap ‹verb› ‹name› [‹file›]`   |
| Governance | New rule… · New domain… · Definitions ▸ List / Migrate… · Frozen items…                                     | §7 (composed) · `definition list` · `definition migrate ‹type› ‹version›` |
| Record     | Show journal · Verify journal · Snapshot at a time…                                                         | `journal show` · `journal verify` · `journal restore ‹ts› ‹dir›`          |

### 5.4 Needs you: attention items, by kind

Every item about an entity has "Open the entity" (`view {entity}`) and "Tags ▸" (tagging the entity,
[§5.12](#512-tags-on-every-object-node)) first. Then:

| Kind                | Items                                                                                | →                                                                                                                                         |
| ------------------- | ------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `unrecorded-commit` | Adopt this commit… · Show the commit · Revert it (git, not catalyst)                 | `journal adopt {sha} --tier ‹tier›`                                                                                                       |
| `unrecorded-change` | Record this change… · Diff                                                           | `journal append --command ‹cmd› --action update --artifact ‹id› --file {path} --tier ‹tier›`                                              |
| `reconciliation`    | Accept · Accept with edits… · Reject · Propose a resolution… · Close                 | `reconcile {case} accept` · `… accept-with-edits --from ‹file›` · `… reject` · `… propose --text ‹t›` · `… close`                         |
| `proposal`          | Try accepting · Accept · Accept with edits… · Reject · Approve the proposed version… | `try --proposal {case}` · `reconcile {case} accept` · … · `approve {case} --gate ‹gate›`                                                  |
| `analysis`          | Show status · Decide finding ▸ F1 accept… / F1 reject… · Close · Abandon…            | `analysis status {id}` · `analysis decide {id} ‹F› accept --artifact ‹id›` · `analysis close {id}` · `analysis abandon {id} --reason ‹r›` |
| `approval`          | Approve under ‹gate› · Show approvals                                                | `approve {id} --gate ‹gate›` · `approvals {id}`                                                                                           |
| `overdue`           | Move to ▸ ‹state› · Set a new date…                                                  | `status set {id} ‹state›` · `edit {id} --field ‹DueField›=‹date›`                                                                         |
| `merge-proposal`    | Confirm: move to ‹to› · Decline…                                                     | `status set {artifact} ‹to›` · `gate --decline {merge} {artifact} --intent ‹why›`                                                         |

### 5.5 Roadmaps

| Node             | Items                                                  | →                                                                                           |
| ---------------- | ------------------------------------------------------ | ------------------------------------------------------------------------------------------- |
| Roadmaps section | Add a roadmap… · Show backlog                          | `agent run roadmap add ‹name› ‹file›` · `agent run show-backlog`                            |
| Roadmap group    | Update from a file… · Merge a file… · Remove / retire… | `agent run roadmap update\|merge\|remove ‹name› [‹file›]`                                   |
| Roadmap row      | Open · Start work: new requirement from it… · Tags ▸   | `view {id}` · `new REQ --title ‹t› --field Feature={id}` (when the row is a `FEAT`) · §5.12 |

### 5.6 Type folders and phase folders

| Node         | Items                                                                         | →                                                                                                                                                  |
| ------------ | ----------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| Type folder  | New ‹Type›… · List with a filter… · Freeze this type… · Definition ▸ Migrate… | `new ‹TYPE› --title ‹t› --field ‹…› [--command /create-‹type›]` · `list ‹TYPE› --filter ‹k=v›` · `freeze ‹TYPE›` · `definition migrate ‹type› ‹v›` |
| Phase folder | New ‹Type›… (Not started only) · List these                                   | `new ‹TYPE› …` · `list ‹TYPE› --filter Status=‹state›`                                                                                             |

`--command` is the module's own creating command for a `created_by:` type (`BUG`, `REQ`, `TEST`, `FEAT`, `STEP`,
`ADR`; `KB`, `KBUILD`), read from `catalyst spec --json` (the `create-<type>` aliases).

### 5.7 Entities: what every entity has

```text
BUG-000042  Login fails on Safari                ⏳ Under Review
├─ Open                                    view {id}
├─ What rests on it · What it rests on     impact {id} --down · --up
├─ History                                 journal show --artifact {id} --content
├─ ──────────
├─ Move to ▸ Open · Fixed · Closed · WontFix   status set {id} ‹state›   (preview first: guards)
├─ Edit ▸ Field… · Section…                edit {id} --field ‹k=v› | --section ‹H=text›
├─ Rename…                                 rename {id} --title ‹t›
├─ Link ▸ ‹field›…  · Unlink ▸ ‹field›…    link {id} ‹Field› ‹ids› · unlink {id} ‹Field› ‹ids›
├─ Tags ▸ #security ✓ · #safari ✓ · Add tag… · Remove ▸   tag add|remove ‹tag› {id}   (§5.12, proposed)
├─ ──────────
├─ Propose a change…                       propose {id} --from ‹file›
├─ Approve under ‹gate› · Approvals        approve {id} --gate ‹g› · approvals {id}   (when gated)
├─ Restore to a version…                   restore {id} --to ‹#N|timestamp›
├─ Freeze                                  freeze {id}
└─ Catalyst actions…                       (the quick pick: everything above, plus type-specific items)
```

"Move to" lists the type's states except the current one, from `graph --json` (`states`, `transitions`,
`guards`). When a governing `WORKFLOW-` is active, only the moves it lists (and the signer's role allows) are
offered. A move whose guard would fail shows the guard after a `--preview` ("needs its Steps closed").

### 5.8 Entities: what each type adds

These rows are what [§3.5](#35-kernel-items-and-module-items)'s derivation gives for the software-engineering and
knowledge-base modules, written out so the result can be checked. The implementation derives them; it does not
copy this table. `RECON`, `WORKFLOW` and `ANALYSIS` are the kernel's own types.

| Type                                      | Items it adds                                                                                 | →                                                                                                                                                                                                                   |
| ----------------------------------------- | --------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Requirement (`REQ`)                       | New step… · New test… · Complete · Abandon…                                                   | `new STEP --title ‹t› --field Parent={id} --command /create-step` · `new TEST --field Targets=‹rules› --field Requirements={id} --command /create-test` · `status set {id} Completed` · `status set {id} Abandoned` |
| Bug (`BUG`)                               | New step… · Mark fixed · Close · Won't fix · Reopen                                           | `new STEP --field Parent={id} …` · `status set {id} Fixed` · `… Closed` · `… WontFix` · `… Open`                                                                                                                    |
| Step (`STEP`)                             | Start · Done (opens the file at Verification when it is empty) · Abandon                      | `status set {id} in-progress` · `status set {id} done` · `status set {id} abandoned`                                                                                                                                |
| Test (`TEST`)                             | Passing · Failing · Disable                                                                   | `status set {id} Passing\|Failing\|Disabled`                                                                                                                                                                        |
| Feature (`FEAT`)                          | Start work: new requirement… · Triage                                                         | `new REQ --title ‹t› --field Feature={id} --field Targets=‹rules› --field Domain=‹D› --command /create-req --tier feature` · `status set {id} Triaged`                                                              |
| Decision (`ADR`)                          | Accept · Reject · Supersede with a new decision…                                              | `edit {id} --field Decided=‹today› --field "Decided by=‹me›"` then `status set {id} Accepted\|Rejected` · `new ADR --title ‹t› --field Supersedes={id} --command /create-adr`                                       |
| House-keeping (`HK`)                      | Complete                                                                                      | `status set {id} Completed`                                                                                                                                                                                         |
| Workflow (`WORKFLOW`)                     | Activate · Deprecate                                                                          | `status set {id} Active\|Deprecated`                                                                                                                                                                                |
| Reconciliation (`RECON`)                  | Accept · Accept with edits… · Reject · Propose… · Close · Try accepting                       | as §5.4 `reconciliation`                                                                                                                                                                                            |
| Analysis (`ANALYSIS`)                     | Status · Record a pass… · Compare passes · Store reconciliation… · Decide… · Close · Abandon… | `analysis status\|record\|diff\|reconcile\|decide\|close\|abandon {id} …`                                                                                                                                           |
| Knowledge base (`KB`)                     | Import a source… · Classify a document… · Build…                                              | `agent run kb-import ‹KSOURCE›` · `agent run kb-classify ‹path› ‹level›` · `agent run kb-build {id}`                                                                                                                |
| Knowledge source (`KSOURCE`)              | Import it                                                                                     | `agent run kb-import {id}`                                                                                                                                                                                          |
| Nested entity (a `STEP` under its parent) | Its own type's menu, plus "Open parent"                                                       | `view {parent}`                                                                                                                                                                                                     |

### 5.9 Rules and domains

| Node            | Items                                                                                                                                                                | →                                                                                                                                                                                                                                                                                                            |
| --------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Rule document   | New rule in this document… · Propose a change to the document… · History                                                                                             | §7 (composed) · `propose ‹rule id› --from ‹file›` · `journal show --artifact ‹rule id› --content`                                                                                                                                                                                                            |
| Rule            | Open · Impact · History · Tags ▸ · Propose a change… · Approve under ‹gate› · Approvals · New requirement for it… · New bug against it… · New test for it… · Retire… | `view {id}` · `impact {id}` · `journal show --artifact {id} --content` · `propose {id} --from ‹file›` · `approve {id} --gate ‹g›` · `approvals {id}` · `new REQ --field Targets={id} …` · `new BUG --field Targets={id} --command /create-bug` · `new TEST --field Targets={id} --command /create-test` · §7 |
| Domains section | New domain…                                                                                                                                                          | §7 (composed)                                                                                                                                                                                                                                                                                                |
| Domain          | Open · Impact · Tags ▸ · New rule in this domain…                                                                                                                    | `view {code}` · `impact {code}` · §5.12 · §7, starting with `id next-rule ‹prefix› {code}`                                                                                                                                                                                                                   |

### 5.10 Journal and backlog

| Node    | Items                                                                                                            | →                                                                                                                                                                                                            |
| ------- | ---------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Journal | Show · Filter… · Verify · Snapshot at a time… · Pin blobs · Redact a blob… · Adopt commits… · Unrecorded commits | `journal show [--since\|--actor\|--rule]` · `journal verify` · `journal restore ‹ts› ‹dir›` · `journal pin` · `journal redact ‹blob› --intent ‹why›` · `journal adopt ‹range› --intent ‹why›` · `unrecorded` |
| Backlog | Show · Refresh with my agent                                                                                     | `backlog` · `agent run show-backlog`                                                                                                                                                                         |

### 5.11 Users tree

People, roles and groups belong to catalyst-users. catalyst itself only reads them, so the writes here run
`catalyst-users` (setting `catalyst.iam.command`), not `catalyst`.

| Node                       | Items                                                                 | →                                                                            |
| -------------------------- | --------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| Users section              | Who am I · Sign in / Sign out                                         | `catalyst identity whoami` · `catalyst identity login\|logout`               |
| user                       | Show · Add to group… · Set roles… (catalyst-users)                    | `catalyst-users users …`                                                     |
| Roles section              | Print the roles document · Provision roles (catalyst-users)           | `catalyst role document` · `catalyst-users roles provision ‹file›`           |
| role, group                | Show · Members                                                        | `catalyst-users roles\|groups …`                                             |
| In a single-user criterion | One node, the jōshi: Who am I · Status · Rebind · Move to multi-user… | `identity whoami` · `identity status` · `identity rebind` · `identity multi` |

### 5.12 Tags on every object node

**Which nodes:** every node that holds an actual object: entities of every type (nested ones included),
rules, domains, roadmap rows, and the entity a Needs-you item is about. Not folders, groups, the deployment,
the journal or the backlog (but see "Tag all" below). Not the Users tree: people, roles and groups are
catalyst-users', and a criterion holds nothing about them beyond the signers ledger.

```text
BUG-000042  Login fails on Safari   #security #safari
└─ Tags ▸
   ├─ ✓ #security                       (click: remove)     tag remove security BUG-000042
   ├─ ✓ #safari                         (click: remove)     tag remove safari BUG-000042
   ├─ ──────────
   ├─ Add tag…                          quick pick of existing tags, multi-select; typing a new name offers
   │                                    "Create tag #‹name›"   tag add ‹tag› BUG-000042 [--create]
   ├─ Show everything tagged ▸ #security · #safari          list all --tag ‹tag›
   └─ Manage tags…                      (deployment-level: rename label, colour, retire)
```

```mermaid
flowchart TD
    A["Tags ▸ Add tag…"] --> B["Quick pick: tag list --json<br/>existing tags, current ones checked"]
    B --> C{"Person picks"}
    C -->|"existing tags"| D["tag add ‹tag› {id} for each new pick<br/>tag remove ‹tag› {id} for each unchecked"]
    C -->|"types a name no tag has"| E{"Name valid?<br/>lower-case, digits, '-'"}
    E -->|"no"| B
    E -->|"yes"| F["'Create tag #‹name›'<br/>optional label, colour, description"]
    F --> G["tag add ‹name› {id} --create"]
    D --> H["One journal entry per call<br/>tree refreshed: tags in the description"]
    G --> H
```

- **Several nodes at once.** The tree allows multi-selection (`canSelectMany`). "Tags ▸ Add tag…" on a
  selection tags every selected object in one call: `tag add ‹tag› ‹id› ‹id› …`.
- **Tag all in this folder.** On a type or phase folder, "Tag all…" tags the objects the folder lists at its
  top level, after showing how many.
- **Seeing tags.** A node's tags follow its label in the description (`#security #safari`), and the tooltip
  lists them with their labels. The view's title bar gains "Filter by tag…", which shows only tagged objects
  and their ancestors (from `graph --json`'s `tags`). The Studio shows them as chips and filters its lists and
  board by them.
- **Who.** Applying, removing and creating tags need the proposed `tag` grant ([§7.1](#71-tags-the-proposed-kernel-model)).
  Retiring one needs an admin. Without the grant, "Tags ▸" still shows the tags, read-only, with "Add tag… (not
  allowed)".
- **Single-user.** The jōshi (duke, duchess) holds every grant: all of it is enabled.

## 6. Worked examples

### 6.1 Bugs folder → "New bug…"

```mermaid
sequenceDiagram
    actor Dev as Developer (cmd:create)
    participant T as Tree
    participant R as Registry
    participant C as catalyst CLI
    Dev->>T: right-click "Bugs"
    T->>R: actionsFor(type-folder BUG, ctx, who)
    R-->>T: New Bug… (enabled: cmd:create-bug or cmd:create)
    Dev->>T: New Bug…
    T->>Dev: title? rule it breaks? (Targets, picked from rules) domain? intent?
    T->>C: new BUG --title "Login fails on Safari" --field Targets=br-AUTH-000003 --field Domain=AUTH --command /create-bug --intent "…" --preview
    C-->>T: try report: 1 file, no new finding
    Dev->>T: Create
    T->>C: same argv without --preview
    C-->>T: BUG-000042  bugs/BUG-000042-….md
    T->>T: refresh, reveal BUG-000042 under Bugs ▸ Not started
```

A Stakeholder right-clicking the same folder sees `New Bug… (not allowed)`. Clicking it explains: "no grant
allows /create-bug (cmd:create-bug, cmd:create or cmd:*)".

### 6.2 A bug under way → "Close"

```text
BUG-000042  Login fails on Safari   ⏳
├─ Mark fixed        status set BUG-000042 Fixed
├─ Close             status set BUG-000042 Closed
├─ Won't fix         status set BUG-000042 WontFix
```

1. Click **Close**: `status set BUG-000042 Closed --preview` reports the guard: "Steps not closed:
   STEP-000051".
2. The UI offers **Open STEP-000051**. Close stays available, with **Close anyway (force)** shown only to an
   admin or the jōshi: `status set BUG-000042 Closed --force`, journaled as forced.

### 6.3 Needs you › approval › Approve

```text
Needs you
└─ ✓ br-AUTH-000003 waits for 1 approval (Reviewer)
   ├─ Open the rule                view br-AUTH-000003
   ├─ Approve under auth-review    approve br-AUTH-000003 --gate auth-review
   └─ Show approvals               approvals br-AUTH-000003
```

| Who right-clicks                                            | What they see                                                                              |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| Developer who holds the Reviewer role and is not the author | Approve: enabled                                                                           |
| The author of that version                                  | Approve (not allowed): "you wrote this version: an author never approves their own change" |
| Developer without the Reviewer role                         | Approve (not allowed): "the gate asks for Reviewer"                                        |
| The jōshi (single-user)                                     | Approve: enabled. The entry is marked `single_user_assent`, and the gate is satisfied      |

### 6.4 Needs you › merge-proposal › Confirm or Decline

```text
Needs you
└─ ⇄ merge 4ae95b4 proposes REQ-000125 → Completed (owner: alice)
   ├─ Confirm: move REQ-000125 to Completed   status set REQ-000125 Completed
   └─ Decline…                                gate --decline 4ae95b4 REQ-000125 --intent ‹why›
```

Decline is enabled only for the artifact's owner (its Assignee, else its signer); everyone else sees it denied.

### 6.5 The same deployment, single-user, on two machines

```mermaid
flowchart LR
    subgraph Laptop["Bound laptop: signer = joshi-here"]
        A1["Every write enabled"]
        A2["Identity ▸ Move to multi-user…"]
        A3["Identity ▸ Change title: duke / duchess / jōshi"]
    end
    subgraph Desktop["Another machine: signer = joshi-elsewhere"]
        B1["Every write disabled<br/>'bound to alice on machine 3f9c…'"]
        B2["Identity ▸ Rebind to this machine…<br/>identity rebind"]
    end
```

### 6.6 The deployment menu, three people

| Item                                | Release Manager        | Developer          | jōshi                   |
| ----------------------------------- | ---------------------- | ------------------ | ----------------------- |
| Publish my changes…                 | ✓ (`share`)            | denied             | ✓                       |
| Upgrade catalyst…                   | ✓ (`sync-framework`)   | denied             | ✓                       |
| Analyse code…                       | denied                 | ✓ (`run-analysis`) | ✓                       |
| Make single-user…                   | denied (needs `cmd:*`) | denied             | — (already single-user) |
| Move to multi-user…                 | —                      | —                  | ✓                       |
| Check now · What needs me · Reports | ✓                      | ✓                  | ✓                       |

### 6.7 Tagging a bug with an existing tag and a new one

```mermaid
sequenceDiagram
    actor QA as QA (cmd:tag)
    participant T as Tree
    participant C as catalyst CLI
    QA->>T: right-click BUG-000042 › Tags › Add tag…
    T->>C: tag list --json
    C-->>T: security (12), ui (30), performance (4)
    QA->>T: picks #security, types "safari"
    T->>QA: Create tag #safari? label "Safari", colour blue
    QA->>T: Create
    T->>C: tag add security BUG-000042-… --intent "Tagged from the tree"
    C-->>T: tagged (journaled)
    T->>C: tag add safari BUG-000042-… --create --label Safari --color blue --intent "Tagged from the tree"
    C-->>T: tag safari created, BUG-000042 tagged (one journal entry)
    T->>T: BUG-000042  Login fails on Safari  #security #safari
```

A Stakeholder opening the same menu sees both tags, and "Add tag… (not allowed): no grant allows /tag".

## 7. Gaps: what has no CLI verb yet

These items need several calls, or an agent, today. Each is worth a kernel requirement, so that every menu item
is one call.

| Item                                                                              | Today                                                                                                                                  | Proposed verb                                                                                                 |
| --------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| New rule…                                                                         | `id next-rule ‹prefix› ‹DOMAIN›`, write the heading and text into the rule document, register it in `rules/rules.md`, `journal append` | `catalyst rule new ‹doc› ‹DOMAIN› --title ‹t› --text ‹…›`                                                     |
| Retire a rule…                                                                    | Edit its status marker to 🗑 in place, `journal append`                                                                                 | `catalyst rule retire ‹id› --replaced-by ‹id›`                                                                |
| New domain…                                                                       | Write `rules/domains/‹prefix›-‹CODE›-….md`, register it in `domains.md`, `journal append`                                              | `catalyst domain new ‹CODE› --title ‹t›`                                                                      |
| Roadmap add / update / merge / remove; show backlog; kb-import / classify / build | Agent procedures (`agent run ‹command›`), needing an agent configured                                                                  | Kept as agent runs: the menu shows "Run with my agent" and greys out when no agent is recorded                |
| Revert an unrecorded commit                                                       | git                                                                                                                                    | Kept outside catalyst                                                                                         |
| Accept / Reject a decision with its Decided fields                                | `edit`, then `status set`                                                                                                              | `status set` could fill `Decided` and `Decided by` for `ADR`                                                  |
| Tag an object with an existing or new tag                                         | Nothing: catalyst has no tags                                                                                                          | `catalyst tag …` ([§7.1](#71-tags-the-proposed-kernel-model))                                                 |
| A module placing its commands on tree nodes                                       | Nothing: the host keeps a small table by command name                                                                                  | An optional `menus:` in `module.yaml` (node kind, type, label), served by `spec --json`, read by the registry |

### 7.1 Tags: the proposed kernel model

catalyst dropped its meta-tags in ADR-000045 (decision B4: no deployment used them), leaving a `tags:` field "for
when a deployment asks for it". This is that ask. It needs a kernel requirement and an ADR (the owner decides
the grant below). It is a kernel feature, not a module's: tags apply to every module's types, and to rules and
domains.

**Where tags live: one append-only file, not a field per object.** A `Tags` field cannot reach rules and domains
(headings in documents, with no field table), would need every module type to declare it, and would make two
people's tagging of one file a merge conflict. Instead:

- `tags/tags.jsonl` in the criterion: one line per event, union-merged like the journal and the signers ledger:

  ```json
  {"op": "define", "tag": "safari", "label": "Safari", "color": "blue", "description": "Safari-only issues", "by": "Ab3xR9pQ", "at": "2026-11-28T14:02:11Z"}
  {"op": "tag", "tag": "safari", "id": "BUG-000042-Ab3xR9pQ", "by": "Ab3xR9pQ", "at": "2026-11-28T14:02:11Z"}
  {"op": "untag", "tag": "safari", "id": "BUG-000042-Ab3xR9pQ", "by": "Zz12Yy34", "at": "2026-11-29T09:00:00Z"}
  {"op": "retire", "tag": "safari", "by": "Ab3xR9pQ", "at": "2026-12-01T10:00:00Z"}
  ```

- An object's tags are the fold of its events, in the journal's causal order. A tag name is lower-case letters,
  digits and `-`, unique ignoring case, and never reused: a retired tag stays defined (law L7), shown struck
  through, and can no longer be applied.

**Proposed verbs** (each writing verb signed, journaled, `--intent`, `--json`, `--preview`):

| Verb                                                                                      | What it does                                                                                     |
| ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `catalyst tag list [--json]`                                                              | Every tag: name, label, colour, description, how many objects carry it, retired or not           |
| `catalyst tag show <id> [--json]`                                                         | One object's tags (also in `view --json` and `graph --json` as `tags`)                           |
| `catalyst tag add <tag> <id>… [--create [--label <l>] [--color <c>] [--description <d>]]` | Tags objects; `--create` defines the tag first when it does not exist, in the same journal entry |
| `catalyst tag remove <tag> <id>…`                                                         | Untags them                                                                                      |
| `catalyst tag new <tag> [--label] [--color] [--description]`                              | Defines a tag without applying it                                                                |
| `catalyst tag edit <tag> [--label] [--color] [--description]`                             | Changes how a tag is shown (its name never changes)                                              |
| `catalyst tag retire <tag>`                                                               | Retires it: kept, shown, no longer applied                                                       |
| `catalyst list <type\|all> --tag <tag>`                                                   | Lists only the objects carrying the tag                                                          |

**`check`:** an event naming an object that does not resolve (a warning: the object may be gone); applying a
retired or undefined tag (an error); a malformed line (an error). `serve` answers `GET tags` and adds `tags` to
`list`, `view` and `graph`, so the UI needs no parser of its own.

**Grant (for the owner to decide):** a new kernel §4 command `/tag`, granted as `cmd:tag`. The proposed default
in the kernel's roles template is every role that works on content: Product Owner, Scrum Master, Tech Lead,
Developer, QA. A module may add it to its own roles (knowledge-base: the Knowledge Curator). Tagging changes no
rule's behaviour, so its journal entries are chores. `tag retire` and `tag edit` need an admin (`cmd:*`).
Stakeholders get no grant by default.

## 8. Reference: each node type, its commands, and the roles that may use them

Columns: **PO** Product Owner · **SM** Scrum Master · **TL** Tech Lead · **Dev** Developer · **QA** · **SH**
Stakeholder · **RM** Release Manager · **Cur** Knowledge Curator · **Adm** Admin and Criterion Admin · **J** the
single-user jōshi (duke and duchess are the same role). ✓ allowed · — refused · _own_ only the artifact's
owner · _role_ only holders of the gate's role (never the version's author; the jōshi always).

**Origin** ([§3.5](#35-kernel-items-and-module-items)): **K** kernel · **K/M** kernel verb on a module's type or
with a module's command grant (offered only when a module declares it) · **M:SE** / **M:KB** the
software-engineering or knowledge-base module's own command, run through the agent · **K+** proposed kernel
verb, not in catalyst yet.

The grants each role holds come from the kernel's roles template and the modules' additions (cheat sheet Part
4). A deployment may provision different grants: the menu reads the actual grants, and these tables are the
default. In a single-user criterion only the J column exists.

### 8.1 Unset folder

| Item                    | Command               | Origin | Grant                    | PO  | SM  | TL  | Dev | QA  | SH  | RM  | Cur | Adm | J   |
| ----------------------- | --------------------- | ------ | ------------------------ | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Install catalyst here   | `init …`              | K      | none (the installer)     | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   |
| Install for just me     | `init … --mode ‹m›`   | K      | none (becomes the jōshi) | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   |
| Join a shared criterion | `share join` / `open` | K      | none                     | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   |

### 8.2 Deployment

| Item                             | Command                                      | Origin | Grant                                   | PO  | SM  | TL  | Dev | QA  | SH  | RM  | Cur | Adm | J   |
| -------------------------------- | -------------------------------------------- | ------ | --------------------------------------- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Check now                        | `check`                                      | K      | none                                    | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   |
| What needs me                    | `inbox`                                      | K      | none                                    | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   |
| Publish my changes               | `share push -m … [--yes]`                    | K      | `share`                                 | —   | —   | —   | —   | —   | —   | ✓   | —   | ✓   | ✓   |
| Bring in changes                 | `share pull`                                 | K      | none                                    | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   |
| Share this criterion             | `share create ‹url› [--protect] --yes`       | K      | `share`                                 | —   | —   | —   | —   | —   | —   | ✓   | —   | ✓   | ✓¹  |
| Upgrade catalyst                 | `sync plan` / `sync apply`                   | K      | `sync-framework`                        | —   | —   | —   | —   | —   | —   | ✓   | —   | ✓   | ✓   |
| Modules: list, releases, verify  | `module list\|available\|verify`             | K      | none                                    | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   |
| Modules: install, upgrade        | `module install\|upgrade`                    | K      | `sync-framework`                        | —   | —   | —   | —   | —   | —   | ✓   | —   | ✓   | ✓   |
| Migrations: what am I behind on  | `migrate`                                    | K      | none                                    | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   |
| Migrations: apply, decline       | `migrate --apply\|--decline`                 | K      | `sync-framework`                        | —   | —   | —   | —   | —   | —   | ✓   | —   | ✓   | ✓   |
| Reports: usage, audit, badge     | `report` · `audit --html` · `badge`          | K      | none                                    | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   |
| Gates: rules, proposals          | `gate --rules\|--proposals`                  | K      | none                                    | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   |
| Gates: make required             | `gate --protect --yes`                       | K      | none in catalyst (the provider decides) | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   |
| Landing: show                    | `landing show`                               | K      | none                                    | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   |
| Landing: choose policy           | `landing init --policy ‹p›`                  | K      | `share` + admin                         | —   | —   | —   | —   | —   | —   | —   | —   | ✓   | ✓   |
| Identity: status, who am I       | `identity status\|whoami`                    | K      | none                                    | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   |
| Identity: sign in, sign out      | `identity login\|logout`                     | K      | none (multi-user only)                  | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | —   |
| Identity: make single-user       | `identity single --mode ‹m›`                 | K      | `cmd:*`                                 | —   | —   | —   | —   | —   | —   | —   | —   | ✓   | ✓²  |
| Identity: move to multi-user     | `identity multi [--issuer]`                  | K      | the jōshi                               | —   | —   | —   | —   | —   | —   | —   | —   | —   | ✓   |
| Identity: rebind to this machine | `identity rebind [--new-account]`            | K      | the jōshi                               | —   | —   | —   | —   | —   | —   | —   | —   | —   | ✓   |
| Run with my agent ‹command›      | `agent run ‹command›`                        | K/M    | that command's grant                    | ³   | ³   | ³   | ³   | ³   | ³   | ³   | ³   | ✓   | ✓   |
| Analyse code                     | `analysis start …`                           | K      | `run-analysis`                          | —   | —   | ✓   | ✓   | —   | —   | —   | —   | ✓   | ✓   |
| Regenerate indexes               | `index regen`                                | K      | none                                    | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   |
| Repair back-references           | `repair derived`                             | K      | `create`                                | ✓   | —   | ✓   | ✓   | ✓   | —   | —   | —   | ✓   | ✓   |
| Pin journal blobs                | `journal pin [--share]`                      | K      | none                                    | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   |
| Install commit hook              | `hook install --yes`                         | K      | none (machine)                          | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   |
| Open Studio, where, runtime      | `serve --local` · `where` · `runtime status` | K      | none                                    | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   |

1. Through git only: a single-user criterion is never served.
2. On a single-user criterion, `identity single` only changes the title (duke, duchess, jōshi).
3. Whoever holds the grant of the command dispatched (`/check-rules`: anyone; `/roadmap`: PO, SM; …).

### 8.3 Groups

| Group · item                                 | Command                      | Origin | Grant                         | PO  | SM  | TL  | Dev | QA  | SH  | RM  | Cur | Adm | J   |
| -------------------------------------------- | ---------------------------- | ------ | ----------------------------- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Needs you · Refresh                          | `inbox`                      | K      | none                          | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   |
| Work · New ‹work type›                       | `new ‹TYPE› …`               | K/M    | `create` (or `create-‹type›`) | ✓   | —   | ✓   | ✓   | ✓   | —   | —   | —   | ✓   | ✓   |
| Work · Show backlog                          | `backlog`                    | K      | none                          | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   |
| Work · Roadmaps ▸ add, update, merge, remove | `agent run roadmap …`        | M:SE   | `roadmap`                     | ✓   | ✓   | —   | —   | —   | —   | —   | —   | ✓   | ✓   |
| Governance · New rule, new domain            | §7 (composed)                | K+     | `create` + `journal`          | ✓   | —   | ✓   | ✓   | ✓   | —   | —   | —   | ✓   | ✓   |
| Governance · Definitions ▸ list              | `definition list`            | K      | none                          | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   |
| Governance · Definitions ▸ migrate           | `definition migrate …`       | K      | `migrate-definition`          | —   | —   | ✓   | —   | —   | —   | —   | —   | ✓   | ✓   |
| Record · Show, verify journal                | `journal show\|verify`       | K      | none                          | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   |
| Record · Snapshot at a time                  | `journal restore ‹ts› ‹dir›` | K      | none                          | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   |

### 8.4 Needs you: attention items

| Kind · item                                          | Command                                              | Origin | Grant                                             | PO     | SM     | TL     | Dev    | QA     | SH    | RM    | Cur   | Adm    | J   |
| ---------------------------------------------------- | ---------------------------------------------------- | ------ | ------------------------------------------------- | ------ | ------ | ------ | ------ | ------ | ----- | ----- | ----- | ------ | --- |
| any · Open the entity                                | `view {id}`                                          | K      | none                                              | ✓      | ✓      | ✓      | ✓      | ✓      | ✓     | ✓     | ✓     | ✓      | ✓   |
| any · Tags ▸ add, create, remove (on the entity)     | `tag add\|remove ‹tag› {entity} [--create]`          | K+     | `tag` (proposed)                                  | ✓      | ✓      | ✓      | ✓      | ✓      | —     | —     | ✓     | ✓      | ✓   |
| `unrecorded-commit` · Adopt                          | `journal adopt {sha}`                                | K      | `journal`                                         | ✓      | ✓      | ✓      | ✓      | ✓      | —     | —     | —     | ✓      | ✓   |
| `unrecorded-change` · Record                         | `journal append --command ‹cmd› …`                   | K      | that command's grant                              | ⁴      | ⁴      | ⁴      | ⁴      | ⁴      | —     | ⁴     | ⁴     | ✓      | ✓   |
| `reconciliation` · Accept, accept with edits, reject | `reconcile {case} accept\|accept-with-edits\|reject` | K      | `reconcile` + level `full`                        | —      | —      | ✓      | —      | —      | —     | ✓     | —     | ✓      | ✓   |
| `reconciliation` · Propose a resolution, close       | `reconcile {case} propose\|close`                    | K      | `reconcile` + level `propose`                     | —⁵     | —⁵     | ✓      | —⁵     | —⁵     | —     | ✓     | —     | ✓      | ✓   |
| `proposal` · Try accepting                           | `try --proposal {case}`                              | K      | none (nothing kept)                               | ✓      | ✓      | ✓      | ✓      | ✓      | ✓     | ✓     | ✓     | ✓      | ✓   |
| `proposal` · Accept, reject                          | `reconcile {case} accept\|reject`                    | K      | `reconcile` + `full`; never the proposal's author | —      | —      | ✓      | —      | —      | —     | ✓     | —     | ✓      | ✓⁶  |
| `proposal` · Approve the proposed version            | `approve {case} --gate ‹g›`                          | K      | `status` + gate role                              | _role_ | _role_ | _role_ | _role_ | _role_ | —     | —     | —     | _role_ | ✓⁶  |
| `analysis` · Status                                  | `analysis status {id}`                               | K      | none                                              | ✓      | ✓      | ✓      | ✓      | ✓      | ✓     | ✓     | ✓     | ✓      | ✓   |
| `analysis` · Decide, close, abandon                  | `analysis decide\|close\|abandon {id} …`             | K      | `run-analysis`                                    | —      | —      | ✓      | ✓      | —      | —     | —     | —     | ✓      | ✓   |
| `approval` · Approve                                 | `approve {id} --gate ‹g›`                            | K      | `status` + gate role                              | _role_ | _role_ | _role_ | _role_ | _role_ | —     | —     | —     | _role_ | ✓⁶  |
| `approval` · Show approvals                          | `approvals {id}`                                     | K      | none                                              | ✓      | ✓      | ✓      | ✓      | ✓      | ✓     | ✓     | ✓     | ✓      | ✓   |
| `overdue` · Move to ‹state›                          | `status set {id} ‹state›`                            | K      | `status`                                          | ✓      | ✓      | ✓      | ✓      | ✓      | —     | —     | —     | ✓      | ✓   |
| `overdue` · Set a new date                           | `edit {id} --field ‹Due›=‹date›`                     | K      | `create` (own entity, unless admin)               | ✓      | —      | ✓      | ✓      | ✓      | —     | —     | —     | ✓      | ✓   |
| `merge-proposal` · Confirm                           | `status set {artifact} ‹to›`                         | K      | `status`                                          | ✓      | ✓      | ✓      | ✓      | ✓      | —     | —     | —     | ✓      | ✓   |
| `merge-proposal` · Decline                           | `gate --decline {merge} {artifact}`                  | K      | the artifact's owner                              | _own_  | _own_  | _own_  | _own_  | _own_  | _own_ | _own_ | _own_ | _own_  | ✓   |

- ⁴ Whoever holds the grant of the command the change was made for.
- ⁵ These roles hold the reconciliation level `propose` but not `cmd:reconcile`, so catalyst refuses them as the
  code stands (cheat sheet Part 4, "What the mapping shows").
- ⁶ The jōshi's own approval and acceptance count (law L4's single-user exception).

### 8.5 Roadmaps

| Node · item                       | Command                                              | Origin   | Grant                    | PO  | SM  | TL  | Dev | QA  | SH  | RM  | Cur | Adm | J   |
| --------------------------------- | ---------------------------------------------------- | -------- | ------------------------ | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Section · Add a roadmap           | `agent run roadmap add …`                            | M:SE     | `roadmap`                | ✓   | ✓   | —   | —   | —   | —   | —   | —   | ✓   | ✓   |
| Section · Show backlog            | `agent run show-backlog`                             | M:SE     | `show-backlog`           | ✓   | ✓   | —   | —   | —   | —   | —   | —   | ✓   | ✓   |
| Group · Update, merge, remove     | `agent run roadmap update\|merge\|remove …`          | M:SE     | `roadmap`                | ✓   | ✓   | —   | —   | —   | —   | —   | —   | ✓   | ✓   |
| Row · Open                        | `view {id}`                                          | K        | none                     | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   |
| Row · Tags ▸ add, create, remove  | `tag add\|remove ‹tag› {id} [--create]`              | K+       | `tag` (proposed)         | ✓   | ✓   | ✓   | ✓   | ✓   | —   | —   | ✓   | ✓   | ✓   |
| Row · Start work: new requirement | `new REQ --field Feature={id} --command /create-req` | K/M (SE) | `create-req` or `create` | ✓   | —   | ✓   | ✓   | ✓   | —   | —   | —   | ✓   | ✓   |

### 8.6 Type folders and phase folders

| Item                                                     | Command                                           | Origin   | Grant                            | PO  | SM  | TL  | Dev | QA  | SH  | RM  | Cur | Adm | J   |
| -------------------------------------------------------- | ------------------------------------------------- | -------- | -------------------------------- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| New ‹Type› (kernel and most module types)                | `new ‹TYPE› …`                                    | K/M      | `create` or `create-‹type›`      | ✓   | —   | ✓   | ✓   | ✓   | —   | —   | —   | ✓   | ✓   |
| New Bug / Requirement / Test / Feature / Step / Decision | `new ‹TYPE› … --command /create-‹type›`           | K/M (SE) | the module's command or `create` | ✓   | —   | ✓   | ✓   | ✓   | —   | —   | —   | ✓   | ✓   |
| New Knowledge base / Build                               | `new KB\|KBUILD … --command /kb-setup\|/kb-build` | K/M (KB) | `kb-setup` / `kb-build` only     | —   | —   | —   | —   | —   | —   | —   | ✓   | ✓   | ✓   |
| List with a filter                                       | `list ‹TYPE› --filter …`                          | K/M      | none                             | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   |
| Tag all in this folder                                   | `tag add ‹tag› ‹ids…› [--create]`                 | K+       | `tag` (proposed)                 | ✓   | ✓   | ✓   | ✓   | ✓   | —   | —   | ✓   | ✓   | ✓   |
| List what carries a tag                                  | `list ‹TYPE› --tag ‹tag›`                         | K+       | none                             | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   |
| Freeze this type                                         | `freeze ‹TYPE›`                                   | K/M      | `freeze`                         | —   | —   | ✓   | —   | —   | —   | —   | —   | ✓   | ✓   |
| Definition ▸ migrate                                     | `definition migrate ‹type› ‹v›`                   | K        | `migrate-definition`             | —   | —   | ✓   | —   | —   | —   | —   | —   | ✓   | ✓   |

### 8.7 Entities (every type)

On a module's type every item here is really **K/M**: the verb is the kernel's, while the type, its states,
guards and reference fields are the module's (graph `--json`). On the kernel's own types (`RECON`, `WORKFLOW`,
`ANALYSIS`), on rules and on domains, they are **K**.

| Item                               | Command                                                   | Origin | Grant                                                                    | PO     | SM     | TL     | Dev    | QA     | SH  | RM  | Cur | Adm    | J   |
| ---------------------------------- | --------------------------------------------------------- | ------ | ------------------------------------------------------------------------ | ------ | ------ | ------ | ------ | ------ | --- | --- | --- | ------ | --- |
| Open, impact, history              | `view` · `impact` · `journal show --artifact … --content` | K      | none                                                                     | ✓      | ✓      | ✓      | ✓      | ✓      | ✓   | ✓   | ✓   | ✓      | ✓   |
| Tags ▸ see this object's tags      | `tag show {id}`                                           | K+     | none                                                                     | ✓      | ✓      | ✓      | ✓      | ✓      | ✓   | ✓   | ✓   | ✓      | ✓   |
| Tags ▸ add an existing tag         | `tag add ‹tag› {id}`                                      | K+     | `tag` (proposed)                                                         | ✓      | ✓      | ✓      | ✓      | ✓      | —   | —   | ✓   | ✓      | ✓   |
| Tags ▸ create a new tag and add it | `tag add ‹tag› {id} --create [--label --color]`           | K+     | `tag` (proposed)                                                         | ✓      | ✓      | ✓      | ✓      | ✓      | —   | —   | ✓   | ✓      | ✓   |
| Tags ▸ remove                      | `tag remove ‹tag› {id}`                                   | K+     | `tag` (proposed)                                                         | ✓      | ✓      | ✓      | ✓      | ✓      | —   | —   | ✓   | ✓      | ✓   |
| Move to ‹state›                    | `status set {id} ‹state›`                                 | K      | `status` (+ gates, governing workflow's role)                            | ✓      | ✓      | ✓      | ✓      | ✓      | —   | —   | —   | ✓      | ✓   |
| Move to ‹state› (force)            | `status set {id} ‹state› --force`                         | K      | `status`; offered to admins only                                         | —      | —      | —      | —      | —      | —   | —   | —   | ✓      | ✓   |
| Edit field or section              | `edit {id} --field\|--section …`                          | K      | `create`; non-admins only their own entities, a linked one as a proposal | ✓      | —      | ✓      | ✓      | ✓      | —   | —   | —   | ✓      | ✓   |
| Rename                             | `rename {id} --title ‹t›`                                 | K      | `create`                                                                 | ✓      | —      | ✓      | ✓      | ✓      | —   | —   | —   | ✓      | ✓   |
| Link, unlink                       | `link\|unlink {id} ‹Field› ‹ids›`                         | K      | `create`                                                                 | ✓      | —      | ✓      | ✓      | ✓      | —   | —   | —   | ✓      | ✓   |
| Propose a change                   | `propose {id} --from ‹file›`                              | K      | `reconcile` + level `propose`                                            | —⁵     | —⁵     | ✓      | —⁵     | —⁵     | —   | ✓   | —   | ✓      | ✓   |
| Approve under ‹gate›               | `approve {id} --gate ‹g›`                                 | K      | `status` + gate role                                                     | _role_ | _role_ | _role_ | _role_ | _role_ | —   | —   | —   | _role_ | ✓⁶  |
| Approvals                          | `approvals {id}`                                          | K      | none                                                                     | ✓      | ✓      | ✓      | ✓      | ✓      | ✓   | ✓   | ✓   | ✓      | ✓   |
| Restore to a version               | `restore {id} --to ‹…›`                                   | K      | `journal-restore` (alias of `journal`)                                   | ✓      | ✓      | ✓      | ✓      | ✓      | —   | —   | —   | ✓      | ✓   |
| Freeze                             | `freeze {id}`                                             | K      | `freeze`                                                                 | —      | —      | ✓      | —      | —      | —   | —   | —   | ✓      | ✓   |
| Try a change first                 | `try ‹verb› …` / `--preview`                              | K      | none (nothing kept)                                                      | ✓      | ✓      | ✓      | ✓      | ✓      | ✓   | ✓   | ✓   | ✓      | ✓   |

### 8.8 Entities: type-specific items

| Type · item                                                | Command                                                             | Origin   | Grant                     | PO  | SM  | TL  | Dev | QA  | SH  | RM  | Cur | Adm | J   |
| ---------------------------------------------------------- | ------------------------------------------------------------------- | -------- | ------------------------- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| REQ, BUG · New step                                        | `new STEP --field Parent={id} --command /create-step`               | K/M (SE) | `create-step` or `create` | ✓   | —   | ✓   | ✓   | ✓   | —   | —   | —   | ✓   | ✓   |
| REQ, rule · New test                                       | `new TEST … --command /create-test`                                 | K/M (SE) | `create-test` or `create` | ✓   | —   | ✓   | ✓   | ✓   | —   | —   | —   | ✓   | ✓   |
| REQ · Complete, abandon                                    | `status set {id} Completed\|Abandoned`                              | K/M (SE) | `status`                  | ✓   | ✓   | ✓   | ✓   | ✓   | —   | —   | —   | ✓   | ✓   |
| BUG · Fixed, close, won't fix, reopen                      | `status set {id} Fixed\|Closed\|WontFix\|Open`                      | K/M (SE) | `status`                  | ✓   | ✓   | ✓   | ✓   | ✓   | —   | —   | —   | ✓   | ✓   |
| STEP · Start, done, abandon                                | `status set {id} in-progress\|done\|abandoned`                      | K/M (SE) | `status`                  | ✓   | ✓   | ✓   | ✓   | ✓   | —   | —   | —   | ✓   | ✓   |
| TEST · Passing, failing, disable                           | `status set {id} Passing\|Failing\|Disabled`                        | K/M (SE) | `status`                  | ✓   | ✓   | ✓   | ✓   | ✓   | —   | —   | —   | ✓   | ✓   |
| FEAT · Start work: new requirement                         | `new REQ --field Feature={id} --command /create-req`                | K/M (SE) | `create-req` or `create`  | ✓   | —   | ✓   | ✓   | ✓   | —   | —   | —   | ✓   | ✓   |
| FEAT · Triage                                              | `status set {id} Triaged`                                           | K/M (SE) | `status`                  | ✓   | ✓   | ✓   | ✓   | ✓   | —   | —   | —   | ✓   | ✓   |
| ADR · Accept, reject                                       | `edit {id} --field Decided…` + `status set {id} Accepted\|Rejected` | K/M (SE) | `create` + `status`       | ✓   | —   | ✓   | ✓   | ✓   | —   | —   | —   | ✓   | ✓   |
| ADR · Supersede                                            | `new ADR --field Supersedes={id} --command /create-adr`             | K/M (SE) | `create-adr` or `create`  | ✓   | —   | ✓   | ✓   | ✓   | —   | —   | —   | ✓   | ✓   |
| HK · Complete                                              | `status set {id} Completed`                                         | K/M (SE) | `status`                  | ✓   | ✓   | ✓   | ✓   | ✓   | —   | —   | —   | ✓   | ✓   |
| WORKFLOW · Activate, deprecate                             | `status set {id} Active\|Deprecated`                                | K        | `status`                  | ✓   | ✓   | ✓   | ✓   | ✓   | —   | —   | —   | ✓   | ✓   |
| RECON · Accept, accept with edits, reject                  | `reconcile {id} …`                                                  | K        | `reconcile` + `full`      | —   | —   | ✓   | —   | —   | —   | ✓   | —   | ✓   | ✓   |
| RECON · Propose, close                                     | `reconcile {id} propose\|close`                                     | K        | `reconcile` + `propose`   | —⁵  | —⁵  | ✓   | —⁵  | —⁵  | —   | ✓   | —   | ✓   | ✓   |
| ANALYSIS · Status                                          | `analysis status {id}`                                              | K        | none                      | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   |
| ANALYSIS · Record, diff, reconcile, decide, close, abandon | `analysis … {id}`                                                   | K        | `run-analysis`            | —   | —   | ✓   | ✓   | —   | —   | —   | —   | ✓   | ✓   |
| KB, KSOURCE · Import, classify, build                      | `agent run kb-import\|kb-classify\|kb-build …`                      | M:KB     | `kb-*`                    | —   | —   | —   | —   | —   | —   | —   | ✓   | ✓   | ✓   |
| Nested entity · Open parent                                | `view {parent}`                                                     | K        | none                      | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   |

### 8.9 Rules and domains

| Node · item                              | Command                                               | Origin   | Grant                       | PO     | SM     | TL     | Dev    | QA     | SH  | RM  | Cur | Adm    | J   |
| ---------------------------------------- | ----------------------------------------------------- | -------- | --------------------------- | ------ | ------ | ------ | ------ | ------ | --- | --- | --- | ------ | --- |
| Rule document · New rule                 | §7 (`id next-rule` + edit + `journal append`)         | K+       | `create` + `journal`        | ✓      | —      | ✓      | ✓      | ✓      | —   | —   | —   | ✓      | ✓   |
| Rule document · Propose a change         | `propose ‹rule id› --from ‹file›`                     | K        | `reconcile` + `propose`     | —⁵     | —⁵     | ✓      | —⁵     | —⁵     | —   | ✓   | —   | ✓      | ✓   |
| Rule · Open, impact, history             | `view` · `impact` · `journal show …`                  | K        | none                        | ✓      | ✓      | ✓      | ✓      | ✓      | ✓   | ✓   | ✓   | ✓      | ✓   |
| Rule · Tags ▸ add, create, remove        | `tag add\|remove ‹tag› {id} [--create]`               | K+       | `tag` (proposed)            | ✓      | ✓      | ✓      | ✓      | ✓      | —   | —   | ✓   | ✓      | ✓   |
| Rule · Propose a change                  | `propose {id} --from ‹file›`                          | K        | `reconcile` + `propose`     | —⁵     | —⁵     | ✓      | —⁵     | —⁵     | —   | ✓   | —   | ✓      | ✓   |
| Rule · Approve under ‹gate›              | `approve {id} --gate ‹g›`                             | K        | `status` + gate role        | _role_ | _role_ | _role_ | _role_ | _role_ | —   | —   | —   | _role_ | ✓⁶  |
| Rule · Approvals                         | `approvals {id}`                                      | K        | none                        | ✓      | ✓      | ✓      | ✓      | ✓      | ✓   | ✓   | ✓   | ✓      | ✓   |
| Rule · New requirement, bug, test for it | `new REQ\|BUG\|TEST --field Targets={id} --command …` | K/M (SE) | `create` or `create-‹type›` | ✓      | —      | ✓      | ✓      | ✓      | —   | —   | —   | ✓      | ✓   |
| Rule · Retire                            | §7 (edit marker + `journal append`)                   | K+       | `journal`                   | ✓      | ✓      | ✓      | ✓      | ✓      | —   | —   | —   | ✓      | ✓   |
| Domains · New domain                     | §7 (composed)                                         | K+       | `create` + `journal`        | ✓      | —      | ✓      | ✓      | ✓      | —   | —   | —   | ✓      | ✓   |
| Domain · Open, impact                    | `view {code}` · `impact {code}`                       | K        | none                        | ✓      | ✓      | ✓      | ✓      | ✓      | ✓   | ✓   | ✓   | ✓      | ✓   |
| Domain · Tags ▸ add, create, remove      | `tag add\|remove ‹tag› {code} [--create]`             | K+       | `tag` (proposed)            | ✓      | ✓      | ✓      | ✓      | ✓      | —   | —   | ✓   | ✓      | ✓   |
| Domain · New rule in it                  | §7, starting with `id next-rule ‹prefix› {code}`      | K+       | `create` + `journal`        | ✓      | —      | ✓      | ✓      | ✓      | —   | —   | —   | ✓      | ✓   |

### 8.10 Journal and backlog

| Node · item                              | Command                         | Origin | Grant          | PO  | SM  | TL  | Dev | QA  | SH  | RM  | Cur | Adm | J   |
| ---------------------------------------- | ------------------------------- | ------ | -------------- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Journal · Show, filter, verify, snapshot | `journal show\|verify\|restore` | K      | none           | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   |
| Journal · Unrecorded commits             | `unrecorded`                    | K      | none           | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   |
| Journal · Pin blobs                      | `journal pin [--share]`         | K      | none           | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   |
| Journal · Adopt commits                  | `journal adopt ‹range›`         | K      | `journal`      | ✓   | ✓   | ✓   | ✓   | ✓   | —   | —   | —   | ✓   | ✓   |
| Journal · Redact a blob                  | `journal redact ‹blob›`         | K      | `journal`      | ✓   | ✓   | ✓   | ✓   | ✓   | —   | —   | —   | ✓   | ✓   |
| Backlog · Show                           | `backlog`                       | K      | none           | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   |
| Backlog · Refresh with my agent          | `agent run show-backlog`        | M:SE   | `show-backlog` | ✓   | ✓   | —   | —   | —   | —   | —   | —   | ✓   | ✓   |

### 8.11 Users tree

| Node · item                            | Command                                 | Origin | Grant                                        | PO  | SM  | TL  | Dev | QA  | SH  | RM  | Cur | Adm | J   |
| -------------------------------------- | --------------------------------------- | ------ | -------------------------------------------- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Users · Who am I, status               | `identity whoami\|status`               | K      | none                                         | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   |
| Users · Sign in, sign out              | `identity login\|logout`                | K      | none (multi-user only)                       | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | —   |
| Roles · Print the roles document       | `role document`                         | K      | none                                         | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   |
| user, role, group · Change             | `catalyst-users users\|roles\|groups …` | K      | catalyst-users' admin (not a catalyst grant) | —   | —   | —   | —   | —   | —   | —   | —   | ✓⁷  | —   |
| The jōshi · Rebind, move to multi-user | `identity rebind` · `identity multi`    | K      | the jōshi                                    | —   | —   | —   | —   | —   | —   | —   | —   | —   | ✓   |

- ⁷ The catalyst-users admin (`catalyst-admin`). A Criterion Admin manages only their criterion's group
  (`catalyst-users criteria admins`).

### 8.12 Tags (every object node, and the deployment's "Manage tags…")

Proposed ([§7.1](#71-tags-the-proposed-kernel-model)); the grant and its default holders are for the owner to
decide. Object nodes: entities of every type, rules, domains, roadmap rows, and the entity of a Needs-you item.

| Item                                            | Command                                                        | Origin | Grant   | PO  | SM  | TL  | Dev | QA  | SH  | RM  | Cur | Adm | J   |
| ----------------------------------------------- | -------------------------------------------------------------- | ------ | ------- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| See tags (description, tooltip, Tags ▸)         | `tag show {id}` · `graph --json`                               | K+     | none    | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   |
| List all tags                                   | `tag list`                                                     | K+     | none    | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   |
| Filter the tree by a tag                        | `graph --json` (`tags`) · `list all --tag ‹tag›`               | K      | none    | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   | ✓   |
| Add an existing tag (one object or a selection) | `tag add ‹tag› ‹id…›`                                          | K+     | `tag`   | ✓   | ✓   | ✓   | ✓   | ✓   | —   | —   | ✓   | ✓   | ✓   |
| Create a new tag and add it                     | `tag add ‹tag› ‹id…› --create [--label --color --description]` | K+     | `tag`   | ✓   | ✓   | ✓   | ✓   | ✓   | —   | —   | ✓   | ✓   | ✓   |
| Remove a tag                                    | `tag remove ‹tag› ‹id…›`                                       | K+     | `tag`   | ✓   | ✓   | ✓   | ✓   | ✓   | —   | —   | ✓   | ✓   | ✓   |
| Define a tag without applying it                | `tag new ‹tag› [--label --color --description]`                | K+     | `tag`   | ✓   | ✓   | ✓   | ✓   | ✓   | —   | —   | ✓   | ✓   | ✓   |
| Change a tag's label, colour, description       | `tag edit ‹tag› …`                                             | K+     | `cmd:*` | —   | —   | —   | —   | —   | —   | —   | —   | ✓   | ✓   |
| Retire a tag                                    | `tag retire ‹tag›`                                             | K+     | `cmd:*` | —   | —   | —   | —   | —   | —   | —   | —   | ✓   | ✓   |

The Knowledge Curator's ✓ assumes the knowledge-base module adds `tag` to its role, as a module may.

## Implementing it

1. `catalyst-app-model/src/menus.ts`: `MenuAction`, `Grant`, `LocalContext`, `actionsFor`, and the registry
   (§5 is its content), with unit tests built from §8: each table row is a test case of role → enabled or
   denied.
2. `catalyst-host-vscode`:
   - a `local-context.ts` reading §4 (once per deployment, refreshed on events);
   - a generic `catalyst.node.actions` command (the quick pick, §3.3 layer 2);
   - `scripts/gen-menus.ts` plus the `package-menus` test (layer 1);
   - `contextValue` tokens on every item;
   - Close Bug and Reopen Bug moved into the registry.
3. The Studio: render `actionsFor` as a context menu on the same nodes.
4. Kernel requirements for the [§7](#7-gaps-what-has-no-cli-verb-yet) gaps, and for the two mismatches the
   tables show: the unreachable `propose` level, and `identity configure` checking no grant.
