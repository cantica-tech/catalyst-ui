/**
 * The badge the Catalyst activity-bar icon carries (vscode-INSPECTOR-000006-UVqkd7cL, REQ-000146-UVqkd7cL): the
 * number of items under every deployment's Needs you, set as the Instances view's badge, which VS Code draws on the
 * view container's icon. Kept free of `vscode` so it is tested without VS Code.
 */

/** A view badge, shaped as VS Code's `ViewBadge`. */
export interface NeedsYouBadge {
  /** The number drawn on the icon. */
  value: number;
  /** The number in words, shown on hover and read by screen readers. */
  tooltip: string;
}

/**
 * The badge for `count` items that need the person: none at zero, so the icon is plain when nothing waits.
 *
 * @param count how many items the Needs you groups list, over every deployment.
 * @returns the badge, or `undefined` for no badge.
 */
export function needsYouBadge(count: number): NeedsYouBadge | undefined {
  if (count <= 0) return undefined;
  return { value: count, tooltip: count === 1 ? "1 item needs you" : `${String(count)} items need you` };
}
