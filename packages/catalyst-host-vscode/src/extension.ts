import type { ChainModel, ChainNode } from "catalyst-core";
import type {
  DirectoryKind,
  KernelVersionInfo,
  RemoteModuleInfo,
  UiModuleManifest,
  WebviewPayload,
} from "catalyst-core";
import {
  catalystCommand,
  DEFAULT_RELEASE_SOURCE_URL,
  describeAction,
  downloadModuleZip,
  fetchRemoteUiModules,
  findDeployments,
  isIgnoredFolder,
  loadLocalSavedModule,
  meetsRequiredKernelVersion,
  optedOut,
  owningDeployment,
  runAction,
  packageUiModule,
  readCatalystPointer,
  readReleaseTags,
  readDeployedKernelVersion,
  REQUIRED_KERNEL_VERSION,
  restoreKernelVersion,
  saveModuleLocally,
  startAgentRun,
  criterionRepoName,
  isCriterionLinked,
  suggestCriterionBranch,
  UiModuleManager,
  VERIFIED_KERNEL_VERSION,
  workingCopyState,
} from "catalyst-core";
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import * as vscode from "vscode";
import { runAgentCall, type AgentCallDeps } from "./agent-runner.js";
import { chatPrompt } from "./copilot-chat.js";
import { SELECT_AGENT_COMMAND } from "./agent-state.js";
import { pickAgentInQuickPick } from "./vscode/select-agent.js";
import { ActiveAgentState } from "./vscode/active-agent.js";
import { InstancesWebview } from "./vscode/instances-webview.js";
import { NodeActions } from "./vscode/node-actions.js";
import { discoverCommandCandidates, pickCommandAndArgs } from "./command-picker.js";
import { openCopilotChat } from "./vscode/open-chat.js";
import { openStudio } from "./vscode/studio-panel.js";
import { VscodeHost } from "./vscode/vscode-host.js";
import {
  CHECK_IAM_ACCOUNT_COMMAND,
  CLOSE_BUG_COMMAND,
  NODE_ACTIONS_COMMAND,
  CLOSE_BUG_DENIED_COMMAND,
  REOPEN_BUG_COMMAND,
  REOPEN_BUG_DENIED_COMMAND,
  SEARCH_INSTANCES_COMMAND,
  IAM_LOGIN_COMMAND,
  IAM_LOGOUT_COMMAND,
  IAM_POWER_COMMANDS,
  IAM_START_PROVIDER_COMMAND,
  IAM_STOP_PROVIDER_COMMAND,
  CONFIGURE_CRITERION_COMMAND,
  DIAGNOSTIC_COLLECTION_NAME,
  IGNORED_FOLDERS_SETTING,
  LOAD_UI_MODULE_COMMAND,
  OPEN_BACKLOG_COMMAND,
  OPEN_JOURNAL_COMMAND,
  OPEN_SETTINGS_COMMAND,
  REFRESH_CHAIN_INSPECTOR_COMMAND,
  SELECT_KERNEL_VERSION_COMMAND,
  OPEN_STUDIO_COMMAND,
  SEND_TO_AGENT_CHAT_COMMAND,
  SET_UP_FOLDER_COMMAND,
  SHOW_DETAIL_COMMAND,
  VIEW_MARKDOWN_COMMAND,
  MOVE_STATUS_COMMAND,
  PUBLISH_COMMAND,
  SWITCH_UI_MODULE_COMMAND,
  TRACK_SETTING,
  VIEW_ID,
  OPEN_DIRECTORY_COMMAND,
  REFRESH_USERS_COMMAND,
  USERS_HIDDEN_CONTEXT,
  USERS_LOGGED_IN_CONTEXT,
  USERS_SERVICE_CONTEXT,
  USERS_VIEW_ID,
} from "./constants.js";
import type { DeploymentTarget, RegisteredDeployment } from "./vscode/deployments.js";
import { journalByCorpus, setupDeployment } from "./vscode/deployments.js";
import { buildNodeDetail, buildReferenceTable, markdownOf, readyToClose, referencesForNode } from "catalyst-app-model";
import { groupDocument, roleDocument, userDocument } from "./directory.js";
import { ChainInspectorProvider, type InspectorTreeItem } from "./vscode/inspector.js";
import { readSingleUser } from "./instances-visibility.js";
import { buildSearchItems, NO_DEPLOYMENT, NOT_LOGGED_IN, SEARCH_OPTIONS, searchSelection } from "./instance-search.js";
import {
  type BugMove,
  bugStatusCommands,
  bugTransition,
  refusalReason,
  singleUserPermission,
  statusPermission,
} from "./bug-status.js";
import { UsersProvider } from "./vscode/users-view.js";
import {
  httpProbe,
  PROBE_INTERVAL_MS,
  providerIssuer,
  serviceState,
  startProvider,
  stopProvider,
  type RunCatalyst,
  type RunOutcome,
  type ServiceRun,
  type ServiceState,
} from "./provider-service.js";
import type { PendingSync } from "./vscode/onboarding.js";
import { installOfferHidden, offerToInstall, pendingSyncFor } from "./vscode/onboarding.js";
import { syncOfferMessage, upgradeArguments, upgradeOffersFor } from "./sync-offer.js";
import {
  type Answer,
  LEGACY_IAM_PASSWORD_SECRET,
  type LoginState,
  logout,
  passwordLogin,
  personWhoami,
  readIamSettings,
  systemWhoami,
} from "./iam.js";
import { PANEL_GROUPING_SETTING, readGrouping, targetColumn, type OpenDetailPanel } from "./panel-groups.js";
import {
  CONVERT_COMMAND,
  devcontainerMount,
  environmentLabel,
  oldLayoutAdvice,
  unreachableAdvice,
  type UnreachableAdvice,
} from "./remote.js";
import { renderWebviewHtml } from "./vscode/webview-html.js";
import {
  panelKeysFor,
  parseDirectoryMessage,
  parseMarkdownMessage,
  parsePanelActionMessage,
  parseWebviewMessage,
} from "./webview-protocol.js";
import { MARKDOWN_SCHEME } from "./markdown-view.js";
import { MarkdownProvider } from "./vscode/markdown-provider.js";
import { RotationSettingsSync } from "./vscode/rotation-settings.js";

export function activate(context: vscode.ExtensionContext): void {
  const host = new VscodeHost(context);
  const uiModuleManager = new UiModuleManager();
  let inMemoryKernelVersion: string | null = null;
  const storagePath = context.globalStorageUri.fsPath;

  const provider = new ChainInspectorProvider(context.extensionUri);
  // View Markdown's read-only tabs (REQ-000135-UVqkd7cL), served from the models the tree already loaded.
  const markdownProvider = new MarkdownProvider((corpusRoot) => provider.getModel(corpusRoot));
  context.subscriptions.push(
    markdownProvider,
    vscode.workspace.registerTextDocumentContentProvider(MARKDOWN_SCHEME, markdownProvider),
  );

  // One Instances view, every deployment a top-level entry of it (REQ-000068-UVqkd7cL), drawn by the extension in a
  // webview from this provider's tree, with catalyst's own context menu (REQ-000125-UVqkd7cL): `instancesView`, made
  // below once Catalyst's actions are.
  context.subscriptions.push(provider);

  // The Users panel (vscode-IAM-000003-UVqkd7cL): users, roles and groups from catalyst-users, never in an
  // entity tree; read when shown or refreshed.
  const iamSettings = () => {
    const config = vscode.workspace.getConfiguration("catalyst");
    return readIamSettings((key) => config.get(key));
  };
  const usersProvider = new UsersProvider(iamSettings);
  const usersView = vscode.window.createTreeView(USERS_VIEW_ID, { treeDataProvider: usersProvider });
  // Who is logged in to catalyst-users (REQ-000075-UVqkd7cL): the context key USERS_LOGGED_IN_CONTEXT shows the
  // panel's log-out button while someone is, its log-in button otherwise (catalyst-users failing included).
  let loggedIn: LoginState;
  let lastUsername = "";
  let loginStateReads = 0;
  /** Closes the detail panels of what may no longer be shown; set once the panels exist, below. */
  let closeHiddenPanels = (): void => undefined;
  const showLoginState = (who: LoginState): void => {
    loggedIn = who;
    if (who) lastUsername = who.username;
    void vscode.commands.executeCommand("setContext", USERS_LOGGED_IN_CONTEXT, who !== undefined);
    // The Instances view shows only what the logged-in person can see: with no one, no multi-user project, and none
    // of its documents stays open (BUG-000049-UhmQ897l).
    provider.setLoggedIn(who !== undefined);
    closeHiddenPanels();
    // Who signs may have changed: what they may do in each deployment is read again (REQ-000077-UVqkd7cL).
    refreshStatusPermissions();
    nodeActions.forget();
  };
  /**
   * What the effective signer may do in each deployment — or in one — as catalyst says (`catalyst identity whoami
   * --json` from its project root, decision D5): a bug's Close and Reopen are greyed out where catalyst would
   * refuse `/status`. The latest read of a deployment wins.
   */
  const permissionReads = new Map<string, number>();
  function refreshStatusPermissions(only?: string): void {
    for (const corpusRoot of only ? [only] : [...deploymentTargets.keys()]) {
      const projectRoot = deploymentTargets.get(corpusRoot)?.path;
      if (!projectRoot) continue;
      const read = (permissionReads.get(corpusRoot) ?? 0) + 1;
      permissionReads.set(corpusRoot, read);
      void runAction(projectRoot, ["identity", "whoami", "--json"]).then((whoami) => {
        if (permissionReads.get(corpusRoot) !== read) return;
        const permission = statusPermission(whoami, readCatalystPointer(projectRoot)?.role_check);
        const person = provider.singleUser(corpusRoot);
        provider.setStatusPermission(corpusRoot, person ? singleUserPermission(permission, person) : permission);
      });
    }
  }
  /** Hide the Users panel while every open project is single-user: none has catalyst-users (BUG-000088-UVqkd7cL). */
  const showUsersPanel = (): void => {
    void vscode.commands.executeCommand("setContext", USERS_HIDDEN_CONTEXT, !provider.showsUsers);
  };
  /** Read whether a deployment is single-user, when it opens and when its identity pointer changes. */
  const readMode = (corpusRoot: string): void => {
    provider.setSingleUser(corpusRoot, readSingleUser(corpusRoot));
    showUsersPanel();
    closeHiddenPanels();
  };
  /** Ask catalyst-users who is logged in and show it; the latest read wins. Never rejects. */
  const readLoginState = async (): Promise<LoginState> => {
    const read = ++loginStateReads;
    const answer = await personWhoami(iamSettings());
    if (read === loginStateReads) showLoginState(answer.value);
    return answer.value;
  };
  void readLoginState();
  // catalyst-users' state, shown by the Users panel's power switch (vscode-IAM-000004-UVqkd7cL, REQ-000138-UVqkd7cL):
  // its realm asked over HTTP when the extension starts, every 30 s, after a start or stop and on refresh, plus what
  // the extension itself runs (a start or a stop) and whether the last one failed. Nothing is read from catalyst-users
  // for this, so the panel itself is still read only when shown or refreshed.
  let issuer: string | undefined;
  let answers: boolean | undefined;
  let serviceRun: ServiceRun;
  let lastRunFailed = false;
  let shownState: ServiceState | undefined;
  /** Show the switch for the current state (the context key USERS_SERVICE_CONTEXT), when it changed. */
  const showServiceState = (): void => {
    const state = serviceState(answers, serviceRun, lastRunFailed);
    if (state === shownState) return;
    shownState = state;
    void vscode.commands.executeCommand("setContext", USERS_SERVICE_CONTEXT, state);
  };
  /** The first open folder that is a catalyst project: where `catalyst identity status` names the provider. */
  const firstProjectRoot = (): string | undefined =>
    (vscode.workspace.workspaceFolders ?? [])
      .map((folder) => folder.uri.fsPath)
      .find((root) => existsSync(join(root, "catalyst.toml")));
  const checkProvider = async (rereadIssuer = false): Promise<void> => {
    if (issuer === undefined || rereadIssuer) {
      const root = firstProjectRoot();
      issuer = await providerIssuer(root ? (args) => runAction(root, args) : undefined);
    }
    answers = await httpProbe(issuer);
    if (answers) lastRunFailed = false; // a realm that answers is not failing, whoever started it
    showServiceState();
  };
  showServiceState();
  void checkProvider();
  const providerTimer = setInterval(() => {
    void checkProvider();
  }, PROBE_INTERVAL_MS);
  context.subscriptions.push(
    usersView,
    new vscode.Disposable(() => {
      clearInterval(providerTimer);
    }),
    vscode.commands.registerCommand(REFRESH_USERS_COMMAND, () => {
      usersProvider.refresh();
      void readLoginState();
      void checkProvider(true);
    }),
  );
  /**
   * Run a start or a stop of catalyst-users through catalyst (`catalyst identity start|stop`, which logs it), from the
   * home directory so the newest catalyst runs it (it needs no project), the switch grey meanwhile. The folder is
   * asked for only when catalyst has no catalyst-users checkout logged. Nobody types a command unless it fails.
   */
  const runService = async (
    verb: "start" | "stop",
    action: (run: RunCatalyst, folder?: string) => Promise<RunOutcome>,
  ): Promise<void> => {
    if (serviceRun) {
      void vscode.window.showInformationMessage(`Catalyst: catalyst-users is already ${serviceRun}.`);
      return;
    }
    serviceRun = verb === "start" ? "starting" : "stopping";
    showServiceState();
    try {
      const run = (args: string[]) => runAction(homedir(), args);
      let folder: string | undefined;
      for (;;) {
        const outcome = await vscode.window.withProgress(
          {
            location: vscode.ProgressLocation.Notification,
            title: `Catalyst: ${verb === "start" ? "starting" : "stopping"} catalyst-users…`,
          },
          () => action(run, folder),
        );
        if (outcome.kind === "needsFolder") {
          const picked = await vscode.window.showOpenDialog({
            title: "Your catalyst-users checkout (the folder with its compose.yaml)",
            openLabel: `${verb === "start" ? "Start" : "Stop"} catalyst-users from here`,
            canSelectFiles: false,
            canSelectFolders: true,
            canSelectMany: false,
          });
          if (!picked?.[0]) return; // cancelled: nothing ran, nothing failed
          folder = picked[0].fsPath;
          continue;
        }
        lastRunFailed = outcome.kind !== "done";
        if (outcome.kind === "done") void vscode.window.showInformationMessage(`Catalyst: ${outcome.message}`);
        else void vscode.window.showWarningMessage(`Catalyst: ${outcome.message}.`);
        return;
      }
    } finally {
      serviceRun = undefined;
      await checkProvider();
      usersProvider.refresh();
      void readLoginState();
    }
  };
  const startService = () => runService("start", startProvider);
  /** Ask whether to stop catalyst-users (a modal dialog), and stop it on yes. */
  const stopService = async (): Promise<void> => {
    const stop = "Stop";
    const answer = await vscode.window.showWarningMessage(
      "Stop catalyst-users?",
      {
        modal: true,
        detail:
          "Nobody can log in or read the Users panel until it is started again. " +
          "catalyst runs `catalyst identity stop` (docker compose stop) and logs it.",
      },
      stop,
    );
    if (answer === stop) await runService("stop", stopProvider);
  };
  context.subscriptions.push(
    vscode.commands.registerCommand(IAM_START_PROVIDER_COMMAND, startService),
    vscode.commands.registerCommand(IAM_STOP_PROVIDER_COMMAND, stopService),
    vscode.commands.registerCommand(IAM_POWER_COMMANDS.off, startService),
    vscode.commands.registerCommand(IAM_POWER_COMMANDS.failed, startService),
    vscode.commands.registerCommand(IAM_POWER_COMMANDS.running, stopService),
    // The grey switch is never enabled (package.json); registered so it is a known command all the same.
    vscode.commands.registerCommand(IAM_POWER_COMMANDS.starting, () => undefined),
    vscode.commands.registerCommand(IAM_POWER_COMMANDS.stopping, () => undefined),
  );
  /** Select a user, role or group in the Users panel, while it is visible, never moving focus. */
  async function revealDirectory(kind: DirectoryKind, name: string): Promise<void> {
    if (!vscode.workspace.getConfiguration("catalyst").get<boolean>(TRACK_SETTING, true)) return;
    if (!usersView.visible) return;
    const element = await usersProvider.find(kind, name);
    if (element) await usersView.reveal(element, { select: true, focus: false, expand: false });
  }
  /** Select a node under its deployment — only while the view is visible, never moving focus. */
  function revealNode(corpusRoot: string, nodeId: string): void {
    if (!vscode.workspace.getConfiguration("catalyst").get<boolean>(TRACK_SETTING, true)) return;
    if (!instancesView.visible) return;
    const element = provider.findNode(corpusRoot, nodeId);
    if (element) instancesView.reveal(element, false);
  }

  // Catalyst: Search Items (REQ-000076-UVqkd7cL): every item the tree holds, its status beside its name; the one
  // chosen is selected and focused in the tree, then opened as a click on its node opens it.
  context.subscriptions.push(
    vscode.commands.registerCommand(SEARCH_INSTANCES_COMMAND, async () => {
      if (!provider.showsInstances) {
        void vscode.window.showInformationMessage(NOT_LOGGED_IN);
        return;
      }
      const items = buildSearchItems(provider.entityNodes());
      if (provider.getCorpusRoots().length === 0) {
        void vscode.window.showInformationMessage(NO_DEPLOYMENT);
        return;
      }
      const picked = await vscode.window.showQuickPick(items, { ...SEARCH_OPTIONS });
      if (!picked) return;
      const plan = searchSelection(picked);
      const element = provider.findNode(plan.reveal.corpusRoot, plan.reveal.id);
      if (element) instancesView.reveal(element, plan.revealOptions.focus);
      await vscode.commands.executeCommand(plan.open.command, ...plan.open.args);
    }),
  );

  const diagnostics = vscode.languages.createDiagnosticCollection(DIAGNOSTIC_COLLECTION_NAME);
  context.subscriptions.push(diagnostics);

  const codeLensChangeEmitter = new vscode.EventEmitter<void>();
  context.subscriptions.push(codeLensChangeEmitter);

  const registeredDeployments = new Map<string, RegisteredDeployment>();

  const agentBridgeOutputChannel = vscode.window.createOutputChannel("Catalyst");
  // The Rotation settings (vscode-INSPECTOR-000005-UVqkd7cL, REQ-000144-UVqkd7cL): catalyst's machine-wide log and
  // journal rotation, shown in VS Code's settings and written through `catalyst settings`.
  context.subscriptions.push(
    new RotationSettingsSync((line) => {
      agentBridgeOutputChannel.appendLine(line);
    }),
  );
  // The window's one active agent (REQ-000139-UVqkd7cL, vscode-AGENT-000002-UVqkd7cL): every agent command below
  // takes its agent from here, so the agent the title shows is the one that runs.
  // Every deployment of a workspace folder, nested ones included, by the kernel's scope rule (REQ-000015-UVqkd7cL):
  // folder -> its corpus roots, and each corpus root's project directory and display name. Declared before the active
  // agent, which reads them (BUG-000054-UVqkd7cL).
  const folderDeployments = new Map<string, string[]>();
  const deploymentTargets = new Map<string, DeploymentTarget>();
  // The deployments it follows: those loaded in the tree, in its order, then those resolved but not loaded yet — the
  // upgrade is offered as soon as one is resolved, and must name its agent from the start (BUG-000054-UVqkd7cL).
  const activeAgent = new ActiveAgentState(() => {
    const loaded = provider.getCorpusRoots().map((corpusRoot) => provider.getProjectRoot(corpusRoot) ?? corpusRoot);
    const resolved = [...deploymentTargets.values()].map((target) => target.path);
    return [...new Set([...loaded, ...resolved])];
  });
  context.subscriptions.push(activeAgent);
  // Every agent call runs with the active agent: headless, `catalyst agent run` (REQ-000141-UVqkd7cL), but Copilot's,
  // which go to VS Code's Copilot Chat — never a migration (REQ-000145-UVqkd7cL).
  const agentCalls: AgentCallDeps = {
    agent: (command) => activeAgent.require(command),
    route: (agent, command) => activeAgent.route(agent, command),
    chat: (project, command, args) => openCopilotChat(chatPrompt(catalystCommand(), project, command, args)),
    trusted: () => vscode.workspace.isTrusted,
    start: (project, command, args, onEvent, agent) =>
      startAgentRun(project, command, args, onEvent, catalystCommand(), agent),
    progress: (title, work) =>
      Promise.resolve(
        vscode.window.withProgress(
          { location: vscode.ProgressLocation.Notification, title, cancellable: true },
          (_progress, token) =>
            work((cancel) => {
              token.onCancellationRequested(cancel);
            }),
        ),
      ),
    log: (line) => {
      agentBridgeOutputChannel.appendLine(line);
    },
    notify: (level, message) => {
      if (level === "error") {
        void vscode.window.showErrorMessage(message, "Show Output").then((c) => {
          if (c) agentBridgeOutputChannel.show(true);
        });
      } else void vscode.window.showInformationMessage(message);
    },
  };
  context.subscriptions.push(
    vscode.commands.registerCommand(SELECT_AGENT_COMMAND, () => pickAgentInQuickPick(activeAgent)),
  );
  const nodeActions = new NodeActions({
    getModel: (corpusRoot) => provider.getModel(corpusRoot),
    getProjectRoot: (corpusRoot) => provider.getProjectRoot(corpusRoot),
    roleCheck: (projectRoot) => readCatalystPointer(projectRoot)?.role_check,
    run: (projectRoot, args) => runAction(projectRoot, args),
    showDetail: (corpusRoot, id) => void vscode.commands.executeCommand(SHOW_DETAIL_COMMAND, corpusRoot, id),
    viewMarkdown: (corpusRoot, id) => void vscode.commands.executeCommand(VIEW_MARKDOWN_COMMAND, corpusRoot, id),
    runAgent: async (projectRoot, command, args) => {
      await runAgentCall(agentCalls, projectRoot, command, args);
    },
    refresh: (corpusRoot) => {
      registeredDeployments.get(corpusRoot)?.handle.refresh();
      refreshStatusPermissions(corpusRoot);
    },
    log: (line) => {
      agentBridgeOutputChannel.appendLine(line);
    },
  });
  const instancesView = new InstancesWebview(provider, nodeActions, context.extensionUri, IAM_LOGIN_COMMAND, {
    pickAgent: (agent) => activeAgent.setPick(agent),
    upgrade: (choices) => runUpgrades(choices),
    dismissUpgrade: async (offers, forever) => {
      if (!forever) return;
      for (const offer of offers) {
        const dismissKey = upgradeDismissKeys.get(offer.key);
        if (dismissKey) await context.workspaceState.update(dismissKey, true);
      }
    },
  });
  // Until the Instances view is first drawn, the Users view (created at activation) carries the Catalyst icon's
  // badge, so it shows before the side bar was ever opened (vscode-INSPECTOR-000006-UVqkd7cL).
  instancesView.setBadgeStandIn(usersView);
  // The title shows the active agent; it is sent again only when it, or what can be picked, changes.
  let shownAgent = "";
  const showAgent = (): void => {
    const state = { active: activeAgent.name(), choices: activeAgent.choices() };
    const key = JSON.stringify(state);
    if (key === shownAgent) return;
    shownAgent = key;
    instancesView.showAgent(state);
  };
  context.subscriptions.push(
    activeAgent.onDidChange(showAgent),
    provider.onDidChangeTreeData(() => {
      showAgent();
    }),
    vscode.extensions.onDidChange(showAgent),
  );
  showAgent();
  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider(VIEW_ID, instancesView, {
      webviewOptions: { retainContextWhenHidden: true },
    }),
    // A hidden view turns no hourglass (REQ-000121-UVqkd7cL).
    instancesView.onDidChangeVisibility((visible) => {
      provider.setVisible(visible);
    }),
  );
  context.subscriptions.push(agentBridgeOutputChannel);

  const ignoredFoldersFor = (folder: vscode.WorkspaceFolder): string[] =>
    vscode.workspace.getConfiguration("catalyst", folder.uri).get<string[]>(IGNORED_FOLDERS_SETTING, []);

  // A deployment whose working copy is not reachable here (a remote
  // environment without the installing machine's agent-owned space) is
  // reported once, with the fix that fits (REQ-000016-UVqkd7cL).
  const reportedUnreachable = new Set<string>();
  function reportUnreachable(
    name: string,
    projectRoot: string,
    target: string | undefined,
    advice: UnreachableAdvice = unreachableAdvice(name, target, vscode.env.remoteName),
  ): void {
    if (reportedUnreachable.has(projectRoot)) return;
    reportedUnreachable.add(projectRoot);
    const labels: Record<string, string> = {
      "copy-mount": "Copy devcontainer mount",
      share: "Share with /share create",
      open: "Run catalyst open",
      "copy-convert": "Copy command",
    };
    void vscode.window
      .showWarningMessage(advice.message, ...advice.actions.map((a) => labels[a]))
      .then(async (choice) => {
        if (choice === labels["copy-mount"] && target) {
          await vscode.env.clipboard.writeText(devcontainerMount(target));
          void vscode.window.showInformationMessage(
            "Copied a devcontainer.json mounts entry: add it, then rebuild the container.",
          );
        } else if (choice === labels["copy-convert"]) {
          await vscode.env.clipboard.writeText(CONVERT_COMMAND);
          // Short: with no button, VS Code shows only one line of it.
          void vscode.window.showInformationMessage(`Copied. Run it in "${name}", then reload the window.`);
        } else if (choice === labels.open) {
          // The kernel readies the criterion (law L5): this never clones one itself (REQ-000074-UVqkd7cL).
          const result = await vscode.window.withProgress(
            { location: vscode.ProgressLocation.Notification, title: `Catalyst: catalyst open in "${name}"…` },
            () => runAction(projectRoot, ["open"]),
          );
          agentBridgeOutputChannel.appendLine([result.output, result.error].filter(Boolean).join("\n"));
          reportedUnreachable.delete(projectRoot);
          if (!result.ok) {
            void vscode.window.showWarningMessage(
              `catalyst open did not ready "${name}": ${result.error || result.output || "see the Catalyst output"}`,
            );
            return;
          }
          const folder = vscode.workspace.getWorkspaceFolder(vscode.Uri.file(projectRoot));
          if (folder) {
            teardownFolder(folder);
            resolveFolder(folder);
          }
        } else if (choice === labels.share) {
          await runAgentCall(agentCalls, projectRoot, "share", "create");
        }
      });
  }

  // The upgrade offers of every instance resolved together share one
  // modal of the Instances view, each offered once per session —
  // re-resolving the folders never asks again (REQ-000069-UVqkd7cL,
  // REQ-000139-UVqkd7cL). The release tags are read once per session.
  const offeredSync = new Set<string>();
  const upgradeDismissKeys = new Map<string, string>();
  let pendingSyncs: PendingSync[] = [];
  let releaseTags: Promise<{ versions: string[]; tagsRead: boolean }> | undefined;
  const readReleases = (): Promise<{ versions: string[]; tagsRead: boolean }> => {
    releaseTags ??= readReleaseTags(
      vscode.workspace.getConfiguration("catalyst").get<string>("releaseSourceUrl", "") || DEFAULT_RELEASE_SOURCE_URL,
    ).then((read) => {
      if (read.ok) return { versions: read.versions, tagsRead: read.versions.length > 0 };
      agentBridgeOutputChannel.appendLine(`catalyst's release tags could not be read: ${read.reason}`);
      return { versions: [], tagsRead: false };
    });
    return releaseTags;
  };
  async function offerUpgrades(offers: PendingSync[]): Promise<void> {
    const { versions, tagsRead } = await readReleases();
    const upgrades = upgradeOffersFor(offers, versions);
    if (upgrades.length === 0) return;
    for (const offer of offers) upgradeDismissKeys.set(offer.path, offer.dismissKey);
    // The modal names the agent that will run the upgrade: offered only once the agents here are read, and with the
    // agent worked out now, the deployments resolved — never a "no agent" sent before either (BUG-000054-UVqkd7cL).
    await activeAgent.ready();
    showAgent();
    agentBridgeOutputChannel.appendLine(syncOfferMessage(offers, REQUIRED_KERNEL_VERSION));
    instancesView.offerUpgrade({ offers: upgrades, required: REQUIRED_KERNEL_VERSION, tagsRead });
    // The modal is drawn by the Instances view: bring it into sight.
    if (!instancesView.visible) void vscode.commands.executeCommand(`${VIEW_ID}.focus`);
  }
  /**
   * Upgrade pressed: `/sync-framework <version> --confirmed` in each deployment's root, run headless by the active agent's command
   * line (`catalyst agent run`), never in a VS Code chat (REQ-000141-UVqkd7cL); a failed one stops the rest.
   */
  async function runUpgrades(choices: { key: string; version: string }[]): Promise<void> {
    for (const choice of choices) {
      const end = await runAgentCall(agentCalls, choice.key, "sync-framework", upgradeArguments(choice.version));
      if (!end?.ok) return;
    }
  }
  function queueSyncOffer(target: DeploymentTarget, corpusRoot: string): void {
    const offer = pendingSyncFor(context, target, corpusRoot);
    if (!offer || offeredSync.has(offer.dismissKey)) return;
    offeredSync.add(offer.dismissKey);
    if (pendingSyncs.length === 0) {
      setTimeout(() => {
        const offers = pendingSyncs;
        pendingSyncs = [];
        void offerUpgrades(offers);
      }, 0);
    }
    pendingSyncs.push(offer);
  }

  function resolveFolder(folder: vscode.WorkspaceFolder): void {
    // Virtual and other non-file folders have no file system to read.
    if (folder.uri.scheme !== "file") return;
    const ignored = ignoredFoldersFor(folder);
    const found = findDeployments(folder.uri.fsPath, folder.name, { ignored });
    const roots: string[] = [];
    folderDeployments.set(folder.uri.toString(), roots);
    if (found.length === 0) {
      const leftOut = optedOut(folder.uri.fsPath) || isIgnoredFolder(folder.uri.fsPath, ignored, folder.uri.fsPath);
      // Untrusted, catalyst only reads: no install offer (Workspace Trust).
      // The offer is an entry of the Instances view, never a
      // notification (REQ-000069-UVqkd7cL). No automatic module download
      // here (B-06): fetching remote UI modules is only ever started by
      // the user ("Switch Process UI Module").
      const offered = !leftOut && vscode.workspace.isTrusted && !installOfferHidden(context, folder);
      provider.setUnsetFolder(folder.uri.toString(), offered ? folder.name : undefined);
      return;
    }
    provider.setUnsetFolder(folder.uri.toString(), undefined);
    for (const deployment of found) {
      const wc = workingCopyState(deployment.projectRoot);
      if (wc.state !== "reachable") {
        reportUnreachable(
          deployment.name,
          deployment.projectRoot,
          wc.state === "dangling" ? wc.target : undefined,
          wc.state === "old-layout" ? oldLayoutAdvice(deployment.name) : undefined,
        );
        continue;
      }
      const corpusRoot = wc.path;
      roots.push(corpusRoot);
      if (registeredDeployments.has(corpusRoot)) continue;
      const target = { name: deployment.name, path: deployment.projectRoot };
      deploymentTargets.set(corpusRoot, target);
      readMode(corpusRoot);
      // `catalyst identity single` or `multi` changes the mode while the project is open
      const pointer = vscode.workspace.createFileSystemWatcher(
        new vscode.RelativePattern(vscode.Uri.file(join(corpusRoot, "IAM")), "identity.json"),
      );
      const modeChanged = (): void => {
        readMode(corpusRoot);
        refreshStatusPermissions(corpusRoot);
        nodeActions.forget();
      };
      pointer.onDidChange(modeChanged);
      pointer.onDidCreate(modeChanged);
      pointer.onDidDelete(modeChanged);
      modeWatchers.set(corpusRoot, pointer);
      registeredDeployments.set(
        corpusRoot,
        setupDeployment(
          target,
          corpusRoot,
          provider,
          diagnostics,
          codeLensChangeEmitter,
          (root) => {
            refreshDetailPanelsFor(root);
          },
          (message) => {
            agentBridgeOutputChannel.appendLine(message);
          },
        ),
      );
      refreshStatusPermissions(corpusRoot);
      if (vscode.workspace.isTrusted) {
        queueSyncOffer(target, corpusRoot);
      }
    }
    updateStatusBar();
  }

  /** Each open deployment's watcher of its `IAM/identity.json`: the mode. */
  const modeWatchers = new Map<string, vscode.FileSystemWatcher>();
  context.subscriptions.push({
    dispose: () => {
      for (const watcher of modeWatchers.values()) watcher.dispose();
    },
  });

  function teardownDeployment(corpusRoot: string): void {
    const registered = registeredDeployments.get(corpusRoot);
    if (!registered) return;
    for (const file of registered.ownedDiagnosticFiles) {
      diagnostics.delete(vscode.Uri.file(file));
    }
    void registered.handle.close();
    for (const disposable of registered.disposables) disposable.dispose();
    registeredDeployments.delete(corpusRoot);
    deploymentTargets.delete(corpusRoot);
    modeWatchers.get(corpusRoot)?.dispose();
    modeWatchers.delete(corpusRoot);
    provider.removeDeployment(corpusRoot);
    showUsersPanel();
  }

  function teardownFolder(folder: vscode.WorkspaceFolder): void {
    for (const corpusRoot of folderDeployments.get(folder.uri.toString()) ?? []) {
      teardownDeployment(corpusRoot);
    }
    folderDeployments.delete(folder.uri.toString());
    provider.setUnsetFolder(folder.uri.toString(), undefined);
    updateStatusBar();
  }

  function reresolveAll(): void {
    for (const folder of vscode.workspace.workspaceFolders ?? []) {
      teardownFolder(folder);
      resolveFolder(folder);
    }
  }

  // The deployment owning the active editor's file, if any.
  const statusBar = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 50);
  context.subscriptions.push(statusBar);
  function updateStatusBar(): void {
    const file = vscode.window.activeTextEditor?.document.uri;
    const roots = [...deploymentTargets.values()].map((t) => t.path);
    const owner = file?.scheme === "file" ? owningDeployment(roots, file.fsPath) : null;
    const entry = owner ? [...deploymentTargets.entries()].find(([, t]) => t.path === owner) : undefined;
    if (!entry) {
      statusBar.hide();
      return;
    }
    const [corpusRoot, target] = entry;
    const version = readDeployedKernelVersion(corpusRoot);
    statusBar.text = `$(beaker) ${target.name}`;
    const where = environmentLabel(vscode.env.remoteName);
    statusBar.tooltip = `catalyst deployment "${target.name}"${version ? ` — kernel ${version}` : ""}${where ? `, in ${where}` : ""}. Click for its backlog.`;
    statusBar.command = {
      title: "Open backlog",
      command: OPEN_BACKLOG_COMMAND,
      arguments: [corpusRoot],
    };
    statusBar.show();
  }
  context.subscriptions.push(
    vscode.window.onDidChangeActiveTextEditor(() => {
      updateStatusBar();
    }),
    vscode.workspace.onDidChangeConfiguration((event) => {
      if (event.affectsConfiguration(`catalyst.${IGNORED_FOLDERS_SETTING}`)) {
        reresolveAll();
      }
    }),
    // Trust granted: the offers and agent commands an untrusted
    // workspace held back become available.
    vscode.workspace.onDidGrantWorkspaceTrust(() => {
      reresolveAll();
    }),
  );

  for (const folder of vscode.workspace.workspaceFolders ?? []) {
    resolveFolder(folder);
  }

  // Restore the saved UI module only once deployments are resolved, and
  // against an actual kernel version — the first deployment's version.txt,
  // else the floor — never the required range string (B-07).
  const localRes = loadLocalSavedModule(
    storagePath,
    uiModuleManager,
    restoreKernelVersion([...deploymentTargets.keys()].map((root) => readDeployedKernelVersion(root))),
  );
  if (localRes?.success) {
    // Reported, not notified (REQ-000069-UVqkd7cL).
    agentBridgeOutputChannel.appendLine(
      `Automatically activated saved local UI module "${localRes.module.manifest.name}" (v${localRes.module.manifest.version}).`,
    );
  } else if (localRes) {
    agentBridgeOutputChannel.appendLine(`Saved UI module not restored: ${localRes.error}`);
  }

  context.subscriptions.push(
    vscode.workspace.onDidChangeWorkspaceFolders((event) => {
      for (const folder of event.added) resolveFolder(folder);
      for (const folder of event.removed) teardownFolder(folder);
    }),
  );

  context.subscriptions.push({
    dispose: () => {
      for (const registered of registeredDeployments.values()) {
        void registered.handle.close();
        for (const disposable of registered.disposables) disposable.dispose();
      }
    },
  });

  context.subscriptions.push(
    vscode.commands.registerCommand(OPEN_STUDIO_COMMAND, async () => {
      const projects = provider.getCorpusRoots().map((corpusRoot) => ({
        label: provider.getFolderName(corpusRoot) ?? corpusRoot,
        projectRoot: provider.getProjectRoot(corpusRoot) ?? corpusRoot,
      }));
      if (projects.length === 0) {
        void host.notify("info", "No catalyst project is open.");
        return;
      }
      const project =
        projects.length === 1 ? projects[0] : await host.pick(projects, { placeHolder: "Which project?" });
      if (!project) return;
      await openStudio(
        context,
        project.projectRoot,
        project.label,
        (message) => {
          agentBridgeOutputChannel.appendLine(message);
        },
        () => activeAgent.name(),
        (agent, command) => activeAgent.route(agent, command),
      );
    }),
  );

  context.subscriptions.push(
    vscode.commands.registerCommand(SEND_TO_AGENT_CHAT_COMMAND, async () => {
      const picked = await pickCommandAndArgs(host, discoverCommandCandidates(host));
      if (!picked) return;

      // The active agent, never another (vscode-AGENT-000002-UVqkd7cL, REQ-000141-UVqkd7cL, REQ-000145-UVqkd7cL).
      await runAgentCall(agentCalls, picked.folder.path, picked.cmd.name, picked.args);
    }),
  );

  context.subscriptions.push(
    vscode.commands.registerCommand(CONFIGURE_CRITERION_COMMAND, async () => {
      const corpusRoots = provider.getCorpusRoots();
      if (corpusRoots.length === 0) {
        void vscode.window.showErrorMessage("No catalyst deployment is open in this workspace.");
        return;
      }

      let corpusRoot = corpusRoots[0];
      if (corpusRoots.length > 1) {
        const picked = await vscode.window.showQuickPick(
          corpusRoots.map((root) => ({
            label: provider.getFolderName(root) ?? root,
            root,
          })),
          { placeHolder: "Which deployment?" },
        );
        if (!picked) return;
        corpusRoot = picked.root;
      }

      const projectRoot = provider.getProjectRoot(corpusRoot);
      if (!projectRoot) return;

      // Gathers the repository's URL, then dispatches the real /share
      // command — this never mutates catalyst.toml or runs git itself; the
      // agent running /share create owns that, including the preview and the
      // user's assent before anything is published (Rules-of-Rules §13). This
      // UI only ever drives "create" — "join" (catalyst open) is the path for
      // a machine without the criterion, which doesn't apply to a deployment
      // already resolved here.
      const pointer = readCatalystPointer(projectRoot);
      const linked = isCriterionLinked(pointer);
      const statusText = linked
        ? `Currently linked to ${pointer?.catalyst_repo_url} (pushing to ${pointer?.criterion_branch ?? "an unrecorded branch"}).`
        : "Not yet linked to a criterion repo.";

      const name = await vscode.window.showInputBox({
        title: "Set Criterion Repo",
        prompt: `${statusText} Repository name`,
        value: criterionRepoName(pointer),
        placeHolder: `${provider.getFolderName(corpusRoot) ?? "project"}-criterion`,
      });
      if (!name) return;

      const gitInfo = await vscode.window.showInputBox({
        title: "Set Criterion Repo",
        prompt: "Git URL or location for this repo",
        value: pointer?.catalyst_repo_url ?? "",
        placeHolder: "git@github.com:you/repo.git",
      });
      if (!gitInfo) return;

      if (!linked) {
        const suggested = pointer?.created_by ? suggestCriterionBranch(pointer.created_by) : undefined;
        if (suggested) {
          void vscode.window.showInformationMessage(
            `The agent will ask which branch to push to — the suggested default is "${suggested}"; choosing "criterion" itself is also valid (single-maintainer mode).`,
          );
        }
      }

      await runAgentCall(agentCalls, projectRoot, "share", `create ${gitInfo}`);
    }),
  );

  context.subscriptions.push(
    vscode.commands.registerCommand(REFRESH_CHAIN_INSPECTOR_COMMAND, () => {
      if (registeredDeployments.size === 0) {
        void vscode.window.showInformationMessage("No catalyst deployment is open in this workspace.");
        return;
      }
      // Bypasses the watcher's own debounce for an immediate re-parse —
      // the watcher already catches ordinary file changes on its own;
      // this is for the case it might have missed one (an external tool,
      // a bulk git operation) or the user just wants certainty right now.
      for (const registered of registeredDeployments.values()) {
        registered.handle.refresh();
      }
      refreshStatusPermissions();
      nodeActions.forget();
    }),
  );

  // Catalyst Actions… (vscode-INSPECTOR-000004-UVqkd7cL, REQ-000124-UVqkd7cL): every node's catalyst calls.
  context.subscriptions.push(
    vscode.commands.registerCommand(NODE_ACTIONS_COMMAND, (element: unknown) => nodeActions.open(element)),
  );

  // Close Bug and Reopen Bug (REQ-000077-UVqkd7cL): catalyst's status set, the one verb, through the host's
  // allow-list (owner decision W1): a reason asked, catalyst's preview shown in a modal, run only on the person's
  // yes from the project's root; a refusal is catalyst's reason, and nothing changes. Never --force.
  async function moveBug(move: BugMove, element: unknown): Promise<void> {
    if (!vscode.workspace.isTrusted) {
      void vscode.window.showWarningMessage("Catalyst: trust this workspace to change a bug's status.");
      return;
    }
    const item = element as InspectorTreeItem | undefined;
    if (item?.type !== "node") {
      void vscode.window.showWarningMessage("Catalyst: right-click a bug in the Instances view.");
      return;
    }
    const corpusRoot = item.corpusRoot;
    const model = provider.getModel(corpusRoot);
    // The node as catalyst served it last, not as the menu saw it.
    const node = model?.nodes.get(item.node.id) ?? item.node;
    const type = node.kind === "artifact" || node.kind === "row" ? model?.types?.get(node.typePrefix) : undefined;
    const transition = bugTransition(node, type, move);
    const projectRoot = provider.getProjectRoot(corpusRoot);
    if (transition.problem !== undefined || !type || !projectRoot) {
      void vscode.window.showWarningMessage(`Catalyst: ${transition.problem ?? "the deployment is not open"}.`);
      return;
    }
    const { id, state, verb } = transition.value;
    const reason = await vscode.window.showInputBox({
      title: `${verb}: ${id}`,
      prompt: `Why? Journaled as the reason the bug goes to ${state}.`,
      placeHolder: "Say what the change is for, in a sentence",
      ignoreFocusOut: true,
      validateInput: (value) => (value.trim() ? undefined : "A reason is needed"),
    });
    if (!reason?.trim()) return;
    let commands: ReturnType<typeof bugStatusCommands>;
    try {
      commands = bugStatusCommands(transition.value, type, reason.trim());
    } catch (err) {
      void vscode.window.showWarningMessage(`Catalyst: not done: ${err instanceof Error ? err.message : String(err)}.`);
      return;
    }
    const log = (args: string[], result: { output: string; error: string }) => {
      agentBridgeOutputChannel.appendLine(`$ ${describeAction(args)}`);
      agentBridgeOutputChannel.appendLine([result.output, result.error].filter(Boolean).join("\n"));
    };
    const preview = await vscode.window.withProgress(
      { location: vscode.ProgressLocation.Notification, title: `Catalyst: previewing ${verb.toLowerCase()} ${id}…` },
      () => runAction(projectRoot, commands.preview),
    );
    log(commands.preview, preview);
    if (!preview.ok) {
      void vscode.window.showWarningMessage(`Catalyst refuses to ${move} ${id}: ${refusalReason(preview)}`);
      return;
    }
    const choice = await vscode.window.showWarningMessage(
      `${verb} ${id}?`,
      { modal: true, detail: `${describeAction(commands.run)}\n\n${preview.output}` },
      verb,
    );
    if (choice !== verb) return;
    const result = await vscode.window.withProgress(
      { location: vscode.ProgressLocation.Notification, title: `Catalyst: ${verb.toLowerCase()} ${id}…` },
      () => runAction(projectRoot, commands.run),
    );
    log(commands.run, result);
    if (!result.ok) {
      void vscode.window.showWarningMessage(`Catalyst refuses to ${move} ${id}: ${refusalReason(result)}`);
      return;
    }
    void vscode.window.showInformationMessage(`Catalyst: ${id} is ${state}.`);
    registeredDeployments.get(corpusRoot)?.handle.refresh();
  }
  context.subscriptions.push(
    vscode.commands.registerCommand(CLOSE_BUG_COMMAND, (element: unknown) => moveBug("close", element)),
    vscode.commands.registerCommand(REOPEN_BUG_COMMAND, (element: unknown) => moveBug("reopen", element)),
    // Greyed out in the menu (enablement false); run anyway, say why.
    ...[CLOSE_BUG_DENIED_COMMAND, REOPEN_BUG_DENIED_COMMAND].map((id) =>
      vscode.commands.registerCommand(id, (element: unknown) => {
        const item = element as InspectorTreeItem | undefined;
        const permission = item && "corpusRoot" in item ? provider.getStatusPermission(item.corpusRoot) : undefined;
        void vscode.window.showWarningMessage(
          `Catalyst: ${permission?.state === "denied" ? permission.reason : "not allowed"}.`,
        );
      }),
    ),
  );

  context.subscriptions.push(
    vscode.commands.registerCommand(SET_UP_FOLDER_COMMAND, async (folderUri: string) => {
      const folder = vscode.workspace.workspaceFolders?.find((f) => f.uri.toString() === folderUri);
      if (folder && (await offerToInstall(context, folder, activeAgent))) {
        teardownFolder(folder);
        resolveFolder(folder);
      }
    }),
  );

  context.subscriptions.push(
    vscode.commands.registerCommand(OPEN_SETTINGS_COMMAND, () => {
      void vscode.commands.executeCommand("workbench.action.openSettings", "catalyst");
    }),
  );

  // The local system account (REQ-000064-UVqkd7cL): whoever catalyst-users
  // signs in; the extension runs its command and holds no credential. A
  // password 0.60/0.61 kept in secret storage is no longer used: delete it.
  void context.secrets.delete(LEGACY_IAM_PASSWORD_SECRET);
  context.subscriptions.push(
    vscode.commands.registerCommand(CHECK_IAM_ACCOUNT_COMMAND, async () => {
      const config = vscode.workspace.getConfiguration("catalyst");
      const settings = readIamSettings((key) => config.get(key));
      const answer = await vscode.window.withProgress(
        { location: vscode.ProgressLocation.Notification, title: "Catalyst: signing the IAM system account in…" },
        () => systemWhoami(settings),
      );
      if (answer.problem !== undefined) {
        void vscode.window.showWarningMessage(`IAM system account: ${answer.problem}.`);
        return;
      }
      const who = answer.value;
      const list = (values: string[]) => (values.length ? values.join(", ") : "none");
      void vscode.window.showInformationMessage(
        `IAM system account: ${who.username} at ${who.issuer} (via ${settings.command}); roles ${list(who.roles)}; grants ${list(who.grants)}.`,
      );
    }),
  );

  // A person's login through catalyst-users (vscode-IAM-000002-UVqkd7cL): a username and a password asked here,
  // handed to catalyst-users on standard input; no provider page, nothing kept.
  let loggingIn = false;
  context.subscriptions.push(
    vscode.commands.registerCommand(IAM_LOGIN_COMMAND, async () => {
      if (loggingIn) {
        void vscode.window.showInformationMessage("Catalyst: a catalyst-users login is already running.");
        return;
      }
      const settings = iamSettings();
      const username = await vscode.window.showInputBox({
        title: "Log in to catalyst-users",
        prompt: "Your username",
        value: lastUsername,
        ignoreFocusOut: true,
        validateInput: (value) => (value.trim() ? undefined : "A username is needed"),
      });
      if (!username?.trim()) return;
      const password = await vscode.window.showInputBox({
        title: `Log in to catalyst-users as ${username.trim()}`,
        prompt: "Your password: sent to catalyst-users, which sends it only to the identity provider",
        password: true,
        ignoreFocusOut: true,
      });
      if (!password) return;
      loggingIn = true;
      try {
        const answer = await vscode.window.withProgress(
          { location: vscode.ProgressLocation.Notification, title: `Catalyst: logging ${username.trim()} in…` },
          () => passwordLogin(settings, username.trim(), password),
        );
        if (answer.problem !== undefined) void vscode.window.showWarningMessage(`Catalyst: ${answer.problem}.`);
        else {
          void vscode.window.showInformationMessage(
            `Catalyst: logged in to catalyst-users as ${answer.value.username} (${answer.value.name}).`,
          );
          loginStateReads++;
          showLoginState(answer.value);
          usersProvider.refresh();
        }
      } finally {
        loggingIn = false;
      }
    }),
    // The logout (REQ-000075-UVqkd7cL): asked first, then catalyst-users revokes the session and deletes it.
    vscode.commands.registerCommand(IAM_LOGOUT_COMMAND, async () => {
      if (loggingIn) {
        void vscode.window.showInformationMessage("Catalyst: a catalyst-users login or logout is already running.");
        return;
      }
      const who = loggedIn ?? (await readLoginState());
      if (!who) {
        void vscode.window.showInformationMessage("Catalyst: no one is logged in to catalyst-users.");
        return;
      }
      const choice = await vscode.window.showWarningMessage(
        `Log out of catalyst-users as ${who.username}?`,
        { modal: true },
        "Log Out",
      );
      if (choice !== "Log Out") return;
      loggingIn = true;
      try {
        const settings = iamSettings();
        const answer = await vscode.window.withProgress(
          { location: vscode.ProgressLocation.Notification, title: `Catalyst: logging ${who.username} out…` },
          () => logout(settings),
        );
        if (answer.problem !== undefined) {
          void vscode.window.showWarningMessage(`Catalyst: ${answer.problem}.`);
          void readLoginState();
        } else {
          void vscode.window.showInformationMessage(`Catalyst: logged ${who.username} out of catalyst-users.`);
          loginStateReads++;
          showLoginState(undefined);
        }
        usersProvider.refresh();
      } finally {
        loggingIn = false;
      }
    }),
  );

  context.subscriptions.push(
    vscode.commands.registerCommand(SELECT_KERNEL_VERSION_COMMAND, async () => {
      const picks = [
        {
          label: VERIFIED_KERNEL_VERSION,
          description: `Kernel this extension is verified against (requires ${REQUIRED_KERNEL_VERSION})`,
        },
        {
          label: "Specify custom version...",
          description: "Enter a custom kernel version string",
        },
      ];
      const pick = await vscode.window.showQuickPick(picks, {
        placeHolder: "Select a Catalyst kernel version to load into extension memory:",
      });
      if (!pick) return;

      let version = pick.label;
      if (pick.label.startsWith("Specify")) {
        const input = await vscode.window.showInputBox({
          prompt: "Enter kernel version",
          value: VERIFIED_KERNEL_VERSION,
          placeHolder: `e.g. ${VERIFIED_KERNEL_VERSION}`,
        });
        if (!input) return;
        version = input.trim();
      }

      inMemoryKernelVersion = version;

      const defaultManifest: UiModuleManifest = {
        id: "software-engineering-ui",
        name: "Software Engineering Process UI Module",
        version: "1.0.0",
        description: "UI components for software engineering processes",
        kernelVersion: `>=${version}`,
        entry: "dist/webview.js",
      };

      const zipBuf = packageUiModule(defaultManifest);
      const res = uiModuleManager.loadAndActivateZipModule(zipBuf, version);

      if (res.success) {
        void vscode.window.showInformationMessage(
          `Loaded Catalyst kernel v${version} into extension memory. Activated UI module "${res.module.manifest.name}" (v${res.module.manifest.version}, requires ${res.module.manifest.kernelVersion}).`,
        );
      } else {
        void vscode.window.showWarningMessage(
          `Loaded Catalyst kernel v${version}, but UI module activation failed: ${res.error}`,
        );
      }
    }),
  );

  context.subscriptions.push(
    vscode.commands.registerCommand(LOAD_UI_MODULE_COMMAND, async () => {
      const uris = await vscode.window.showOpenDialog({
        canSelectFiles: true,
        canSelectFolders: false,
        canSelectMany: false,
        filters: { "Zip Modules": ["zip"] },
        title: "Select Zipped Catalyst UI Module",
      });
      if (!uris || uris.length === 0) return;

      const zipPath = uris[0].fsPath;

      const currentKernelVersion = moduleKernelVersion();

      const res = uiModuleManager.loadAndActivateZipModule(zipPath, currentKernelVersion);

      if (res.success) {
        saveModuleLocally(storagePath, readFileSync(zipPath));
        refreshAllDetailPanels();
        provider.refreshTree();
        void vscode.window.showInformationMessage(
          `Successfully loaded UI module "${res.module.manifest.name}" (v${res.module.manifest.version}) for kernel version ${currentKernelVersion}.`,
        );
      } else {
        void vscode.window.showErrorMessage(`Failed to load UI module: ${res.error}`);
      }
    }),
  );

  const detailPanels = new Map<string, vscode.WebviewPanel>();
  // Which project each open detail panel belongs to, and when it was
  // last focused — what targetColumn() places a new panel by.
  const panelMeta = new Map<string, { project: string; lastActive: number }>();
  let panelFocusClock = 0;
  context.subscriptions.push({
    dispose: () => {
      for (const panel of [...detailPanels.values()]) panel.dispose();
      detailPanels.clear();
    },
  });

  // How to rebuild each open panel's payload, and which deployment owns
  // it — so a watcher update can push fresh content (B-10).
  const panelBuilders = new Map<string, () => WebviewPayload | null>();
  const panelOwners = new Map<string, string>();
  closeHiddenPanels = () => {
    for (const [key, panel] of [...detailPanels])
      if (!provider.shows(panelOwners.get(key) ?? DIRECTORY_PANELS)) panel.dispose();
  };

  /** Pushes a rebuilt payload into an open panel without reloading it. */
  function refreshPanel(key: string): void {
    const panel = detailPanels.get(key);
    const payload = panelBuilders.get(key)?.();
    if (panel && payload) void panel.webview.postMessage(payload);
  }

  /** Every open panel of one deployment, after its watcher fired. */
  function refreshDetailPanelsFor(corpusRoot: string): void {
    for (const key of panelKeysFor(panelOwners, corpusRoot)) refreshPanel(key);
    markdownProvider.refresh(corpusRoot);
  }

  function refreshAllDetailPanels(): void {
    for (const key of detailPanels.keys()) refreshPanel(key);
    markdownProvider.refreshAll();
  }

  /**
   * The kernel a UI module is checked against when loaded or switched: the
   * one loaded in memory, else the first deployment's own version, else the
   * kernel this build is verified against — a plain version, never the
   * floor's range (BUG-000048-UVqkd7cL).
   */
  function moduleKernelVersion(): string {
    return (
      inMemoryKernelVersion ??
      restoreKernelVersion(provider.getCorpusRoots().map((root) => readDeployedKernelVersion(root)))
    );
  }

  async function promptAndSwitchUiModule(): Promise<void> {
    const currentKernelVersion = moduleKernelVersion();

    const moduleSourceUrl =
      vscode.workspace.getConfiguration("catalyst").get<string>("moduleSourceUrl", "") ||
      "git@github.com:cantica-tech/cantica-tech.git/catalyst/";

    const remoteModules = await vscode.window.withProgress(
      {
        location: vscode.ProgressLocation.Notification,
        title: "Fetching available UI modules...",
      },
      async () => fetchRemoteUiModules(moduleSourceUrl),
    );

    if (remoteModules.length === 0) {
      void vscode.window.showErrorMessage(`No process UI modules found at ${moduleSourceUrl}`);
      return;
    }

    const items: {
      label: string;
      description?: string;
      detail?: string;
      module: RemoteModuleInfo;
    }[] = remoteModules.map((m) => ({
      label: `$(symbol-module) ${m.name} (v${m.version})`,
      description: `[${m.id}] Kernel ${m.kernelVersion}`,
      detail: (m.description ?? "") || `Module ID: ${m.id}`,
      module: m,
    }));

    const selected = await vscode.window.showQuickPick(items, {
      placeHolder: `Select a Catalyst Process UI Module to download & activate from cantica-tech (kernel ${currentKernelVersion}):`,
    });

    if (!selected) return;

    const mod = selected.module;
    try {
      const zipBuffer = await vscode.window.withProgress(
        {
          location: vscode.ProgressLocation.Notification,
          title: `Downloading UI module "${mod.name}" v${mod.version}...`,
        },
        async () => downloadModuleZip(mod.downloadUrl),
      );

      const loadRes = uiModuleManager.loadAndActivateZipModule(zipBuffer, currentKernelVersion);

      if (loadRes.success) {
        saveModuleLocally(storagePath, zipBuffer);
        refreshAllDetailPanels();
        provider.refreshTree();
        void vscode.window.showInformationMessage(
          `Successfully activated UI module "${loadRes.module.manifest.name}" (v${loadRes.module.manifest.version}). Display refreshed!`,
        );
      } else {
        void vscode.window.showErrorMessage(`Failed to activate downloaded module: ${loadRes.error}`);
      }
    } catch (err) {
      void vscode.window.showErrorMessage(
        `Failed to download module: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  context.subscriptions.push(
    vscode.commands.registerCommand(SWITCH_UI_MODULE_COMMAND, async () => {
      await promptAndSwitchUiModule();
    }),
  );

  /**
   * Shared by every command that opens the single bundled webview (node/
   * IAM detail, journal, backlog) — but never a single shared panel
   * across *different* things: `key` identifies the specific thing being
   * opened (a node id, a user/role name, "journal", "backlog", each
   * scoped to its own `corpusRoot` since ids are only unique within one
   * corpus). Opening the same thing again reveals/updates its own
   * existing panel; opening something different always gets its own new
   * panel, never clobbering what was already showing.
   */
  function showDetailPanel(key: string, project: string, title: string, build: () => WebviewPayload | null): void {
    if (!provider.shows(project)) {
      void vscode.window.showInformationMessage(NOT_LOGGED_IN);
      return; // no multi-user project is shown to no one (BUG-000049-UhmQ897l)
    }
    const payload = build();
    if (!payload) return;
    panelBuilders.set(key, build);
    panelOwners.set(key, project);
    let panel = detailPanels.get(key);
    if (panel) {
      panel.title = title;
      panel.reveal(undefined, true);
    } else {
      // At most one editor group per project (or one for all): only a
      // project's first panel opens beside; later ones join its group as
      // tabs (REQ-000013-UVqkd7cL, panel-groups.ts).
      const grouping = readGrouping(vscode.workspace.getConfiguration("catalyst").get(PANEL_GROUPING_SETTING));
      const open: OpenDetailPanel<vscode.ViewColumn>[] = [];
      for (const [openKey, openPanel] of detailPanels.entries()) {
        const meta = panelMeta.get(openKey);
        if (meta) open.push({ ...meta, column: openPanel.viewColumn });
      }
      const target = targetColumn(open, project, grouping);
      panel = vscode.window.createWebviewPanel(
        "catalystNodeDetail",
        title,
        target === "beside" ? vscode.ViewColumn.Beside : target,
        {
          enableScripts: true,
          // Only the bundled webview script is loadable.
          localResourceRoots: [vscode.Uri.joinPath(context.extensionUri, "dist")],
        },
      );
      const created = panel;
      detailPanels.set(key, created);
      panelMeta.set(key, { project, lastActive: ++panelFocusClock });
      // The entity this panel shows, tracked in the tree when the panel
      // comes to the front (REQ-000017-UVqkd7cL).
      const shownNode = payload.type === "node" ? payload.node.id : undefined;
      created.onDidChangeViewState((event) => {
        const meta = panelMeta.get(key);
        if (meta && event.webviewPanel.active) {
          meta.lastActive = ++panelFocusClock;
          if (shownNode) revealNode(project, shownNode);
        }
      });
      // A click on an entity reference opens that entity, in this
      // project (REQ-000014-UVqkd7cL); anything else is ignored.
      created.webview.onDidReceiveMessage((message: unknown) => {
        const panelAction = parsePanelActionMessage(message);
        if (panelAction) {
          if (panelAction.action === "publish") void vscode.commands.executeCommand(PUBLISH_COMMAND, project);
          else
            void vscode.commands.executeCommand(
              MOVE_STATUS_COMMAND,
              project,
              panelAction.id,
              panelAction.action === "close",
            );
          return;
        }
        const markdown = parseMarkdownMessage(message);
        if (markdown) {
          void vscode.commands.executeCommand(VIEW_MARKDOWN_COMMAND, project, markdown.id);
          return;
        }
        const link = parseDirectoryMessage(message);
        if (link) {
          void vscode.commands.executeCommand(OPEN_DIRECTORY_COMMAND, link.kind, link.name);
          return;
        }
        const msg = parseWebviewMessage(message);
        if (msg) {
          const target = msg.id;
          void vscode.commands.executeCommand(SHOW_DETAIL_COMMAND, project, target).then(() => {
            revealNode(project, target);
          });
        }
      });
      created.onDidDispose(() => {
        detailPanels.delete(key);
        panelMeta.delete(key);
        panelBuilders.delete(key);
        panelOwners.delete(key);
      });
    }

    const scriptUri = panel.webview.asWebviewUri(vscode.Uri.joinPath(context.extensionUri, "dist", "webview.js"));
    panel.webview.html = renderWebviewHtml(scriptUri, payload, panel.webview.cspSource);
  }

  function getKernelVersionInfo(corpusRoot: string): KernelVersionInfo {
    const version = readDeployedKernelVersion(corpusRoot);
    const meets = meetsRequiredKernelVersion(version);
    let explanation: string | undefined;
    if (!version) {
      explanation = `The criterion's version.txt is missing or unreadable (catalyst where shows the criterion; catalyst open readies it). Expected requirement: ${REQUIRED_KERNEL_VERSION}.`;
    } else if (!meets) {
      explanation = `Kernel version ${version} does not match expected required version (${REQUIRED_KERNEL_VERSION}). Some entities may fail to parse or validate correctly.`;
    } else {
      explanation = `Kernel version ${version} meets expected requirement (${REQUIRED_KERNEL_VERSION}).`;
    }
    return {
      version,
      requiredVersion: REQUIRED_KERNEL_VERSION,
      meetsRequirement: meets,
      explanation,
    };
  }

  // Each command passes a payload *builder*, re-run when the deployment's
  // watcher fires so an open panel follows the files (B-10).
  context.subscriptions.push(
    vscode.commands.registerCommand(SHOW_DETAIL_COMMAND, (corpusRoot: string, nodeId: string) => {
      showDetailPanel(`node:${corpusRoot}:${nodeId}`, corpusRoot, `Node: ${nodeId}`, () => {
        const model = provider.getModel(corpusRoot);
        if (!model) return null;
        const payload = buildNodeDetail(model, nodeId);
        if (!payload) return null;
        const ready = readyToClose(model).get(nodeId);
        const unpublished = provider.getUnpublished(corpusRoot);
        return {
          type: "node",
          kernelVersionInfo: getKernelVersionInfo(corpusRoot),
          references: referencesForNode(model, payload),
          viewMarkdown: markdownOf(payload.node) !== undefined,
          // Move to…, the ready-to-close offer and Publish my changes… (REQ-000136-UVqkd7cL)
          moveStatus: hasStates(model, payload.node),
          ...(ready ? { readyToClose: ready } : {}),
          ...(unpublished > 0 ? { unpublished } : {}),
          ...payload,
        };
      });
    }),
    // An item's status moved from its panel or Needs you; `closing`: its closing states only (REQ-000136-UVqkd7cL).
    vscode.commands.registerCommand(
      MOVE_STATUS_COMMAND,
      async (corpusRoot: string, nodeId: string, closing = false) => {
        const node = provider.getModel(corpusRoot)?.nodes.get(nodeId);
        if (!node) return;
        const type =
          node.kind === "artifact" || node.kind === "row"
            ? provider.getModel(corpusRoot)?.types?.get(node.typePrefix)
            : undefined;
        const closed = new Set(type?.closed_states ?? []);
        await nodeActions.pick(
          corpusRoot,
          { kind: "entity", node },
          (a) => a.id.startsWith("status:") && (!closing || closed.has(a.id.slice("status:".length))),
          closing ? `Close ${nodeId}` : `Move ${nodeId} to…`,
        );
      },
    ),
    // The criterion's changes published, from Needs you or a panel (REQ-000136-UVqkd7cL); the dialog is the yes (L3).
    vscode.commands.registerCommand(PUBLISH_COMMAND, async (corpusRoot: string) => {
      await nodeActions.pick(corpusRoot, { kind: "deployment" }, (a) => a.id === "share-push", "Publish my changes");
    }),
    // The item's markdown, read-only, beside its panel (REQ-000135-UVqkd7cL).
    vscode.commands.registerCommand(VIEW_MARKDOWN_COMMAND, async (corpusRoot: string, nodeId: string) => {
      const doc = await vscode.workspace.openTextDocument(MarkdownProvider.uri(corpusRoot, nodeId));
      const shown =
        doc.languageId === "markdown" ? doc : await vscode.languages.setTextDocumentLanguage(doc, "markdown");
      await vscode.window.showTextDocument(shown, { viewColumn: vscode.ViewColumn.Beside, preview: true });
    }),
  );

  // A user's, role's or group's document (vscode-IAM-000003-UVqkd7cL), read through catalyst-users when opened.
  const DIRECTORY_PANELS = "catalyst-users";
  context.subscriptions.push(
    vscode.commands.registerCommand(OPEN_DIRECTORY_COMMAND, async (kind: DirectoryKind, name: string) => {
      const directory = await usersProvider.current();
      if (!directory) {
        void vscode.window.showWarningMessage("Catalyst: catalyst-users did not answer — see the Users panel.");
        return;
      }
      const settings = iamSettings();
      const answer =
        kind === "user"
          ? await withFound(
              directory.users.find((u) => u.username === name),
              (u) => userDocument(settings, u),
            )
          : kind === "role"
            ? await withFound(
                directory.roles.find((r) => r.name === name),
                (r) => roleDocument(settings, r),
              )
            : await withFound(
                directory.groups.find((g) => g.path === name),
                (g) => groupDocument(settings, g),
              );
      if (answer.problem !== undefined) {
        void vscode.window.showWarningMessage(`Catalyst: ${answer.problem}.`);
        return;
      }
      const title = `${kind === "user" ? "User" : kind === "role" ? "Role" : "Group"}: ${name}`;
      showDetailPanel(`directory:${kind}:${name}`, DIRECTORY_PANELS, title, () => answer.value);
      await revealDirectory(kind, name);
    }),
  );

  /**
   * The deployment a command acts on: the one the tree passed, else (run
   * from the Command Palette, with no argument) the only deployment, or the
   * one the user picks among several.
   */
  async function chooseDeployment(arg: unknown): Promise<string | undefined> {
    if (typeof arg === "string" && arg) return arg;
    const roots = [...deploymentTargets.keys()];
    if (roots.length === 0) {
      void vscode.window.showWarningMessage("Catalyst: no catalyst project is open in this workspace.");
      return undefined;
    }
    if (roots.length === 1) return roots[0];
    const pick = await vscode.window.showQuickPick(
      roots.map((root) => ({ label: deploymentTargets.get(root)?.name ?? root, description: root, root })),
      { placeHolder: "Which catalyst project?" },
    );
    return pick?.root;
  }

  context.subscriptions.push(
    vscode.commands.registerCommand(OPEN_JOURNAL_COMMAND, async (arg: unknown) => {
      const corpusRoot = await chooseDeployment(arg);
      if (!corpusRoot) return;
      // The full, unfiltered list — filtering happens reactively inside the
      // webview itself, not via a host round-trip; journal size is bounded
      // by project lifetime, not unbounded, so shipping it all up front is
      // cheap and simpler than the alternative.
      showDetailPanel(`journal:${corpusRoot}`, corpusRoot, "Journal", () => ({
        type: "journal",
        kernelVersionInfo: getKernelVersionInfo(corpusRoot),
        entries: journalByCorpus.get(corpusRoot) ?? [],
      }));
    }),
  );

  context.subscriptions.push(
    vscode.commands.registerCommand(OPEN_BACKLOG_COMMAND, async (arg: unknown) => {
      const corpusRoot = await chooseDeployment(arg);
      if (!corpusRoot) return;
      const backlogPath = join(corpusRoot, "development", "BACKLOG.md");
      if (!existsSync(backlogPath)) {
        void vscode.window.showWarningMessage("No BACKLOG.md found — run /show-backlog first.");
        return;
      }
      // Rendered, not raw source — BACKLOG.md is generated prose for a
      // human to read, not something authored/edited by hand in place.
      // Through the same keyed panel mechanism as node/IAM/journal
      // detail, not `markdown.showPreview` — that command's own
      // built-in preview tab is a VS Code singleton shared across
      // *any* markdown file previewed anywhere in the workspace, which
      // is exactly the "everything lands in the same place" problem
      // this mechanism exists to avoid.
      showDetailPanel(`backlog:${corpusRoot}`, corpusRoot, "Backlog", () => {
        if (!existsSync(backlogPath)) return null;
        const markdown = readFileSync(backlogPath, "utf8");
        const backlogModel = provider.getModel(corpusRoot);
        return {
          type: "backlog",
          kernelVersionInfo: getKernelVersionInfo(corpusRoot),
          references: backlogModel ? buildReferenceTable(backlogModel, [markdown]) : undefined,
          markdown,
        };
      });
    }),
  );
}

/** `read(found)`, or a problem naming what was not found: a user, role or group no longer in the directory. */
async function withFound<T>(
  found: T | undefined,
  read: (found: T) => Promise<Answer<WebviewPayload>>,
): Promise<Answer<WebviewPayload>> {
  return found === undefined ? { problem: "it is no longer in the directory — refresh the Users panel" } : read(found);
}

export function deactivate(): void {
  // nothing to release: every disposable is registered in context.subscriptions
}

/** Whether an item has states to move between: an artifact or a row of a type with more than one (REQ-000136-UVqkd7cL). */
function hasStates(model: ChainModel, node: ChainNode): boolean {
  if (node.kind !== "artifact" && node.kind !== "row") return false;
  return (model.types?.get(node.typePrefix)?.states.length ?? 0) > 1;
}
