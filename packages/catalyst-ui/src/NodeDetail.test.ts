import type { ArtifactNode, ChainNode, RowNode, RuleNode } from "catalyst-core";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { ACTION_ATTRIBUTE, MARKDOWN_ATTRIBUTE, markdownTarget, NodeDetail, panelActionTarget } from "./NodeDetail.js";

function rule(overrides: Partial<RuleNode> & { id: string }): ChainNode {
  return {
    kind: "rule",
    title: overrides.id,
    location: { file: "f.md", line: 1 },
    docPrefix: "env",
    domain: "RUNTIME",
    status: "",
    registeredInRulesIndex: true,
    description: "",
    references: [],
    ...overrides,
  };
}

function bug(overrides: Partial<ArtifactNode> & { id: string }): ChainNode {
  return {
    kind: "artifact",
    typePrefix: overrides.id.split("-")[0],
    title: overrides.id,
    location: { file: "f.md", line: 1 },
    status: "open",
    closed: false,
    links: {},
    registered: true,
    fileExists: true,
    description: "",
    content: "",
    references: [],
    ...overrides,
  };
}

function step(overrides: Partial<ArtifactNode> & { id: string }): ChainNode {
  return {
    kind: "artifact",
    typePrefix: "STEP",
    title: overrides.id,
    location: { file: "f.md", line: 1 },
    links: { Parent: ["REQ-000001"] },
    status: "in-progress",
    closed: false,
    registered: true,
    fileExists: true,
    description: "",
    content: "",
    references: [],
    ...overrides,
  };
}

function roadmap(overrides: Partial<RowNode> & { id: string }): ChainNode {
  return {
    kind: "row",
    typePrefix: "RM",
    title: overrides.id,
    location: { file: "f.md", line: 1 },
    table: "product",
    tableRetired: false,
    description: "",
    status: "Not triaged",
    closed: false,
    fields: {},
    links: {},
    signedOffBy: "alice",
    references: [],
    ...overrides,
  };
}

describe("NodeDetail", () => {
  it("renders the node's id, kind, title, and status", () => {
    const html = renderToStaticMarkup(
      NodeDetail({
        node: rule({
          id: "env-RUNTIME-001",
          title: "Language and runtime",
          status: "✅",
        }),
        upstream: [],
        downstream: [],
      }),
    );

    expect(html).toContain("env-RUNTIME-001");
    expect(html).toContain("Language and runtime");
    expect(html).toContain("✅");
  });

  it("renders upstream and downstream node lists", () => {
    const html = renderToStaticMarkup(
      NodeDetail({
        node: rule({ id: "env-RUNTIME-001", title: "Language and runtime" }),
        upstream: [rule({ id: "rr-META-003", title: "Unique ids" })],
        downstream: [rule({ id: "env-RUNTIME-002", title: "Downstream rule" })],
      }),
    );

    expect(html).toContain("Justified by");
    expect(html).toContain("rr-META-003");
    expect(html).toContain("Produces");
    expect(html).toContain("env-RUNTIME-002");
  });

  it("lists a requirement's steps in its downstream (Produces) section", () => {
    const html = renderToStaticMarkup(
      NodeDetail({
        node: bug({
          id: "REQ-000001",
          title: "Core parser",
        }),
        upstream: [],
        downstream: [step({ id: "STEP-000001", title: "Wire up the tokenizer" })],
      }),
    );

    expect(html).toContain("Produces");
    expect(html).toContain("STEP-000001");
  });

  it("lists a requirement's tests in its downstream (Produces) section", () => {
    const html = renderToStaticMarkup(
      NodeDetail({
        node: bug({
          id: "REQ-000001",
          title: "Core parser",
        }),
        upstream: [],
        downstream: [
          bug({
            id: "TEST-000001",
            status: "passing",
            title: "Parser round trip",
          }),
        ],
      }),
    );

    expect(html).toContain("Produces");
    expect(html).toContain("TEST-000001");
  });

  it("renders 'None.' for empty upstream/downstream lists", () => {
    const html = renderToStaticMarkup(
      NodeDetail({
        node: rule({ id: "env-RUNTIME-001", title: "x" }),
        upstream: [],
        downstream: [],
      }),
    );

    const noneCount = html.split("None.").length - 1;
    expect(noneCount).toBe(2);
  });

  it("renders a node's own description when present, for any entity kind", () => {
    const html = renderToStaticMarkup(
      NodeDetail({
        node: rule({
          id: "env-RUNTIME-001",
          description: "Runtime must pin an exact Node version.",
        }),
        upstream: [],
        downstream: [],
      }),
    );

    expect(html).toContain("Runtime must pin an exact Node version.");
  });

  it("renders nothing extra when a node has no description", () => {
    const withDescription = renderToStaticMarkup(
      NodeDetail({
        node: rule({ id: "env-RUNTIME-001", description: "Some text." }),
        upstream: [],
        downstream: [],
      }),
    );
    const withoutDescription = renderToStaticMarkup(
      NodeDetail({
        node: rule({ id: "env-RUNTIME-001", description: "" }),
        upstream: [],
        downstream: [],
      }),
    );

    const paragraphDelta = withDescription.split("<p>").length - withoutDescription.split("<p>").length;
    expect(paragraphDelta).toBe(1);
    expect(withoutDescription).not.toContain("Some text.");
  });

  it("renders a roadmap node's description exactly once, not duplicated by RowDetails", () => {
    const html = renderToStaticMarkup(
      NodeDetail({
        node: roadmap({
          id: "RM-000001",
          description: "A longer summary of this idea.",
        }),
        upstream: [],
        downstream: [],
      }),
    );

    const occurrences = html.split("A longer summary of this idea.").length - 1;
    expect(occurrences).toBe(1);
  });

  it("renders the full backing document's content, not just the short description, as formatted HTML", () => {
    const html = renderToStaticMarkup(
      NodeDetail({
        node: bug({
          id: "BUG-000001",
          description: "Login silently fails on an expired token.",
          content:
            "# `BUG-000001` — Broken login\n\n## Description\n\nLogin silently fails on an expired token.\n\n## Reproduction\n\n- Sign in\n- Wait for the token to expire\n- Refresh the page\n\n## Root cause\n\n`auth.ts:42`",
        }),
        upstream: [],
        downstream: [],
      }),
    );

    expect(html).toContain("Details");
    expect(html).toContain("<h2>Reproduction</h2>");
    expect(html).toContain("<li>Sign in</li>");
    expect(html).toContain("<h2>Root cause</h2>");
    expect(html).toContain("<code>auth.ts:42</code>");
  });

  it("prefers the full content over the short description when both are present", () => {
    const html = renderToStaticMarkup(
      NodeDetail({
        node: bug({
          id: "BUG-000001",
          description: "Short summary.",
          content: "## Description\n\nShort summary.\n\n## Fix plan\n\nRevert the change.",
        }),
        upstream: [],
        downstream: [],
      }),
    );

    expect(html).toContain("Fix plan");
    expect(html).toContain("Revert the change.");
  });

  it("shows no Details section when a node has neither content nor description", () => {
    const html = renderToStaticMarkup(
      NodeDetail({
        node: bug({ id: "BUG-000001", description: "", content: "" }),
        upstream: [],
        downstream: [],
      }),
    );

    expect(html).not.toContain("Details");
  });
});

describe("NodeDetail entity references (REQ-000014)", () => {
  it("links cited IDs in the details and the upstream list, with the hover", () => {
    const target = rule({
      id: "env-RUNTIME-000001-Ab3xR9pQ",
      title: "Node 20",
    });
    const html = renderToStaticMarkup(
      NodeDetail({
        node: bug({
          id: "BUG-000001-Ab3xR9pQ",
          content: "Breaks `env-RUNTIME-000001-Ab3xR9pQ`.\n\n```\nenv-RUNTIME-000001-Ab3xR9pQ\n```",
        }),
        upstream: [target],
        downstream: [],
        references: {
          "env-RUNTIME-000001-Ab3xR9pQ": {
            id: "env-RUNTIME-000001-Ab3xR9pQ",
            kind: "rule",
            name: "Node 20",
            summary: "The runtime is Node 20.",
          },
        },
      }),
    );
    // the details and the upstream list; never inside the code block
    expect(html.match(/class="catalyst-ref"/g)).toHaveLength(2);
    expect(html).toContain('title="Node 20 — The runtime is Node 20."');
    expect(html).toContain("<pre><code>env-RUNTIME-000001-Ab3xR9pQ");
  });

  it("shows View Markdown only for a host that asks, the button carrying the item's ID (REQ-000135)", () => {
    const node = bug({ id: "BUG-000050-UVqkd7cL" });
    const without = renderToStaticMarkup(NodeDetail({ node, upstream: [], downstream: [] }));
    expect(without).not.toContain("View Markdown");
    const html = renderToStaticMarkup(NodeDetail({ node, upstream: [], downstream: [], markdownButton: true }));
    expect(html).toContain(`${MARKDOWN_ATTRIBUTE}="BUG-000050-UVqkd7cL"`);
    expect(html).toContain("View Markdown");
    const page = new DOMParser().parseFromString(html, "text/html");
    const button = page.querySelector(`[${MARKDOWN_ATTRIBUTE}]`);
    expect(markdownTarget(button)).toBe("BUG-000050-UVqkd7cL");
    expect(markdownTarget(page.querySelector("h1 code"))).toBeUndefined();
    expect(markdownTarget(null)).toBeUndefined();
  });

  it("shows Move to…, the offer to close and Publish only when its host asks, each button naming its action (REQ-000136)", () => {
    const node = bug({ id: "REQ-000136-UVqkd7cL", status: "Active" });
    const plain = renderToStaticMarkup(NodeDetail({ node, upstream: [], downstream: [] }));
    expect(plain).not.toContain(ACTION_ATTRIBUTE);
    const html = renderToStaticMarkup(
      NodeDetail({
        node,
        upstream: [],
        downstream: [],
        statusButton: true,
        readyToClose: "all its 3 steps are closed",
        unpublished: 2,
      }),
    );
    expect(html).toContain("Ready to close: all its 3 steps are closed.");
    expect(html).toContain("2 changes not published.");
    const page = new DOMParser().parseFromString(html, "text/html");
    const targets = Array.from(page.querySelectorAll(`[${ACTION_ATTRIBUTE}]`), (b) => panelActionTarget(b));
    expect(targets).toEqual([
      { action: "status", id: "REQ-000136-UVqkd7cL" },
      { action: "close", id: "REQ-000136-UVqkd7cL" },
      { action: "publish", id: "REQ-000136-UVqkd7cL" },
    ]);
    expect(panelActionTarget(page.querySelector("h1 code"))).toBeUndefined();
  });
});
