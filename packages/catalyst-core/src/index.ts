/** This package's version; equals package.json and the repository's version.txt (tested). */
export const VERSION = "0.98.2";

export {
  KERNEL_VERSION_FLOOR,
  VERIFIED_KERNEL_VERSION,
  kernelSyncTarget,
  restoreKernelVersion,
} from "./kernel-version.js";

export * from "./types.js";
/** What each `--json` command prints, generated from catalyst's `spec/` (R6.50). */
export type * from "./spec.js";
export type { Since } from "./since.js";
export { fieldsOf, isEntity, isRow, titleOf } from "./graph-artifact.js";
export {
  ScriptedHost,
  type HostFolder,
  type HostMemento,
  type HostPort,
  type InputOptions,
  type NotifyLevel,
  type PickItem,
  type PickOptions,
} from "./host-port.js";
export {
  AGENT_PRESETS,
  declaresCommand,
  defaultChatAgent,
  findExactMatch,
  parseChatAgents,
  resolveBinding,
  resolveParticipant,
  type AgentPreset,
} from "./agent-bridge.js";
export { isAllowedAgentId, resolveAgentCommand, resolveAgentLaunch } from "./agent-launch.js";
export type { AgentLaunch } from "./agent-launch.js";
export {
  commandNames,
  commandsFromCatalog,
  discoverSlashCommands,
  type RunCatalyst,
  type SlashCommandSpec,
} from "./commands-discovery.js";
export { branchSafeName, criterionRepoName, isCriterionLinked, suggestCriterionBranch } from "./criterion.js";
export {
  claudeCodeStoragePath,
  hasCatalystPointer,
  meetsRequiredKernelVersion,
  readCatalystPointer,
  readDeployedKernelVersion,
  REQUIRED_KERNEL_VERSION,
  resolveCorpusRoot,
  workingCopyState,
} from "./discover.js";
export type { WorkingCopyState } from "./discover.js";
export { BACKTICK_ENTITY_ID_RE, BACKTICK_RULE_ID_RE } from "./ids.js";
export { rolesFrom, usersFrom } from "./iam.js";
export { composeCommandRequest, composeSlashCommand } from "./slash-command.js";
export {
  compareVersions,
  parseVersionSpecifier,
  satisfiesVersionSpecifier,
  satisfiesUvVersionSpecifier,
} from "./versioning.js";
export {
  createZipArchive,
  readZipArchive,
  packageUiModule,
  parseUiModuleFromZip,
  readManifestKernelVersion,
  UiModuleManager,
  type ActiveUiModule,
  type RawUiModuleManifest,
  type UiModuleLoadResult,
  type UiModuleManifest,
} from "./ui-module-manager.js";
export {
  downloadModuleZip,
  fetchRemoteUiModules,
  loadLocalSavedModule,
  parseArtifactSourceLocation,
  saveModuleLocally,
  syncGitRepoToCache,
  DEFAULT_MODULE_SOURCE_URL,
  type ArtifactSourceLocation,
  type RemoteModuleInfo,
} from "./remote-module-store.js";

export * from "./workspace.js";
export {
  PROJECT_FILE,
  catalystHome,
  findProjectFile,
  hasProjectFile,
  inOldLayout,
  homeCriterion,
  parseProjectToml,
  projectName,
  readProjectFile,
} from "./project-file.js";
export { coerceJournal, queryJournal } from "./journal.js";
export { cleanRuleTitle, sectionLines } from "./markdown.js";
export {
  CATALYST_SERVE_FLOOR,
  type CatalystCheck,
  type CatalystGraph,
  type AgentRun,
  type CatalystServer,
  type RunEnd,
  type RunEvent,
  type WatcherHandle,
  COMMAND_NAME,
  catalystCommand,
  modelFromGraph,
  readThroughCatalyst,
  definitionsFrom,
  reportFromCheck,
  startAgentRun,
  startLocalServe,
  stopLocalServes,
  unpublishedCount,
  watchCatalyst,
  watchProject,
} from "./catalyst-source.js";
export { LOG_PART, LOG_PART_VARIABLE, catalystEnv } from "./catalyst-env.js";
export {
  ROTATION_PERIODS,
  ROTATION_SETTINGS,
  isRotationKey,
  parseMachineSettings,
  parseRotationValue,
  rotationSetting,
  rotationValue,
  type JournalRotation,
  type LogRotation,
  type MachineSettings,
  type MachineSettingsValues,
  type RotationKey,
  type RotationPeriod,
  type RotationSettingDescriptor,
  type RotationValue,
} from "./rotation-settings.js";
export {
  readMachineSettings,
  resetMachineSetting,
  setMachineSetting,
  type RunSettings,
  type SettingsAnswer,
  type SettingsWrite,
} from "./machine-settings.js";
export {
  ActionError,
  actionArgs,
  describeAction,
  PREVIEWABLE,
  previewArgs,
  readArgs,
  runAction,
  tryArgs,
  type ActionResult,
  type StudioAction,
  type StudioRead,
} from "./actions.js";
export {
  BATCH_LIMIT,
  NO_AGENT_REASON,
  StudioRuns,
  type HostMessage,
  type RunDeps,
  type StudioMessage,
} from "./studio-host.js";
export type {
  InstancesHostMessage,
  InstancesNode,
  InstancesViewMessage,
  MenuEntry,
  UpgradeChoice,
  UpgradeOffer,
} from "./instances-protocol.js";
export { parseUpgradeChoices } from "./instances-protocol.js";
export {
  DEFAULT_RELEASE_SOURCE_URL,
  parseReleaseTags,
  readReleaseTags,
  upgradeVersions,
  type ReleaseTags,
} from "./kernel-releases.js";
export {
  catalystAgentId,
  detectAgents,
  foundInLabel,
  interactiveAgentArgs,
  parseAgentStatus,
  renderRunEvent,
  runnableAgentIds,
  whyNotRunnable,
  type AgentCandidate,
} from "./agent-detect.js";
export {
  activeAgentName,
  agentChoices,
  parseAgentPick,
  plainAgentTitle,
  resolveActiveAgent,
  type ActiveAgent,
  type AgentPick,
} from "./active-agent.js";
