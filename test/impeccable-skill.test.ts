import { describe, expect, it } from "vitest";
import SKILL from "../.claude/skills/impeccable/SKILL.md?raw";
import LAUNCHER from "../.claude/skills/impeccable/scripts/impeccable?raw";
import RULES from "../CLAUDE.md?raw";

describe("the impeccable design skill", () => {
  it("is in the repo where CLAUDE.md says it is", () => {
    expect(RULES).toContain("`.claude/skills/impeccable`");
    expect(SKILL).toMatch(/^---\nname: impeccable\n/);
    expect(LAUNCHER.length).toBeGreaterThan(0);
  });
});
