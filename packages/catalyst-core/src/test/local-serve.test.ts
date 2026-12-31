import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import { startLocalServe, stopLocalServes } from "../catalyst-source.js";

/** A stand-in for `catalyst serve --local`: says hello when told to, then stays until it is stopped. */
function fakeServe(answers: boolean): string[] {
  const dir = mkdtempSync(join(tmpdir(), "local-serve-"));
  const script = join(dir, "catalyst.cjs");
  const hello = JSON.stringify({ url: "http://127.0.0.1:1", token: "t" });
  writeFileSync(
    script,
    `
${answers ? `console.log(${JSON.stringify(hello)});` : ""}
setInterval(() => undefined, 1000);`,
  );
  return [process.execPath, script];
}

/** Whether the process exists. */
function runs(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

/** Waits until `check` holds, or fails after 10 s. */
async function until(check: () => boolean): Promise<void> {
  await expect.poll(check, { timeout: 10000, interval: 20 }).toBe(true);
}

describe("stopLocalServes (electron-DESKTOP-000001-UVqkd7cL)", () => {
  afterEach(() => {
    stopLocalServes();
  });

  it("ends every server that answered", async () => {
    const servers = await Promise.all([startLocalServe("/a", fakeServe(true)), startLocalServe("/b", fakeServe(true))]);
    const pids = servers.map((s) => s.child.pid!);
    expect(pids.every(runs)).toBe(true);
    stopLocalServes();
    await until(() => !pids.some(runs));
  }, 30000);

  it("ends a server that is still starting, whose caller is told", async () => {
    const started = startLocalServe("/a", fakeServe(false));
    stopLocalServes();
    await expect(started).rejects.toThrow(/catalyst serve --local: exited/);
  }, 30000);
});
