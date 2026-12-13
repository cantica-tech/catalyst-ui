import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import { runAction } from "../actions.js";
import { catalystEnv, LOG_PART, LOG_PART_VARIABLE } from "../catalyst-env.js";
import { startAgentRun, startLocalServe } from "../catalyst-source.js";
import { discoverSlashCommands } from "../commands-discovery.js";

/** A stand-in for catalyst: records the log part it was given, then prints `line`. */
function fakeCatalyst(line = ""): { command: string[]; seen: string } {
  const dir = mkdtempSync(join(tmpdir(), "catalyst-env-"));
  const seen = join(dir, "env.json");
  const script = join(dir, "catalyst.cjs");
  writeFileSync(
    script,
    `require("fs").writeFileSync(${JSON.stringify(seen)}, JSON.stringify({ part: process.env.CATALYST_LOG_PART ?? null }));
${line ? `console.log(${JSON.stringify(line)});` : ""}`,
  );
  return { command: [process.execPath, script], seen };
}

const partSeen = (seen: string) => (JSON.parse(readFileSync(seen, "utf8")) as { part: string | null }).part;

const original = process.env[LOG_PART_VARIABLE];
afterEach(() => {
  if (original === undefined) delete process.env.CATALYST_LOG_PART;
  else process.env[LOG_PART_VARIABLE] = original;
});

describe("catalystEnv (core-CONTRACT-000005-UVqkd7cL, TEST-000114-UVqkd7cL)", () => {
  it("adds CATALYST_LOG_PART=catalyst-ui to the environment, keeping the rest", () => {
    const base = { PATH: "/bin", HOME: "/home/me" };
    expect(catalystEnv(base)).toEqual({ PATH: "/bin", HOME: "/home/me", CATALYST_LOG_PART: "catalyst-ui" });
    expect(base).toEqual({ PATH: "/bin", HOME: "/home/me" }); // never changed in place
    expect(LOG_PART).toBe("catalyst-ui");
  });

  it("keeps a part the environment already names", () => {
    expect(catalystEnv({ CATALYST_LOG_PART: "ci" }).CATALYST_LOG_PART).toBe("ci");
  });

  it("names catalyst-ui when the variable is set but empty", () => {
    expect(catalystEnv({ CATALYST_LOG_PART: "" }).CATALYST_LOG_PART).toBe("catalyst-ui");
  });

  it("defaults to this process's environment", () => {
    delete process.env.CATALYST_LOG_PART;
    process.env.CATALYST_ENV_TEST_MARK = "here";
    try {
      const env = catalystEnv();
      expect(env.CATALYST_ENV_TEST_MARK).toBe("here");
      expect(env.CATALYST_LOG_PART).toBe("catalyst-ui");
      expect(process.env.CATALYST_LOG_PART).toBeUndefined();
    } finally {
      delete process.env.CATALYST_ENV_TEST_MARK;
    }
  });
});

describe("every catalyst run is logged as catalyst-ui's (TEST-000114-UVqkd7cL)", () => {
  it("runAction passes the part", async () => {
    delete process.env.CATALYST_LOG_PART;
    const fake = fakeCatalyst();
    expect((await runAction(tmpdir(), ["check"], fake.command)).ok).toBe(true);
    expect(partSeen(fake.seen)).toBe("catalyst-ui");
  });

  it("runAction keeps the part the host was started with", async () => {
    process.env[LOG_PART_VARIABLE] = "someone-else";
    const fake = fakeCatalyst();
    await runAction(tmpdir(), ["check"], fake.command);
    expect(partSeen(fake.seen)).toBe("someone-else");
  });

  it("startAgentRun passes the part", async () => {
    delete process.env.CATALYST_LOG_PART;
    const fake = fakeCatalyst(JSON.stringify({ event: "end", ok: true }));
    await startAgentRun(tmpdir(), "check-rules", "", () => undefined, fake.command).done;
    expect(partSeen(fake.seen)).toBe("catalyst-ui");
  });

  it("discoverSlashCommands' own run passes the part", () => {
    delete process.env.CATALYST_LOG_PART;
    const fake = fakeCatalyst(JSON.stringify({ commands: [] }));
    const bin = process.env.CATALYST_BIN;
    process.env.CATALYST_BIN = fake.command.join(" "); // catalystCommand's override: words split on blanks
    try {
      discoverSlashCommands(tmpdir());
    } finally {
      if (bin === undefined) delete process.env.CATALYST_BIN;
      else process.env.CATALYST_BIN = bin;
    }
    expect(partSeen(fake.seen)).toBe("catalyst-ui");
  });

  it("startLocalServe passes the part", async () => {
    delete process.env.CATALYST_LOG_PART;
    const fake = fakeCatalyst(JSON.stringify({ url: "http://127.0.0.1:1", token: "t" }));
    const server = await startLocalServe(tmpdir(), fake.command, 5000);
    server.child.kill();
    expect(partSeen(fake.seen)).toBe("catalyst-ui");
  });
});
