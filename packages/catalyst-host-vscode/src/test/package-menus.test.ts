import * as assert from "assert";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

/** The Users panel's login and logout buttons (REQ-000075-UVqkd7cL), as package.json contributes them. */

const ROOT = join(__dirname, "..", "..");

interface MenuEntry {
  command: string;
  when?: string;
  group?: string;
}
interface Command {
  command: string;
  title: string;
  icon?: string | { light: string; dark: string };
}
interface Manifest {
  contributes: { commands: Command[]; menus: Record<string, MenuEntry[]> };
}

const manifest = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")) as Manifest;
const usersTitle = manifest.contributes.menus["view/title"].filter((m) => m.when?.includes("view == catalystUsers"));
const entry = (command: string) => usersTitle.find((m) => m.command === command);
const order = (m: MenuEntry | undefined) => Number(/^navigation@(\d+)$/.exec(m?.group ?? "")?.[1] ?? NaN);

const ignored = readFileSync(join(ROOT, ".vscodeignore"), "utf8")
  .split("\n")
  .map((line) => line.trim())
  .filter((line) => line && !line.startsWith("#") && !line.startsWith("!"));

/** A command's light and dark icons: both under resources/icons/, present, and not excluded from the .vsix. */
function assertPackagedIcons(id: string, name: string): void {
  const icon = manifest.contributes.commands.find((c) => c.command === id)?.icon;
  assert.ok(icon && typeof icon === "object", `${id} has a light and a dark icon`);
  assert.deepStrictEqual(
    [icon.light, icon.dark],
    [`resources/icons/${name}-light.svg`, `resources/icons/${name}-dark.svg`],
  );
  for (const path of [icon.light, icon.dark]) {
    assert.ok(existsSync(join(ROOT, path)), `${path} exists`);
    assert.ok(
      !ignored.some((pattern) => pattern.startsWith("resources") || pattern.includes(".svg")),
      `${path} is not excluded from the .vsix by .vscodeignore`,
    );
  }
}

describe("the Users panel's login and logout buttons (REQ-000075-UVqkd7cL)", () => {
  it("shows log-in while no one is logged in and log-out while someone is", () => {
    assert.strictEqual(entry("catalyst.iam.login")?.when, "view == catalystUsers && !catalyst.users.loggedIn");
    assert.strictEqual(entry("catalyst.iam.logout")?.when, "view == catalystUsers && catalyst.users.loggedIn");
  });

  it("puts the button left of the refresh", () => {
    const refresh = order(entry("catalyst.users.refresh"));
    assert.ok(order(entry("catalyst.iam.login")) < refresh);
    assert.ok(order(entry("catalyst.iam.logout")) < refresh);
  });

  it("no longer offers the login in a user's context menu", () => {
    const context = manifest.contributes.menus["view/item/context"] ?? [];
    assert.ok(!context.some((m) => m.command === "catalyst.iam.login" || m.command === "catalyst.iam.logout"));
  });

  it("gives both commands light and dark icons that exist and are packaged", () => {
    assertPackagedIcons("catalyst.iam.login", "log-in");
    assertPackagedIcons("catalyst.iam.logout", "log-out");
  });
});

describe("the Users panel's power switch (vscode-IAM-000004-UVqkd7cL, REQ-000138-UVqkd7cL)", () => {
  const SWITCH: [string, string, string, string][] = [
    // command, the state it shows for, its icons, its title: what its hover says (STEP-000114-UVqkd7cL)
    ["catalyst.iam.power.off", "off", "power-off", "click to start"],
    ["catalyst.iam.power.failed", "failed", "power-failed", "click to start"],
    ["catalyst.iam.power.starting", "starting", "power-starting", "starting"],
    ["catalyst.iam.power.stopping", "stopping", "power-starting", "stopping"],
    ["catalyst.iam.power.running", "running", "power-running", "started"],
  ];
  const commands = manifest.contributes.commands as (Command & { enablement?: string })[];

  it("shows one command per state, each only for its own", () => {
    for (const [id, state] of SWITCH)
      assert.strictEqual(entry(id)?.when, `view == catalystUsers && catalyst.users.service == ${state}`);
  });

  it("says its state on hover: click to start, starting, stopping or started", () => {
    for (const [id, , , title] of SWITCH) assert.strictEqual(commands.find((c) => c.command === id)?.title, title, id);
  });

  it("sits right of Refresh Users, all five in the same place", () => {
    const refresh = order(entry("catalyst.users.refresh"));
    for (const [id] of SWITCH) assert.strictEqual(order(entry(id)), refresh + 1, id);
  });

  it("no longer shows the old start button left of the login", () => {
    assert.ok(!usersTitle.some((m) => m.when?.includes("catalyst.users.providerDown")));
  });

  it("has the power icons, light and dark, packaged", () => {
    for (const [id, , icon] of SWITCH) assertPackagedIcons(id, icon);
  });

  it("colours them black (light grey in a dark theme), red, green and dark grey", () => {
    const fill = (name: string) => /fill="(#[0-9A-F]{6})"/.exec(readFileSync(join(ROOT, name), "utf8"))?.[1];
    assert.strictEqual(fill("resources/icons/power-off-light.svg"), "#000000");
    assert.strictEqual(fill("resources/icons/power-off-dark.svg"), "#C5C5C5");
    for (const theme of ["light", "dark"]) {
      const [r, g, b] = [1, 3, 5].map((i) =>
        parseInt(fill(`resources/icons/power-running-${theme}.svg`)!.slice(i, i + 2), 16),
      );
      assert.ok(g > r && g > b, `running is green (${theme})`);
      const [fr, fg, fb] = [1, 3, 5].map((i) =>
        parseInt(fill(`resources/icons/power-failed-${theme}.svg`)!.slice(i, i + 2), 16),
      );
      assert.ok(fr > fg && fr > fb, `failed is red (${theme})`);
      const grey = fill(`resources/icons/power-starting-${theme}.svg`)!;
      assert.ok(grey.slice(1, 3) === grey.slice(3, 5) && grey.slice(3, 5) === grey.slice(5, 7), `a grey (${theme})`);
    }
  });

  it("blinks the grey one and never enables it", () => {
    for (const theme of ["light", "dark"])
      assert.match(
        readFileSync(join(ROOT, `resources/icons/power-starting-${theme}.svg`), "utf8"),
        /<animate attributeName="opacity"[^>]*repeatCount="indefinite"/,
      );
    for (const [id, state] of SWITCH)
      assert.strictEqual(
        commands.find((c) => c.command === id)?.enablement,
        state === "starting" || state === "stopping" ? "false" : undefined,
        id,
      );
  });

  it("keeps Start catalyst-users in the Command Palette, Stop while it runs, and the switch's commands out", () => {
    const palette = manifest.contributes.menus.commandPalette;
    assert.strictEqual(
      manifest.contributes.commands.find((c) => c.command === "catalyst.iam.startProvider")?.title,
      "Catalyst: Start catalyst-users",
    );
    assert.ok(!palette.some((m) => m.command === "catalyst.iam.startProvider"));
    assert.strictEqual(
      palette.find((m) => m.command === "catalyst.iam.stopProvider")?.when,
      "catalyst.users.service == running",
    );
    for (const [id] of SWITCH) assert.strictEqual(palette.find((m) => m.command === id)?.when, "false", id);
  });
});

describe("the Instances view's Set Criterion Repo button", () => {
  it("is titled Set Criterion Repo, with its own light and dark icons, in the view's title bar", () => {
    const command = manifest.contributes.commands.find((c) => c.command === "catalyst.configureCriterion");
    assert.strictEqual(command?.title, "Catalyst: Set Criterion Repo…");
    assertPackagedIcons("catalyst.configureCriterion", "upload-repo");
    const entry = manifest.contributes.menus["view/title"].find((m) => m.command === "catalyst.configureCriterion");
    assert.strictEqual(entry?.when, "view == catalystChainInspector");
    assert.strictEqual(entry.group, "navigation@4");
  });
});

interface Keybinding {
  command: string;
  key: string;
  mac?: string;
  when?: string;
}
const command = (id: string) =>
  (manifest.contributes.commands as (Command & { category?: string; enablement?: string })[]).find(
    (c) => c.command === id,
  );

describe("Catalyst: Search Items (REQ-000076-UVqkd7cL)", () => {
  it("is a search button first in the Instances view's title bar", () => {
    assert.deepStrictEqual(command("catalyst.searchInstances"), {
      command: "catalyst.searchInstances",
      title: "Search Items",
      category: "Catalyst",
      icon: "$(search)",
    });
    const instances = manifest.contributes.menus["view/title"].filter(
      (m) => m.when === "view == catalystChainInspector",
    );
    const sorted = [...instances].sort((a, b) => order(a) - order(b));
    assert.strictEqual(sorted[0].command, "catalyst.searchInstances");
    assert.strictEqual(new Set(instances.map(order)).size, instances.length, "each button its own place");
  });

  it("is bound to Ctrl+Alt+F (Cmd+Alt+F) while the Instances view has focus", () => {
    const bindings = (manifest.contributes as unknown as { keybindings: Keybinding[] }).keybindings;
    assert.deepStrictEqual(
      bindings.filter((k) => k.command === "catalyst.searchInstances"),
      [
        {
          command: "catalyst.searchInstances",
          key: "ctrl+alt+f",
          mac: "cmd+alt+f",
          when: "focusedView == catalystChainInspector",
        },
      ],
    );
  });
});

describe("Close Bug and Reopen Bug (REQ-000077-UVqkd7cL)", () => {
  const context = manifest.contributes.menus["view/item/context"] ?? [];
  const when = (id: string) => context.find((m) => m.command === id)?.when;
  const V = "view == catalystChainInspector";

  it("keeps Close Bug and Reopen Bug, now the bug's menu's Move to states in the extension-drawn tree", () => {
    // REQ-000125-UVqkd7cL: catalyst's own menu replaces VS Code's item menu on the Instances view
    assert.strictEqual(when("catalyst.closeBug"), undefined);
    assert.strictEqual(when("catalyst.reopenBug"), undefined);
    assert.ok(!context.some((m) => m.when?.includes(V)));
    assert.strictEqual(command("catalyst.closeBug")?.title, "Close Bug");
    assert.strictEqual(command("catalyst.reopenBug")?.title, "Reopen Bug");
  });

  it("keeps their greyed-out twins, saying why, where catalyst would refuse the signer /status", () => {
    for (const id of ["catalyst.closeBug.denied", "catalyst.reopenBug.denied"]) {
      assert.strictEqual(command(id)?.enablement, "false");
      assert.match(command(id)?.title ?? "", /\(needs the \/status grant\)$/);
    }
    for (const id of ["catalyst.closeBug", "catalyst.reopenBug"])
      assert.strictEqual(command(id)?.enablement, undefined);
  });

  it("keeps all four out of the Command Palette: they act on a node", () => {
    const palette = manifest.contributes.menus.commandPalette;
    for (const id of [
      "catalyst.closeBug",
      "catalyst.reopenBug",
      "catalyst.closeBug.denied",
      "catalyst.reopenBug.denied",
    ])
      assert.strictEqual(palette.find((m) => m.command === id)?.when, "false");
  });
});
