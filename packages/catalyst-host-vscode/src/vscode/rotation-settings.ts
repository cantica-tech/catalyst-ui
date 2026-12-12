import {
  readMachineSettings,
  resetMachineSetting,
  setMachineSetting,
  type MachineSettingsValues,
  type SettingsWrite,
} from "catalyst-core";
import * as vscode from "vscode";

import { pullPlan, pushPlan, ROTATION_SECTION, type PushAction, type UserValue } from "../rotation-sync.js";

/**
 * Keeps the Rotation settings (`vscode-INSPECTOR-000005-UVqkd7cL`, REQ-000144-UVqkd7cL) in step with catalyst's, both
 * ways: on activation catalyst's values are written into the user settings where they differ; a change made in VS Code
 * is written through `catalyst settings set` (or `reset`), and when catalyst refuses it the person is told why and
 * the setting is put back to catalyst's value. Only one sync runs at a time; a change arriving meanwhile is handled
 * after it.
 */
export class RotationSettingsSync implements vscode.Disposable {
  /** The values catalyst holds, as last read; undefined until catalyst has answered. */
  private held: MachineSettingsValues | undefined;
  private queue: Promise<void> = Promise.resolve();
  private readonly subscription: vscode.Disposable;

  constructor(private readonly log: (line: string) => void) {
    this.subscription = vscode.workspace.onDidChangeConfiguration((e) => {
      if (e.affectsConfiguration(ROTATION_SECTION)) this.enqueue(() => this.push());
    });
    this.enqueue(async () => {
      await this.pull();
    });
  }

  dispose(): void {
    this.subscription.dispose();
  }

  /** Resolves once every sync started so far is done (for a caller that waits on it). */
  settled(): Promise<void> {
    return this.queue;
  }

  private enqueue(work: () => Promise<void>): void {
    this.queue = this.queue.then(work).catch((error: unknown) => {
      this.log(`catalyst settings: ${error instanceof Error ? error.message : String(error)}`);
    });
  }

  private userValue(): UserValue {
    const config = vscode.workspace.getConfiguration("catalyst");
    return (setting) => config.inspect(setting)?.globalValue;
  }

  /** Reads catalyst's values and writes into the user settings those VS Code does not show. False: catalyst could not say. */
  private async pull(): Promise<boolean> {
    const answer = await readMachineSettings();
    if (!answer.ok) {
      // an older catalyst has no `settings` command: the settings view keeps its defaults, nothing is written
      this.log(`catalyst settings show: ${answer.error}`);
      return false;
    }
    this.held = answer.value.settings;
    const config = vscode.workspace.getConfiguration("catalyst");
    for (const { setting, value } of pullPlan(this.held, this.userValue())) {
      await config.update(setting, value, vscode.ConfigurationTarget.Global);
    }
    return true;
  }

  /** Writes VS Code's changed values through catalyst; on a refusal, says why and puts catalyst's values back. */
  private async push(): Promise<void> {
    if (!this.held && !(await this.pull())) {
      void vscode.window.showErrorMessage(
        "Catalyst: the rotation settings could not be saved: catalyst could not read its settings (catalyst settings show). Is catalyst installed and recent enough?",
      );
      return;
    }
    const held = this.held;
    if (!held) return;
    const actions = pushPlan(held, this.userValue());
    if (actions.length === 0) return; // VS Code already shows catalyst's values: our own pull, or no rotation change
    const refusals: string[] = [];
    for (const action of actions) {
      const result = await this.apply(action);
      if (!result.ok) refusals.push(`catalyst.${action.setting}: ${result.error}`);
    }
    if (refusals.length > 0) {
      void vscode.window.showErrorMessage(`Catalyst: a rotation setting was not saved. ${refusals.join("; ")}`);
    }
    // read catalyst again either way: what it now holds is what the settings view shows (a refusal is reverted)
    await this.pull();
  }

  private apply(action: PushAction): Promise<SettingsWrite> {
    switch (action.kind) {
      case "set":
        return setMachineSetting(action.key, action.value);
      case "reset":
        return resetMachineSetting(action.key);
      case "invalid":
        return Promise.resolve({ ok: false, error: `${JSON.stringify(action.value)} is not a value it allows` });
    }
  }
}
