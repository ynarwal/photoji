import { expect, it } from "vitest";
import workflow from "../.github/workflows/mutation-scheduled.yml?raw";
import CONFIG from "../stryker.config.json?raw";

it("goes red and keeps the report when the score is too low or the run stops early", () => {
  expect(JSON.parse(CONFIG).thresholds.break).toBe(80);
  expect(workflow).not.toContain("continue-on-error");
  expect(workflow).toMatch(/- run: npm run mutate .*\n +- if: failure\(\)\n +uses: actions\/upload-artifact@v7\n/);
});

it("scores every file in the config, half on each of two runners", () => {
  expect(workflow).toContain("half: [0, 1]");
  expect(workflow).toContain("select(.key % 2 == ${{ matrix.half }})");
});
