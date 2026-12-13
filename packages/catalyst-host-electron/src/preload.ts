import { contextBridge, ipcRenderer } from "electron";

import type { RotationKey, RotationValue } from "catalyst-core";

import type { AgentTitleState, RotationState } from "./agent.js";
import type { GraphLayout } from "./graph.js";
import type { TrackedProject } from "./state.js";
import type { NodeDetailPayload } from "catalyst-core";

export interface ProjectUpdate {
  projectId: string;
  nodeCount: number;
  errorCount: number;
  layout: GraphLayout;
}

const api = {
  listProjects: (): Promise<TrackedProject[]> => ipcRenderer.invoke("catalyst:listProjects"),
  addProject: (): Promise<TrackedProject | null> => ipcRenderer.invoke("catalyst:addProject"),
  removeProject: (id: string): Promise<void> => ipcRenderer.invoke("catalyst:removeProject", id),
  getNodeDetail: (projectId: string, nodeId: string): Promise<NodeDetailPayload | null> =>
    ipcRenderer.invoke("catalyst:getNodeDetail", projectId, nodeId),
  onProjectUpdate: (listener: (update: ProjectUpdate) => void): (() => void) => {
    const handler = (_event: unknown, update: ProjectUpdate) => {
      listener(update);
    };
    ipcRenderer.on("catalyst:project-update", handler);
    return () => ipcRenderer.removeListener("catalyst:project-update", handler);
  },
  /** The active agent and what can be picked (electron-AGENTWINDOW-000002-UVqkd7cL); null: refused. */
  getAgent: (again = false): Promise<AgentTitleState | null> => ipcRenderer.invoke("catalyst:agent", again),
  /** Pick an agent (a name of the choices) or none (null); the new state, or null when refused. */
  pickAgent: (agent: string | null): Promise<AgentTitleState | null> => ipcRenderer.invoke("catalyst:pickAgent", agent),
  /** Called when the agent the app follows may have changed (a project added). */
  onAgentChanged: (listener: () => void): (() => void) => {
    const handler = () => {
      listener();
    };
    ipcRenderer.on("catalyst:agent-changed", handler);
    return () => ipcRenderer.removeListener("catalyst:agent-changed", handler);
  },
  /** The rotation settings catalyst holds (electron-DESKTOP-000004-UVqkd7cL), read again; null: refused. */
  getRotationSettings: (): Promise<RotationState | null> => ipcRenderer.invoke("catalyst:rotationSettings"),
  /** Sets a rotation setting through catalyst, or resets it (null); what catalyst then holds, or null when refused. */
  setRotationSetting: (key: RotationKey, value: RotationValue | null): Promise<RotationState | null> =>
    ipcRenderer.invoke("catalyst:setRotationSetting", key, value),
  /** Opens the project's Studio in its own window (R6.20); null, or why not. */
  openStudio: (projectId: string): Promise<string | null> => ipcRenderer.invoke("catalyst:openStudio", projectId),
};

export type CatalystApi = typeof api;

contextBridge.exposeInMainWorld("catalyst", api);
