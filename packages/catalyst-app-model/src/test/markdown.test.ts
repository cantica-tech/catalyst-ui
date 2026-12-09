import type { ChainNode } from "catalyst-core";
import { describe, expect, it } from "vitest";

import { markdownOf } from "../markdown.js";

const loc = { file: "x.md", line: 1 };
const node = (fields: Record<string, unknown>) =>
  ({ title: "T", location: loc, references: [], ...fields }) as unknown as ChainNode;

describe("markdownOf (REQ-000135)", () => {
  it("gives an artifact's file, a domain's doc and a rule's own text", () => {
    const text = "# `BUG-000001-Ab3xR9pQ` — A bug\n\n| Field | Value |\n";
    expect(markdownOf(node({ id: "BUG-000001-Ab3xR9pQ", kind: "artifact", fileExists: true, content: text }))).toBe(
      text,
    );
    expect(markdownOf(node({ id: "AUTH", kind: "domain", code: "AUTH", hasDoc: true, content: "# AUTH\n" }))).toBe(
      "# AUTH\n",
    );
    expect(
      markdownOf(
        node({ id: "br-AUTH-000001-Ab3xR9pQ", kind: "rule", title: "Login", description: "✅ working. Text." }),
      ),
    ).toBe("### `br-AUTH-000001-Ab3xR9pQ` Login\n\n✅ working. Text.\n");
  });

  it("gives nothing for what has no text of its own", () => {
    expect(markdownOf(node({ id: "BUG-1", kind: "artifact", fileExists: false, content: "" }))).toBeUndefined();
    expect(markdownOf(node({ id: "AUTH", kind: "domain", hasDoc: false, content: "" }))).toBeUndefined();
    expect(markdownOf(node({ id: "ITEM-1", kind: "row", fields: {} }))).toBeUndefined();
  });
});
