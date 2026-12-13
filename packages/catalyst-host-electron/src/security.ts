/**
 * Pure checks for everything the renderer can ask the main process to do
 * (B-02). The renderer shows corpus text from a cloned repository, so it
 * is treated as untrusted: every IPC argument is type-checked and bounded
 * here before main acts on it, and a slash command must be one the
 * project actually provides — a command (or alias) of §4 of its
 * criterion's composed `CODE-OF-CONDUCT.md`, as `discoverSlashCommands`
 * reads it — never a free string.
 */

import {
  isRotationKey,
  parseRotationValue,
  type RotationKey,
  type RotationValue,
} from "catalyst-core/rotation-settings";

/** Longest args / follow-up text forwarded to an agent. */
export const MAX_AGENT_TEXT_LENGTH = 2000;
const MAX_ID_LENGTH = 200;
const COMMAND_NAME = /^[a-z0-9][a-z0-9-]{0,63}$/;
// Any C0 control character (newline included) or DEL: a newline would
// smuggle a second prompt line into the agent's stdin.
// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;

export type Checked<T> = ({ ok: true } & T) | { ok: false; error: string };

function checkText(value: unknown, what: string): Checked<{ text: string }> {
  if (typeof value !== "string") return { ok: false, error: `${what} must be text.` };
  if (value.length > MAX_AGENT_TEXT_LENGTH)
    return {
      ok: false,
      error: `${what} is longer than ${MAX_AGENT_TEXT_LENGTH} characters.`,
    };
  if (CONTROL_CHARS.test(value)) return { ok: false, error: `${what} must be a single line of text.` };
  return { ok: true, text: value };
}

export function isProjectId(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= MAX_ID_LENGTH && !CONTROL_CHARS.test(value);
}

export function validateSlashCommandRequest(
  projectId: unknown,
  name: unknown,
  args: unknown,
  allowedNames: readonly string[],
): Checked<{ name: string; args: string }> {
  if (!isProjectId(projectId)) return { ok: false, error: "Unknown project." };
  if (typeof name !== "string" || !COMMAND_NAME.test(name)) return { ok: false, error: "Not a slash command name." };
  if (!allowedNames.includes(name))
    return {
      ok: false,
      error: `/${name} is not a command this project provides.`,
    };
  const checked = checkText(args, "Arguments");
  if (!checked.ok) return checked;
  return { ok: true, name, args: checked.text };
}

export function validateAgentInput(projectId: unknown, text: unknown): Checked<{ text: string }> {
  if (!isProjectId(projectId)) return { ok: false, error: "Unknown project." };
  return checkText(text, "Input");
}

/**
 * A rotation setting the Settings panel asks to change (electron-DESKTOP-000004-UVqkd7cL, REQ-000144-UVqkd7cL): a key
 * `catalyst settings` takes, and a value it allows, or null for a reset to catalyst's default. Anything else is refused
 * before catalyst runs.
 */
export function validateRotationChange(
  key: unknown,
  value: unknown,
): Checked<{ key: RotationKey; value: RotationValue | null }> {
  if (!isRotationKey(key)) return { ok: false, error: "Not a rotation setting." };
  if (value === null) return { ok: true, key, value: null };
  const checked = parseRotationValue(key, value);
  if (checked === undefined) return { ok: false, error: `Not a value ${key} allows.` };
  return { ok: true, key, value: checked };
}

/**
 * The window's only page. A strict CSP is the second layer behind the
 * sanitised Markdown renderer: no inline or remote script (only the
 * bundled renderer, by nonce), no plugins, frames, forms or base rewrite.
 * Inline `style` is allowed because React views set style attributes.
 */
/**
 * The same page with its script inline: a `data:` page may not load a `file:`
 * script (the packaged app's), so the code goes in under the nonce; a
 * `</script` in it is escaped so it cannot end the element.
 */
export function renderInlineHtml(code: string, nonce: string): string {
  const body = `<script nonce="${nonce}">${code.replace(/<\/script/gi, () => "<\\/script")}</script>`;
  // a function, so `$&` and the like in the code are kept as written, never read as patterns
  return renderIndexHtml("", nonce).replace(`<script nonce="${nonce}" src=""></script>`, () => body);
}

export function renderIndexHtml(scriptSrc: string, nonce: string): string {
  const csp = [
    "default-src 'none'",
    `script-src 'nonce-${nonce}'`,
    "style-src 'unsafe-inline'",
    "img-src data:",
    "connect-src 'none'",
    "object-src 'none'",
    "frame-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
  ].join("; ");
  return `<!DOCTYPE html>
<html>
<head>
<meta charset="UTF-8" />
<meta http-equiv="Content-Security-Policy" content="${csp}" />
</head>
<body>
<div id="root"></div>
<script nonce="${nonce}" src="${scriptSrc}"></script>
</body>
</html>`;
}
