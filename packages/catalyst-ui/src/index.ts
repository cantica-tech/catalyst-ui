/** This package's version; equals its package.json (tested). */
export const VERSION = "0.87.0";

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
