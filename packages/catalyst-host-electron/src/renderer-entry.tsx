import type { NodeDetailPayload } from "catalyst-core";
import {
  AgentSettings,
  AGENT_SETTINGS_STYLES,
  AgentTitle,
  AGENT_TITLE_STYLES,
  CONTEXT_MENU_STYLES,
  NodeDetail,
  RotationSettings,
  ROTATION_SETTINGS_STYLES,
} from "catalyst-ui";
import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";

import type { AgentTitleState, RotationState } from "./agent.js";
import { GraphView } from "./GraphView.js";
import type { GraphLayout } from "./graph.js";
import type { CatalystApi, ProjectUpdate } from "./preload.js";
import type { TrackedProject } from "./state.js";

declare global {
  interface Window {
    catalyst: CatalystApi;
  }
}

/** The drawn title bar's height; main.ts's TITLE_BAR_HEIGHT is the same. */
const TITLE_BAR_HEIGHT = 34;

/**
 * The window's title bar, drawn here (electron-AGENTWINDOW-000002-UVqkd7cL, REQ-000139-UVqkd7cL): "[agent icon]
 * *agent*", or the crossed icon with no agent; the bar drags the window, the agent button picks the agent.
 */
function TitleBar() {
  const [agent, setAgent] = useState<AgentTitleState>({ active: null, choices: [], detected: [] });
  // The Settings panel (REQ-000141-UVqkd7cL): the detected agents, read again each time it opens.
  const [settings, setSettings] = useState(false);
  // Its Rotation section (REQ-000144-UVqkd7cL, electron-DESKTOP-000004-UVqkd7cL): catalyst's values, read on opening.
  const [rotation, setRotation] = useState<RotationState>({ settings: null, error: "" });
  const showRotation = (state: RotationState | null) => {
    if (state) setRotation(state);
  };
  const pick = (picked: string | null) => {
    void window.catalyst.pickAgent(picked).then((state) => {
      if (state) setAgent(state);
    });
  };
  const openSettings = () => {
    setSettings(true);
    setRotation({ settings: null, error: "" });
    void window.catalyst.getRotationSettings().then(showRotation);
    void window.catalyst.getAgent(true).then((state) => {
      if (state) setAgent(state);
    });
  };
  useEffect(() => {
    const read = () => {
      void window.catalyst.getAgent().then((state) => {
        if (state) setAgent(state);
      });
    };
    read();
    return window.catalyst.onAgentChanged(read);
  }, []);
  const mac = navigator.userAgent.includes("Mac");
  return (
    <header
      className="catalyst-title-bar"
      style={{
        height: TITLE_BAR_HEIGHT,
        display: "flex",
        alignItems: "center",
        // room for the window's own controls: the traffic lights left on macOS, the overlay right elsewhere
        paddingLeft: mac ? 76 : 4,
        paddingRight: mac ? 4 : 140,
        borderBottom: "1px solid rgba(127, 127, 127, 0.3)",
        flexShrink: 0,
      }}
    >
      <AgentTitle active={agent.active} choices={agent.choices} onPick={pick} />
      <button
        type="button"
        className="catalyst-settings-button"
        aria-label="Settings"
        title="Settings"
        onClick={openSettings}
        style={{
          marginLeft: "auto",
          background: "none",
          border: "none",
          color: "inherit",
          cursor: "pointer",
          fontSize: 15,
        }}
      >
        ⚙
      </button>
      {settings ? (
        <AgentSettings
          detected={agent.detected}
          active={agent.active}
          onPick={pick}
          onClose={() => {
            setSettings(false);
          }}
        >
          <RotationSettings
            settings={rotation.settings}
            error={rotation.error}
            onSet={(key, value) => {
              void window.catalyst.setRotationSetting(key, value).then(showRotation);
            }}
            onReset={(key) => {
              void window.catalyst.setRotationSetting(key, null).then(showRotation);
            }}
          />
        </AgentSettings>
      ) : null}
    </header>
  );
}

function App() {
  const [projects, setProjects] = useState<TrackedProject[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);
  const [layoutsByProject, setLayoutsByProject] = useState<Record<string, GraphLayout>>({});
  const [detail, setDetail] = useState<NodeDetailPayload | null>(null);
  const [studioError, setStudioError] = useState("");

  useEffect(() => {
    void window.catalyst.listProjects().then(setProjects);
    return window.catalyst.onProjectUpdate((update: ProjectUpdate) => {
      setLayoutsByProject((prev) => ({
        ...prev,
        [update.projectId]: update.layout,
      }));
    });
  }, []);

  async function handleAddProject() {
    const project = await window.catalyst.addProject();
    if (project) setProjects((prev) => [...prev, project]);
  }

  async function handleSelectNode(nodeId: string) {
    if (!selectedProjectId) return;
    setDetail(await window.catalyst.getNodeDetail(selectedProjectId, nodeId));
  }

  async function handleOpenStudio(projectId: string) {
    setStudioError((await window.catalyst.openStudio(projectId)) ?? "");
  }

  const layout = selectedProjectId ? layoutsByProject[selectedProjectId] : undefined;

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100vh" }}>
      <TitleBar />
      <div style={{ display: "flex", flex: 1, minHeight: 0 }}>
        <nav style={{ width: 220, overflow: "auto" }}>
          <button onClick={() => void handleAddProject()}>Add project…</button>
          <ul>
            {projects.map((project) => (
              <li key={project.id}>
                <button
                  onClick={() => {
                    setSelectedProjectId(project.id);
                  }}
                >
                  {project.projectRoot}
                </button>{" "}
                <button onClick={() => void handleOpenStudio(project.id)}>Open Studio</button>
              </li>
            ))}
          </ul>
        </nav>
        <main style={{ flex: 1, overflow: "auto" }}>
          {layout ? (
            <GraphView layout={layout} onSelectNode={(id) => void handleSelectNode(id)} />
          ) : (
            <p>Select a project.</p>
          )}
        </main>
        <aside style={{ width: 320, overflow: "auto" }}>
          {detail ? (
            <NodeDetail node={detail.node} upstream={detail.upstream} downstream={detail.downstream} />
          ) : (
            <p>Select a node.</p>
          )}
        </aside>
      </div>
      <p role="status" style={{ margin: 8 }}>
        {studioError ||
          "Open a project's Studio to work in it: its commands run with your agent, each confirmed here first."}
      </p>
    </div>
  );
}

// The title bar drags the window; its button and menu do not. (The page's CSP allows inline styles.)
const style = document.createElement("style");
style.textContent = `
body { margin: 0; font-family: system-ui, sans-serif; }
/* the bar's own background: the crossed icon's halo takes it, so the cross reads cleanly */
.catalyst-title-bar { -webkit-app-region: drag; user-select: none; background: #ffffff; --catalyst-title-background: #ffffff; }
.catalyst-title-bar button, .catalyst-context-menu, .catalyst-upgrade-modal-backdrop { -webkit-app-region: no-drag; }
.catalyst-upgrade-modal-backdrop { user-select: text; }
${AGENT_TITLE_STYLES}${CONTEXT_MENU_STYLES}${AGENT_SETTINGS_STYLES}${ROTATION_SETTINGS_STYLES}
/* the desktop app's own light theme for its dialogs, the window being white (BUG-000053-UVqkd7cL) */
.catalyst-upgrade-modal-backdrop { background: rgba(0, 0, 0, 0.25); }
.catalyst-upgrade-modal { background: #ffffff; color: #1f1f1f; border-color: #d0d0d0; box-shadow: 0 4px 16px rgba(0, 0, 0, 0.18); --catalyst-title-background: #ffffff; }
.catalyst-upgrade-modal button { background: #e8e8e8; color: #1f1f1f; border-color: #c8c8c8; }
.catalyst-upgrade-modal button.primary { background: #0066b8; color: #ffffff; border-color: #0066b8; }
.catalyst-upgrade-modal .warning { color: #9a6700; }`;
document.head.appendChild(style);

const container = document.getElementById("root");
if (container) createRoot(container).render(<App />);
