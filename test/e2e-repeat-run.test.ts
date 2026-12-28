import { describe, expect, it } from "vitest";
import SCHEDULED_SOURCE from "../.github/workflows/e2e-scheduled.yml?raw";

function steps(source: string): string[] {
  return source.split(/\n      - /).slice(1);
}

const NIGHTLY_JOB = SCHEDULED_SOURCE.slice(SCHEDULED_SOURCE.indexOf("\n  nightly:"), SCHEDULED_SOURCE.indexOf("\n  shard:"));

describe("the scheduled e2e run", () => {
  it("fails when the nightly jobs have not finished for 26 hours", () => {
    expect(NIGHTLY_JOB).toMatch(/-lt 26 \]; then exit 0; fi\n(.*\n)*? +echo "::error::The nightly jobs have not finished since .*\n +exit 1\n/);
  });
});

describe("a manual e2e-scheduled run with a spec", () => {
  const allSteps = steps(SCHEDULED_SOURCE);
  const testStep = allSteps.find((step) => step.includes("npx playwright test")) ?? "";

  it("takes optional spec and repeat inputs, with repeat defaulting to 1", () => {
    expect(SCHEDULED_SOURCE).toMatch(/workflow_dispatch:\n    inputs:\n      spec:\n/);
    expect(SCHEDULED_SOURCE).toMatch(/      repeat:\n(        .*\n)*        default: "1"\n/);
  });

  it("runs only that spec many times with no retries, split across the shards", () => {
    expect(testStep).toContain(
      'npx playwright test "$SPEC" --shard="$SHARD/10" --repeat-each="$REPEAT" --retries=0 --pass-with-no-tests',
    );
  });

  it("caps repeat at 50 and accepts only a spec file path", () => {
    expect(testStep).toContain('[ "$REPEAT" -gt 50 ]');
    expect(testStep).toContain('[ "$REPEAT" -lt 1 ]');
    expect(testStep).toContain("^e2e/[A-Za-z0-9._/-]+\\.spec\\.ts$");
  });

  it("runs the whole suite with one retry when no spec is given", () => {
    expect(testStep).toContain('if [ -z "$SPEC" ] && [ "$REPEAT" = "1" ]; then\n            npx playwright test --shard="$SHARD/10" --retries=1');
  });

  it("skips the nightly health check", () => {
    expect(NIGHTLY_JOB).toContain("if: github.ref == 'refs/heads/main' && !inputs.spec");
  });

  it("fails when any repeat of the spec failed", () => {
    const summary = allSteps.find((step) => step.startsWith("if: inputs.spec")) ?? "";
    expect(summary).toContain('select(.ok == false)');
    expect(summary).toContain("exit 1");
  });
});
