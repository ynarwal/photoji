import { describe, expect, it } from "vitest";
import CI from "../.github/workflows/ci.yml?raw";
import PACKAGE from "../package.json?raw";
import { coverageFlags } from "../scripts/unit-tests";

const SCRIPTS = (JSON.parse(PACKAGE) as { scripts: Record<string, string> }).scripts;
const NPM_RUN = /^npm run (\S+)$/;

function commandsOf(script: string): string[] {
  return SCRIPTS[script]!.split(" && ").flatMap((command) => {
    const nested = NPM_RUN.exec(command)?.[1];
    return nested ? commandsOf(nested) : [command];
  });
}

function job(name: string): string {
  const start = CI.indexOf(`\n  ${name}:\n`);
  expect(start).toBeGreaterThan(-1);
  const rest = CI.slice(start + 1);
  const next = rest.slice(1).search(/\n {2}[a-z0-9-]+:\n/);
  return next === -1 ? rest : rest.slice(0, next + 1);
}

const scriptsRunBy = (name: string) => [...job(name).matchAll(/run: npm run (test:\S+)/g)].map((match) => match[1]!);

describe("npm test", () => {
  it("runs the unit tests and every gate", () => {
    expect(commandsOf("test").sort()).toEqual([
      "node scripts/build-client.ts",
      "node scripts/db-rows.ts --check",
      "node scripts/escape-hatches.ts",
      "node scripts/new-tests-fail-on-main.ts",
      "node scripts/stale-copy.ts",
      "node scripts/tests-not-removed.ts",
      "node scripts/unit-tests.ts",
      "node scripts/unpinned-changes.ts",
      "node scripts/untested-changes.ts",
    ]);
  });

  it("reads the coverage after the unit tests write it", () => {
    const commands = commandsOf("test:unit");
    expect(commands.indexOf("node scripts/untested-changes.ts")).toBeGreaterThan(commands.indexOf("node scripts/unit-tests.ts"));
  });

  it("measures coverage only when a changed file needs it", () => {
    expect(coverageFlags([])).toEqual([]);
    expect(coverageFlags(["src/a.ts", "src/b.tsx"])).toEqual(["--coverage", "--coverage.include=src/a.ts", "--coverage.include=src/b.tsx"]);
  });
});

describe("the test jobs in ci.yml", () => {
  it("run everything npm test runs, split between them", () => {
    const inCi = [...scriptsRunBy("test-unit"), ...scriptsRunBy("test-against-main")].flatMap(commandsOf);
    expect(inCi.sort()).toEqual(commandsOf("test").sort());
    expect(job("test-unit")).toContain("run: npm run typecheck");
  });

  it("keep the test databases in memory, because a slow disk made tests time out", () => {
    for (const name of ["test-unit", "test-against-main"]) expect(job(name)).toContain("TMPDIR: /dev/shm");
  });

  it("fetch all of main's history, without which the gates skip themselves", () => {
    for (const name of ["test-unit", "test-against-main"]) expect(job(name)).toContain("fetch-depth: 0");
  });

  it("run always and are never skipped", () => {
    for (const name of ["test-unit", "test-against-main"]) expect(job(name)).not.toMatch(/\n {4}if:/);
  });

  it("feed one required check that passes only when both passed", () => {
    expect(job("test")).toContain("needs: [test-unit, test-against-main]\n    if: always()");
    expect(job("test")).toContain(`jq 'length == 2 and all(.[]; .result == "success")'`);
    expect(job("test")).toMatch(/if \[ "\$all_passed" != true \]; then\n.*exit 1/);
  });

  it("must pass before a deploy", () => {
    expect(job("deploy")).toContain("needs: [test, e2e]");
    expect(job("deploy")).toContain("needs.test.result == 'success'");
  });
});
