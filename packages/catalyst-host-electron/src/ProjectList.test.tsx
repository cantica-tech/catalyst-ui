import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { ProjectList } from "./ProjectList.js";

const root = "/Users/someone/sources/a-folder-with-quite-a-long-name/averyveryverylongprojectnamewithoutanyhyphen";

describe("ProjectList (electron-DESKTOP-000001-UVqkd7cL)", () => {
  it("shows a long path whole, breaking it to stay within the column (BUG-000111-UVqkd7cL)", () => {
    const html = renderToStaticMarkup(
      <ProjectList
        projects={[{ id: "1", projectRoot: root, corpusRoot: "/criterion" }]}
        onSelect={vi.fn()}
        onOpenStudio={vi.fn()}
      />,
    );
    const button = /<button[^>]*>([^<]*)<\/button>/.exec(html);
    expect(button?.[1]).toBe(root);
    expect(button?.[0]).toContain("max-width:100%");
    expect(button?.[0]).toContain("overflow-wrap:anywhere");
    expect(html).toContain("Open Studio");
  });
});
