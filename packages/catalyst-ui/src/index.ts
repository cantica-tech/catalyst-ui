/** This package's version; equals its package.json (tested). */
export const VERSION = "0.94.3";

export { NodeDetail } from "./NodeDetail.js";
export type { NodeDetailProps } from "./NodeDetail.js";
export { KernelVersionHeader } from "./KernelVersionHeader.js";
export type { FrameworkVersionHeaderProps } from "./KernelVersionHeader.js";
export { VersionControlIcon } from "./VersionControlIcon.js";
export type { VersionControlIconProps } from "./VersionControlIcon.js";

export { linkifyReferences, referenceTarget, REFERENCE_CLASS } from "./references.js";
export { ContextMenu, CONTEXT_MENU_CLASS, CONTEXT_MENU_STYLES, placeMenu } from "./ContextMenu.js";
export type { ContextMenuProps } from "./ContextMenu.js";
export {
  ancestorsOf,
  InstancesTree,
  INSTANCES_TREE_CLASS,
  INSTANCES_TREE_STYLES,
  isOpen,
  visibleRows,
} from "./InstancesTree.js";
export type { InstancesTreeProps } from "./InstancesTree.js";
export { AgentIcon } from "./AgentIcon.js";
export type { AgentIconProps } from "./AgentIcon.js";
export {
  AgentTitle,
  AGENT_TITLE_CLASS,
  AGENT_TITLE_STYLES,
  agentMenuEntries,
  NO_AGENT_KEY,
  pickFromKey,
} from "./AgentTitle.js";
export type { AgentTitleProps } from "./AgentTitle.js";
export { AgentSettings, AGENT_SETTINGS_CLASS, AGENT_SETTINGS_STYLES } from "./AgentSettings.js";
export type { AgentSettingsProps } from "./AgentSettings.js";
export { RotationSettings, ROTATION_SETTINGS_CLASS, ROTATION_SETTINGS_STYLES } from "./RotationSettings.js";
export type { RotationSettingsProps } from "./RotationSettings.js";
export { UpgradeModal, UPGRADE_MODAL_CLASS, UPGRADE_MODAL_STYLES, upgradeChoices } from "./UpgradeModal.js";
export type { UpgradeModalProps } from "./UpgradeModal.js";
