import { filesToCover, openGit } from "./untested-changes.ts";

const COVERAGE_FOLDER = "coverage";

export function coverageFlags(files: string[]): string[] {
  if (files.length === 0) return [];
  return ["--coverage", ...files.map((file) => `--coverage.include=${file}`)];
}

declare const process: { argv: string[]; cwd(): string; exitCode?: number };

async function main(): Promise<void> {
  const { spawnSync } = await import("node:child_process");
  const { rmSync } = await import("node:fs");

  rmSync(`${process.cwd()}/${COVERAGE_FOLDER}`, { recursive: true, force: true });
  const files = filesToCover(await openGit());
  console.log(`unit-tests: measuring coverage in ${files.length} changed source files.`);
  const run = spawnSync("npx", ["vitest", "run", ...coverageFlags(files)], { stdio: "inherit" });
  if (run.error) throw run.error;
  process.exitCode = run.status ?? 1;
}

if (process.argv[1]?.endsWith("unit-tests.ts")) await main();
