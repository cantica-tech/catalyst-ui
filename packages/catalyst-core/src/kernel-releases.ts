import { execFile } from "node:child_process";

import { VERIFIED_KERNEL_VERSION } from "./kernel-version.js";
import { compareVersions } from "./versioning.js";

/**
 * The catalyst versions a deployment can be upgraded to (REQ-000139-UVqkd7cL,
 * vscode-ONBOARDING-000002-UVqkd7cL): the release tags of the catalyst
 * repository, newer than what the deployment runs and never above the kernel
 * this build was verified against (B-08), newest first.
 */

/** Where catalyst's releases are tagged, unless the `catalyst.releaseSourceUrl` setting says otherwise. */
export const DEFAULT_RELEASE_SOURCE_URL = "git@github.com:cantica-tech/catalyst.git";

/** A release version: plain `X.Y.Z`, as catalyst tags them (a leading `v` is dropped first). */
const RELEASE = /^\d+\.\d+\.\d+$/;

/**
 * The release versions in `git ls-remote --tags` output: one `<sha>\trefs/tags/<tag>`
 * per line, a peeled `^{}` line repeating its tag. A leading `v` is dropped; anything
 * that is not then a plain `X.Y.Z` (a pre-release, a stray tag) is skipped. Each
 * version once, in the order first met.
 */
export function parseReleaseTags(lsRemote: string): string[] {
  const seen = new Set<string>();
  for (const line of lsRemote.split(/\r?\n/)) {
    const [, ref = ""] = line.split("\t");
    if (!ref.startsWith("refs/tags/")) continue;
    const tag = ref
      .trim()
      .slice("refs/tags/".length)
      .replace(/\^\{\}$/, "");
    const version = tag.startsWith("v") ? tag.slice(1) : tag;
    if (RELEASE.test(version)) seen.add(version);
  }
  return [...seen];
}

/**
 * The versions to offer a deployment on `deployed`: those of `releases` with
 * `deployed < v <= verified`, newest first. When `releases` is empty (the tags
 * could not be read), the verified version alone, still only when it is newer.
 * Never a downgrade, never above `verified`.
 */
export function upgradeVersions(
  deployed: string,
  releases: readonly string[],
  verified: string = VERIFIED_KERNEL_VERSION,
): string[] {
  const candidates = releases.length > 0 ? releases : [verified];
  const offered = candidates.filter((v) => compareVersions(v, deployed) > 0 && compareVersions(v, verified) <= 0);
  return [...new Set(offered)].sort((a, b) => compareVersions(b, a));
}

/** What reading the tags gave: the versions, or why there are none. */
export type ReleaseTags = { ok: true; versions: string[] } | { ok: false; reason: string };

/**
 * Read the release tags at `url` with `git ls-remote --tags`: no shell, no
 * prompt (`GIT_TERMINAL_PROMPT=0`, SSH in batch mode), and a timeout, so an
 * unreachable or private repository fails quietly instead of asking for a
 * password. Never rejects.
 */
export function readReleaseTags(url: string = DEFAULT_RELEASE_SOURCE_URL, timeoutMs = 15000): Promise<ReleaseTags> {
  return new Promise((resolve) => {
    execFile(
      "git",
      ["ls-remote", "--tags", "--", url],
      {
        timeout: timeoutMs,
        maxBuffer: 4 * 1024 * 1024,
        env: { ...process.env, GIT_TERMINAL_PROMPT: "0", GIT_SSH_COMMAND: "ssh -o BatchMode=yes" },
      },
      (error, stdout, stderr) => {
        if (error) {
          resolve({ ok: false, reason: (stderr.trim() || error.message).slice(0, 500) });
          return;
        }
        resolve({ ok: true, versions: parseReleaseTags(stdout) });
      },
    );
  });
}
