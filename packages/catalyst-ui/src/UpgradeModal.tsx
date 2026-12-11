import type { UpgradeChoice, UpgradeOffer } from "catalyst-core";
import { useEffect, useRef, useState, type KeyboardEvent, type ReactElement } from "react";

import { AgentIcon } from "./AgentIcon.js";

/**
 * The upgrade offer as a modal of the catalyst UI (REQ-000139-UVqkd7cL, vscode-ONBOARDING-000002-UVqkd7cL), never a
 * host dialog: each deployment behind the verified kernel, its deployed version and a choice of the versions it can
 * be upgraded to (newest first, the newest preselected), checked by default; the agent the upgrade will run with.
 * Upgrade reports the checked deployments and their versions; it is disabled while there is no agent or nothing is
 * checked. "Not now" and Escape close it for now; "Don't ask again" declines this version. Host-agnostic.
 */
export interface UpgradeModalProps {
  offers: UpgradeOffer[];
  /** The active agent, or null: Upgrade is then disabled. */
  agent: string | null;
  /** The kernel this UI requires; below it the modal warns. */
  required: string;
  /** False when the release tags could not be read: only the verified version is listed, and the modal says so. */
  tagsRead: boolean;
  onUpgrade: (choices: UpgradeChoice[]) => void;
  onDismiss: (forever: boolean) => void;
}

export const UPGRADE_MODAL_CLASS = "catalyst-upgrade-modal";

/** The modal's look: VS Code's own dialog, input and button colours, with fallbacks. */
export const UPGRADE_MODAL_STYLES = `
.${UPGRADE_MODAL_CLASS}-backdrop {
  position: fixed;
  inset: 0;
  z-index: 900;
  display: flex;
  align-items: flex-start;
  justify-content: center;
  padding: 24px 8px;
  background: rgba(0, 0, 0, 0.45);
}
.${UPGRADE_MODAL_CLASS} {
  width: 100%;
  max-width: 420px;
  max-height: calc(100vh - 48px);
  overflow-y: auto;
  padding: 14px 16px;
  border-radius: 6px;
  background: var(--vscode-editorWidget-background, #252526);
  color: var(--vscode-editorWidget-foreground, var(--vscode-foreground, #cccccc));
  border: 1px solid var(--vscode-editorWidget-border, var(--vscode-widget-border, #454545));
  box-shadow: 0 4px 16px var(--vscode-widget-shadow, rgba(0, 0, 0, 0.45));
  font-size: var(--vscode-font-size, 13px);
  --catalyst-title-background: var(--vscode-editorWidget-background, #252526);
}
.${UPGRADE_MODAL_CLASS} h2 { margin: 0 0 8px; font-size: 1.1em; }
.${UPGRADE_MODAL_CLASS} p { margin: 0 0 8px; line-height: 1.4; }
.${UPGRADE_MODAL_CLASS} ul { list-style: none; margin: 0 0 10px; padding: 0; }
.${UPGRADE_MODAL_CLASS} li { display: flex; align-items: center; gap: 8px; padding: 4px 0; }
.${UPGRADE_MODAL_CLASS} li label { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.${UPGRADE_MODAL_CLASS} select {
  background: var(--vscode-dropdown-background, #3c3c3c);
  color: var(--vscode-dropdown-foreground, #cccccc);
  border: 1px solid var(--vscode-dropdown-border, #3c3c3c);
  padding: 2px 4px;
}
.${UPGRADE_MODAL_CLASS} .warning { color: var(--vscode-editorWarning-foreground, #cca700); }
.${UPGRADE_MODAL_CLASS} .agent svg { margin: 0 4px 2px; }
.${UPGRADE_MODAL_CLASS} .agent code { white-space: nowrap; }
.${UPGRADE_MODAL_CLASS} .agent em { font-style: italic; }
.${UPGRADE_MODAL_CLASS} .buttons { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 8px; margin-top: 12px; }
.${UPGRADE_MODAL_CLASS} button {
  padding: 4px 12px;
  border: 1px solid var(--vscode-button-border, transparent);
  border-radius: 2px;
  background: var(--vscode-button-secondaryBackground, #3a3d41);
  color: var(--vscode-button-secondaryForeground, #ffffff);
  cursor: pointer;
  font: inherit;
}
.${UPGRADE_MODAL_CLASS} button.primary {
  background: var(--vscode-button-background, #0e639c);
  color: var(--vscode-button-foreground, #ffffff);
}
.${UPGRADE_MODAL_CLASS} button:disabled { opacity: 0.5; cursor: default; }
.${UPGRADE_MODAL_CLASS} button:focus-visible,
.${UPGRADE_MODAL_CLASS} select:focus-visible,
.${UPGRADE_MODAL_CLASS} input:focus-visible { outline: 1px solid var(--vscode-focusBorder, #007fd4); }
`;

/** What Upgrade sends: every deployment not unchecked, each with its picked version (else its newest). */
export function upgradeChoices(
  offers: UpgradeOffer[],
  unchecked: Partial<Record<string, boolean>>,
  picked: Partial<Record<string, string>>,
): UpgradeChoice[] {
  return offers.flatMap((o) => {
    const version = picked[o.key] ?? o.versions[0];
    return !unchecked[o.key] && version ? [{ key: o.key, version }] : [];
  });
}

export function UpgradeModal({
  offers,
  agent,
  required,
  tagsRead,
  onUpgrade,
  onDismiss,
}: UpgradeModalProps): ReactElement {
  // Every deployment starts checked: only the ones the person unticks are kept here.
  const [unchecked, setUnchecked] = useState<Partial<Record<string, boolean>>>({});
  const [picked, setPicked] = useState<Partial<Record<string, string>>>({});
  const dialog = useRef<HTMLDivElement>(null);

  useEffect(() => {
    dialog.current?.querySelector<HTMLElement>("select, input, button:not(:disabled)")?.focus();
  }, []);

  const choices = upgradeChoices(offers, unchecked, picked);
  const canUpgrade = agent !== null && choices.length > 0;
  const below = offers.filter((o) => o.belowRequired);

  /** Escape closes for now; Tab stays inside the dialog. */
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Escape") {
      e.preventDefault();
      onDismiss(false);
      return;
    }
    if (e.key !== "Tab" || !dialog.current) return;
    const focusable = Array.from(dialog.current.querySelectorAll<HTMLElement>("select, input, button:not(:disabled)"));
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

  return (
    <div className={`${UPGRADE_MODAL_CLASS}-backdrop`}>
      <div
        ref={dialog}
        className={UPGRADE_MODAL_CLASS}
        role="dialog"
        aria-modal="true"
        aria-labelledby="catalyst-upgrade-title"
        onKeyDown={onKeyDown}
      >
        <h2 id="catalyst-upgrade-title">
          {offers.length === 1 ? "A newer catalyst is available" : "Newer catalyst versions are available"}
        </h2>
        <p>Pick the version to upgrade {offers.length === 1 ? "this instance" : "each instance"} to:</p>
        <ul>
          {offers.map((o) => {
            const id = `catalyst-upgrade-${o.key}`;
            return (
              <li key={o.key}>
                <input
                  type="checkbox"
                  id={id}
                  checked={!unchecked[o.key]}
                  aria-label={`Upgrade ${o.name}`}
                  onChange={(e) => {
                    setUnchecked((c) => ({ ...c, [o.key]: !e.target.checked }));
                  }}
                />
                <label htmlFor={id} title={o.key}>
                  {o.name} <span style={{ opacity: 0.75 }}>({o.deployed})</span>
                </label>
                <span aria-hidden="true">→</span>
                <select
                  aria-label={`Version for ${o.name}`}
                  value={picked[o.key] ?? o.versions[0]}
                  disabled={unchecked[o.key]}
                  onChange={(e) => {
                    setPicked((p) => ({ ...p, [o.key]: e.target.value }));
                  }}
                >
                  {o.versions.map((v, i) => (
                    <option key={v} value={v}>
                      {i === 0 ? `${v} (newest)` : v}
                    </option>
                  ))}
                </select>
              </li>
            );
          })}
        </ul>
        {below.length > 0 ? (
          <p className="warning" role="alert">
            {below.map((o) => `"${o.name}"`).join(", ")} {below.length === 1 ? "is" : "are"} below the {required} this
            UI requires — some entities may not parse correctly until upgraded.
          </p>
        ) : null}
        {!tagsRead ? (
          <p className="warning">
            catalyst&apos;s releases could not be read: only the version this UI was verified against is listed.
          </p>
        ) : null}
        <p className="agent">
          {agent ? (
            <>
              Runs <code>/sync-framework</code> with <AgentIcon size={14} />
              <em>{agent}</em>
            </>
          ) : (
            <>
              <AgentIcon size={14} crossed />
              No agent is selected: pick one with Catalyst: Select Agent, the catalyst.agent setting or the agent icon
              in the Instances title, to upgrade.
            </>
          )}
        </p>
        <div className="buttons">
          <button
            type="button"
            onClick={() => {
              onDismiss(true);
            }}
          >
            Don&apos;t ask again
          </button>
          <button
            type="button"
            onClick={() => {
              onDismiss(false);
            }}
          >
            Not now
          </button>
          <button
            type="button"
            className="primary"
            disabled={!canUpgrade}
            onClick={() => {
              if (canUpgrade) onUpgrade(choices);
            }}
          >
            Upgrade
          </button>
        </div>
      </div>
    </div>
  );
}
