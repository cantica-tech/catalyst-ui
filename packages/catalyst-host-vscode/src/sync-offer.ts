import type { UpgradeOffer } from "catalyst-core";
import { upgradeVersions } from "catalyst-core";

/** One instance behind the kernel version this extension build was verified against. */
export interface SyncOffer {
  name: string;
  deployed: string;
  target: string;
  /** Below the version this extension requires: some entities may not parse correctly. */
  belowRequired: boolean;
}

/**
 * The one notification every sync offer shares (REQ-000069-UVqkd7cL):
 * one instance reads as it always has; several are named in one message,
 * those below the required version called out.
 */
export function syncOfferMessage(offers: SyncOffer[], required: string): string {
  if (offers.length === 1) {
    const [o] = offers;
    return o.belowRequired
      ? `"${o.name}" is on catalyst ${o.deployed}, below the ${required} this extension requires — some entities may not parse correctly. Sync to ${o.target}?`
      : `"${o.name}" is on catalyst ${o.deployed}; this extension supports syncing to ${o.target}.`;
  }
  const listed = offers.map((o) => `"${o.name}" (${o.deployed} → ${o.target})`).join(", ");
  const below = offers.filter((o) => o.belowRequired).map((o) => `"${o.name}"`);
  const warning = below.length
    ? ` ${below.join(", ")} ${below.length === 1 ? "is" : "are"} below the ${required} this extension requires — some entities may not parse correctly.`
    : "";
  return `${offers.length} catalyst instances can sync: ${listed}.${warning}`;
}

/**
 * The upgrade modal's offers (REQ-000139-UVqkd7cL, vscode-ONBOARDING-000002-UVqkd7cL): each deployment behind, with
 * the versions it can be upgraded to among `releases` (deployed < v <= verified, newest first; the verified version
 * alone when `releases` is empty). A deployment left with no version is not offered.
 */
export function upgradeOffersFor(
  pending: readonly (SyncOffer & { path: string })[],
  releases: readonly string[],
  verified?: string,
): UpgradeOffer[] {
  return pending.flatMap((p) => {
    const versions = upgradeVersions(p.deployed, releases, verified);
    return versions.length
      ? [{ key: p.path, name: p.name, deployed: p.deployed, versions, belowRequired: p.belowRequired }]
      : [];
  });
}

/**
 * What the Upgrade passes to `/sync-framework` (REQ-000143-UVqkd7cL): the version the person chose, and `--confirmed`,
 * since pressing Upgrade is the confirmation the procedure asks for before `catalyst sync apply`. catalyst applies a
 * plan with no conflict and no step for the person; otherwise it stops after the plan, applying nothing.
 */
export function upgradeArguments(version: string): string {
  return `${version} --confirmed`;
}
