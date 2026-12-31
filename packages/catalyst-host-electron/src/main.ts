import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { basename, join } from "node:path";

import type { ChainModel } from "catalyst-core";
import {
  activeAgentName,
  defaultChatAgent,
  parseAgentPick,
  plainAgentTitle,
  readMachineSettings,
  resetMachineSetting,
  resolveActiveAgent,
  resolveCorpusRoot,
  runAction,
  setMachineSetting,
  stopLocalServes,
  watchProject,
} from "catalyst-core";
import { homedir } from "node:os";
import { app, BrowserWindow, dialog, ipcMain, type IpcMainInvokeEvent } from "electron";

import { detectedAgents, loadAgentPick, saveAgentPick, type AgentTitleState, type RotationState } from "./agent.js";
import { buildNodeDetail } from "./detail.js";
import { computeGraphLayout } from "./graph.js";
import { isProjectId, renderInlineHtml, validateRotationChange } from "./security.js";
import { openStudio } from "./studio.js";
import { bundledCatalyst, serveFailure } from "./studio-policy.js";
import {
  addTrackedProject,
  loadTrackedProjects,
  removeTrackedProject,
  saveTrackedProjects,
  type TrackedProject,
} from "./state.js";

interface ProjectRuntime {
  handle: { close(): Promise<void> };
  model: ChainModel | null;
}

const runtimeByProjectId = new Map<string, ProjectRuntime>();

// The app's own catalyst, used only when none is installed (R6.20; catalyst-core's catalystCommand)
const shipped = bundledCatalyst();
if (shipped && !process.env.CATALYST_BUNDLED_PYZ) process.env.CATALYST_BUNDLED_PYZ = shipped;

function stateFilePath(): string {
  return join(app.getPath("userData"), "projects.json");
}

/** Where the person's agent pick is kept, beside the tracked projects (electron-AGENTWINDOW-000002-UVqkd7cL). */
function agentFilePath(): string {
  return join(app.getPath("userData"), "agent.json");
}

/** The agents catalyst reports on this machine (REQ-000141-UVqkd7cL): read when the title first asks, and again
 * whenever the Settings panel opens; `known` holds the last read for the synchronous `currentAgent`. */
let detection: Promise<ReturnType<typeof detectedAgents>> | undefined;
let known: ReturnType<typeof detectedAgents> | undefined;
function readDetectedAgents(again = false): Promise<ReturnType<typeof detectedAgents>> {
  if (again || !detection) {
    detection = runAction(homedir(), ["agent", "status", "--json"]).then((r) => {
      known = detectedAgents(r.ok ? r.output : "");
      return known;
    });
  }
  return detection;
}

/**
 * The app's one active agent (REQ-000139-UVqkd7cL, REQ-000141-UVqkd7cL): the pick, else the first tracked project's
 * configured agent, else none — only ever one `catalyst agent run` can drive here, once catalyst has said which. The
 * title shows it and every Studio run uses it.
 */
function currentAgent(): string | null {
  const configured = loadTrackedProjects(stateFilePath()).map((p) => defaultChatAgent(p.projectRoot));
  return activeAgentName(resolveActiveAgent(loadAgentPick(agentFilePath()), configured, known?.runnable));
}

async function agentTitleState(again = false): Promise<AgentTitleState> {
  const { detected, runnable } = await readDetectedAgents(again);
  return { active: currentAgent(), choices: runnable, detected };
}

/** The native title says the agent in plain text; the drawn title bar shows the icon and the italics. */
function showAgentIn(win: BrowserWindow): void {
  if (!win.isDestroyed()) win.setTitle(plainAgentTitle(currentAgent()));
}

/**
 * One persistent watcher per tracked project — not torn down on project
 * switch. Through catalyst serve when catalyst can serve the project, else
 * the files directly (REQ-000019).
 */
function startWatching(project: TrackedProject, win: BrowserWindow): void {
  const handle = watchProject(
    project.projectRoot,
    project.corpusRoot,
    ({ model, report }) => {
      const runtime = runtimeByProjectId.get(project.id);
      if (runtime) {
        runtime.model = model;
      }
      win.webContents.send("catalyst:project-update", {
        projectId: project.id,
        nodeCount: model.nodes.size,
        errorCount: report.errorCount,
        layout: computeGraphLayout(model),
      });
    },
    (message) => {
      console.log(`catalyst: ${message}`);
    },
  );

  runtimeByProjectId.set(project.id, { handle, model: null });
}

/** Only this app's own window may call the IPC API. */
function fromOwnWindow(win: BrowserWindow, event: IpcMainInvokeEvent): boolean {
  return !win.isDestroyed() && event.sender === win.webContents;
}

function registerIpcHandlers(win: BrowserWindow): void {
  ipcMain.handle("catalyst:listProjects", (event) =>
    fromOwnWindow(win, event) ? loadTrackedProjects(stateFilePath()) : [],
  );

  ipcMain.handle("catalyst:addProject", async (event) => {
    if (!fromOwnWindow(win, event)) return null;
    const result = await dialog.showOpenDialog(win, {
      properties: ["openDirectory"],
    });
    if (result.canceled || result.filePaths.length === 0) return null;

    const projectRoot = result.filePaths[0];
    const corpusRoot = resolveCorpusRoot(projectRoot);
    if (!corpusRoot) return null;

    const projects = loadTrackedProjects(stateFilePath());
    const updated = addTrackedProject(projects, projectRoot, corpusRoot);
    saveTrackedProjects(stateFilePath(), updated);

    const added = updated.find((p) => p.projectRoot === projectRoot) ?? null;
    if (added && !runtimeByProjectId.has(added.id)) {
      startWatching(added, win);
    }
    // a first project may bring the agent the app follows
    showAgentIn(win);
    win.webContents.send("catalyst:agent-changed");
    return added;
  });

  ipcMain.handle("catalyst:removeProject", async (event, id: unknown) => {
    if (!fromOwnWindow(win, event) || !isProjectId(id)) return;
    const runtime = runtimeByProjectId.get(id);
    if (runtime) {
      await runtime.handle.close();
      runtimeByProjectId.delete(id);
    }
    const projects = loadTrackedProjects(stateFilePath());
    saveTrackedProjects(stateFilePath(), removeTrackedProject(projects, id));
  });

  ipcMain.handle("catalyst:getNodeDetail", (event, projectId: unknown, nodeId: unknown) => {
    if (!fromOwnWindow(win, event)) return null;
    if (!isProjectId(projectId) || !isProjectId(nodeId)) return null;
    const runtime = runtimeByProjectId.get(projectId);
    if (!runtime?.model) return null;
    return buildNodeDetail(runtime.model, nodeId);
  });

  ipcMain.handle("catalyst:agent", (event, again: unknown) =>
    fromOwnWindow(win, event) ? agentTitleState(again === true) : null,
  );

  ipcMain.handle("catalyst:pickAgent", async (event, agent: unknown) => {
    if (!fromOwnWindow(win, event)) return null;
    // untrusted (B-02): No agent, or one of the choices offered
    const pick = parseAgentPick(agent, (await agentTitleState()).choices);
    if (pick === undefined) return null;
    saveAgentPick(agentFilePath(), pick);
    showAgentIn(win);
    return agentTitleState();
  });

  // The Settings panel's Rotation section (electron-DESKTOP-000004-UVqkd7cL, REQ-000144-UVqkd7cL): read from catalyst
  // each time the panel opens, and written through it; the key and value are checked first (B-02).
  ipcMain.handle("catalyst:rotationSettings", async (event): Promise<RotationState | null> => {
    if (!fromOwnWindow(win, event)) return null;
    const answer = await readMachineSettings();
    return answer.ok ? { settings: answer.value, error: "" } : { settings: null, error: answer.error };
  });

  ipcMain.handle(
    "catalyst:setRotationSetting",
    async (event, key: unknown, value: unknown): Promise<RotationState | null> => {
      if (!fromOwnWindow(win, event)) return null;
      const change = validateRotationChange(key, value);
      const written = !change.ok
        ? { ok: false as const, error: change.error }
        : change.value === null
          ? await resetMachineSetting(change.key)
          : await setMachineSetting(change.key, change.value);
      // what catalyst now holds, with its refusal, if any
      const answer = await readMachineSettings();
      const error = written.ok ? "" : written.error;
      return answer.ok
        ? { settings: answer.value, error }
        : { settings: null, error: [error, answer.error].filter(Boolean).join(" ") };
    },
  );

  ipcMain.handle("catalyst:openStudio", async (event, projectId: unknown): Promise<string | null> => {
    if (!fromOwnWindow(win, event) || !isProjectId(projectId)) return "Refused.";
    const project = loadTrackedProjects(stateFilePath()).find((p) => p.id === projectId);
    if (!project) return "Unknown project.";
    try {
      await openStudio(project.projectRoot, basename(project.projectRoot), currentAgent);
      return null;
    } catch (err) {
      return serveFailure(err);
    }
  });
}

/** The drawn title bar's height, in pixels: the renderer's and the overlay's must agree. */
const TITLE_BAR_HEIGHT = 34;

function createMainWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1200,
    height: 800,
    title: plainAgentTitle(currentAgent()),
    // The renderer draws the title bar: "[agent icon] *agent*" (electron-AGENTWINDOW-000002-UVqkd7cL); the
    // window's own controls stay (traffic lights on macOS, an overlay elsewhere).
    titleBarStyle: "hidden",
    ...(process.platform === "darwin"
      ? { trafficLightPosition: { x: 12, y: 10 } }
      : { titleBarOverlay: { color: "#00000000", symbolColor: "#888888", height: TITLE_BAR_HEIGHT } }),
    webPreferences: {
      preload: join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      // The preload only needs `contextBridge`/`ipcRenderer`, both
      // available to a sandboxed preload.
      sandbox: true,
      webSecurity: true,
    },
  });

  // Never navigate away from, or open new windows over, the app page.
  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  win.webContents.on("will-navigate", (event) => {
    event.preventDefault();
  });

  const nonce = randomBytes(16).toString("base64");
  // the renderer inline: a data: page may not load the packaged app's file: script
  const html = renderInlineHtml(readFileSync(join(__dirname, "renderer.js"), "utf8"), nonce);
  // keep the drawn title: a page's <title> would replace the native one
  win.on("page-title-updated", (event) => {
    event.preventDefault();
  });
  void win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);

  return win;
}

app
  .whenReady()
  .then(() => {
    const win = createMainWindow();
    registerIpcHandlers(win);

    for (const project of loadTrackedProjects(stateFilePath())) {
      startWatching(project, win);
    }

    app.on("activate", () => {
      if (BrowserWindow.getAllWindows().length === 0) createMainWindow();
    });
  })
  .catch((error: unknown) => {
    console.error("catalyst-host-electron failed to start:", error);
  });

// every `catalyst serve` this app started ends with it (BUG-000110-UVqkd7cL)
app.on("will-quit", () => {
  stopLocalServes();
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
