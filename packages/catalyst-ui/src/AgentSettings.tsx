import { foundInLabel, whyNotRunnable, type AgentCandidate } from "catalyst-core/agent-labels";
import { useEffect, useRef, type KeyboardEvent, type ReactElement, type ReactNode } from "react";

import { UPGRADE_MODAL_CLASS, UPGRADE_MODAL_STYLES } from "./UpgradeModal.js";

/**
 * The Settings panel's agent selector (REQ-000141-UVqkd7cL, electron-AGENTWINDOW-000002-UVqkd7cL): every agent
 * detected, with where it was found and its command line; the ones `catalyst agent run` can drive here are a radio
 * group, with "No agent"; each other one is listed disabled, saying why. Every call catalyst makes through an agent
 * runs the one picked here, headless. Host-agnostic: it reports the pick, an agent id or `null`.
 */
export interface AgentSettingsProps {
  /** The agents detected (`detectAgents`). */
  detected: AgentCandidate[];
  /** The active agent's id, or null for none. */
  active: string | null;
  /** A pick: a runnable agent's id, or null for "No agent". */
  onPick: (agent: string | null) => void;
  /** Close the panel. */
  onClose: () => void;
  /** More of the panel, below the agents: a host's other settings (the desktop app's Rotation, REQ-000144-UVqkd7cL). */
  children?: ReactNode;
}

export const AGENT_SETTINGS_CLASS = "catalyst-agent-settings";

/** The panel's look: the upgrade modal's dialog, with a radio list. */
export const AGENT_SETTINGS_STYLES = `${UPGRADE_MODAL_STYLES}
.${AGENT_SETTINGS_CLASS} li { align-items: flex-start; }
.${AGENT_SETTINGS_CLASS} li label { white-space: normal; }
.${AGENT_SETTINGS_CLASS} .where { opacity: 0.75; font-size: 0.92em; }
.${AGENT_SETTINGS_CLASS} li.disabled label { opacity: 0.6; }
`;

/** The radio input's value for "No agent". */
const NONE = "";

export function AgentSettings({ detected, active, onPick, onClose, children }: AgentSettingsProps): ReactElement {
  const dialog = useRef<HTMLDivElement>(null);
  useEffect(() => {
    dialog.current?.querySelector<HTMLElement>("input:checked, input:not(:disabled), button")?.focus();
  }, []);

  /** Escape closes; Tab stays inside the dialog. */
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Escape") {
      e.preventDefault();
      onClose();
      return;
    }
    if (e.key !== "Tab" || !dialog.current) return;
    const focusable = Array.from(
      dialog.current.querySelectorAll<HTMLElement>(
        "input:not(:disabled), select:not(:disabled), button:not(:disabled)",
      ),
    );
    if (focusable.length === 0) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };

  const radio = (value: string, label: ReactElement | string, why: string | null, where?: string) => (
    <li key={value || "none"} className={why ? "disabled" : undefined}>
      <input
        type="radio"
        id={`catalyst-agent-${value || "none"}`}
        name="catalyst-agent"
        value={value}
        checked={(active ?? NONE) === value}
        disabled={why !== null}
        onChange={() => {
          onPick(value === NONE ? null : value);
        }}
      />
      <label htmlFor={`catalyst-agent-${value || "none"}`}>
        {label}
        {where ? <span className="where"> — {where}</span> : null}
        {why ? <span className="where"> — {why}</span> : null}
      </label>
    </li>
  );

  return (
    <div className={`${UPGRADE_MODAL_CLASS}-backdrop`}>
      <div
        ref={dialog}
        className={`${UPGRADE_MODAL_CLASS} ${AGENT_SETTINGS_CLASS}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="catalyst-agent-settings-title"
        onKeyDown={onKeyDown}
      >
        <h2 id="catalyst-agent-settings-title">Settings</h2>
        <p>
          The agent every catalyst call runs with, from its command line (<code>catalyst agent run</code>), never in an
          IDE&apos;s chat.
        </p>
        <ul role="radiogroup" aria-label="Agent">
          {detected.map((a) =>
            radio(
              a.id,
              <>
                <strong>{a.id}</strong>
                {a.binary ? (
                  <>
                    {" "}
                    (<code>{a.binary}</code>)
                  </>
                ) : null}
              </>,
              whyNotRunnable(a),
              foundInLabel(a),
            ),
          )}
          {radio(NONE, "No agent", null)}
        </ul>
        {detected.length === 0 ? <p className="warning">catalyst reported no agent on this machine.</p> : null}
        {children}
        <div className="buttons">
          <button type="button" className="primary" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
