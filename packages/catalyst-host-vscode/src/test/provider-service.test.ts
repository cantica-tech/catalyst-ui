import * as assert from "assert";

import {
  DEFAULT_ISSUER,
  providerIssuer,
  serviceState,
  startArgs,
  startProvider,
  stopArgs,
  stopProvider,
  type RunCatalyst,
} from "../provider-service.js";

/** A catalyst that answers one result, keeping the arguments it was run with. */
function catalyst(ok: boolean, output = "", error = ""): RunCatalyst & { calls: string[][] } {
  const calls: string[][] = [];
  const run = (args: string[]) => {
    calls.push(args);
    return Promise.resolve({ ok, output, error });
  };
  return Object.assign(run, { calls });
}

describe("the provider's issuer for the start button (vscode-IAM-000004-UVqkd7cL)", () => {
  it("is the one catalyst identity status gives", async () => {
    const run = catalyst(true, JSON.stringify({ provider: "keycloak", issuer: "https://id.example.com/realms/x " }));
    assert.strictEqual(await providerIssuer(run), "https://id.example.com/realms/x");
    assert.deepStrictEqual(run.calls, [["identity", "status", "--json"]]);
  });

  it("falls back to catalyst-users' local realm with no project, a failure, no JSON or another provider", async () => {
    assert.strictEqual(await providerIssuer(undefined), DEFAULT_ISSUER);
    assert.strictEqual(await providerIssuer(catalyst(false, "", "no deployment")), DEFAULT_ISSUER);
    assert.strictEqual(await providerIssuer(catalyst(true, "identity: keycloak")), DEFAULT_ISSUER);
    assert.strictEqual(await providerIssuer(catalyst(true, JSON.stringify({ provider: "jōshi" }))), DEFAULT_ISSUER);
  });
});

describe("Start catalyst-users (vscode-IAM-000004-UVqkd7cL)", () => {
  it("runs catalyst identity start, with --dir only when a folder was chosen", async () => {
    assert.deepStrictEqual(startArgs(), ["identity", "start"]);
    assert.deepStrictEqual(startArgs("/src/catalyst-users"), ["identity", "start", "--dir", "/src/catalyst-users"]);
    const run = catalyst(true, "catalyst-users ready: `docker compose up -d` in /src/catalyst-users\n");
    const outcome = await startProvider(run, "/src/catalyst-users");
    assert.deepStrictEqual(outcome, {
      kind: "done",
      message: "catalyst-users ready: `docker compose up -d` in /src/catalyst-users",
    });
    assert.deepStrictEqual(run.calls, [["identity", "start", "--dir", "/src/catalyst-users"]]);
  });

  it("asks for the folder when catalyst has no start logged", async () => {
    const error =
      "catalyst: no catalyst-users start is logged in /h/runs.log: pass --dir <your catalyst-users checkout>";
    const outcome = await startProvider(catalyst(false, "", error));
    assert.strictEqual(outcome.kind, "needsFolder");
    assert.ok(outcome.message.startsWith("no catalyst-users start is logged"));
  });

  it("does not ask again once a folder was given and refused", async () => {
    const error = "catalyst: /tmp is not a catalyst-users checkout (...): pass --dir <your catalyst-users checkout>";
    const outcome = await startProvider(catalyst(false, "", error), "/tmp");
    assert.strictEqual(outcome.kind, "failed");
    assert.ok(outcome.message.startsWith("/tmp is not a catalyst-users checkout"));
  });

  it("says an older catalyst needs 0.127.0", async () => {
    const error = "catalyst identity: error: argument identity_command: invalid choice: 'start' (choose from ...)";
    const outcome = await startProvider(catalyst(false, "", error));
    assert.strictEqual(outcome.kind, "tooOld");
    assert.match(outcome.message, /0\.127\.0/);
  });

  it("passes any other failure on as catalyst said it", async () => {
    const outcome = await startProvider(catalyst(false, "", "catalyst: `docker compose up -d` failed (1): no daemon"));
    assert.deepStrictEqual(outcome, { kind: "failed", message: "`docker compose up -d` failed (1): no daemon" });
  });
});

describe("the power switch's state (vscode-IAM-000004-UVqkd7cL, REQ-000138-UVqkd7cL)", () => {
  it("is starting or stopping while the extension runs one, whatever the realm says", () => {
    for (const answers of [true, false, undefined])
      for (const failed of [true, false]) {
        assert.strictEqual(serviceState(answers, "starting", failed), "starting");
        assert.strictEqual(serviceState(answers, "stopping", failed), "stopping");
      }
  });

  it("is running while the realm answers, even after a failed run", () => {
    assert.strictEqual(serviceState(true, undefined, false), "running");
    assert.strictEqual(serviceState(true, undefined, true), "running");
  });

  it("is failed when the realm does not answer after a failed start or stop, else off", () => {
    assert.strictEqual(serviceState(false, undefined, true), "failed");
    assert.strictEqual(serviceState(false, undefined, false), "off");
    assert.strictEqual(serviceState(undefined, undefined, false), "off"); // before the first probe
  });
});

describe("Stop catalyst-users (vscode-IAM-000004-UVqkd7cL, REQ-000138-UVqkd7cL)", () => {
  it("runs catalyst identity stop, with --dir only when a folder was chosen", async () => {
    assert.deepStrictEqual(stopArgs(), ["identity", "stop"]);
    assert.deepStrictEqual(stopArgs("/src/catalyst-users"), ["identity", "stop", "--dir", "/src/catalyst-users"]);
    const run = catalyst(true, "catalyst-users stopped: `docker compose stop` in /src/catalyst-users; logged in x\n");
    assert.deepStrictEqual(await stopProvider(run), {
      kind: "done",
      message: "catalyst-users stopped: `docker compose stop` in /src/catalyst-users; logged in x",
    });
    assert.deepStrictEqual(run.calls, [["identity", "stop"]]);
  });

  it("says stopped when catalyst printed nothing", async () => {
    assert.deepStrictEqual(await stopProvider(catalyst(true)), { kind: "done", message: "catalyst-users stopped" });
  });

  it("asks for the folder when catalyst has no run logged, and not again once one was refused", async () => {
    const error =
      "catalyst: no catalyst-users start is logged in /h/runs.log: pass --dir <your catalyst-users checkout>";
    assert.strictEqual((await stopProvider(catalyst(false, "", error))).kind, "needsFolder");
    assert.strictEqual((await stopProvider(catalyst(false, "", error), "/tmp")).kind, "failed");
  });

  it("says an older catalyst needs 0.135.0", async () => {
    const error = "catalyst identity: error: argument identity_command: invalid choice: 'stop' (choose from ...)";
    const outcome = await stopProvider(catalyst(false, "", error));
    assert.strictEqual(outcome.kind, "tooOld");
    assert.match(outcome.message, /needs catalyst 0\.135\.0/);
  });

  it("shows any other failure as catalyst said it", async () => {
    const outcome = await stopProvider(
      catalyst(false, "", "catalyst: `docker compose stop` in /x failed (1): no daemon"),
    );
    assert.deepStrictEqual(outcome, { kind: "failed", message: "`docker compose stop` in /x failed (1): no daemon" });
  });
});
